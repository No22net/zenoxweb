"use server";

import { and, eq, isNull, or } from "drizzle-orm";
import { after } from "next/server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/db";
import { auditLogInBackground } from "@/lib/audit";
import { indexNowUrl, submitIndexNow } from "@/lib/indexnow";
import { addonServices, adminAuditLogs, backupTelegramRecipients, blogPosts, loyaltyPoints, loyaltyRedemptions, loyaltyRewards, orders, paymentProviderSettings, seoMilestones, seoProjects, seoReports, siteSettings, telegramBots, users } from "@/db/schema";
import { getCurrentUser, hashPassword, newId, requireOwner, requirePermission, requireSupportAgent } from "@/lib/auth";
import { hasAdminPermission, sanitizePermissions } from "@/lib/permissions";
import { getSettings, SETTINGS_ID, parseSeoKeywordsInput, invalidateSettingsCache, SOCIAL_CATALOG, type HomeBlock } from "@/lib/settings";
import { ALL_DEFAULT_ICONS, isIconName } from "@/lib/icons";
import { autoExcerptFromBlocks, blocksToPlainText, parseBlogBlocks, safeMediaUrl } from "@/lib/blog-blocks";
import { parsePlatformContent } from "@/lib/platform-content";
import { parsePartnerLogos, parseServicesContent } from "@/lib/services-content";
import { parseServicePages, type ServicePage } from "@/lib/service-pages";
import {
  linesToSteps,
  parseAboutContent,
  parsePricingContent,
} from "@/lib/page-content";
import { normalizeHexColor } from "@/lib/theme";
import { safeNavigationUrl } from "@/lib/urls";
import { PAGE_COPY_KEYS, safeCopyHref, type PageCopy } from "@/lib/site-copy";
import { notifyOrderEvent, resendNotification } from "@/lib/notifications";
import { runBackupNow, runTelegramBackupNow, BACKUP_MIN_INTERVAL_HOURS, BACKUP_MAX_INTERVAL_HOURS } from "@/lib/backup";
import { connectBackupTelegramBot, isTelegramBotTokenShape } from "@/lib/backup-telegram-bot";
import {
  backupTelegramCodeExpiry,
  generateBackupTelegramCode,
  hashBackupTelegramCode,
} from "@/lib/backup-telegram-code";
import { listAllProviderDefinitions } from "@/lib/payment";
import { ActionError, signalFailure, signalSuccess } from "@/lib/action-signals";
import { diffSnapshots, recordRevision, snapshotOf } from "@/lib/content-revisions";
import { getPublishVerdict } from "@/app/actions/content";
import { logOrderEvent } from "@/lib/order-events";
import { evaluateOwnerGuard } from "@/lib/owner-guard";
import { ORDER_STATUS_FLOW, ORDER_STATUS_LABELS } from "@/lib/format";
import { displayName } from "@/lib/staff-profile";
import { recordSlugRedirect } from "@/lib/slug-redirects";
import { ensureDefaultPointRules } from "@/lib/team-points";
import { enqueueCustomerSync, processSyncQueue } from "@/lib/control-bridge";

const str = (fd: FormData, key: string) => String(fd.get(key) ?? "").trim();
const int = (fd: FormData, key: string) => {
  const raw = String(fd.get(key) ?? "").replace(/[^\d-]/g, "");
  const n = Number(raw);
  return Number.isFinite(n) ? n : 0;
};
const list = (fd: FormData, key: string) =>
  String(fd.get(key) ?? "")
    .split("\n")
    .map((s) => s.trim())
    .filter(Boolean);

function slugify(input: string, fallback: string) {
  const s = input
    .trim()
    .toLowerCase()
    .replace(/\s+/g, "-")
    .replace(/[^\w\-\u0600-\u06FF]/g, "");
  return s || fallback;
}

/* -------------------------------- Telegram Bots -------------------------------- */

export async function saveTelegramBotAction(formData: FormData) {
  await requirePermission("telegram_bots");
  const id = str(formData, "id");
  const title = str(formData, "title");
  if (!title) return;
  const values = {
    title,
    slug: slugify(str(formData, "slug") || title, `bot-${Date.now()}`),
    description: str(formData, "description"),
    basePrice: int(formData, "basePrice"),
    demoUrl: str(formData, "demoUrl"),
    coverImage: str(formData, "coverImage"),
    features: list(formData, "features"),
    techStack: list(formData, "techStack"),
    images: list(formData, "images"),
    isActive: formData.get("isActive") === "on",
    isFeatured: formData.get("isFeatured") === "on",
  };
  if (id) await db.update(telegramBots).set(values).where(eq(telegramBots.id, id));
  else await db.insert(telegramBots).values({ id: newId(), ...values });
  revalidatePath("/admin/telegram-bots");
  revalidatePath("/ideas");
  redirect("/admin/telegram-bots");
}

export async function deleteTelegramBotAction(formData: FormData) {
  await requirePermission("telegram_bots");
  await db.delete(telegramBots).where(eq(telegramBots.id, str(formData, "id")));
  revalidatePath("/admin/telegram-bots");
  revalidatePath("/ideas");
}

/* ------------------------------- Addon Services -------------------------------- */
// (نسخه ۲.۲.۰ — اکشن‌های دسته‌بندی‌ها، پلن‌های سرور و مدیریت سرورها حذف شدند؛
// بخش‌های مرتبط از پنل ادمین برداشته شدند.)

export async function saveAddonServiceAction(formData: FormData) {
  await requirePermission("addon_services");
  const id = str(formData, "id");
  // حداقل یک نوع محصول باید انتخاب شده باشد، وگرنه این خدمت هیچ‌جا نمایش
  // داده نمی‌شود و عملاً بلااستفاده می‌ماند.
  const targetProductTypes = formData.getAll("targetProductTypes").map(String);
  // خدماتی که با انتخاب این خدمت دیگر قابل‌انتخاب نیستند (شرطی‌سازی) — یک
  // خدمت هرگز نباید خودش را در این لیست داشته باشد (منطقی نیست خودش را حذف کند).
  const excludesAddonServiceIds = formData
    .getAll("excludesAddonServiceIds")
    .map(String)
    .filter((excludedId) => excludedId && excludedId !== id);
  const values = {
    title: str(formData, "title"),
    description: str(formData, "description"),
    // اگر توضیح کامل خالی گذاشته شود، همان توضیح کوتاه به‌جایش در بخش «خدمات
    // زنوکس» صفحه‌ی اصلی نمایش داده می‌شود (fallback در سطح UI انجام می‌شود
    // نه این‌جا، تا مقدار واقعی خالی در دیتابیس گم نشود).
    fullDescription: str(formData, "fullDescription"),
    price: int(formData, "price"),
    targetProductTypes: targetProductTypes.length > 0 ? targetProductTypes : ["TEMPLATE", "TELEGRAM_BOT"],
    excludesAddonServiceIds,
    sortOrder: int(formData, "sortOrder"),
    isActive: formData.get("isActive") === "on",
    isSeoService: formData.get("isSeoService") === "on",
  };
  if (!values.title) return;
  if (id) await db.update(addonServices).set(values).where(eq(addonServices.id, id));
  else await db.insert(addonServices).values({ id: newId(), ...values });
  revalidatePath("/admin/addon-services");
  revalidatePath("/");
}

export async function deleteAddonServiceAction(formData: FormData) {
  await requirePermission("addon_services");
  await db
    .update(addonServices)
    .set({ isActive: false })
    .where(eq(addonServices.id, str(formData, "id")));
  revalidatePath("/admin/addon-services");
  revalidatePath("/");
}

/* ----------------------------------- Orders ----------------------------------- */

export async function quoteOrderAction(formData: FormData) {
  const staff = await requirePermission("orders");
  const id = str(formData, "id");
  const designPrice = int(formData, "quotedDesignPrice");
  const rows = await db.select().from(orders).where(eq(orders.id, id)).limit(1);
  const order = rows[0];
  if (!order) return;

  // هزینه‌ی دیپلوی را فقط وقتی از فرم می‌خوانیم که سفارش هزینه‌ی سرور داشته
  // باشد (hostingPrice ثبت شده)؛ سفارش‌های «فقط فایل» هزینه‌ی دیپلوی ندارند.
  // (نسخه ۲.۲.۰ — hostingPlanId به hostingPlanName تبدیل شد: snapshot متنی.)
  const deploymentFee = order.hostingPrice > 0 ? int(formData, "deploymentFee") : 0;
  // هزینه‌ی خدمات اضافه (سئوی حرفه‌ای، دیپلوی سفارشی و ...) که مشتری موقع
  // افزودن به سبد انتخاب کرده بود، از قبل در order.addonServicesTotal ذخیره
  // شده (در submitCartAction، با قیمت واقعی از دیتابیس، نه از کلاینت) —
  // این‌جا فقط به مجموع نهایی اضافه می‌شود.
  const totalPrice = designPrice + order.hostingPrice + deploymentFee + order.addonServicesTotal;

  await db
    .update(orders)
    .set({
      quotedDesignPrice: designPrice,
      deploymentFee,
      adminNote: str(formData, "adminNote"),
      totalPrice,
      status: "QUOTED",
      quotedAt: new Date(),
      updatedAt: new Date(),
    })
    .where(eq(orders.id, id));
  auditLogInBackground({
    actorId: staff.id,
    actorName: staff.name,
    action: "ORDER_QUOTE_SET",
    entityType: "order",
    entityId: id,
    details: { totalPrice, designPrice, deploymentFee, previousTotal: order.totalPrice },
  });
  notifyOrderEvent("QUOTE_ISSUED", id);
  logOrderEvent({
    orderId: id,
    eventType: "QUOTE_ISSUED",
    // نسخه ۲.۶ — ارقام فارسی (قاعده‌ی سراسری اعداد سایت)
    description: `پیش‌فاکتور صادر شد — مبلغ نهایی ${totalPrice.toLocaleString("fa-IR")} تومان.`,
    actor: { id: staff.id, name: staff.name, role: staff.role as "ADMIN" | "OWNER" },
  });
  revalidatePath(`/admin/orders/${id}`);
  revalidatePath("/admin/orders");
}

type SalesRowActionState = { ok: true; message: string } | { ok: false; error: string };

/**
 * یک نقطه‌ی مشترک برای هر تغییر وضعیت سفارش — نسخه ۳.۲.۲
 *
 * قبلاً همین منطق (آپدیت + پیامک/ایمیل + لاگ حسابرسی + تایم‌لاین) در دو اکشن
 * تکرار شده بود و نهایی‌سازی یک‌کلیکی هم می‌خواست نسخه‌ی سومش را بسازد. حالا
 * همه‌ی مسیرها از همین تابع رد می‌شوند تا هیچ‌کدام «نهایی» را بی‌اطلاع‌رسانی
 * نکنند یا همگام‌سازی CRM را جا نیندازند.
 */
async function applyOrderStatus(
  staff: Awaited<ReturnType<typeof requirePermission>>,
  existing: typeof orders.$inferSelect,
  status: string,
  options?: { domain?: string | null; serverInfo?: string | null; historyNote?: string },
) {
  const patch: Record<string, unknown> = { status, updatedAt: new Date() };
  if (options && options.domain !== undefined) patch.domain = options.domain;
  if (options && options.serverInfo !== undefined) patch.serverInfo = options.serverInfo;
  if (status === "DELIVERED") patch.deliveredAt = existing.deliveredAt ?? new Date();
  await db.update(orders).set(patch).where(eq(orders.id, existing.id));

  // فقط وقتی وضعیت واقعاً تغییر کرده پیامک/ایمیل بفرست تا اطلاع‌رسانی تکراری نشود
  if (status === "DELIVERED" && existing.status !== "DELIVERED" && existing.customerId) {
    // بهترین‌تلاش: صف هویت مشتری و ارسال به پنل کنترل بدون معطل‌کردن پاسخ.
    after(async () => {
      await enqueueCustomerSync(existing.customerId, "customer.upsert");
      await processSyncQueue();
    });
  }
  if (existing.status !== status) {
    auditLogInBackground({
      actorId: staff.id,
      actorName: staff.name,
      action: "ORDER_STATUS_CHANGED",
      entityType: "order",
      entityId: existing.id,
      details: { from: existing.status, to: status },
    });
    notifyOrderEvent("ORDER_STATUS_CHANGED", existing.id);
    logOrderEvent({
      orderId: existing.id,
      eventType: "STATUS_CHANGED",
      description:
        options?.historyNote ??
        `وضعیت سفارش از «${ORDER_STATUS_LABELS[existing.status] ?? existing.status}» به «${ORDER_STATUS_LABELS[status] ?? status}» تغییر کرد.`,
      actor: { id: staff.id, name: staff.name, role: staff.role as "ADMIN" | "OWNER" },
    });
  }
  revalidatePath(`/admin/orders/${existing.id}`);
  revalidatePath("/admin/orders");
  revalidatePath("/account");
}

export async function updateOrderStatusAction(formData: FormData) {
  const staff = await requirePermission("orders");
  const id = str(formData, "id");
  const status = str(formData, "status");
  const existing = (await db.select().from(orders).where(eq(orders.id, id)).limit(1))[0];
  if (!existing) return;
  await applyOrderStatus(staff, existing, status, {
    domain: str(formData, "domain") || null,
    serverInfo: str(formData, "serverInfo") || null,
  });
}

/* ───────────── یک‌کلیکی‌های لیست فروش (نسخه ۳.۲.۲) ───────────── */

/** نهایی‌کردن سفارش از لیست فروش: وضعیت → DELIVERED (تحویل داده شد). */
export async function finalizeOrderAction(formData: FormData): Promise<SalesRowActionState> {
  const staff = await requirePermission("orders");
  const id = str(formData, "id");
  const existing = (await db.select().from(orders).where(eq(orders.id, id)).limit(1))[0];
  if (!existing) return { ok: false, error: "سفارش پیدا نشد." };
  if (existing.status === "DELIVERED") return { ok: true, message: "این سفارش از قبل نهایی شده است." };
  if (existing.status === "CANCELLED") {
    return { ok: false, error: "سفارش لغوشده را نمی‌توان نهایی کرد؛ اول وضعیت آن را اصلاح کنید." };
  }
  await applyOrderStatus(staff, existing, "DELIVERED", {
    historyNote: "سفارش با یک کلیک از لیست فروش نهایی شد (تحویل داده شد).",
  });
  return { ok: true, message: "سفارش نهایی و به «تحویل داده شد» منتقل شد." };
}

/** برگرداندن سفارش از حالت نهایی — وضعیت به DEPLOYED برمی‌گردد. */
export async function reopenOrderAction(formData: FormData): Promise<SalesRowActionState> {
  const staff = await requirePermission("orders");
  const id = str(formData, "id");
  const existing = (await db.select().from(orders).where(eq(orders.id, id)).limit(1))[0];
  if (!existing) return { ok: false, error: "سفارش پیدا نشد." };
  if (existing.status !== "DELIVERED") {
    return { ok: false, error: "این سفارش در وضعیت نهایی نیست." };
  }
  await db.update(orders).set({ status: "DEPLOYED", deliveredAt: null, updatedAt: new Date() }).where(eq(orders.id, id));
  auditLogInBackground({
    actorId: staff.id,
    actorName: staff.name,
    action: "ORDER_REOPENED",
    entityType: "order",
    entityId: id,
    details: { from: "DELIVERED", to: "DEPLOYED" },
  });
  notifyOrderEvent("ORDER_STATUS_CHANGED", id);
  logOrderEvent({
    orderId: id,
    eventType: "STATUS_CHANGED",
    description: "سفارش از حالت «تحویل داده شد» برگردانده شد و به «دیپلوی شد» بازگشت.",
    actor: { id: staff.id, name: staff.name, role: staff.role as "ADMIN" | "OWNER" },
  });
  revalidatePath(`/admin/orders/${id}`);
  revalidatePath("/admin/orders");
  revalidatePath("/account");
  return { ok: true, message: "سفارش از حالت نهایی برگشت و به «دیپلوی شد» منتقل شد." };
}

/**
 * بایگانی از لیست فروش — تصمیم مالک: «فقط از لیست فروش پنهان شود».
 * هیچ ردیفی حذف نمی‌شود؛ پنل مشتری، گزارش‌ها و لینک سفارش دست‌نخورده‌اند.
 */
export async function archiveOrderAction(formData: FormData): Promise<SalesRowActionState> {
  const staff = await requirePermission("orders");
  const id = str(formData, "id");
  const existing = (await db.select().from(orders).where(eq(orders.id, id)).limit(1))[0];
  if (!existing) return { ok: false, error: "سفارش پیدا نشد." };
  if (existing.archivedAt) return { ok: true, message: "این سفارش از قبل بایگانی شده است." };
  await db.update(orders).set({ archivedAt: new Date(), updatedAt: new Date() }).where(eq(orders.id, id));
  auditLogInBackground({
    actorId: staff.id,
    actorName: staff.name,
    action: "ORDER_ARCHIVED",
    entityType: "order",
    entityId: id,
    details: { status: existing.status },
  });
  revalidatePath("/admin/orders");
  return { ok: true, message: "سفارش از لیست فروش پنهان شد؛ از تب «بایگانی» قابل بازگرداندن است." };
}

/** بازگرداندن سفارش بایگانی‌شده به لیست فروش. */
export async function restoreOrderAction(formData: FormData): Promise<SalesRowActionState> {
  const staff = await requirePermission("orders");
  const id = str(formData, "id");
  const existing = (await db.select().from(orders).where(eq(orders.id, id)).limit(1))[0];
  if (!existing) return { ok: false, error: "سفارش پیدا نشد." };
  if (!existing.archivedAt) return { ok: true, message: "این سفارش بایگانی نشده است." };
  await db.update(orders).set({ archivedAt: null, updatedAt: new Date() }).where(eq(orders.id, id));
  auditLogInBackground({
    actorId: staff.id,
    actorName: staff.name,
    action: "ORDER_RESTORED",
    entityType: "order",
    entityId: id,
  });
  revalidatePath("/admin/orders");
  return { ok: true, message: "سفارش به لیست فروش برگشت." };
}

/**
 * جابه‌جایی مرحله‌ی سفارش با یک قدم به جلو یا عقب — برای المان «مرحله کنونی»
 * در پنل ادمین که به‌جای منوی کشویی، با دو دکمه‌ی «مرحله قبل» و «مرحله بعد»
 * مرحله‌به‌مرحله جلو/عقب می‌رود. فقط در مسیر استاندارد ORDER_STATUS_FLOW حرکت
 * می‌کند (سفارش لغوشده از این مسیر مدیریت نمی‌شود).
 */
export async function moveOrderStepAction(formData: FormData) {
  const staff = await requirePermission("orders");
  const id = str(formData, "id");
  const direction = str(formData, "direction"); // "next" | "prev"
  const existing = (await db.select().from(orders).where(eq(orders.id, id)).limit(1))[0];
  if (!existing) return;

  const currentIndex = ORDER_STATUS_FLOW.indexOf(existing.status);
  if (currentIndex === -1) return; // سفارش لغوشده یا وضعیت خارج از مسیر استاندارد
  const nextIndex = direction === "prev" ? currentIndex - 1 : currentIndex + 1;
  if (nextIndex < 0 || nextIndex >= ORDER_STATUS_FLOW.length) return;
  const newStatus = ORDER_STATUS_FLOW[nextIndex]!;

  const patch: Record<string, unknown> = { status: newStatus, updatedAt: new Date() };
  if (newStatus === "DELIVERED") patch.deliveredAt = new Date();
  await db.update(orders).set(patch).where(eq(orders.id, id));

  if (newStatus === "DELIVERED" && existing.customerId) {
    after(async () => {
      await enqueueCustomerSync(existing.customerId, "customer.upsert");
      await processSyncQueue();
    });
  }

  notifyOrderEvent("ORDER_STATUS_CHANGED", id);
  logOrderEvent({
    orderId: id,
    eventType: "STATUS_CHANGED",
    description: `وضعیت سفارش از «${ORDER_STATUS_LABELS[existing.status] ?? existing.status}» به «${ORDER_STATUS_LABELS[newStatus] ?? newStatus}» تغییر کرد.`,
    actor: { id: staff.id, name: staff.name, role: staff.role as "ADMIN" | "OWNER" },
  });
  revalidatePath(`/admin/orders/${id}`);
  revalidatePath("/admin/orders");
}

/* ------------------------------- SEO Projects ------------------------------- */

// ساخت پروژه‌ی سئو برای یک ردیف مشخص از orderAddonServices — دستی توسط
// ادمین انجام می‌شود، معمولاً از صفحه‌ی جزئیات همان سفارش. هر ردیف
// orderAddonServices حداکثر یک پروژه دارد (یکتایی در سطح دیتابیس هم
// تضمین شده: seo_projects.order_addon_service_id UNIQUE است).
export async function createSeoProjectAction(formData: FormData) {
  await requirePermission("orders");
  const orderAddonServiceId = str(formData, "orderAddonServiceId");
  const orderId = str(formData, "orderId");
  const customerId = str(formData, "customerId");
  if (!orderAddonServiceId || !orderId || !customerId) return;

  const existing = (
    await db.select().from(seoProjects).where(eq(seoProjects.orderAddonServiceId, orderAddonServiceId)).limit(1)
  )[0];
  if (existing) return; // قبلاً ساخته شده — از ساخت تکراری جلوگیری می‌شود

  await db.insert(seoProjects).values({
    id: newId(),
    orderAddonServiceId,
    orderId,
    customerId,
    targetUrl: str(formData, "targetUrl"),
    targetKeywords: parseSeoKeywordsInput(str(formData, "targetKeywords")),
  });
  revalidatePath(`/admin/orders/${orderId}`);
}

export async function updateSeoProjectAction(formData: FormData) {
  await requirePermission("orders");
  const id = str(formData, "id");
  const orderId = str(formData, "orderId");
  if (!id) return;
  await db
    .update(seoProjects)
    .set({
      targetUrl: str(formData, "targetUrl"),
      targetKeywords: parseSeoKeywordsInput(str(formData, "targetKeywords")),
      status: str(formData, "status") || "ACTIVE",
      updatedAt: new Date(),
    })
    .where(eq(seoProjects.id, id));
  revalidatePath(`/admin/orders/${orderId}`);
}

export async function addSeoMilestoneAction(formData: FormData) {
  await requirePermission("orders");
  const seoProjectId = str(formData, "seoProjectId");
  const orderId = str(formData, "orderId");
  const title = str(formData, "title");
  if (!seoProjectId || !title) return;
  const sortOrder = int(formData, "sortOrder");
  await db.insert(seoMilestones).values({
    id: newId(),
    seoProjectId,
    title,
    description: str(formData, "description"),
    sortOrder,
  });
  revalidatePath(`/admin/orders/${orderId}`);
}

// تیک‌زدن/بازکردن یک Milestone — toggle به‌جای دو اکشن جدا، چون رفتار
// یکسانی دارند (فقط جهت عکس) و در UI با یک چک‌باکس نمایش داده می‌شوند.
export async function toggleSeoMilestoneAction(formData: FormData) {
  await requirePermission("orders");
  const id = str(formData, "id");
  const orderId = str(formData, "orderId");
  const current = (await db.select().from(seoMilestones).where(eq(seoMilestones.id, id)).limit(1))[0];
  if (!current) return;
  const nextCompleted = !current.isCompleted;
  await db
    .update(seoMilestones)
    .set({ isCompleted: nextCompleted, completedAt: nextCompleted ? new Date() : null })
    .where(eq(seoMilestones.id, id));
  revalidatePath(`/admin/orders/${orderId}`);
}

export async function deleteSeoMilestoneAction(formData: FormData) {
  await requirePermission("orders");
  const id = str(formData, "id");
  const orderId = str(formData, "orderId");
  await db.delete(seoMilestones).where(eq(seoMilestones.id, id));
  revalidatePath(`/admin/orders/${orderId}`);
}

// گزارش‌ها append-only هستند: بدون اکشن ویرایش/حذف، عمداً — سابقه‌ی گزارش
// نباید بعداً قابل تغییر باشد (هم‌الگو با orderEvents).
export async function addSeoReportAction(formData: FormData) {
  await requirePermission("orders");
  const seoProjectId = str(formData, "seoProjectId");
  const orderId = str(formData, "orderId");
  const summary = str(formData, "summary");
  if (!seoProjectId || !summary) return;
  await db.insert(seoReports).values({ id: newId(), seoProjectId, summary });
  // ارسال واقعی فقط اگر seoReportNotificationEnabled در تنظیمات روشن باشد
  // (چک درون خود notifyOrderEvent/sendOrderNotifications انجام می‌شود).
  notifyOrderEvent("SEO_REPORT_ADDED", orderId, { seoReportSummary: summary });
  revalidatePath(`/admin/orders/${orderId}`);
}

/* -------------------------------- Loyalty & Referral -------------------------------- */

export async function saveLoyaltyRewardAction(formData: FormData) {
  await requirePermission("loyalty");
  const id = str(formData, "id");
  const rewardType = str(formData, "rewardType");
  const values = {
    title: str(formData, "title"),
    description: str(formData, "description"),
    pointsCost: int(formData, "pointsCost"),
    rewardType,
    percentValue: rewardType === "PERCENT_DISCOUNT" ? int(formData, "percentValue") : null,
    amountValue: rewardType === "FIXED_DISCOUNT" ? int(formData, "amountValue") : null,
    freeServiceLabel: rewardType === "FREE_SERVICE" ? str(formData, "freeServiceLabel") : null,
    isActive: formData.get("isActive") === "on",
  };
  if (!values.title || values.pointsCost <= 0) return;
  if (id) {
    await db.update(loyaltyRewards).set(values).where(eq(loyaltyRewards.id, id));
  } else {
    const maxSort = (await db.select().from(loyaltyRewards)).length;
    await db.insert(loyaltyRewards).values({ id: newId(), sortOrder: maxSort, ...values });
  }
  revalidatePath("/admin/loyalty");
}

export async function deleteLoyaltyRewardAction(formData: FormData) {
  await requirePermission("loyalty");
  const id = str(formData, "id");
  // حذف واقعی مسدود است اگر بازخریدی به آن وصل باشد (onDelete: "restrict"
  // در Schema) — به‌جایش غیرفعال می‌کنیم تا مشتریانی که قبلاً بازخرید
  // کرده‌اند تاریخچه‌شان از دست نرود.
  await db.update(loyaltyRewards).set({ isActive: false }).where(eq(loyaltyRewards.id, id));
  revalidatePath("/admin/loyalty");
}

/**
 * تکمیل یک بازخرید از نوع FREE_SERVICE — تنها نوعی که نیاز به اقدام دستی
 * ادمین دارد (تخفیف‌ها بلافاصله به‌صورت کد در همان لحظه‌ی بازخرید مشتری
 * صادر می‌شوند، طبق منطق customerRedeemLoyaltyRewardAction).
 */
export async function fulfillLoyaltyRedemptionAction(formData: FormData) {
  await requirePermission("loyalty");
  const id = str(formData, "id");
  await db.update(loyaltyRedemptions).set({ status: "FULFILLED" }).where(eq(loyaltyRedemptions.id, id));
  revalidatePath("/admin/loyalty");
}

export async function saveLoyaltySettingsAction(formData: FormData) {
  await requirePermission("loyalty");
  await db
    .update(siteSettings)
    .set({
      loyaltyPointsPerToman: Math.max(1, int(formData, "loyaltyPointsPerToman")),
      loyaltyReferralBonusPoints: int(formData, "loyaltyReferralBonusPoints"),
      updatedAt: new Date(),
    })
    .where(eq(siteSettings.id, SETTINGS_ID));
  invalidateSettingsCache();
  revalidatePath("/admin/loyalty");
}

/** تعدیل دستی امتیاز یک مشتری توسط ادمین (مثلاً جبران یک مشکل پشتیبانی). */
export async function adjustCustomerLoyaltyAction(formData: FormData) {
  await requirePermission("loyalty");
  const userId = str(formData, "userId");
  const points = int(formData, "points"); // می‌تواند منفی هم باشد
  if (!userId || points === 0) return;
  await db.insert(loyaltyPoints).values({
    id: newId(),
    userId,
    points,
    reason: "ADMIN_ADJUST",
  });
  revalidatePath("/admin/loyalty");
  revalidatePath(`/admin/users/${userId}`);
}

/* ------------------------------------ Users ----------------------------------- */

export type UserActionState = { ok: boolean; message: string };

export async function createStaffAction(
  _prev: UserActionState,
  formData: FormData,
): Promise<UserActionState> {
  await requireOwner();
  const email = str(formData, "email").toLowerCase();
  const phone = str(formData, "phone");
  const name = str(formData, "name");
  const password = str(formData, "password");

  // قبلاً وقتی ولیدیشن fail می‌شد این تابع فقط یک `return` ساده انجام می‌داد و
  // هیچ پیامی به فرم برنمی‌گشت — از دید کاربر یعنی «دکمه را زدم و هیچ اتفاقی
  // نیفتاد». حالا هر مسیر خطا، پیام مشخصی برمی‌گرداند تا در فرم نمایش داده شود.
  if (!name) return { ok: false, message: "نام را وارد کنید." };
  if (!email) return { ok: false, message: "ایمیل را وارد کنید." };
  if (!phone) return { ok: false, message: "شماره موبایل را وارد کنید." };
  if (password.length < 8) return { ok: false, message: "رمز عبور باید حداقل ۸ کاراکتر باشد." };

  const existing = await db
    .select({ id: users.id, email: users.email, phone: users.phone })
    .from(users)
    .where(or(eq(users.email, email), eq(users.phone, phone)));
  if (existing.some((u) => u.email === email)) {
    return {
      ok: false,
      message: "این ایمیل قبلاً در سیستم ثبت شده است. اگر می‌خواهید یک مشتری موجود را به ادمین تبدیل کنید، از بخش «مشترکین» پایین صفحه استفاده کنید.",
    };
  }
  if (existing.some((u) => u.phone === phone)) {
    return {
      ok: false,
      message: "این شماره موبایل قبلاً در سیستم ثبت شده است. اگر می‌خواهید یک مشتری موجود را به ادمین تبدیل کنید، از بخش «مشترکین» پایین صفحه استفاده کنید.",
    };
  }

  // نسخه ۲.۳ — نقش SUPPORT: ادمین پشتیبانی — فقط پنل پشتیبانی (/support) را
  // می‌بیند و هیچ دسترسی ادمینی در پنل مدیریت ندارد؛ برای او هیچ permission ای
  // ذخیره نمی‌شود (گارد requireSupportAgent نقش را چک می‌کند نه permission).
  const roleInput = str(formData, "role");
  const role = roleInput === "OWNER" ? "OWNER" : roleInput === "SUPPORT" ? "SUPPORT" : "ADMIN";
  // دسترسی‌ها فقط برای ADMIN معنا دارند و فقط از میان مقادیر معتبر
  // ADMIN_PERMISSIONS پذیرفته می‌شوند (sanitizePermissions هر مقدار ناشناخته
  // را حذف می‌کند)؛ بخش‌های حساس (کاربران، مالی، اطلاع‌رسانی، سرورها) اصلاً
  // در آن لیست نیستند، پس حتی با دستکاری فرم هم قابل‌واگذاری نیستند.
  const permissions = role === "ADMIN" ? sanitizePermissions(formData.getAll("permissions")) : [];
  await db.insert(users).values({
    id: newId(),
    name,
    email,
    phone,
    role,
    permissions,
    passwordHash: hashPassword(password),
    phoneVerified: true,
    emailVerified: true,
  });
  revalidatePath("/admin/users");
  const roleLabel = role === "OWNER" ? "مالک" : role === "SUPPORT" ? "ادمین پشتیبانی" : "ادمین";
  return { ok: true, message: `${name} با موفقیت به‌عنوان ${roleLabel} اضافه شد.` };
}

/**
 * ترفیع یک مشتری موجود به ادمین (یا مالک) — بدون نیاز به ساخت حساب جدید یا
 * تعیین دوباره‌ی ایمیل/موبایل/رمز عبور. حساب کاربری و رمز عبور فعلی مشتری
 * دست‌نخورده می‌ماند؛ فقط نقش و دسترسی‌هایش تغییر می‌کند.
 */
export async function promoteCustomerToAdminAction(formData: FormData) {
  await requireOwner();
  const id = str(formData, "id");
  const target = (await db.select().from(users).where(eq(users.id, id)).limit(1))[0];
  if (!target || target.role !== "CUSTOMER") return;

  // نقش «ادمین پشتیبانی» هم مثل فرم ساخت ادمین پشتیبانی می‌شود؛ قبلاً این
  // گزینه در فرم ترفیع نبود و تنها راه، ساخت حساب تازه بود.
  const roleInput = str(formData, "role");
  const role = roleInput === "OWNER" ? "OWNER" : roleInput === "SUPPORT" ? "SUPPORT" : "ADMIN";
  const permissions = role === "ADMIN" ? sanitizePermissions(formData.getAll("permissions")) : [];
  await db.update(users).set({ role, permissions }).where(eq(users.id, id));
  revalidatePath("/admin/users");
}

/**
 * نسخه ۲.۳ — دموت ادمین پشتیبانی/ادمین به مشتری (فقط OWNER؛ روی OWNERهای
 * دیگر بی‌اثر است تا مالک تصادفی خودش/سایر مالکان را دموت نکند).
 */
export async function demoteAdminToCustomerAction(formData: FormData) {
  await requireOwner();
  const id = str(formData, "id");
  const target = (await db.select().from(users).where(eq(users.id, id)).limit(1))[0];
  if (!target || (target.role !== "ADMIN" && target.role !== "SUPPORT")) return;
  await db.update(users).set({ role: "CUSTOMER", permissions: [] }).where(eq(users.id, id));
  // دسترسی بک‌آپ با نقش گره خورده است؛ با بازگشت به مشتری، اتصال تلگرام هم
  // پاک می‌شود تا ارسال دوره‌ای به یک حساب بدون دسترسی ادامه پیدا نکند.
  await db.delete(backupTelegramRecipients).where(eq(backupTelegramRecipients.userId, id));
  revalidatePath("/admin/users");
  revalidatePath("/admin/backup");
}

/** تغییر دسترسی‌های یک ادمین موجود (فقط OWNER). روی OWNERها بی‌اثر است. */
export async function updateStaffPermissionsAction(formData: FormData) {
  const owner = await requireOwner();
  const id = str(formData, "id");
  const target = (await db.select().from(users).where(eq(users.id, id)).limit(1))[0];
  if (!target || target.role !== "ADMIN") return;
  const permissions = sanitizePermissions(formData.getAll("permissions"));
  await db.update(users).set({ permissions }).where(eq(users.id, id));
  auditLogInBackground({ actorId: owner.id, actorName: owner.name, action: "STAFF_PERMISSIONS_CHANGED", entityType: "user", entityId: id, details: { target: target.name, permissions } });
  revalidatePath("/admin/users");
}

/**
 * تغییر نقش یک عضو تیم بین «ادمین» و «ادمین پشتیبانی» — بدون ساختن/حذف
 * دوباره‌ی حساب. فقط مالک، و روی OWNERها بی‌اثر است تا نقش مالک با یک کلیک
 * عوض نشود (همان حفاظت مسیر دموت).
 *
 * `permissions` عمداً حفظ می‌شود: برای SUPPORT هیچ‌جا خوانده نمی‌شود، اما اگر
 * بعداً به ADMIN برگردانده شد، مالک همان فهرست قبلی را می‌بیند و می‌تواند
 * بازبینی کند — هیچ دسترسی پنهانی هم فعال نمی‌شود چون SUPPORT به پنل ادمین
 * راه ندارد. اتصال بک‌آپ تلگرام (که با نقش گره خورده) با رفتن به SUPPORT پاک
 * می‌شود.
 */
export async function updateStaffRoleAction(formData: FormData) {
  const owner = await requireOwner();
  const id = str(formData, "id");
  const role = str(formData, "role") === "SUPPORT" ? "SUPPORT" : "ADMIN";
  const target = (await db.select().from(users).where(eq(users.id, id)).limit(1))[0];
  if (!target || (target.role !== "ADMIN" && target.role !== "SUPPORT")) return;
  if (target.id === owner.id || target.role === role) return;

  await db.update(users).set({ role }).where(eq(users.id, id));
  if (role !== "ADMIN") {
    await db.delete(backupTelegramRecipients).where(eq(backupTelegramRecipients.userId, id));
    revalidatePath("/admin/backup");
  }
  auditLogInBackground({
    actorId: owner.id,
    actorName: owner.name,
    action: "STAFF_ROLE_CHANGED",
    entityType: "user",
    entityId: id,
    details: { target: target.name, from: target.role, to: role },
  });
  revalidatePath("/admin/users");
}

export async function toggleUserActiveAction(formData: FormData) {
  const owner = await requireOwner();
  const id = str(formData, "id");
  const active = str(formData, "active") === "true";
  if (id === owner.id && !active) return; // مالک نمی‌تواند خودش را غیرفعال کند
  // نسخه ۳.۴ — قاعده‌ی واحد «محافظ مالک اصلی»: مالک اصلی (قدیمی‌ترین OWNER)
  // در هیچ شرایطی غیرفعال نمی‌شود، حتی اگر خودِ او (یا OWNER دیگری) دکمه را
  // بفرستد. فعال‌سازیِ دوباره‌ی او همیشه مجاز است.
  const decision = await evaluateOwnerGuard(id, active ? "activate" : "deactivate");
  if (!decision.allowed) {
    if (decision.reason) {
      auditLogInBackground({
        actorId: owner.id,
        actorName: owner.name,
        action: "OWNER_PROTECTED_BLOCKED",
        entityType: "user",
        entityId: id,
        details: { attempt: "deactivate", reason: decision.reason, name: decision.target?.name },
      });
    }
    return;
  }
  const target = decision.target;
  await db.update(users).set({ isActive: active }).where(eq(users.id, id));
  // حساب غیرفعال نباید بک‌آپ دوره‌ای بگیرد؛ فعال‌سازی دوباره نیازمند کد تازه است.
  if (!active) {
    await db.delete(backupTelegramRecipients).where(eq(backupTelegramRecipients.userId, id));
    revalidatePath("/admin/backup");
  }
  // لاگ حسابرسی — فعال/غیرفعال‌کردن کاربر یک اقدام امنیتی است و باید قابل
  // ردیابی باشد (هم‌الگوی USER_DELETED). قبلاً هیچ لاگی ثبت نمی‌شد.
  auditLogInBackground({
    actorId: owner.id,
    actorName: owner.name,
    action: active ? "USER_ACTIVATED" : "USER_DEACTIVATED",
    entityType: "user",
    entityId: id,
    details: { name: target?.name, role: target?.role },
  });
  revalidatePath("/admin/users");
}

/**
 * تایید دستی شماره موبایل یا ایمیل یک کاربر توسط مالک — بدون نیاز به کد
 * پیامک/ایمیل. کاربرد اصلی: مواردی که ارسال پیامک OTP به هر دلیلی (مثلاً رد
 * شدن پترن نزد اپراتور پیامکی) ممکن نیست و مالک با احراز هویت دستی (مثلاً
 * تماس تلفنی یا مدرک) مطمئن شده کاربر واقعی و صاحب آن شماره/ایمیل است.
 * عمداً فقط برای OWNER است، نه ادمین‌های عادی، چون این یک اقدام امنیتی
 * حساس است (دور زدن مسیر تایید استاندارد).
 */
export async function manuallyVerifyUserAction(formData: FormData) {
  await requireOwner();
  const id = str(formData, "id");
  const field = str(formData, "field"); // "phone" | "email"
  if (!id || (field !== "phone" && field !== "email")) return;

  if (field === "phone") {
    await db.update(users).set({ phoneVerified: true }).where(eq(users.id, id));
  } else {
    await db.update(users).set({ emailVerified: true }).where(eq(users.id, id));
  }
  revalidatePath("/admin/users");
}

export async function deleteUserAction(formData: FormData) {
  const owner = await requireOwner();
  const id = str(formData, "id");
  if (id === owner.id) return;

  // نسخه ۳.۴ — چتر محافظ مالک اصلی (قاعده‌ی واحد در src/lib/owner-guard.ts):
  //  ۱) حساب مالک اصلی هرگز حذف نمی‌شود.
  //  ۲) حذف هیچ حساب OWNER دیگری هم مجاز نیست تا مالکیت سایت (حتی اشتباهی)
  //     از بین نرود؛ برای برداشتن نقش، اول باید demote شود.
  // (حذف مشتری/ادمین/پشتیبانی مثل قبل آزاد است.)
  const decision = await evaluateOwnerGuard(id, "delete");
  if (!decision.allowed) {
    if (decision.reason) {
      auditLogInBackground({
        actorId: owner.id,
        actorName: owner.name,
        action: "OWNER_PROTECTED_BLOCKED",
        entityType: "user",
        entityId: id,
        details: {
          attempt: "delete",
          reason: decision.reason,
          name: decision.target?.name,
          role: decision.target?.role,
        },
      });
    }
    return;
  }
  const target = decision.target;
  await db.delete(users).where(eq(users.id, id));
  auditLogInBackground({ actorId: owner.id, actorName: owner.name, action: "USER_DELETED", entityType: "user", entityId: id, details: { name: target?.name, role: target?.role } });
  revalidatePath("/admin/users");
}

/**
 * نسخه ۲.۴ — ارسال مجدد یک لاگ خطا به تلگرام (برای خطاهایی که ارسال اولیه‌شان
 * ناموفق بوده). فقط مالک.
 */
export async function resendErrorToTelegramAction(logId: string): Promise<{ ok: boolean; message: string }> {
  try {
    await requireOwner();
    const { errorLogs } = await import("@/db/schema");
    const { buildErrorTelegramText, sendTelegramErrorReport } = await import("@/lib/error-reporter");
    const rows = await db.select().from(errorLogs).where(eq(errorLogs.id, logId)).limit(1);
    const log = rows[0];
    if (!log) return { ok: false, message: "لاگ پیدا نشد." };
    const text = buildErrorTelegramText(log);
    const ok = await sendTelegramErrorReport(text);
    if (ok) {
      await db.update(errorLogs).set({ notifiedAt: new Date() }).where(eq(errorLogs.id, logId));
      return { ok: true, message: "ارسال شد." };
    }
    return { ok: false, message: "ارسال ناموفق — تنظیمات بات تلگرام را چک کنید." };
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : "خطای ناشناخته" };
  }
}

/* ---------------------------------- Settings ---------------------------------- */

/**
 * اعمال فوری لوگو (فاز ۲.۰.۲): بعد از هر آپلود موفق در تنظیمات، همان مقدار
 * بلافاصله در دیتابیس ذخیره و کل درخت layout رفرش می‌شود — کاربر دیگر لازم
 * نیست «ذخیره تنظیمات» را جدا بزند و لوگو در همان لحظه در Navbar/Footer/
 * فاوآیکون روی همه‌ی صفحات عوض می‌شود.
 * فقط یکی از دو فیلد ارسال می‌شود (هر آپلودر callback خودش را صدا می‌زند)؛
 * فیلد غایب از دست نمی‌رود (set شرطی).
 */
export async function saveLogoInstantAction(formData: FormData) {
  // بارگذاری تنبل: repairUploadUrl فقط وقتی لازم است فایل/دیتابیس را می‌خواند
  const { repairUploadUrl } = await import("@/lib/media-repair");
  await requirePermission("settings");
  const field = str(formData, "field");
  if (field !== "logoUrl" && field !== "logoDarkUrl") return;
  const rawUrl = str(formData, "url").trim();
  // رد کردن مقادیر نامعتبر — فقط مسیر آپلود سرور یا خالی (حذف)
  if (rawUrl && !rawUrl.startsWith("/uploads/")) return;
  // نسخه ۳.۱ — اگر فایل انتخاب‌شده محتوایش با پسوندش نخواند (مثل PNG با
  // پسوند jpg که لوگو را در وایت‌مود به باکس سیاه تبدیل می‌کرد)، همان‌جا
  // با پسوند درست بازنویسی می‌شود تا هرگز URL بدنام ذخیره نشود.
  const url = rawUrl ? await repairUploadUrl(rawUrl) : rawUrl;
  await db
    .update(siteSettings)
    .set(field === "logoUrl" ? { logoUrl: url, updatedAt: new Date() } : { logoDarkUrl: url, updatedAt: new Date() })
    .where(eq(siteSettings.id, SETTINGS_ID));
  invalidateSettingsCache();
  // مثل saveSettingsAction: کلید layout تا favicon/og:image (وابسته به
  // logoUrl در root layout) هم بلافاصله به‌روز شوند.
  revalidatePath("/admin/settings");
  revalidatePath("/", "layout");
}

export async function saveSettingsAction(formData: FormData) {
  // بعد از ادغام صفحه‌ساز صفحه اصلی در تنظیمات (v1.3.3)، ادمینی که فقط
  // دسترسی homepage دارد هم می‌تواند بخش عمومی تنظیمات را ذخیره کند؛
  // فیلدهای حساس‌تر (اینماد/سئو/ایمیل‌ها) در اکشن‌های جداگانه‌ی خودشان محافظت
  // می‌شوند، پس این گشاد‌شدن دسترسی ریسک واقعی ندارد.
  await requirePermission("settings");
  // نسخه ۲.۱۰ — برای نگه‌داشتن مقادیر قبلی رنگ هنگام ورودی نامعتبر
  const existingSettings = await getSettings();
  await db
    .update(siteSettings)
    .set({
      siteName: str(formData, "siteName") || "زنوکس وب",
      // اگر آپلودر لوگو در فرم نبود (مثلاً بخش لوگوی فوری جایگزینش شده)،
      // مقدار موجود را دست‌نخورده نگه دار — نه رشته‌ی خالی که لوگو را پاک می‌کند.
      logoUrl: formData.has("logoUrl") ? str(formData, "logoUrl") : (await getSettings()).logoUrl,
      logoDarkUrl: formData.has("logoDarkUrl") ? str(formData, "logoDarkUrl") : (await getSettings()).logoDarkUrl,
      heroTitle: str(formData, "heroTitle"),
      heroSubtitle: str(formData, "heroSubtitle"),
      // این دور — دکمه‌ی هیرو فرم مستقل خودش را در تب «صفحه اصلی» دارد؛
      // اگر در این فرم نبود، مقدار موجود حفظ می‌شود (نه پاک‌شدن).
      heroCtaText: formData.has("heroCtaText")
        ? str(formData, "heroCtaText")
        : existingSettings?.heroCtaText ?? "مشاوره رایگان",
      // نسخه ۳.۲.۲ — فقط مسیر داخلی/http(s)/mailto/tel؛ بقیه به پیش‌فرض برمی‌گردد.
      heroCtaLink: formData.has("heroCtaLink")
        ? safeNavigationUrl(str(formData, "heroCtaLink")) || "/consultation"
        : existingSettings?.heroCtaLink || "/consultation",
      telegramId: str(formData, "telegramId"),
      whatsappNumber: str(formData, "whatsappNumber"),
      enamadImage: str(formData, "enamadImage"),
      enamadLink: safeNavigationUrl(str(formData, "enamadLink")),
      checkIconUrl: str(formData, "checkIconUrl"),
      crossIconUrl: str(formData, "crossIconUrl"),
      supportEmail: str(formData, "supportEmail"),
      supportPhone: str(formData, "supportPhone"),
      orderNotifyPhone: str(formData, "orderNotifyPhone"),
      address: str(formData, "address"),
      // نسخه ۲.۹.۲ — هر شبکه یک چک‌باکس (social_on_<key>) و یک فیلد لینک
      // (social_url_<key>) دارد. شبکه‌ای ذخیره می‌شود که هم تیک خورده باشد و هم
      // لینک داشته باشد تا لینک خالیِ تیک‌خورده در فوتر جای خالی نسازد.
      socials: SOCIAL_CATALOG.map((c) => {
        const url = safeNavigationUrl(str(formData, `social_url_${c.key}`));
        return {
          key: c.key,
          label: c.label,
          url,
          enabled: formData.has(`social_on_${c.key}`) && url.length > 0,
        };
      }),
      supportEmailTemplate: str(formData, "supportEmailTemplate"),
      contractText: str(formData, "contractText"),
      // این دور — «قیمت پایه فقط دیپلوی» از فرم، اکشن و پیش‌فرض‌ها حذف شد
      // (هیچ‌جا در سایت/سفارش مصرف نمی‌شد). ستون DB برای سازگاری می‌ماند.
      // نسخه ۲.۱۰ — ظاهر سایت: رنگ برند (تم روشن/تاریک) و معرفی فوتر.
      // رنگ فقط اگر hex معتبر باشد ذخیره می‌شود؛ در غیر این صورت همان مقدار
      // قبلی دست‌نخورده می‌ماند (هرگز یک مقدار خراب به CSS نمی‌رسد).
      brandColor: normalizeHexColor(str(formData, "brandColor")) ?? existingSettings?.brandColor ?? "",
      brandColorDark: normalizeHexColor(str(formData, "brandColorDark")) ?? existingSettings?.brandColorDark ?? "",
      // متن فوتر در تب «متن‌های صفحات» مدیریت می‌شود؛ اگر فرم فعلی این فیلد را
      // نداشته باشد، مقدار قبلی حفظ می‌شود (نه رشته‌ی خالی).
      footerNote: formData.has("footerNote") ? str(formData, "footerNote") : existingSettings?.footerNote ?? "",
      // نسخه ۲.۱۰ — نسخه‌ی نمایشی فوتر که مالک دستی می‌نویسد. اگر فرمی این فیلد
      // را نداشته باشد مقدار قبلی حفظ می‌شود (مثل footerNote)؛ و اگر کسی متن
      // بلند/چندخطی وارد کند، به یک خط کوتاه تخت می‌شود چون در فوتر فقط یک قرص
      // کوچک جا دارد و چیدمان را به‌هم نمی‌زند.
      siteVersion: formData.has("siteVersion")
        ? str(formData, "siteVersion").replace(/\s+/g, " ").trim().slice(0, 32)
        : existingSettings?.siteVersion ?? "",
      updatedAt: new Date(),
    })
    .where(eq(siteSettings.id, SETTINGS_ID));
  invalidateSettingsCache();
  revalidatePath("/admin/settings");
  // نکته‌ی مهم: favicon/og:image/JSON-LD (که به logoUrl وابسته‌اند) در
  // generateMetadata سطح root layout (src/app/layout.tsx) تعریف شده‌اند، نه
  // در خود صفحه‌ی «/». revalidatePath("/") به‌صورت پیش‌فرض type="page" است و
  // فقط دیتای همان صفحه را پاک می‌کند، نه layoutهای بالادستی‌اش — به همین
  // دلیل قبلاً با تغییر لوگو، favicon تب مرورگر آپدیت نمی‌شد. با type="layout"
  // کل درخت layout (شامل root layout و favicon) هم رفرش می‌شود.
  revalidatePath("/", "layout");
}

/**
 * این دور — دکمه‌ی اصلی هیرو (`heroCtaText`/`heroCtaLink`).
 *
 * چرا اکشن جدا؟ این دو فیلد در تنظیمات ذخیره می‌شدند ولی صفحه‌ی اصلی متن و
 * لینک ثابت «مشاوره رایگان»/`/consultation` را رندر می‌کرد؛ عملاً ویرایش مالک
 * هیچ اثری نداشت. حالا فرم مستقل در تب «صفحه اصلی» دارد و این اکشن فقط همان
 * دو ستون را می‌نویسد (بقیه‌ی تنظیمات را دست نمی‌زند).
 */
export async function saveHeroCtaAction(formData: FormData) {
  await requirePermission("settings");
  const text = str(formData, "heroCtaText").replace(/\s+/g, " ").trim().slice(0, 80) || "مشاوره رایگان";
  const link = safeNavigationUrl(str(formData, "heroCtaLink")) || "/consultation";
  await db
    .update(siteSettings)
    .set({ heroCtaText: text, heroCtaLink: link, updatedAt: new Date() })
    .where(eq(siteSettings.id, SETTINGS_ID));
  invalidateSettingsCache();
  revalidatePath("/admin/settings");
  revalidatePath("/", "layout");
  return signalSuccess("دکمه‌ی هیرو ذخیره شد.");
}

/** خواندن فهرست چندخطی از فرم (هر خط یک آیتم). */
function contentLines(formData: FormData, key: string, max = 12): string[] {
  return str(formData, key)
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .slice(0, max);
}

/**
 * این دور — ذخیره‌ی متن بدنه‌ی صفحه‌ی «درباره».
 *
 * همه‌ی فیلدها با پارسر مقاوم `lib/page-content.ts` نرمال می‌شوند؛ فیلد خالی
 * به پیش‌فرض همان فیلد برمی‌گردد تا یک ذخیره‌ی ناقص صفحه را خالی نکند.
 */
export async function saveAboutContentAction(formData: FormData) {
  await requirePermission("settings");
  const next = parseAboutContent({
    eyebrow: str(formData, "about_eyebrow"),
    title: str(formData, "about_title"),
    lead: str(formData, "about_lead"),
    whyTitle: str(formData, "about_whyTitle"),
    whyHeading: str(formData, "about_whyHeading"),
    whyParagraphs: contentLines(formData, "about_whyParagraphs", 6),
    methodTitle: str(formData, "about_methodTitle"),
    methodSubtitle: str(formData, "about_methodSubtitle"),
    method: linesToSteps(str(formData, "about_method")),
    principlesTitle: str(formData, "about_principlesTitle"),
    principles: contentLines(formData, "about_principles", 10),
    ctaText: str(formData, "about_ctaText"),
    ctaLink: safeNavigationUrl(str(formData, "about_ctaLink")) || "/consultation",
  });
  await db
    .update(siteSettings)
    .set({ aboutContent: next as unknown as Record<string, unknown>, updatedAt: new Date() })
    .where(eq(siteSettings.id, SETTINGS_ID));
  invalidateSettingsCache();
  revalidatePath("/admin/settings");
  revalidatePath("/about");
  return signalSuccess("محتوای صفحه‌ی درباره ذخیره شد.");
}

/** این دور — ذخیره‌ی متن بدنه‌ی صفحه‌ی «تعرفه/عوامل قیمت». */
export async function savePricingContentAction(formData: FormData) {
  await requirePermission("settings");
  const next = parsePricingContent({
    eyebrow: str(formData, "pricing_eyebrow"),
    title: str(formData, "pricing_title"),
    lead: str(formData, "pricing_lead"),
    whyTitle: str(formData, "pricing_whyTitle"),
    whyHeading: str(formData, "pricing_whyHeading"),
    whyParagraphs: contentLines(formData, "pricing_whyParagraphs", 6),
    factorsTitle: str(formData, "pricing_factorsTitle"),
    factorsSubtitle: str(formData, "pricing_factorsSubtitle"),
    includedTitle: str(formData, "pricing_includedTitle"),
    includedSubtitle: str(formData, "pricing_includedSubtitle"),
    included: contentLines(formData, "pricing_included", 10),
    ctaText: str(formData, "pricing_ctaText"),
    ctaLink: safeNavigationUrl(str(formData, "pricing_ctaLink")) || "/consultation",
  });
  await db
    .update(siteSettings)
    .set({ pricingContent: next as unknown as Record<string, unknown>, updatedAt: new Date() })
    .where(eq(siteSettings.id, SETTINGS_ID));
  invalidateSettingsCache();
  revalidatePath("/admin/settings");
  revalidatePath("/pricing");
  return signalSuccess("محتوای صفحه‌ی تعرفه ذخیره شد.");
}

/**
 * نسخه ۲.۱۰ — ذخیره‌ی «متن‌های صفحات» (تب متن‌های صفحات در پنل تنظیمات).
 *
 * برای هر صفحه‌ی عمومی (خدمات/نمونه‌کارها/وبلاگ/سوالات/اکوسیستم/مشاوره/تماس)
 * پنج فیلد می‌گیرد: لیبل ابرو، تیتر، توضیح و لینک کمکی (برچسب + آدرس).
 *
 * نکته‌ی امنیتی: آدرس لینک فقط با safeCopyHref پذیرفته می‌شود — یعنی مسیر
 * داخلی («/…») یا http/https؛ هر ورودی دیگری (مثلاً javascript:) بی‌صدا
 * نادیده گرفته می‌شود و لینک قبلی حفظ می‌گردد.
 */
export async function saveAppearanceAction(formData: FormData) {
  await requirePermission("settings");
  const current = await getSettings();
  // دکمه‌ی «حذف رنگ سفارشی» → برگشت به رنگ پیش‌فرض طراحی
  const reset = formData.get("brandColorReset") === "on";
  const light = reset ? "" : (normalizeHexColor(str(formData, "brandColor")) ?? current.brandColor ?? "");
  const dark = reset ? "" : (normalizeHexColor(str(formData, "brandColorDark")) ?? current.brandColorDark ?? "");
  await db
    .update(siteSettings)
    .set({ brandColor: light, brandColorDark: dark, updatedAt: new Date() })
    .where(eq(siteSettings.id, SETTINGS_ID));
  invalidateSettingsCache();
  revalidatePath("/admin/settings");
  // متغیرهای رنگ در layout درخت عمومی تزریق می‌شوند — کل درخت تازه شود
  revalidatePath("/", "layout");
}

export async function savePageCopyAction(formData: FormData) {
  await requirePermission("settings");
  const previous = (await getSettings()).pageCopy as PageCopy | null;
  const pageCopy: PageCopy = {};
  for (const { key } of PAGE_COPY_KEYS) {
    const rawHref = str(formData, `copy_${key}_linkHref`);
    pageCopy[key] = {
      eyebrow: str(formData, `copy_${key}_eyebrow`),
      title: str(formData, `copy_${key}_title`),
      description: str(formData, `copy_${key}_description`),
      linkLabel: str(formData, `copy_${key}_linkLabel`),
      linkHref: safeCopyHref(rawHref) ?? previous?.[key]?.linkHref ?? "",
      // نسخه ۳.۶ — بدنه‌ی صفحات حقوقی؛ فقط برای privacy/terms فیلد وجود دارد.
      ...(key === "privacy" || key === "terms"
        ? { body: str(formData, `copy_${key}_body`) }
        : {}),
    };
  }
  await db
    .update(siteSettings)
    .set({
      pageCopy,
      // معرفی کوتاه فوتر هم در همین تب ویرایش می‌شود (خالی = متن پیش‌فرض)
      footerNote: formData.has("footerNote") ? str(formData, "footerNote") : (await getSettings()).footerNote,
      updatedAt: new Date(),
    })
    .where(eq(siteSettings.id, SETTINGS_ID));
  invalidateSettingsCache();
  revalidatePath("/admin/settings");
  // متن‌ها در صفحات عمومی/فوتر رندر می‌شوند — کل درخت layout تازه شود
  revalidatePath("/", "layout");
}

/**
 * نسخه ۳.۳ — ذخیره‌ی صفحه‌ی «زنوکس اکوسیستم» (تب تنظیمات).
 *
 * دو چیز را با هم می‌نویسد:
 *  ۱) بنر هیرو در دو نسخه (دسکتاپ/موبایل) + alt + لینک اختیاری.
 *  ۲) متن‌های همه‌ی سکشن‌های صفحه (یک JSON از فرم؛ پارسر مقاوم در
 *     lib/platform-content.ts همه‌ی فیلدهای خالی/خراب را به پیش‌فرض برمی‌گرداند).
 *
 * حذف تصویر با فلگ `<name>Removed` تشخیص داده می‌شود (همان قرارداد
 * ImageUploader) تا یک فیلد خالیِ تصادفی، بنر موجود را پاک نکند.
 */
export async function savePlatformContentAction(formData: FormData) {
  await requirePermission("settings");
  const current = await getSettings();
  const content = parsePlatformContent(formData.get("platformContent"));

  /** مقدار بنر: حذف عمدی → خالی، فیلد غایب → مقدار قبلی، وگرنه مقدار فرم */
  const banner = (field: "platformBannerDesktop" | "platformBannerMobile") => {
    if (formData.get(`${field}Removed`) === "on") return "";
    if (!formData.has(field)) return current[field] ?? "";
    const next = safeMediaUrl(str(formData, field));
    // data: فقط پیش‌نمایش آپلود است و هرگز نباید در دیتابیس ذخیره شود
    if (!next || next.startsWith("data:")) return current[field] || "";
    return next;
  };

  // نسخه ۳.۲.۲ — همان اعتبارسنجی مشترک؛ `//host` دیگر به‌عنوان مسیر داخلی
  // پذیرفته نمی‌شود و مقدار نامعتبر به مقدار قبلی برمی‌گردد.
  const bannerHrefRaw = str(formData, "platformBannerHref").trim();
  const bannerHrefValid = safeNavigationUrl(bannerHrefRaw);
  const bannerHref = bannerHrefValid || (bannerHrefRaw ? current.platformBannerHref || "" : "");

  await db
    .update(siteSettings)
    .set({
      platformBannerDesktop: banner("platformBannerDesktop"),
      platformBannerMobile: banner("platformBannerMobile"),
      platformBannerAlt: str(formData, "platformBannerAlt"),
      platformBannerHref: bannerHref,
      platformContent: content,
      updatedAt: new Date(),
    })
    .where(eq(siteSettings.id, SETTINGS_ID));

  invalidateSettingsCache();
  revalidatePath("/admin/settings");
  revalidatePath("/platform");
  // صفحه‌ی اکوسیستم در صفحه اصلی/فوتر هم لینک می‌شود؛ کش داده‌ی مشترک
  // تنظیمات با invalidateSettingsCache بالا باطل شد، این هم امنیت بیشتر است.
  revalidatePath("/");
}


/**
 * تنظیمات استودیو (نسخه ۲) — ورود پیامکی، نوار متحرک هیرو و معرفی خدمات.
 * marqueeItems خط‌به‌خط از textarea خوانده می‌شود (هر خط یک آیتم نوار متحرک).
 */
export async function saveStudioSettingsAction(formData: FormData) {
  await requirePermission("settings");
  const marqueeItems = str(formData, "marqueeItems")
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
  await db
    .update(siteSettings)
    .set({
      smsLoginEnabled: formData.get("smsLoginEnabled") === "on" || formData.get("smsLoginEnabled") === "true",
      marqueeItems,
      servicesIntro: str(formData, "servicesIntro"),
      updatedAt: new Date(),
    })
    .where(eq(siteSettings.id, SETTINGS_ID));
  invalidateSettingsCache();
  revalidatePath("/admin/settings");
  revalidatePath("/", "layout");
}

/**
 * تنظیمات پشتیبانی آنلاین (نسخه ۲.۰.۲) — کلید فعال/غیرفعال‌سازی چت و پیام
 * وضعیت ویجت. از پنل پشتیبانی (/support/settings) فراخوانی می‌شود؛ دسترسی
 * SUPPORT/ADMIN/OWNER چون مدیریت پشتیبانی آنلاین کارِ خودِ تیم پشتیبانی است.
 */
export async function saveChatSettingsAction(formData: FormData) {
  await requireSupportAgent();
  await db
    .update(siteSettings)
    .set({
      chatEnabled: formData.get("chatEnabled") === "on" || formData.get("chatEnabled") === "true",
      chatStatusMessage: str(formData, "chatStatusMessage").slice(0, 300),
      updatedAt: new Date(),
    })
    .where(eq(siteSettings.id, SETTINGS_ID));
  invalidateSettingsCache();
  revalidatePath("/support/settings");
  // ویجت در layout سایت عمومی رندر می‌شود — بدون revalidate این، تغییر کلید
  // تا رندر بعدی دیده نمی‌شد.
  revalidatePath("/", "layout");
}

/**
 * ذخیره‌ی الگوی ایمیل تیکت‌های پشتیبانی — از پنل پشتیبانی (/support/settings).
 * دسترسی هم‌الگوی saveChatSettingsAction: SUPPORT/ADMIN/OWNER (این الگو بخشی
 * از جریان کاری پشتیبانی است، نه تنظیمات عمومی سایت).
 */
export async function saveSupportTicketTemplateAction(formData: FormData) {
  await requireSupportAgent();
  await db
    .update(siteSettings)
    .set({
      supportEmailTemplate: str(formData, "supportEmailTemplate"),
      updatedAt: new Date(),
    })
    .where(eq(siteSettings.id, SETTINGS_ID));
  invalidateSettingsCache();
  revalidatePath("/support/settings");
}

export async function saveComparisonTableAction(formData: FormData) {
  await requirePermission("settings");

  const parseCell = (v: string): boolean | string => {
    if (v === "true") return true;
    if (v === "false") return false;
    return v;
  };

  const rowCount = Number(formData.get("rowCount") ?? "0");
  const rows: { feature: string; us: boolean | string; others: boolean | string }[] = [];
  for (let i = 0; i < rowCount; i++) {
    const feature = str(formData, `feature_${i}`);
    if (!feature) continue;
    rows.push({
      feature,
      us: parseCell(str(formData, `us_${i}`) || "false"),
      others: parseCell(str(formData, `others_${i}`) || "false"),
    });
  }

  const table = {
    visible: formData.get("visible") === "on",
    title: str(formData, "title"),
    subtitle: str(formData, "subtitle"),
    ourLabel: str(formData, "ourLabel") || "ZeNOxWeb",
    othersLabel: str(formData, "othersLabel") || "روش‌های سنتی",
    rows,
  };

  await db
    .update(siteSettings)
    .set({ comparisonTable: table, updatedAt: new Date() })
    .where(eq(siteSettings.id, SETTINGS_ID));
  invalidateSettingsCache();
  revalidatePath("/admin/settings");
  revalidatePath("/");
}

/**
 * ذخیره‌ی سوالات متداول (FAQ). هر سوال یک ردیف با id/question/answer است؛
 * ردیف‌هایی که عنوان سوال‌شان خالی باشد نادیده گرفته می‌شوند (یعنی حذف‌شده
 * تلقی می‌شوند). ترتیب همان ترتیب فرم است.
 */
export async function saveFaqAction(formData: FormData) {
  await requirePermission("settings");

  const rowCount = Number(formData.get("rowCount") ?? "0");
  const items: { id: string; question: string; answer: string }[] = [];
  for (let i = 0; i < rowCount; i++) {
    const question = str(formData, `question_${i}`);
    if (!question) continue;
    const id = str(formData, `id_${i}`) || newId();
    items.push({ id, question, answer: str(formData, `answer_${i}`) });
  }

  await db
    .update(siteSettings)
    .set({ faqItems: items, updatedAt: new Date() })
    .where(eq(siteSettings.id, SETTINGS_ID));
  invalidateSettingsCache();
  revalidatePath("/admin/settings");
  revalidatePath("/faq");
}

/**
 * ذخیره‌ی بازتعریف آیکون‌های سایت. فرم شامل یک ورودی مخفی به‌ازای هر کلید در
 * ALL_DEFAULT_ICONS است؛ فقط مقادیری که با پیش‌فرض فرق دارند و خالی نیستند
 * در دیتابیس ذخیره می‌شوند (اگر کاربر فیلدی را دوباره خالی کند یا با پیش‌فرض
 * یکسان کند، override آن حذف می‌شود تا دوباره از پیش‌فرض تبعیت کند).
 */
export async function saveIconsAction(formData: FormData) {
  await requirePermission("settings");

  const overrides: Record<string, string> = {};
  for (const key of Object.keys(ALL_DEFAULT_ICONS)) {
    const value = str(formData, `icon_${key}`).trim();
    if (value && value !== ALL_DEFAULT_ICONS[key]) overrides[key] = value;
  }

  await db
    .update(siteSettings)
    .set({ iconOverrides: overrides, updatedAt: new Date() })
    .where(eq(siteSettings.id, SETTINGS_ID));
  invalidateSettingsCache();
  revalidatePath("/admin/settings");
  revalidatePath("/admin");
  revalidatePath("/");
}

export async function saveHomepageBlocksAction(formData: FormData) {
  const staff = await requirePermission("homepage");
  let blocks: HomeBlock[];
  try {
    blocks = JSON.parse(str(formData, "blocks")) as HomeBlock[];
  } catch {
    throw new ActionError("ساختار داده‌ی صفحه اصلی نامعتبر است — لطفاً صفحه را دوباره باز کنید.");
  }
  if (!Array.isArray(blocks)) {
    throw new ActionError("ساختار داده‌ی صفحه اصلی نامعتبر است — لطفاً صفحه را دوباره باز کنید.");
  }
  await db
    .update(siteSettings)
    .set({ homepageBlocks: blocks, updatedAt: new Date() })
    .where(eq(siteSettings.id, SETTINGS_ID));
  invalidateSettingsCache();
  auditLogInBackground({
    actorId: staff.id,
    actorName: staff.name,
    action: "SETTINGS_HOMEPAGE_SAVED",
    entityType: "settings",
    entityId: SETTINGS_ID,
    details: { blocks: blocks.length },
  });
  // سایت public و کل درخت layout (favicon/لوگو در layout) — هر دو رفرش شوند
  revalidatePath("/", "layout");
  revalidatePath("/admin/settings");
  revalidatePath("/admin/homepage");
  return signalSuccess("صفحه اصلی ذخیره شد و بلافاصله روی سایت اعمال گردید.");
}

export async function savePaymentProviderAction(formData: FormData) {
  await requireOwner();
  const providerKey = str(formData, "providerKey");
  const definitions = listAllProviderDefinitions();
  const def = definitions.find((d) => d.key === providerKey);
  if (!def) return;

  const isEnabled = formData.get("isEnabled") === "on";
  const allowCustomerChoice = formData.get("allowCustomerChoice") === "on";
  const config: Record<string, unknown> = {};
  // پیکربندی اختصاصی هر provider. اولویت با مقدار فرم است؛ اگر فرم خالی بود
  // مقدار env مربوطه (اگر ست شده باشد) استفاده می‌شود تا بتوان بدون دست‌زدن
  // به پنل، پیکربندی را از .env تأمین کرد.
  if (providerKey === "ZARINPAL") {
    config.merchantId = str(formData, "merchantId") || process.env.ZARINPAL_MERCHANT_ID || "";
  } else if (providerKey === "SAMAN_SEP") {
    config.terminalId = str(formData, "terminalId") || process.env.SEP_TERMINAL_ID || "";
  }

  const existing = (
    await db
      .select()
      .from(paymentProviderSettings)
      .where(eq(paymentProviderSettings.id, providerKey))
      .limit(1)
  )[0];

  if (existing) {
    await db
      .update(paymentProviderSettings)
      .set({ isEnabled, allowCustomerChoice, config, updatedAt: new Date() })
      .where(eq(paymentProviderSettings.id, providerKey));
  } else {
    await db.insert(paymentProviderSettings).values({
      id: providerKey,
      label: def.label,
      isEnabled,
      allowCustomerChoice,
      config,
      isDefault: false,
    });
  }
  revalidatePath("/admin/payments");
}

/** انتخاب Provider پیش‌فرض؛ فقط یکی می‌تواند پیش‌فرض باشد */
export async function setDefaultPaymentProviderAction(formData: FormData) {
  await requireOwner();
  const providerKey = str(formData, "providerKey");
  await db.update(paymentProviderSettings).set({ isDefault: false });
  await db
    .update(paymentProviderSettings)
    .set({ isDefault: true, updatedAt: new Date() })
    .where(eq(paymentProviderSettings.id, providerKey));
  revalidatePath("/admin/payments");
}

/* ------------------------------------ Blog ------------------------------------ */

export async function savePostAction(formData: FormData) {
  const staff = await requirePermission("blog");
  const id = str(formData, "id");
  const title = str(formData, "title");
  if (!title) return;
  const published = formData.get("isPublished") === "on";

  /* نسخه ۲.۵.۲ — رفع باگ «پاک‌شدن عکس با هر ویرایش»:
     مقدار coverImage فرم فقط وقتی معتبر است که آپلودر سالم مونت بوده باشد؛
     اگر آپلودر ری‌مونت شود یا فرم ناقص برسد، مقدار خالی تصادفی عکس موجود را
     نمی‌تراشد. سه حالت:
       • فلگ coverImageRemoved = حذف عمدی → خالی ذخیره می‌شود؛
       • فرم مقدار دارد → همان مقدار جدید (آپلود موفق) ذخیره می‌شود؛
       • فرم خالی + ویرایش رکورد موجود → مقدار قبلی دیتابیس حفظ می‌شود. */
  const existing = id ? (await db.select().from(blogPosts).where(eq(blogPosts.id, id)))[0] : undefined;
  const coverRemoved = formData.get("coverImageRemoved") === "on";
  const coverFromForm = str(formData, "coverImage");
  const coverImage = coverRemoved ? "" : coverFromForm || existing?.coverImage || "";

  /* نسخه ۲.۱۰ — محتوای ماژولار (بلوک‌ها):
     فرم جدید یک فیلد `blocks` (JSON) می‌فرستد و ستون `content` صرفاً متن ساده‌ی
     مشتق‌شده است تا جست‌وجو/سئو/ابزار هوشمند و مقاله‌های قدیمی هر دو کار کنند.
     اگر فرم قدیمی (بدون بلوک) ارسال شود، همان متن خام قبلی ذخیره می‌شود. */
  const blocks = parseBlogBlocks(formData.get("blocks"));
  const plainContent = blocks.length > 0 ? blocksToPlainText(blocks) : String(formData.get("content") ?? "");
  // خلاصه‌ی خودکار وقتی ادمین خلاصه ننوشته — قبلاً کارت مقاله بدون خلاصه می‌ماند
  const excerpt =
    str(formData, "excerpt") || (blocks.length > 0 ? autoExcerptFromBlocks(blocks) : "");

  /* نسخه ۳.۷ — نویسنده از حساب کاربری لاگین‌شده، نه فیلد متنی فرم.
     مقاله‌ی جدید به همین کاربر وصل می‌شود. مقاله‌ی موجود نویسنده‌ی قبلی‌اش را
     حفظ می‌کند (هیچ ادعای authorship روی مقاله‌ی دیگران انجام نمی‌شود)؛ اگر
     authorId دارد، snapshot نام از پروفایل فعلی همان نویسنده تازه می‌شود. */
  const postId = id || newId();
  let authorId = existing?.authorId ?? null;
  let authorName = existing?.authorName ?? "";
  if (!existing) {
    authorId = staff.id;
    authorName = displayName(staff);
  } else if (existing.authorId) {
    const authorRows = await db
      .select({ name: users.name, nickname: users.nickname })
      .from(users)
      .where(eq(users.id, existing.authorId))
      .limit(1);
    if (authorRows[0]) authorName = displayName(authorRows[0]);
  }

  // این دور — اسلاگ نهایی یک‌بار محاسبه می‌شود تا بتوانیم تغییرش را برای
  // تاریخچه‌ی ریدایرکت مقایسه کنیم (قبلاً مقدار درون آبجکت گم می‌شد).
  const nextSlug = slugify(str(formData, "slug") || title, `post-${Date.now()}`);
  const values = {
    title,
    slug: nextSlug,
    blocks,
    content: plainContent,
    excerpt,
    coverImage,
    seoTitle: str(formData, "seoTitle"),
    metaDescription: str(formData, "metaDescription"),
    keywords: str(formData, "keywords")
      .split(",")
      .map((k) => k.trim())
      .filter(Boolean),
    authorId,
    authorName: authorName || displayName(staff),
    isPublished: published,
    // تاریخ انتشار اولیه حفظ می‌شود (قبلاً هر ویرایش کوچک، تاریخ انتشار و
    // ترتیب مقاله در سایت/سایتمپ را عوض می‌کرد).
    publishedAt: published ? (existing?.publishedAt ?? new Date()) : null,
    // زمان آخرین ویرایش — lastmod سایتمپ و dateModified در JSON-LD از همین
    // می‌آید تا مقاله‌ی به‌روزشده «تازه» شناخته شود.
    updatedAt: new Date(),
  };
  /* نسخه ۳.۳.۱ — گیت سئوی انتشار: با خطای اسدودکننده یا امتیاز کم، انتشار فقط
     با تیک صریح «انتشار با وجود ایراد» انجام می‌شود و همه‌چیز در لاگ می‌ماند. */
  let seoScore: number | null = null;
  if (values.isPublished) {
    const verdict = await getPublishVerdict({
      kind: "post",
      id,
      input: {
        kind: "post",
        id: id || "draft",
        title: values.title,
        slug: values.slug,
        metaTitle: values.seoTitle,
        metaDescription: values.metaDescription,
        description: values.excerpt,
        coverImage: values.coverImage,
        tags: values.keywords,
        categoryName: "",
        keywords: values.keywords,
        bodyText: values.content,
      },
    });
    seoScore = verdict.score;
    if (verdict.blocked) {
      const override = str(formData, "seoOverride") === "on";
      auditLogInBackground({
        actorId: staff.id,
        actorName: displayName(staff),
        action: override ? "SEO_PUBLISH_OVERRIDDEN" : "SEO_PUBLISH_BLOCKED",
        entityType: "blog_post",
        entityId: id || null,
        details: {
          label: override ? "انتشار با وجود ایراد سئو" : "انتشار به‌خاطر ایراد سئو متوقف شد",
          title,
          score: verdict.score,
          issues: verdict.errors.map((issue) => issue.message).slice(0, 5),
        },
      });
      if (!override) {
        return signalFailure(
          `انتشار متوقف شد — امتیاز سئوی این مقاله ${verdict.score} است. ${verdict.errors[0]?.message ?? "گزارش بررسی را ببینید."} ایرادها را رفع کنید یا تیک «انتشار با وجود ایراد» را بزنید.`,
        );
      }
    }
  }

  if (id) await db.update(blogPosts).set(values).where(eq(blogPosts.id, id));
  else await db.insert(blogPosts).values({ id: postId, ...values });

  // این دور — تغییر اسلاگ مقاله‌ی منتشرشده یک ریدایرکت دائمی می‌سازد تا
  // آدرس قبلی (که ممکن است لینک خارجی/ایندکس گوگل داشته باشد) ۴۰۴ نشود.
  if (existing?.isPublished && values.isPublished && existing.slug !== nextSlug) {
    await recordSlugRedirect({ kind: "blog", oldSlug: existing.slug, newSlug: nextSlug });
  }

  /* نسخه ۳.۳.۱ — نسخه‌ی قابل‌بازگشت + لاگ جزئی تغییرات (فیلد به فیلد). */
  const revisionSnapshot = snapshotOf({ id: postId, ...values });
  await recordRevision({
    entityType: "blog_post",
    entityId: postId,
    action: values.isPublished ? (existing?.isPublished ? "save" : "publish") : "save",
    title: values.title,
    summary: existing ? "" : "نسخه‌ی اولیه‌ی مقاله",
    snapshot: revisionSnapshot,
    actorId: staff.id,
    actorName: displayName(staff),
  });
  const changedFields = diffSnapshots(existing ? snapshotOf(existing) : null, revisionSnapshot).map(
    (change) => ({ field: change.label, before: change.before, after: change.after }),
  );
  // انتشار اول در تراکنش امتیاز (پایین‌تر) با اکشن BLOG_PUBLISHED ثبت می‌شود؛
  // برای جلوگیری از رکورد تکراری همان را این‌جا تکرار نمی‌کنیم.
  const isFirstPublish = values.isPublished && !existing?.isPublished;
  if (!isFirstPublish) {
    auditLogInBackground({
      actorId: staff.id,
      actorName: displayName(staff),
      action: !existing
        ? "BLOG_CREATED"
        : !values.isPublished && existing.isPublished
          ? "BLOG_UNPUBLISHED"
          : "BLOG_UPDATED",
      entityType: "blog_post",
      entityId: postId,
      details: {
        label: !existing
          ? "ساخت مقاله"
          : !values.isPublished && existing.isPublished
            ? "خروج مقاله از انتشار"
            : "ویرایش مقاله",
        title: values.title,
        slug: values.slug,
        score: seoScore,
        changed: changedFields,
      },
    });
  }


  /* امتیاز «انتشار مقاله» فقط برای اولین انتشار واقعی است: ساخت مقاله‌ی
     منتشرشده یا تبدیل پیش‌نویس به منتشر. ویرایش، انتشار دوباره و تغییر
     رفت‌وبرگشتی وضعیت امتیاز تکراری نمی‌دهد. claim با یک UPDATE شرطی روی
     points_awarded_at IS NULL انجام می‌شود و لاگ حسابرسی در همان تراکنش
     درج می‌شود — نه امتیاز بدون لاگ، نه دو بار امتیاز. */
  const shouldAwardPoints = published && !existing?.isPublished;
  if (shouldAwardPoints) {
    await ensureDefaultPointRules();
    const claimed = await db.transaction(async (tx) => {
      const claimedRows = await tx
        .update(blogPosts)
        .set({ pointsAwardedAt: new Date() })
        .where(and(eq(blogPosts.id, postId), isNull(blogPosts.pointsAwardedAt)))
        .returning({ id: blogPosts.id });
      if (claimedRows.length === 0) return false;
      await tx.insert(adminAuditLogs).values({
        id: newId(),
        actorId: staff.id,
        actorName: displayName(staff),
        action: "BLOG_PUBLISHED",
        entityType: "blog_post",
        entityId: postId,
        details: { label: "انتشار مقاله در وبلاگ", title, slug: values.slug },
      });
      return true;
    });
    if (claimed) revalidatePath("/support/leaderboard");
  }

  revalidatePath("/admin/blog");
  revalidatePath("/blog");
  // صفحه‌ی خود مقاله (ISR) هم بلافاصله تازه شود — وگرنه تا یک ساعت نسخه‌ی
  // کش‌شده‌ی قبلی به بازدیدکننده نشان داده می‌شد.
  if (existing?.slug) revalidatePath(`/blog/${existing.slug}`);
  revalidatePath(`/blog/${values.slug}`);
  // نسخه ۳.۲.۳ — اعلام فوری مقاله‌ی منتشرشده به IndexNow (Bing/Yandex).
  // فقط مقاله‌ی منتشرشده فرستاده می‌شود؛ پیش‌نویس نباید URL ۴۰۴ را گزارش کند.
  if (values.isPublished) {
    const urls = [indexNowUrl(`/blog/${values.slug}`), indexNowUrl("/blog")];
    after(() => submitIndexNow(urls));
  }
  redirect("/admin/blog");
}

export async function deletePostAction(formData: FormData) {
  await requirePermission("blog");
  await db.delete(blogPosts).where(eq(blogPosts.id, str(formData, "id")));
  revalidatePath("/admin/blog");
  revalidatePath("/blog");
}

/* ------------------------------- Notifications -------------------------------- */
// (نسخه ۲.۲.۰ — اکشن‌های مدیریت سرورها حذف شدند.)

export async function resendNotificationAction(
  formData: FormData,
): Promise<{ ok: boolean; message?: string; error?: string }> {
  await requireOwner();
  const logId = str(formData, "id");
  const result = await resendNotification(logId);
  revalidatePath("/admin/notifications");
  if (result.success) return { ok: true, message: "پیام با موفقیت دوباره ارسال شد." };
  return { ok: false, error: result.error ?? "ارسال مجدد ناموفق بود." };
}

/** روشن/خاموش‌کردن ارسال پیامک/ایمیل خودکار وقتی گزارش سئوی جدید ثبت می‌شود. */
export async function saveSeoNotificationSettingsAction(formData: FormData) {
  await requireOwner();
  await db
    .update(siteSettings)
    .set({
      seoReportNotificationEnabled: formData.get("seoReportNotificationEnabled") === "on",
      updatedAt: new Date(),
    })
    .where(eq(siteSettings.id, SETTINGS_ID));
  invalidateSettingsCache();
  revalidatePath("/admin/notifications");
}

/**
 * ذخیره‌ی توکن و گیرندگان بات تلگرام داخلی اطلاع‌رسانی سفارش (مالک/ادمین‌ها).
 * شناسه‌های چت هر خط یکی وارد می‌شوند (کاربر آن‌ها را با /start زدن به بات و
 * دیدن chat_id در پنل به‌دست می‌آورد).
 */
export async function saveTelegramNotifyBotAction(formData: FormData) {
  await requireOwner();
  const chatIds = list(formData, "telegramNotifyChatIds");
  await db
    .update(siteSettings)
    .set({
      telegramNotifyBotToken: str(formData, "telegramNotifyBotToken"),
      telegramNotifyChatIds: chatIds,
      updatedAt: new Date(),
    })
    .where(eq(siteSettings.id, SETTINGS_ID));
  invalidateSettingsCache();
  revalidatePath("/admin/notifications");
}

/**
 * ذخیره‌ی تنظیمات بک‌آپ خودکار دیتابیس: روشن/خاموش، ایمیل مقصد و بازه‌ی
 * زمانی (ساعت). بازه بین ۱ تا ۱۶۸ ساعت (یک هفته) محدود می‌شود تا نه سرور
 * را با بک‌آپ هر چند دقیقه زیر فشار بگذارد و نه بازه‌ای بی‌معنا (صفر یا
 * منفی) وارد شود. حساس است (شامل ایمیل شخصی مالک) پس فقط OWNER دسترسی دارد.
 */
export async function saveBackupSettingsAction(formData: FormData) {
  await requireOwner();
  const rawInterval = int(formData, "backupIntervalHours") || 24;
  const backupIntervalHours = Math.min(BACKUP_MAX_INTERVAL_HOURS, Math.max(BACKUP_MIN_INTERVAL_HOURS, rawInterval));
  await db
    .update(siteSettings)
    .set({
      backupEnabled: formData.get("backupEnabled") === "on",
      backupEmail: str(formData, "backupEmail"),
      backupIntervalHours,
      updatedAt: new Date(),
    })
    .where(eq(siteSettings.id, SETTINGS_ID));
  invalidateSettingsCache();
  revalidatePath("/admin/notifications");
  revalidatePath("/admin/backup");
}

/**
 * اجرای فوری و دستی یک بک‌آپ (دکمه‌ی «بک‌آپ‌گیری همین الان» در پنل) —
 * مستقل از زمان‌بندی خودکار و بدون نیاز به رسیدن نوبت. اگر ایمیل مقصد در
 * تنظیمات ذخیره نشده باشد، از همان فرم (فیلد backupEmail) به‌عنوان مقصد
 * موقت استفاده می‌شود تا کاربر مجبور به ذخیره‌ی جداگانه نباشد.
 */
export async function runManualBackupAction(formData: FormData) {
  await requireOwner();
  const emailOverride = str(formData, "backupEmail") || undefined;
  await runBackupNow(emailOverride);
  revalidatePath("/admin/notifications");
  revalidatePath("/admin/backup");
}

/* ------------------------- ربات تلگرام بک‌آپ ------------------------- */

/**
 * ذخیره/اتصال ربات اختصاصی بک‌آپ تلگرام.
 *
 * اعتبارسنجی واقعی با getMe انجام می‌شود؛ توکن نامعتبر هرگز ذخیره نمی‌شود.
 * توکن بات اطلاع‌رسانی رد می‌شود چون یک توکن فقط یک مصرف‌کننده‌ی getUpdates
 * می‌پذیرد (خطای 409). تغییر توکن، همه‌ی اتصال‌های قبلی را باطل می‌کند تا
 * chat_idهای بات قبلی به بات تازه منتقل نشوند.
 */
export async function saveBackupTelegramSettingsAction(formData: FormData) {
  const owner = await requireOwner();
  const token = str(formData, "backupTelegramBotToken");
  const enabled = formData.get("backupTelegramEnabled") === "on";
  const current = (await db.select().from(siteSettings).where(eq(siteSettings.id, SETTINGS_ID)).limit(1))[0];

  if (!token) {
    await db
      .update(siteSettings)
      .set({
        backupTelegramBotToken: "",
        backupTelegramBotUsername: "",
        backupTelegramEnabled: false,
        updatedAt: new Date(),
      })
      .where(eq(siteSettings.id, SETTINGS_ID));
    await db.delete(backupTelegramRecipients);
    invalidateSettingsCache();
    revalidatePath("/admin/backup");
    auditLogInBackground({
      actorId: owner.id,
      actorName: owner.name,
      action: "BACKUP_TELEGRAM_TOKEN_CLEARED",
      entityType: "settings",
      entityId: SETTINGS_ID,
    });
    return signalSuccess("توکن ربات حذف شد و همه‌ی اتصال‌های تلگرام پاک شدند.");
  }

  if (!isTelegramBotTokenShape(token)) {
    return signalFailure("فرمت توکن معتبر نیست؛ توکن کامل BotFather را وارد کنید.");
  }

  const notifyToken = current?.telegramNotifyBotToken?.trim() ?? "";
  if (notifyToken && token === notifyToken) {
    return signalFailure(
      "این توکن متعلق به بات اطلاع‌رسانی سفارش است. برای بک‌آپ یک بات جدا در BotFather بسازید؛ یک توکن نمی‌تواند دو حلقه‌ی دریافت پیام داشته باشد.",
    );
  }

  const info = await connectBackupTelegramBot(token);
  if (!info.ok) {
    return signalFailure(info.error ?? "اتصال به ربات برقرار نشد؛ توکن و دسترسی شبکه را بررسی کنید.");
  }

  const previousToken = current?.backupTelegramBotToken?.trim() ?? "";
  const tokenChanged = Boolean(previousToken) && previousToken !== token;
  await db
    .update(siteSettings)
    .set({
      backupTelegramBotToken: token,
      backupTelegramBotUsername: info.username ?? "",
      backupTelegramEnabled: enabled,
      updatedAt: new Date(),
    })
    .where(eq(siteSettings.id, SETTINGS_ID));
  if (tokenChanged) await db.delete(backupTelegramRecipients);
  invalidateSettingsCache();
  revalidatePath("/admin/backup");
  auditLogInBackground({
    actorId: owner.id,
    actorName: owner.name,
    action: "BACKUP_TELEGRAM_TOKEN_SAVED",
    entityType: "settings",
    entityId: SETTINGS_ID,
    details: {
      username: info.username ?? "",
      enabled,
      tokenChanged,
      webhookRemoved: Boolean(info.webhookRemoved),
    },
  });
  return signalSuccess(
    `${info.webhookRemoved ? "وبهوک قبلی حذف شد. " : ""}ربات @${info.username || "ثبت‌شده"} متصل شد.` +
      (tokenChanged ? " چون توکن تغییر کرد، همه‌ی اعضا باید کد تأیید تازه بگیرند." : ""),
  );
}

export type BackupTelegramCodeResult =
  | { ok: true; code: string; expiresAt: string }
  | { ok: false; error: string };

/**
 * ساخت کد تأیید یک‌بارمصرف برای یک عضو فعال تیم. کد خام فقط در پاسخ همین
 * اکشن برمی‌گردد (برای نمایش یک‌باره در پنل) و در دیتابیس فقط هش می‌ماند.
 * کد در لاگ حسابرسی هم ثبت نمی‌شود.
 */
export async function generateBackupTelegramCodeAction(
  formData: FormData,
): Promise<BackupTelegramCodeResult> {
  const owner = await requireOwner();
  const userId = str(formData, "userId");
  const target = (await db.select().from(users).where(eq(users.id, userId)).limit(1))[0];
  if (!target || target.role === "CUSTOMER" || !target.isActive) {
    return { ok: false, error: "این حساب عضو فعال تیم نیست و نمی‌تواند گیرنده‌ی بک‌آپ باشد." };
  }

  const settings = (
    await db
      .select({ token: siteSettings.backupTelegramBotToken })
      .from(siteSettings)
      .where(eq(siteSettings.id, SETTINGS_ID))
      .limit(1)
  )[0];
  if (!settings?.token?.trim()) {
    return { ok: false, error: "اول توکن ربات تلگرام بک‌آپ را ذخیره کنید." };
  }

  const existing = (
    await db
      .select()
      .from(backupTelegramRecipients)
      .where(eq(backupTelegramRecipients.userId, userId))
      .limit(1)
  )[0];
  if (existing?.verifiedAt && existing.chatId) {
    return { ok: false, error: "این عضو قبلاً به تلگرام متصل است؛ ابتدا اتصال را قطع کنید." };
  }

  const code = generateBackupTelegramCode();
  const codeHash = hashBackupTelegramCode(code);
  const expiresAt = backupTelegramCodeExpiry();
  const values = {
    codeHash,
    codeExpiresAt: expiresAt,
    codeAttempts: 0,
    updatedAt: new Date(),
  };
  if (existing) {
    await db.update(backupTelegramRecipients).set(values).where(eq(backupTelegramRecipients.id, existing.id));
  } else {
    await db.insert(backupTelegramRecipients).values({ id: newId(), userId, ...values });
  }

  auditLogInBackground({
    actorId: owner.id,
    actorName: owner.name,
    action: "BACKUP_TELEGRAM_CODE_ISSUED",
    entityType: "user",
    entityId: userId,
    details: { targetName: target.name, expiresAt: expiresAt.toISOString() },
  });
  revalidatePath("/admin/backup");
  return { ok: true, code, expiresAt: expiresAt.toISOString() };
}

/** قطع اتصال تلگرام یک عضو؛ برای دریافت مجدد باید کد تازه بگیرد. */
export async function revokeBackupTelegramRecipientAction(formData: FormData) {
  const owner = await requireOwner();
  const userId = str(formData, "userId");
  if (!userId) return signalFailure("عضو مشخص نشده است.");

  const existing = (
    await db
      .select({ id: backupTelegramRecipients.id })
      .from(backupTelegramRecipients)
      .where(eq(backupTelegramRecipients.userId, userId))
      .limit(1)
  )[0];
  if (!existing) return signalSuccess("این عضو اتصالی برای قطع‌کردن نداشت.");

  await db.delete(backupTelegramRecipients).where(eq(backupTelegramRecipients.userId, userId));
  auditLogInBackground({
    actorId: owner.id,
    actorName: owner.name,
    action: "BACKUP_TELEGRAM_RECIPIENT_REVOKED",
    entityType: "user",
    entityId: userId,
  });
  revalidatePath("/admin/backup");
  return signalSuccess("اتصال تلگرام این عضو قطع شد؛ برای دریافت مجدد باید کد تازه بگیرد.");
}

/** ارسال فوری بک‌آپ به گیرنده‌های تلگرام — مستقل از ایمیل و کلید دوره‌ای. */
export async function runManualTelegramBackupAction() {
  await requireOwner();
  const result = await runTelegramBackupNow();
  revalidatePath("/admin/backup");
  if (result.success) {
    return signalSuccess(
      result.notice ??
        `بک‌آپ به تلگرام ارسال شد (${result.telegramSent.toLocaleString("fa-IR")} گیرنده).`,
    );
  }
  return signalFailure(result.error ?? "ارسال بک‌آپ به تلگرام ناموفق بود.");
}

/* ----------------------- Embed HTML (اینماد / لوگو) ----------------------- */

/**
 * ذخیره‌ی کد HTML سفارشی برای لوگو و اینماد — فقط OWNER.
 *
 * این فیلدها عمداً raw ذخیره می‌شوند (تگ <script> اینماد باید واقعا اجرا شود)
 * اما چون در Footer/Navbar با dangerouslySetInnerHTML رندر می‌شوند، تنها
 * کسی که حق ذخیره دارد مالک سایت است — ادمین با permission «settings» هم
 * به این اکشن دسترسی ندارد تا خودسرانه اسکریپت تزریق نکند.
 */
export async function saveEmbedHtmlAction(formData: FormData) {
  const owner = await requireOwner();
  await db
    .update(siteSettings)
    .set({
      logoHtml: str(formData, "logoHtml"),
      enamadHtml: str(formData, "enamadHtml"),
      updatedAt: new Date(),
    })
    .where(eq(siteSettings.id, SETTINGS_ID));
  invalidateSettingsCache();
  auditLogInBackground({
    actorId: owner.id,
    actorName: owner.name,
    action: "SETTINGS_EMBED_HTML_SAVED",
    entityType: "settings",
    entityId: SETTINGS_ID,
    details: {
      logoHtmlLength: str(formData, "logoHtml").length,
      enamadHtmlLength: str(formData, "enamadHtml").length,
    },
  });
  revalidatePath("/", "layout");
  revalidatePath("/admin/settings");
}


/**
 * نسخه ۳.۳.۱ — ذخیره‌ی محتوای پنج خدمت.
 *
 * دو حالت دارد:
 *  • full: همه‌ی فیلدهای محتوا + تصویر + متای سئو (تب تنظیمات → خدمات).
 *  • seo: فقط عنوان/توضیح متا (تب سئو → سئوی خدمات).
 *
 * ادغام امن: فقط فیلدهایی که واقعاً در فرم آمده‌اند بازنویسی می‌شوند؛ فرم سئو
 * هرگز متن/تصویر خدمات را پاک نمی‌کند و فرم کامل هم فیلدهای غایب را حفظ
 * می‌کند. idها از فهرست ثابت می‌آیند، نه از ورودی کاربر.
 */
export async function saveServicesAction(formData: FormData) {
  const mode = str(formData, "mode") === "seo" ? "seo" : "full";
  // تب «سئوی خدمات» برای ادمین دارای دسترسی seo هم باز است؛ فرم کامل محتوا
  // فقط با دسترسی settings مجاز است. اگر هیچ‌کدام نبود، requirePermission
  // همان خطای استاندارد دسترسی را می‌دهد.
  const me = await getCurrentUser();
  const canSettings = Boolean(me && hasAdminPermission(me, "settings"));
  const canSeo = Boolean(me && hasAdminPermission(me, "seo"));
  if (mode === "seo" ? !(canSettings || canSeo) : !canSettings) {
    await requirePermission("settings");
  }
  const current = parseServicesContent((await getSettings()).servicesContent);

  const next = current.map((service) => {
    const prefix = `service_${service.id}_`;
    const has = (key: string) => formData.has(prefix + key);
    const value = (key: string, fallback: string, max: number) =>
      has(key) ? str(formData, prefix + key).slice(0, max) : fallback;

    if (mode === "seo") {
      return {
        ...service,
        seoTitle: value("seoTitle", service.seoTitle, 70),
        seoDescription: value("seoDescription", service.seoDescription, 180),
      };
    }

    let image = service.image;
    let imageSrcSet = service.imageSrcSet;
    let imageWidth = service.imageWidth;
    let imageHeight = service.imageHeight;

    if (formData.get(prefix + "imageRemoved") === "on") {
      image = "";
      imageSrcSet = "";
      imageWidth = 0;
      imageHeight = 0;
    } else if (has("image")) {
      const raw = safeMediaUrl(str(formData, prefix + "image"));
      if (!raw) {
        image = "";
        imageSrcSet = "";
        imageWidth = 0;
        imageHeight = 0;
      } else if (raw !== service.image) {
        image = raw;
        imageSrcSet = "";
        imageWidth = 0;
        imageHeight = 0;
        const metaRaw = str(formData, prefix + "meta");
        if (metaRaw) {
          try {
            const meta = JSON.parse(metaRaw) as { srcSet?: unknown; width?: unknown; height?: unknown };
            if (typeof meta.srcSet === "string") imageSrcSet = meta.srcSet.slice(0, 2000);
            if (typeof meta.width === "number" && meta.width > 0) imageWidth = Math.round(meta.width);
            if (typeof meta.height === "number" && meta.height > 0) imageHeight = Math.round(meta.height);
          } catch {
            // متادیتای خراب فقط یعنی «بدون srcSet» — تصویر معتبر می‌ماند
          }
        }
      }
    }

    const highlights = has("highlights")
      ? str(formData, prefix + "highlights")
          .split(String.fromCharCode(10))
          .map((line) => line.trim())
          .filter(Boolean)
          .slice(0, 8)
      : service.highlights;

    return {
      ...service,
      title: value("title", service.title, 120),
      summary: value("summary", service.summary, 500),
      icon: value("icon", service.icon, 64),
      details: value("details", service.details, 4000),
      highlights,
      image,
      imageAlt: value("imageAlt", service.imageAlt, 180),
      imageSrcSet,
      imageWidth,
      imageHeight,
      seoTitle: value("seoTitle", service.seoTitle, 70),
      seoDescription: value("seoDescription", service.seoDescription, 180),
    };
  });

  await db
    .update(siteSettings)
    .set({ servicesContent: next, updatedAt: new Date() })
    .where(eq(siteSettings.id, SETTINGS_ID));
  invalidateSettingsCache();
  revalidatePath("/services");
  revalidatePath("/admin/settings");
  revalidatePath("/admin/seo");
}

/**
 * نسخه ۳.۳.۱ — ذخیره‌ی لوگوی همکاران برای نوار متحرک صفحه‌ی خدمات.
 * فیلد «partnerLogos» خط‌به‌خط از MultiImageUploader می‌آید و کپشن‌ها
 * (برای alt) در partnerLogosCaptions به‌صورت JSON. لیست خالی + فلگ
 * galleryCleared یعنی حذف عمدی همه؛ اگر آپلودر اصلاً در فرم نباشد، مقدار
 * قبلی دست‌نخورده می‌ماند.
 */
export async function savePartnerLogosAction(formData: FormData) {
  await requirePermission("settings");
  const current = await getSettings();
  const uploaderMounted = formData.has("partnerLogos");
  const cleared = formData.get("galleryCleared") === "on";

  let logos = parsePartnerLogos(current.partnerLogos);
  if (cleared) {
    logos = [];
  } else if (uploaderMounted) {
    const captions = new Map<string, string>();
    try {
      const parsed = JSON.parse(str(formData, "partnerLogosCaptions")) as unknown;
      if (Array.isArray(parsed)) {
        for (const item of parsed) {
          if (!item || typeof item !== "object") continue;
          const row = item as { url?: unknown; caption?: unknown };
          if (typeof row.url === "string" && typeof row.caption === "string") {
            captions.set(row.url, row.caption);
          }
        }
      }
    } catch {
      // کپشن خراب مهم نیست؛ alt خالی می‌ماند
    }
    const rows = list(formData, "partnerLogos")
      .map((url) => safeMediaUrl(url))
      .filter(Boolean)
      .slice(0, 24)
      .map((url) => ({ url, alt: (captions.get(url) ?? "").trim().slice(0, 120) }));
    logos = parsePartnerLogos(rows);
  }

  await db
    .update(siteSettings)
    .set({ partnerLogos: logos, updatedAt: new Date() })
    .where(eq(siteSettings.id, SETTINGS_ID));
  invalidateSettingsCache();
  revalidatePath("/services");
  revalidatePath("/admin/settings");
}

/**
 * نسخه ۴.۰.۰ — ذخیره‌ی متن یک صفحه‌ی تخصصی خدمت (تب «صفحات خدمات»).
 *
 * فقط فیلدهای متنی/فهرستی همین فرم merge می‌شوند؛ ساختار (id، مسیر، نوع
 * خدمت، نمونه‌کارهای مرتبط) ثابت می‌ماند تا ذخیره‌ی یک صفحه بقیه را نشکند.
 * فهرست‌ها خط‌به‌خط و پرسش‌ها با قالب «سوال | پاسخ» ذخیره می‌شوند.
 */
export async function saveServicePageAction(formData: FormData): Promise<void> {
  await requirePermission("settings");
  const current = parseServicePages((await getSettings()).servicePages);
  const id = str(formData, "servicePageId");
  const target = current.find((page) => page.id === id);
  if (!target) throw new Error("صفحه‌ی خدمت نامعتبر است.");

  const text = (key: string, fallback: string, max: number) => {
    const raw = str(formData, key).trim();
    return raw ? raw.slice(0, max) : fallback;
  };
  const list = (key: string, fallback: string[], max: number) => {
    if (!formData.has(key)) return fallback;
    const items = str(formData, key)
      .split(String.fromCharCode(10))
      .map((line) => line.trim())
      .filter(Boolean)
      .slice(0, max);
    return items.length ? items : fallback;
  };
  const faq = (): { q: string; a: string }[] => {
    if (!formData.has("faq")) return target.faq;
    const items = str(formData, "faq")
      .split(String.fromCharCode(10))
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line) => {
        const divider = line.indexOf("|");
        if (divider < 0) return null;
        const q = line.slice(0, divider).trim();
        const a = line.slice(divider + 1).trim();
        return q && a ? { q: q.slice(0, 240), a: a.slice(0, 2000) } : null;
      })
      .filter((item): item is { q: string; a: string } => Boolean(item))
      .slice(0, 10);
    return items.length ? items : target.faq;
  };

  const audienceText = (): string => {
    if (!formData.has("audienceText")) return target.audience.text;
    const value = str(formData, "audienceText").trim().slice(0, 600);
    return value || target.audience.text;
  };
  const steps = (): { title: string; text: string }[] => {
    if (!formData.has("steps")) return target.steps;
    const items = str(formData, "steps")
      .split(String.fromCharCode(10))
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line) => {
        const divider = line.indexOf("|");
        if (divider < 0) return null;
        const title = line.slice(0, divider).trim();
        const stepText = line.slice(divider + 1).trim();
        return title ? { title: title.slice(0, 120), text: stepText.slice(0, 800) } : null;
      })
      .filter((item): item is { title: string; text: string } => Boolean(item))
      .slice(0, 8);
    return items.length ? items : target.steps;
  };
  const related = (): ServicePage["related"] => {
    if (!formData.has("relatedPresent")) return target.related;
    const ids = formData
      .getAll("related")
      .map((value) => String(value))
      .filter((value) => value !== target.id && current.some((page) => page.id === value))
      .slice(0, 4);
    return ids.length ? (ids as ServicePage["related"]) : target.related;
  };
  const money = (key: string, fallback: number | null): number | null => {
    if (!formData.has(key)) return fallback;
    const digits = str(formData, key).replace(/[^\d]/g, "");
    if (!digits) return null;
    const value = Number(digits);
    return Number.isSafeInteger(value) && value > 0 && value <= 1_000_000_000_000
      ? value
      : fallback;
  };
  let priceFrom = money("priceFrom", target.priceFrom ?? null);
  let priceTo = money("priceTo", target.priceTo ?? null);
  if (priceFrom && priceTo && priceFrom > priceTo) {
    const swap = priceFrom;
    priceFrom = priceTo;
    priceTo = swap;
  }
  const priceNote = formData.has("priceNote")
    ? str(formData, "priceNote").trim().slice(0, 160)
    : (target.priceNote ?? "");

  /* آیکون و تصویر خدمت — همان الگوی سه‌حالتی آپلودرهای دیگر:
     حذف صریح (imageRemoved) → خالی؛ تصویر تازه → جایگزینی همراه با متادیتای
     srcSet/ابعاد؛ فیلد خالی بدون فلگ حذف → تصویر قبلی دست‌نخورده می‌ماند. */
  const iconRaw = str(formData, "icon").trim().slice(0, 64);
  const imageRemoved = formData.get("imageRemoved") === "on";
  const imageFromForm = safeMediaUrl(str(formData, "image"));
  let nextImage = {
    image: target.image,
    imageAlt: formData.has("imageAlt")
      ? str(formData, "imageAlt").trim().slice(0, 160)
      : target.imageAlt,
    imageSrcSet: target.imageSrcSet,
    imageWidth: target.imageWidth,
    imageHeight: target.imageHeight,
  };
  if (imageRemoved) {
    nextImage = { image: "", imageAlt: nextImage.imageAlt, imageSrcSet: "", imageWidth: 0, imageHeight: 0 };
  } else if (imageFromForm && imageFromForm !== target.image) {
    nextImage = { ...nextImage, image: imageFromForm, imageSrcSet: "", imageWidth: 0, imageHeight: 0 };
    const metaRaw = str(formData, "imageMeta");
    if (metaRaw) {
      try {
        const meta = JSON.parse(metaRaw) as { srcSet?: unknown; width?: unknown; height?: unknown };
        if (typeof meta.srcSet === "string") nextImage.imageSrcSet = meta.srcSet.slice(0, 2000);
        if (typeof meta.width === "number" && meta.width > 0) nextImage.imageWidth = Math.round(meta.width);
        if (typeof meta.height === "number" && meta.height > 0) nextImage.imageHeight = Math.round(meta.height);
      } catch {
        // متادیتای خراب فقط یعنی «بدون srcSet» — تصویر معتبر می‌ماند
      }
    }
  }

  const next = current.map((page) =>
    page.id !== target.id
      ? page
      : {
          ...page,
          // آیکون فقط نام معتبر Material Symbols می‌پذیرد؛ مقدار خالی/نامعتبر
          // یعنی «همان پیش‌فرض این خدمت».
          icon: isIconName(iconRaw) ? iconRaw : page.icon,
          ...nextImage,
          title: text("title", page.title, 120),
          subtitle: text("subtitle", page.subtitle, 300),
          summary: text("summary", page.summary, 400),
          intro: text("intro", page.intro, 6000),
          ctaLabel: text("ctaLabel", page.ctaLabel, 80),
          audience: {
            text: audienceText(),
            points: list("audiencePoints", page.audience.points, 8),
          },
          problems: list("problems", page.problems, 10),
          included: list("included", page.included, 14),
          excluded: list("excluded", page.excluded, 10),
          deliverables: list("deliverables", page.deliverables, 12),
          tech: list("tech", page.tech, 10),
          steps: steps(),
          related: related(),
          pricingFactors: list("pricingFactors", page.pricingFactors, 10),
          priceFrom,
          priceTo,
          priceNote,
          faq: faq(),
          seoTitle: text("seoTitle", page.seoTitle, 70),
          seoDescription: text("seoDescription", page.seoDescription, 180),
        },
  );

  await db
    .update(siteSettings)
    .set({ servicePages: next, updatedAt: new Date() })
    .where(eq(siteSettings.id, SETTINGS_ID));
  invalidateSettingsCache();
  revalidatePath("/services");
  revalidatePath(target.path);
  revalidatePath("/pricing");
  revalidatePath("/about");
  revalidatePath("/admin/settings");
  revalidatePath("/admin/seo");
}
