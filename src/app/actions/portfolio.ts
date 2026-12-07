"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { db } from "@/db";
import { portfolioItems } from "@/db/schema";
import { newId, requirePermission } from "@/lib/auth";
import { auditLogInBackground } from "@/lib/audit";
import { indexNowUrl, submitIndexNow } from "@/lib/indexnow";
import { safeNavigationUrl } from "@/lib/urls";
import { signalFailure } from "@/lib/action-signals";
import { diffSnapshots, recordRevision, snapshotOf } from "@/lib/content-revisions";
import { getPublishVerdict } from "@/app/actions/content";
import { getSettings } from "@/lib/settings";
import { recordSlugRedirect } from "@/lib/slug-redirects";
import {
  categoryNameById,
  parsePortfolioCategories,
  parsePortfolioTagRules,
  resolvePortfolioTags,
} from "@/lib/portfolio-taxonomy";
import { parsePortfolioBlocks, portfolioBlocksText } from "@/lib/portfolio-blocks";
function str(fd: FormData, key: string) {
  return String(fd.get(key) ?? "").trim();
}
function list(fd: FormData, key: string) {
  return fd
    .getAll(key)
    .map(String)
    .map((s) => s.trim())
    .filter(Boolean);
}
function slugify(input: string, fallback: string) {
  const s = input
    .trim()
    .toLowerCase()
    .replace(/\s+/g, "-")
    .replace(/[^\w\-\u0600-\u06FF]/g, "");
  return s || fallback;
}

const VALID_KINDS = ["WEBSITE", "TELEGRAM_BOT", "LOGO", "BANNER", "GROWTH", "AUTOMATION"];

/**
 * پارس تاریخ از ورودی `<input type="date">` (YYYY-MM-DD) — خالی = null.
 * ورودی نامعتبر هم null برمی‌گرداند (هرگز کل ذخیره‌ی فرم را نمی‌شکند).
 */
function parseDate(fd: FormData, key: string): Date | null {
  const raw = str(fd, key);
  if (!raw) return null;
  const d = new Date(raw);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** پارس آرایه‌ی گالری با کپشن — فاز ۲.۰.۱ (سئوی تصاویر نمونه‌کار) */
function parseGallery(fd: FormData): { url: string; caption: string }[] {
  const raw = fd.get("galleryJson");
  if (!raw) return [];
  try {
    const parsed = JSON.parse(String(raw)) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((g): g is { url: string; caption?: string } =>
        typeof g === "object" && g !== null && typeof (g as { url?: unknown }).url === "string" && (g as { url: string }).url.trim() !== "")
      .map((g) => ({ url: g.url.trim(), caption: typeof g.caption === "string" ? g.caption.trim() : "" }));
  } catch {
    return [];
  }
}

export async function savePortfolioAction(formData: FormData) {
  const id = str(formData, "id");
  const title = str(formData, "title");
  if (!title) return;

  const kindInput = str(formData, "kind");
  const kind = (VALID_KINDS as string[]).includes(kindInput) ? kindInput : "WEBSITE";

  /* نسخه ۲.۵.۲ (+ساده‌سازی ۲.۶) — رفع باگ «پاک‌شدن عکس‌ها با هر ویرایش»:
     کاور سه‌حالتی است:
       • فلگ coverImageRemoved = حذف عمدی → خالی؛
       • فرم مقدار دارد → مقدار جدید؛
       • فرم خالی + ویرایش → مقدار قبلی دیتابیس حفظ می‌شود.
     منطق گالری در بلوک پایین توضیح داده شده (نسخه ۲.۶). */
  const existing = id ? (await db.select().from(portfolioItems).where(eq(portfolioItems.id, id)))[0] : undefined;

  const coverRemoved = formData.get("coverImageRemoved") === "on";
  const coverFromForm = str(formData, "coverImage");
  const coverImage = coverRemoved ? "" : coverFromForm || existing?.coverImage || "";

  // نسخه ۲.۶ — ساده‌سازی منطق گالری (رفع باگ «عکس‌های حذف‌شده برمی‌گشتند»):
  //   • آپلودر MultiImageUploader وقتی لیستش خالی است همیشه galleryCleared
  //     می‌فرستد (حذف تک‌تک همه‌ی عکس‌ها هم پوشش داده می‌شود) → گالری خالی.
  //   • اگر فیلد galleryJson اصلاً در فرم نباشد (آپلودر مونت نشده) و لیست
  //     images هم خالی باشد، گالری قبلی دیتابیس حفظ می‌شود — نه نابودی.
  //   • مقدار غیرخالی فرم همیشه مرجع است (لیست به‌روز داخل خود آپلودر ساخته شده).
  const galleryCleared = formData.get("galleryCleared") === "on";
  const imagesFromForm = list(formData, "images");
  const galleryFromForm = parseGallery(formData);
  const uploaderMounted = formData.has("galleryJson") || formData.has("images");
  const images = galleryCleared
    ? []
    : imagesFromForm.length > 0
      ? imagesFromForm
      : galleryFromForm.length > 0
        ? galleryFromForm.map((g) => g.url)
        : uploaderMounted
          ? []
          : (existing?.images ?? []);
  const gallery = galleryCleared
    ? []
    : galleryFromForm.length > 0 || imagesFromForm.length > 0
      ? galleryFromForm.length > 0
        ? galleryFromForm
        : imagesFromForm.map((url) => ({ url, caption: "" }))
      : uploaderMounted
        ? []
        : (existing?.gallery ?? []);

  /* توضیحات ماژولار: ادیتور پنل همیشه blocksJson را می‌فرستد. اگر همه‌ی
     بلوک‌ها حذف شده باشند، `description` هم عمداً خالی می‌شود (حذف صریح)؛ ولی
     اگر فیلد اصلاً در فرم نباشد (فرم قدیمی/مسیر دیگر)، مقدار قبلی دست‌نخورده
     می‌ماند. متن ساده از بلوک‌ها مشتق می‌شود تا متای سئو، پیش‌بررسی انتشار و
     متاساز هوشمند بدون تغییر کار کنند. */
  const blocksMounted = formData.has("blocksJson");
  const blocks = blocksMounted
    ? parsePortfolioBlocks(formData.get("blocksJson"))
    : (existing?.blocks ?? []);
  const description = blocks.length
    ? portfolioBlocksText(blocks)
    : blocksMounted
      ? ""
      : (existing?.description ?? "");

  // این دور — اسلاگ نهایی جدا نگه داشته می‌شود تا تغییرش ریدایرکت شود.
  const nextSlug = slugify(str(formData, "slug") || title, `pf-${Date.now()}`);
  const values = {
    title,
    slug: nextSlug,
    kind,
    // دسته‌بندی پایدار (id از پنل سئو). خالی = بدون دسته؛ حذف دسته هیچ آیتمی
    // را پاک نمی‌کند، فقط همین مقدار بی‌اثر می‌شود.
    categoryId: str(formData, "categoryId").slice(0, 80),
    // آخرین ویرایش — مبنای lastmod سایتمپ و dateModified در JSON-LD.
    updatedAt: new Date(),
    summary: str(formData, "summary"),
    description,
    blocks,
    coverImage,
    images,
    gallery,
    clientName: str(formData, "clientName"),
    // نسخه ۳.۲.۲ — لینک‌های نمایشی نمونه‌کار فقط http(s)/مسیر داخلی.
    liveUrl: safeNavigationUrl(str(formData, "liveUrl")),
    // نسخه ۲.۳ — دامنه + تاریخ شروع خدمات + پایان پشتیبانی
    domain: str(formData, "domain").replace(/^https?:\/\//, "").replace(/\/$/, ""),
    serviceStartDate: parseDate(formData, "serviceStartDate"),
    supportEndDate: parseDate(formData, "supportEndDate"),
    tags: list(formData, "tags"),
    inspirationNote: str(formData, "inspirationNote"),
    blogLink: safeNavigationUrl(str(formData, "blogLink")),
    isPublished: formData.get("isPublished") === "on",
    isFeatured: formData.get("isFeatured") === "on",
    sortOrder: Number(str(formData, "sortOrder")) || 0,
    // نسخه ۲.۶ — فلگ «زنوکس پلتفرم»: true = فقط در /platform نمایش داده شود
    platform: formData.get("platform") === "on",
    // نسخه ۲.۷ — فلگ «زنوکس اکوسیستم»: true = فقط در سکشن اکوسیستم صفحه اصلی
    // (دو فلگ با هم انحصاری‌اند — اگر هر دو تیک بخورد، platform اولویت دارد
    // تا آیتم هرگز در دو بخش نمایش داده نشود؛ همان قاعده‌ی نسخه ۲.۶).
    ecosystem: formData.get("platform") !== "on" && formData.get("ecosystem") === "on",
  };

  const staff = await requirePermission("templates");

  /* نسخه ۳.۳.۱ — گیت سئوی انتشار نمونه‌کار (همان قاعده‌ی مقاله). */
  let seoScore: number | null = null;
  if (values.isPublished) {
    const settings = await getSettings().catch(() => null);
    const categories = parsePortfolioCategories(settings?.portfolioCategories).filter(
      (category) => category.enabled,
    );
    const categoryName = categoryNameById(categories, values.categoryId);
    const resolvedTags = resolvePortfolioTags(
      values.tags,
      categoryName,
      parsePortfolioTagRules(settings?.portfolioTagRules),
    );
    const verdict = await getPublishVerdict({
      kind: "portfolio",
      id,
      input: {
        kind: "portfolio",
        id: id || "draft",
        title: values.title,
        slug: values.slug,
        metaTitle: "",
        metaDescription: "",
        description: values.summary || values.description,
        coverImage: values.coverImage,
        tags: resolvedTags,
        categoryName,
        bodyText: `${values.description} ${values.summary}`,
      },
    });
    seoScore = verdict.score;
    if (verdict.blocked) {
      const override = str(formData, "seoOverride") === "on";
      auditLogInBackground({
        actorId: staff.id,
        actorName: staff.name,
        action: override ? "SEO_PUBLISH_OVERRIDDEN" : "SEO_PUBLISH_BLOCKED",
        entityType: "portfolio",
        entityId: id || null,
        details: {
          label: override ? "انتشار نمونه‌کار با وجود ایراد سئو" : "انتشار نمونه‌کار به‌خاطر سئو متوقف شد",
          title,
          score: verdict.score,
          issues: verdict.errors.map((issue) => issue.message).slice(0, 5),
        },
      });
      if (!override) {
        return signalFailure(
          `انتشار متوقف شد — امتیاز سئوی این نمونه‌کار ${verdict.score} است. ${verdict.errors[0]?.message ?? "گزارش بررسی را ببینید."} ایرادها را رفع کنید یا تیک «انتشار با وجود ایراد» را بزنید.`,
        );
      }
    }
  }

  const newPortfolioId = id || newId();
  if (id) await db.update(portfolioItems).set(values).where(eq(portfolioItems.id, id));
  else await db.insert(portfolioItems).values({ id: newPortfolioId, ...values });

  // این دور — تغییر اسلاگ نمونه‌کار منتشرشده → ریدایرکت دائمی خودکار.
  if (existing?.isPublished && values.isPublished && existing.slug !== nextSlug) {
    await recordSlugRedirect({ kind: "ideas", oldSlug: existing.slug, newSlug: nextSlug });
  }

  /* نسخه ۳.۳.۱ — نسخه‌ی قابل‌بازگشت + لاگ جزئی تغییرات. */
  const revisionSnapshot = snapshotOf({ id: newPortfolioId, ...values });
  await recordRevision({
    entityType: "portfolio",
    entityId: newPortfolioId,
    action: values.isPublished ? (existing?.isPublished ? "save" : "publish") : "save",
    title: values.title,
    summary: existing ? "" : "نسخه‌ی اولیه‌ی نمونه‌کار",
    snapshot: revisionSnapshot,
    actorId: staff.id,
    actorName: staff.name,
  });
  auditLogInBackground({
    actorId: staff.id,
    actorName: staff.name,
    action: !existing
      ? "PORTFOLIO_CREATED"
      : values.isPublished && !existing.isPublished
        ? "PORTFOLIO_PUBLISHED"
        : !values.isPublished && existing.isPublished
          ? "PORTFOLIO_UNPUBLISHED"
          : "PORTFOLIO_UPDATED",
    entityType: "portfolio",
    entityId: newPortfolioId,
    details: {
      label: !existing
        ? "ساخت نمونه‌کار"
        : values.isPublished && !existing.isPublished
          ? "انتشار نمونه‌کار"
          : !values.isPublished && existing.isPublished
            ? "خروج نمونه‌کار از انتشار"
            : "ویرایش نمونه‌کار",
      title: values.title,
      slug: values.slug,
      score: seoScore,
      changed: diffSnapshots(existing ? snapshotOf(existing) : null, revisionSnapshot).map(
        (change) => ({ field: change.label, before: change.before, after: change.after }),
      ),
    },
  });

  revalidatePath("/admin/templates");
  revalidatePath("/ideas");
  // آرشیو دسته‌ها هم به این آیتم اشاره می‌کند؛ بدون این خط، صفحه‌ی دسته
  // کش‌شده آیتم تازه/حذف‌شده را نشان نمی‌داد.
  revalidatePath("/ideas/category/[slug]", "page");
  revalidatePath("/");
  // نسخه ۲.۶ — ویترین زنوکس پلتفرم هم باید فوراً تازه شود
  revalidatePath("/platform");
  // نسخه ۳.۲.۳ — اعلام فوری نمونه‌کار عمومی به IndexNow. فایرفورگت است: خطای
  // شبکه هرگز ذخیره‌ی نمونه‌کار یا ریدایرکت ادمین را نمی‌شکند.
  if (values.isPublished) {
    const urls = [indexNowUrl(`/ideas/${values.slug}`), indexNowUrl("/ideas")];
    after(() => submitIndexNow(urls));
  }
  // نسخه ۲.۷ — سکشن اکوسیستم داخل صفحه اصلی است؛ revalidatePath("/") کافی است
  // ولی صراحتاً هم تکرار می‌کنیم تا هرگز از یاد نرود.
  // ویرایش در صفحه‌ی اختصاصی می‌ماند؛ ساخت جدید به لیست برمی‌گردد.
  redirect(id ? `/admin/templates/${id}/edit` : "/admin/templates");
}

export async function deletePortfolioAction(formData: FormData) {
  const staff = await requirePermission("templates");
  const id = str(formData, "id");
  if (!id) return;
  await db.delete(portfolioItems).where(eq(portfolioItems.id, id));
  auditLogInBackground({
    actorId: staff.id,
    actorName: staff.name,
    action: "PORTFOLIO_DELETED",
    entityType: "portfolio",
    entityId: id,
    details: { label: "حذف نمونه‌کار" },
  });
  revalidatePath("/admin/templates");
  revalidatePath("/ideas");
  revalidatePath("/ideas/category/[slug]", "page");
  revalidatePath("/");
  // نسخه ۲.۶ — ویترین زنوکس پلتفرم هم باید فوراً تازه شود
  revalidatePath("/platform");
  // حذف از صفحه‌ی اختصاصی هم انجام می‌شود؛ بعد از حذف به لیست برگرد.
  redirect("/admin/templates");
}
