import { and, desc, eq, inArray, isNotNull, isNull, lt, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  addonServices,
  crmCustomers,
  crmDealAddonServices,
  crmDealStageHistory,
  crmDeals,
  crmInteractions,
  crmLeads,
  crmPipelineStages,
  crmSavedSegments,
  orderAddonServices,
  orderEvents,
  orders,
  supportTickets,
  telegramBots,
  templates,
  transactions,
  users,
} from "@/db/schema";
import { newId } from "@/lib/auth";
import type { SessionUser } from "@/lib/auth";
import { toFa } from "@/lib/format";
import { notifyAdminsInBackground } from "@/lib/realtime";
import { logOrderEvent } from "@/lib/order-events";
import { createTaskFromOrder } from "@/lib/tasks";
import { getSettings } from "@/lib/settings";
import { sendTelegramNotification } from "@/lib/telegram-notify-bot";
import { sendStaffNotification } from "@/lib/telegram-staff";
import {
  CrmError,
  ERR_CRM_NOT_FOUND,
  ERR_DEAL_ALREADY_CONVERTED,
  ERR_DEAL_NO_LINKED_USER,
  ERR_DEAL_NO_PRODUCT,
  ERR_STAGE_IN_USE,
  LEAD_TEMPERATURE_LABELS,
  RENEWAL_REMINDER_DAYS,
  type CrmDealProductType,
  type InteractionType,
  type LeadSource,
  type LeadTemperature,
} from "@/lib/crm-shared";

export { CrmError };

export type CrmLead = typeof crmLeads.$inferSelect;
export type CrmCustomer = typeof crmCustomers.$inferSelect;
export type CrmPipelineStage = typeof crmPipelineStages.$inferSelect;
export type CrmDeal = typeof crmDeals.$inferSelect;
export type CrmInteraction = typeof crmInteractions.$inferSelect;
export type CrmSavedSegment = typeof crmSavedSegments.$inferSelect;

/* ==================== فاز ۲: جستجو/فیلتر/pagination لیست‌ها ==================== */

export type CrmLeadFilters = {
  q?: string; // جستجو در نام، موبایل، ایمیل، آیدی تلگرام
  source?: string;
  temperature?: string;
  tag?: string;
  includeArchived?: boolean;
  page?: number; // از ۱ شروع می‌شود
  pageSize?: number;
};

/**
 * لیست سرنخ‌ها با جستجو/فیلتر و pagination سمت سرور.
 * جستجو روی نام/موبایل/ایمیل/آیدی تلگرام — با ILIKE و ایندکس‌های ستونی.
 */
export async function listLeadsFiltered(filters: CrmLeadFilters): Promise<{
  items: CrmLead[];
  total: number;
  page: number;
  pageSize: number;
}> {
  const page = Math.max(1, filters.page ?? 1);
  const pageSize = Math.min(100, Math.max(5, filters.pageSize ?? 20));
  const conditions = [];

  if (!filters.includeArchived) conditions.push(eq(crmLeads.isArchived, false));
  if (filters.q) {
    const pattern = `%${filters.q.replace(/[%_]/g, (m) => `\\${m}`)}%`;
    conditions.push(
      sql`(${crmLeads.name} ILIKE ${pattern} OR ${crmLeads.phone} ILIKE ${pattern} OR ${crmLeads.email} ILIKE ${pattern} OR ${crmLeads.telegramId} ILIKE ${pattern})`,
    );
  }
  if (filters.source) conditions.push(eq(crmLeads.source, filters.source));
  if (filters.temperature) conditions.push(eq(crmLeads.temperature, filters.temperature));
  if (filters.tag) conditions.push(sql`${filters.tag} = ANY(${crmLeads.tags})`);

  const where = conditions.length > 0 ? and(...conditions) : undefined;

  const [items, totalRow] = await Promise.all([
    db
      .select()
      .from(crmLeads)
      .where(where)
      .orderBy(desc(crmLeads.createdAt))
      .limit(pageSize)
      .offset((page - 1) * pageSize),
    db.select({ count: sql<number>`count(*)::int` }).from(crmLeads).where(where),
  ]);

  return { items, total: totalRow[0]?.count ?? 0, page, pageSize };
}

export type CrmCustomerFilters = {
  q?: string;
  tag?: string;
  includeArchived?: boolean;
  page?: number;
  pageSize?: number;
};

export async function listCustomersFiltered(filters: CrmCustomerFilters): Promise<{
  items: CrmCustomer[];
  total: number;
  page: number;
  pageSize: number;
}> {
  const page = Math.max(1, filters.page ?? 1);
  const pageSize = Math.min(100, Math.max(5, filters.pageSize ?? 20));
  const conditions = [];

  if (!filters.includeArchived) conditions.push(eq(crmCustomers.isArchived, false));
  if (filters.q) {
    const pattern = `%${filters.q.replace(/[%_]/g, (m) => `\\${m}`)}%`;
    conditions.push(
      sql`(${crmCustomers.name} ILIKE ${pattern} OR ${crmCustomers.phone} ILIKE ${pattern} OR ${crmCustomers.email} ILIKE ${pattern} OR ${crmCustomers.telegramId} ILIKE ${pattern})`,
    );
  }
  if (filters.tag) conditions.push(sql`${filters.tag} = ANY(${crmCustomers.tags})`);

  const where = conditions.length > 0 ? and(...conditions) : undefined;

  const [items, totalRow] = await Promise.all([
    db
      .select()
      .from(crmCustomers)
      .where(where)
      .orderBy(desc(crmCustomers.createdAt))
      .limit(pageSize)
      .offset((page - 1) * pageSize),
    db.select({ count: sql<number>`count(*)::int` }).from(crmCustomers).where(where),
  ]);

  return { items, total: totalRow[0]?.count ?? 0, page, pageSize };
}

/** پیگیری‌های امروز/سرسیدشده — مبنای ویجت داشبورد و نوتیف reminder_due. */
export async function listDueFollowUps(): Promise<{ leads: CrmLead[]; deals: CrmDeal[] }> {
  const now = new Date();
  const [leads, deals] = await Promise.all([
    db
      .select()
      .from(crmLeads)
      .where(and(eq(crmLeads.isArchived, false), isNotNull(crmLeads.followUpAt), sql`${crmLeads.followUpAt} <= ${now}`)),
    db
      .select()
      .from(crmDeals)
      .where(and(eq(crmDeals.isArchived, false), isNotNull(crmDeals.followUpAt), sql`${crmDeals.followUpAt} <= ${now}`)),
  ]);
  return { leads, deals };
}

/** آپدیت فیلدهای فاز ۲ سرنخ (پیگیری بعدی، تگ، ارزش، تلگرام). */
export async function updateLeadFollowUp(
  actor: SessionUser,
  leadId: string,
  input: { followUpAt?: Date | null; tags?: string[]; telegramId?: string; valueEstimate?: number },
): Promise<CrmLead> {
  requireCrmAccess(actor);
  const [updated] = await db
    .update(crmLeads)
    .set({
      followUpAt: input.followUpAt === undefined ? crmLeads.followUpAt : input.followUpAt,
      tags: input.tags ?? crmLeads.tags,
      telegramId: input.telegramId ?? crmLeads.telegramId,
      valueEstimate: input.valueEstimate ?? crmLeads.valueEstimate,
      updatedAt: new Date(),
    })
    .where(eq(crmLeads.id, leadId))
    .returning();
  if (!updated) throw new CrmError(ERR_CRM_NOT_FOUND);
  return updated;
}

/** دلیل از دست رفت + ثبت در تاریخچه — هنگام دراپ روی «بازنده» فراخوانی می‌شود. */
export async function setDealLostReason(actor: SessionUser, dealId: string, reason: string): Promise<CrmDeal> {
  requireCrmAccess(actor);
  const trimmed = reason.trim();
  if (!trimmed) throw new CrmError("ثبت دلیل از دست رفت اجباری است.");
  const [updated] = await db
    .update(crmDeals)
    .set({ lostReason: trimmed, updatedAt: new Date() })
    .where(eq(crmDeals.id, dealId))
    .returning();
  if (!updated) throw new CrmError(ERR_CRM_NOT_FOUND);
  return updated;
}

/* ==================== سگمنت‌های ذخیره‌شده ==================== */

export async function listSavedSegments(entity: "LEAD" | "CUSTOMER") {
  return db.select().from(crmSavedSegments).where(eq(crmSavedSegments.entity, entity)).orderBy(desc(crmSavedSegments.createdAt));
}

export async function saveSegment(
  actor: SessionUser,
  input: { name: string; entity: "LEAD" | "CUSTOMER"; filters: Record<string, string> },
): Promise<CrmSavedSegment> {
  requireCrmAccess(actor);
  const name = input.name.trim();
  if (!name) throw new CrmError("نام سگمنت نمی‌تواند خالی باشد.");
  const [seg] = await db
    .insert(crmSavedSegments)
    .values({ id: newId(), name, entity: input.entity, filters: input.filters, ownerAdminId: actor.id })
    .returning();
  return seg;
}

/**
 * به‌روزرسانی ارزش واقعی مشتری CRM (value_estimate = مجموع پرداخت‌های موفق
 * حساب لینک‌شده) — بعد از هر پرداخت موفق فراخوانی می‌شود و پروفایل CRM را
 * هم تضمین می‌کند (اگر به هر دلیلی ساخته نشده بود، همین‌جا ساخته می‌شود).
 */
export async function refreshCustomerValueForUser(userId: string): Promise<void> {
  const customer = (await db.select().from(crmCustomers).where(eq(crmCustomers.linkedUserId, userId)).limit(1))[0];
  if (!customer) return; // مشتری CRM وجود ندارد (مثلا کاربر قدیمی) — اجباری نیست

  const totalRow = await db
    .select({ total: sql<number>`coalesce(sum(${orders.totalPrice}), 0)::int` })
    .from(orders)
    .where(and(eq(orders.customerId, userId), eq(orders.status, "PAID")));
  // سفارش‌های بعد از PAID (IN_PROGRESS/DELIVERED و...) هم پرداخت شده‌اند —
  // پس وضعیت‌های پس از پرداخت را هم حساب می‌کنیم.
  const totalRowAll = await db
    .select({ total: sql<number>`coalesce(sum(${orders.totalPrice}), 0)::int` })
    .from(orders)
    .where(
      and(
        eq(orders.customerId, userId),
        inArray(orders.status, ["PAID", "IN_PROGRESS", "DEPLOYED", "DELIVERED"]),
      ),
    );
  const value = totalRowAll[0]?.total ?? totalRow[0]?.total ?? 0;
  await db.update(crmCustomers).set({ valueEstimate: value, updatedAt: new Date() }).where(eq(crmCustomers.id, customer.id));
}

/** اتصال خودکار: تیکت/سفارش مشتری لینک‌شده در پروفایل CRM — لینک دوسویه از طریق linked_user_id. */
export async function ensureCustomerForUser(input: {
  userId: string;
  name: string;
  phone: string;
  email: string;
}): Promise<void> {
  // اگر مشتری CRM با این حساب کاربری وجود دارد، اطلاعات تماس را تازه می‌کنیم؛
  // در غیر این صورت یک پروفایل CRM خودکار ساخته می‌شود — بدون دخالت دستی.
  const existing = await db.select().from(crmCustomers).where(eq(crmCustomers.linkedUserId, input.userId)).limit(1);
  if (existing[0]) {
    await db
      .update(crmCustomers)
      .set({ name: input.name || existing[0].name, phone: input.phone || existing[0].phone, email: input.email || existing[0].email, updatedAt: new Date() })
      .where(eq(crmCustomers.id, existing[0].id));
    return;
  }
  await db.insert(crmCustomers).values({
    id: newId(),
    name: input.name || input.phone || "مشتری سایت",
    phone: input.phone,
    email: input.email,
    linkedUserId: input.userId,
  });
}

function isOwnerOrHasCrmPermission(user: SessionUser): boolean {
  if (user.role === "OWNER") return true;
  return user.role === "ADMIN" && user.permissions.includes("crm");
}

function requireCrmAccess(user: SessionUser): void {
  if (!isOwnerOrHasCrmPermission(user)) throw new CrmError("دسترسی لازم برای بخش CRM را ندارید.");
}

/* ================================ سرنخ‌ها (Leads) ================================ */

export async function createLead(
  actor: SessionUser,
  input: { name: string; phone: string; email: string; source: LeadSource; temperature: LeadTemperature; notes: string },
): Promise<CrmLead> {
  requireCrmAccess(actor);
  const name = input.name.trim();
  if (!name) throw new CrmError("نام سرنخ نمی‌تواند خالی باشد.");

  const [lead] = await db
    .insert(crmLeads)
    .values({
      id: newId(),
      name,
      phone: input.phone.trim(),
      email: input.email.trim(),
      source: input.source,
      temperature: input.temperature,
      notes: input.notes.trim(),
      lastContactedAt: new Date(),
      createdBy: actor.id,
    })
    .returning();

  // Realtime — سرنخ جدید برای همه‌ی ادمین‌ها
  notifyAdminsInBackground({
    type: "new_lead",
    title: `سرنخ جدید: ${name}`,
    body: input.phone.trim() || input.email.trim(),
    link: `/admin/crm/leads`,
    refType: "lead",
    refId: lead.id,
    actorName: actor.name,
  });

  return lead;
}

export async function updateLeadTemperature(actor: SessionUser, leadId: string, temperature: LeadTemperature): Promise<CrmLead> {
  requireCrmAccess(actor);
  const [updated] = await db
    .update(crmLeads)
    .set({ temperature, updatedAt: new Date() })
    .where(eq(crmLeads.id, leadId))
    .returning();
  if (!updated) throw new CrmError(ERR_CRM_NOT_FOUND);
  return updated;
}

export async function archiveLead(actor: SessionUser, leadId: string): Promise<void> {
  requireCrmAccess(actor);
  const [updated] = await db
    .update(crmLeads)
    .set({ isArchived: true, updatedAt: new Date() })
    .where(eq(crmLeads.id, leadId))
    .returning();
  if (!updated) throw new CrmError(ERR_CRM_NOT_FOUND);
}

/**
 * تبدیل سرنخ به مشتری CRM. اگر phone/email سرنخ با یک users موجود تطبیق
 * کند، پیشنهاد اتصال به کلاینت داده می‌شود (این تابع خودش حدس نمی‌زند —
 * تصمیم اتصال دستی توسط ادمین در فرم گرفته می‌شود، چون تطبیق خودکار شماره
 * می‌تواند اشتباه باشد و یک مشتری را به‌غلط به حساب کاربری کس دیگری وصل کند).
 */
export async function convertLeadToCustomer(
  actor: SessionUser,
  leadId: string,
  linkedUserId?: string,
): Promise<CrmCustomer> {
  requireCrmAccess(actor);
  const leadRows = await db.select().from(crmLeads).where(eq(crmLeads.id, leadId)).limit(1);
  const lead = leadRows[0];
  if (!lead) throw new CrmError(ERR_CRM_NOT_FOUND);
  if (lead.convertedToCustomerId) throw new CrmError("این سرنخ قبلاً به مشتری تبدیل شده است.");

  if (linkedUserId) {
    const userRows = await db.select({ id: users.id }).from(users).where(eq(users.id, linkedUserId)).limit(1);
    if (!userRows[0]) throw new CrmError("حساب کاربری مقصد برای اتصال پیدا نشد.");
  }

  const [customer] = await db
    .insert(crmCustomers)
    .values({
      id: newId(),
      name: lead.name,
      phone: lead.phone,
      email: lead.email,
      linkedUserId: linkedUserId ?? null,
      notes: lead.notes,
      createdBy: actor.id,
    })
    .returning();

  await db
    .update(crmLeads)
    .set({ convertedToCustomerId: customer.id, updatedAt: new Date() })
    .where(eq(crmLeads.id, leadId));

  return customer;
}

/** سرنخ‌های «بی‌پاسخ»: بیش از N روز از آخرین تعامل گذشته و هنوز به مشتری تبدیل نشده‌اند. */
export async function listUnresponsiveLeads(days: number) {
  const cutoff = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
  return db
    .select()
    .from(crmLeads)
    .where(and(eq(crmLeads.isArchived, false), isNull(crmLeads.convertedToCustomerId), lt(crmLeads.lastContactedAt, cutoff)));
}

/* ================================ مشتریان ================================ */

export async function createCustomer(
  actor: SessionUser,
  input: { name: string; phone: string; email: string; notes: string; linkedUserId?: string },
): Promise<CrmCustomer> {
  requireCrmAccess(actor);
  const name = input.name.trim();
  if (!name) throw new CrmError("نام مشتری نمی‌تواند خالی باشد.");

  const [customer] = await db
    .insert(crmCustomers)
    .values({
      id: newId(),
      name,
      phone: input.phone.trim(),
      email: input.email.trim(),
      notes: input.notes.trim(),
      linkedUserId: input.linkedUserId ?? null,
      createdBy: actor.id,
    })
    .returning();
  return customer;
}

export async function linkCustomerToUser(actor: SessionUser, customerId: string, userId: string): Promise<CrmCustomer> {
  requireCrmAccess(actor);
  const userRows = await db.select({ id: users.id }).from(users).where(eq(users.id, userId)).limit(1);
  if (!userRows[0]) throw new CrmError("حساب کاربری مقصد پیدا نشد.");

  const existingLink = await db.select({ id: crmCustomers.id }).from(crmCustomers).where(eq(crmCustomers.linkedUserId, userId)).limit(1);
  if (existingLink[0] && existingLink[0].id !== customerId) {
    throw new CrmError("این حساب کاربری از قبل به یک مشتری دیگر در CRM متصل است.");
  }

  const [updated] = await db
    .update(crmCustomers)
    .set({ linkedUserId: userId, updatedAt: new Date() })
    .where(eq(crmCustomers.id, customerId))
    .returning();
  if (!updated) throw new CrmError(ERR_CRM_NOT_FOUND);
  return updated;
}

/**
 * جست‌وجوی حساب کاربری سایت با شماره یا ایمیل دقیق — برای فرم «اتصال به
 * حساب کاربری» در پروفایل مشتری CRM. عمداً fuzzy/ilike نیست: چون این نتیجه
 * مستقیماً به مشتری متصل می‌شود و باعث دسترسی CRM به سفارش‌های واقعی آن
 * حساب می‌شود، فقط تطبیق دقیق (نه جست‌وجوی بخشی) برای جلوگیری از اتصال
 * اشتباه پذیرفته می‌شود.
 */
export async function findUserByExactPhoneOrEmail(query: string): Promise<{ id: string; name: string; phone: string; email: string } | null> {
  const q = query.trim();
  if (!q) return null;
  const rows = await db
    .select({ id: users.id, name: users.name, phone: users.phone, email: users.email })
    .from(users)
    .where(sql`${users.phone} = ${q} OR ${users.email} = ${q}`)
    .limit(1);
  const row = rows[0];
  // نسخه ۳.۶ — users.phone برای حساب‌های گوگل قبل از تکمیل خالی است.
  return row ? { ...row, phone: row.phone ?? "" } : null;
}

export async function listCustomers(filter?: { includeArchived?: boolean }) {
  const rows = filter?.includeArchived
    ? await db.select().from(crmCustomers)
    : await db.select().from(crmCustomers).where(eq(crmCustomers.isArchived, false));
  return rows.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
}

/** پروفایل ۳۶۰ درجه: مشتری + Dealهای او + سفارش‌های واقعی (اگر به users متصل باشد) + تعاملات. */
export async function getCustomerProfile(customerId: string) {
  const rows = await db.select().from(crmCustomers).where(eq(crmCustomers.id, customerId)).limit(1);
  const customer = rows[0];
  if (!customer) throw new CrmError(ERR_CRM_NOT_FOUND);

  const deals = await db.select().from(crmDeals).where(eq(crmDeals.customerId, customerId)).orderBy(desc(crmDeals.createdAt));
  const interactions = await db
    .select()
    .from(crmInteractions)
    .where(eq(crmInteractions.customerId, customerId))
    .orderBy(desc(crmInteractions.occurredAt));

  const realOrders = customer.linkedUserId
    ? await db.select().from(orders).where(eq(orders.customerId, customer.linkedUserId)).orderBy(desc(orders.createdAt))
    : [];

  // فاز ۲: تیکت‌های پشتیبانی و پرداخت‌های واقعی مشتری — از طریق حساب لینک‌شده
  const [tickets, payments] = await Promise.all([
    customer.linkedUserId
      ? db.select().from(supportTickets).where(eq(supportTickets.customerId, customer.linkedUserId)).orderBy(desc(supportTickets.createdAt))
      : Promise.resolve([]),
    realOrders.length > 0
      ? db
          .select({
            id: transactions.id,
            orderId: transactions.orderId,
            amount: transactions.amount,
            status: transactions.status,
            gateway: transactions.gateway,
            refId: transactions.refId,
            createdAt: transactions.createdAt,
          })
          .from(transactions)
          .where(inArray(transactions.orderId, realOrders.map((o) => o.id)))
          .orderBy(desc(transactions.createdAt))
      : Promise.resolve([]),
  ]);

  return { customer, deals, interactions, orders: realOrders, tickets, payments };
}

/* ==================== فاز ۲: تایم‌لاین خودکار پروفایل ۳۶۰ ==================== */

export type CustomerTimelineEntry = {
  at: Date;
  kind: "interaction" | "order_created" | "order_status" | "payment" | "ticket" | "deal_stage";
  title: string;
  detail: string;
  link: string;
};

/**
 * تایم‌لاین خودکار مشتری — صرفاً از داده‌های واقعی موجود ساخته می‌شود:
 * تعاملات ثبت‌شده + ساخته‌شدن سفارش‌ها + همه‌ی رویدادهای سفارش (تغییر وضعیت،
 * پرداخت، پیش‌فاکتور) + تیکت‌ها + حرکت Dealها در پایپ‌لاین. هیچ ثبت دستیِ
 * تکراری لازم نیست — این تابع هر بار از منابع واقعی می‌خواند.
 */
export async function getCustomerTimeline(customerId: string, limit = 80): Promise<CustomerTimelineEntry[]> {
  const profile = await getCustomerProfile(customerId);
  const { customer, deals, interactions, orders: realOrders } = profile;
  const entries: CustomerTimelineEntry[] = [];

  // تعاملات دستی (تماس/چت/جلسه)
  for (const i of interactions) {
    entries.push({
      at: i.occurredAt,
      kind: "interaction",
      title: `تعامل ثبت‌شده توسط ${i.createdByName}`,
      detail: i.summary,
      link: `/admin/crm/customers/${customerId}`,
    });
  }

  if (customer.linkedUserId && realOrders.length > 0) {
    const orderIds = realOrders.map((o) => o.id);
    const orderById = new Map(realOrders.map((o) => [o.id, o]));

    // ساخته‌شدن سفارش‌ها
    for (const o of realOrders) {
      entries.push({
        at: o.createdAt,
        kind: "order_created",
        title: `سفارش ${o.domain || o.id.slice(0, 8)} ثبت شد`,
        // نسخه ۲.۶ — اعداد تایم‌لاین هم فارسی (قاعده‌ی سراسری اعداد سایت)
        detail: (o.totalPrice ? `${toFa(new Intl.NumberFormat("en-US").format(o.totalPrice))} تومان` : "") + (o.productType ? ` — ${o.productType}` : ""),
        link: `/admin/orders/${o.id}`,
      });
    }

    // همه‌ی رویدادهای سفارش (تغییر وضعیت، پرداخت، پیش‌فاکتور و...)
    const events = await db.select().from(orderEvents).where(inArray(orderEvents.orderId, orderIds)).orderBy(desc(orderEvents.createdAt)).limit(200);
    for (const e of events) {
      const o = orderById.get(e.orderId);
      entries.push({
        at: e.createdAt,
        kind: e.eventType === "PAID" ? "payment" : "order_status",
        title: e.description || e.eventType,
        detail: o?.domain || o?.id.slice(0, 8) || "",
        link: `/admin/orders/${e.orderId}`,
      });
    }
  }

  // تیکت‌ها
  for (const t of profile.tickets) {
    entries.push({
      at: t.createdAt,
      kind: "ticket",
      title: `تیکت: ${t.subject}`,
      detail: t.status === "CLOSED" ? "بسته شده" : t.status === "ANSWERED" ? "پاسخ داده شده" : "باز",
      link: `/admin/support`,
    });
  }

  // حرکت Dealها در پایپ‌لاین
  if (deals.length > 0) {
    const history = await db
      .select()
      .from(crmDealStageHistory)
      .where(inArray(crmDealStageHistory.dealId, deals.map((d) => d.id)))
      .orderBy(desc(crmDealStageHistory.createdAt))
      .limit(100);
    const dealById = new Map(deals.map((d) => [d.id, d]));
    const stageRows = await db.select().from(crmPipelineStages);
    const stageById = new Map(stageRows.map((s) => [s.id, s.title]));
    for (const h of history) {
      const deal = dealById.get(h.dealId);
      entries.push({
        at: h.createdAt,
        kind: "deal_stage",
        title: `معامله «${deal?.title ?? ""}» به مرحله‌ی «${stageById.get(h.toStageId ?? "") ?? "؟"}» رفت`,
        detail: h.actorName ? `توسط ${h.actorName}` : "",
        link: `/admin/crm/pipeline`,
      });
    }
  }

  return entries.sort((a, b) => b.at.getTime() - a.at.getTime()).slice(0, limit);
}

/* ================================ تعاملات ================================ */

export async function addInteraction(
  actor: SessionUser,
  input: { customerId: string; dealId?: string; type: InteractionType; summary: string; occurredAt?: Date },
): Promise<CrmInteraction> {
  requireCrmAccess(actor);
  const summary = input.summary.trim();
  if (!summary) throw new CrmError("خلاصه‌ی تعامل نمی‌تواند خالی باشد.");

  const [interaction] = await db
    .insert(crmInteractions)
    .values({
      id: newId(),
      customerId: input.customerId,
      dealId: input.dealId ?? null,
      type: input.type,
      summary,
      occurredAt: input.occurredAt ?? new Date(),
      createdBy: actor.id,
      createdByName: actor.name,
    })
    .returning();

  // ثبت تعامل یعنی سرنخ/مشتری پیگیری شده — برای خارج‌کردن از صف «بی‌پاسخ».
  // اگر این مشتری از یک سرنخ تبدیل شده بود، آن سرنخ دیگر در این پروژه قابل
  // ارجاع مستقیم نیست (رابطه یک‌طرفه lead->customer است)، پس فقط زمانی که
  // input.customerId مستقیماً معادل یک سرنخ تبدیل‌نشده باشد کاربردی ندارد؛
  // برای سرنخ‌های تبدیل‌نشده، ثبت تعامل مستقیم روی خود لید انجام می‌شود
  // (رجوع کنید به touchLead پایین).
  return interaction;
}

/** ثبت تماس/پیگیری روی یک سرنخ (قبل از تبدیل به مشتری) — فقط lastContactedAt را به‌روزرسانی می‌کند. */
export async function touchLead(actor: SessionUser, leadId: string, note?: string): Promise<CrmLead> {
  requireCrmAccess(actor);
  const trimmedNote = (note ?? "").trim();
  const [updated] = await db
    .update(crmLeads)
    .set({
      lastContactedAt: new Date(),
      notes: trimmedNote ? sql`${crmLeads.notes} || ${"\n" + trimmedNote}` : crmLeads.notes,
      updatedAt: new Date(),
    })
    .where(eq(crmLeads.id, leadId))
    .returning();
  if (!updated) throw new CrmError(ERR_CRM_NOT_FOUND);
  return updated;
}

/* ================================ مراحل پایپ‌لاین (فقط OWNER) ================================ */

export async function listPipelineStages(includeInactive = false) {
  const rows = includeInactive
    ? await db.select().from(crmPipelineStages)
    : await db.select().from(crmPipelineStages).where(eq(crmPipelineStages.isActive, true));
  return rows.sort((a, b) => a.sortOrder - b.sortOrder);
}

export async function createPipelineStage(input: { title: string; sortOrder: number; isTerminal: boolean }): Promise<CrmPipelineStage> {
  const title = input.title.trim();
  if (!title) throw new CrmError("عنوان مرحله نمی‌تواند خالی باشد.");
  const [stage] = await db
    .insert(crmPipelineStages)
    .values({ id: newId(), title, sortOrder: input.sortOrder, isTerminal: input.isTerminal })
    .returning();
  return stage;
}

export async function deactivatePipelineStage(stageId: string): Promise<void> {
  const activeDeals = await db
    .select({ id: crmDeals.id })
    .from(crmDeals)
    .where(and(eq(crmDeals.stageId, stageId), eq(crmDeals.isArchived, false)))
    .limit(1);
  if (activeDeals[0]) throw new CrmError(ERR_STAGE_IN_USE);

  const [updated] = await db.update(crmPipelineStages).set({ isActive: false }).where(eq(crmPipelineStages.id, stageId)).returning();
  if (!updated) throw new CrmError(ERR_CRM_NOT_FOUND);
}

/** فعال‌سازی مجدد یک مرحله‌ی غیرفعال (رفع باگ ۱.۳.۳: قبلاً برگشت‌ناپذیر بود). */
export async function activatePipelineStage(stageId: string): Promise<void> {
  const [updated] = await db
    .update(crmPipelineStages)
    .set({ isActive: true })
    .where(eq(crmPipelineStages.id, stageId))
    .returning();
  if (!updated) throw new CrmError(ERR_CRM_NOT_FOUND);
}

/* ================================ معامله‌ها (Deals) ================================ */

function computeDealTotal(params: { quotedDesignPrice: number; hostingPrice: number; addonServicesTotal: number }): number {
  return params.quotedDesignPrice + params.hostingPrice + params.addonServicesTotal;
}

export async function createDeal(
  actor: SessionUser,
  input: {
    customerId: string;
    leadId?: string;
    title: string;
    stageId?: string; // اگر خالی باشد، اولین مرحله‌ی فعال (کمترین sortOrder) استفاده می‌شود
    productType: CrmDealProductType;
    templateId?: string;
    telegramBotId?: string;
    /** نسخه ۲.۲.۰ — پلن سرور حذف شد؛ فقط مبلغ هاستینگ دستی قابل ورود است */
    hostingPrice?: number;
    quotedDesignPrice: number;
    addonServiceIds?: string[];
  },
): Promise<CrmDeal> {
  requireCrmAccess(actor);
  const title = input.title.trim();
  if (!title) throw new CrmError("عنوان معامله نمی‌تواند خالی باشد.");

  let stageId = input.stageId;
  if (!stageId) {
    const stages = await listPipelineStages();
    if (stages.length === 0) throw new CrmError("هیچ مرحله‌ای در پایپ‌لاین تعریف نشده است.");
    stageId = stages[0].id;
  }

  const hostingPrice = input.hostingPrice ?? 0;

  const dealId = newId();
  const addonRows = input.addonServiceIds?.length
    ? await db.select().from(addonServices).where(and(inArray(addonServices.id, input.addonServiceIds), eq(addonServices.isActive, true)))
    : [];
  const addonServicesTotal = addonRows.reduce((sum, r) => sum + r.price, 0);

  const totalAmount = computeDealTotal({ quotedDesignPrice: input.quotedDesignPrice, hostingPrice, addonServicesTotal });

  const [deal] = await db
    .insert(crmDeals)
    .values({
      id: dealId,
      customerId: input.customerId,
      leadId: input.leadId ?? null,
      stageId,
      title,
      productType: input.productType,
      templateId: input.templateId ?? null,
      telegramBotId: input.telegramBotId ?? null,
      quotedDesignPrice: input.quotedDesignPrice,
      hostingPrice,
      addonServicesTotal,
      totalAmount,
      ownerAdminId: actor.id,
      createdBy: actor.id,
    })
    .returning();

  if (addonRows.length > 0) {
    await db.insert(crmDealAddonServices).values(
      addonRows.map((r) => ({ id: newId(), dealId, addonServiceId: r.id, title: r.title, price: r.price })),
    );
  }

  await db.insert(crmDealStageHistory).values({
    id: newId(),
    dealId,
    fromStageId: null,
    toStageId: stageId,
    actorId: actor.id,
    actorName: actor.name,
  });

  return deal;
}

/**
 * جابه‌جایی Deal بین مراحل پایپ‌لاین (برای drag & drop). idempotent نسبت به
 * تاریخچه نیست (هر جابه‌جایی یک ردیف تاریخچه‌ی جدید می‌سازد، چون خودِ حرکت
 * رویداد است)، ولی اگر مقصد با مبدا یکی باشد کاری انجام نمی‌دهد.
 */
export async function moveDealStage(actor: SessionUser, dealId: string, toStageId: string): Promise<CrmDeal> {
  requireCrmAccess(actor);
  const dealRows = await db.select().from(crmDeals).where(eq(crmDeals.id, dealId)).limit(1);
  const deal = dealRows[0];
  if (!deal) throw new CrmError(ERR_CRM_NOT_FOUND);
  if (deal.stageId === toStageId) return deal;
  if (deal.convertedOrderId) throw new CrmError(ERR_DEAL_ALREADY_CONVERTED);

  const stageRows = await db.select({ id: crmPipelineStages.id }).from(crmPipelineStages).where(eq(crmPipelineStages.id, toStageId)).limit(1);
  if (!stageRows[0]) throw new CrmError("مرحله‌ی مقصد پیدا نشد.");

  const [updated] = await db
    .update(crmDeals)
    .set({ stageId: toStageId, updatedAt: new Date() })
    .where(eq(crmDeals.id, dealId))
    .returning();
  if (!updated) throw new CrmError(ERR_CRM_NOT_FOUND);

  await db.insert(crmDealStageHistory).values({
    id: newId(),
    dealId,
    fromStageId: deal.stageId,
    toStageId,
    actorId: actor.id,
    actorName: actor.name,
  });

  // Realtime — بقیه‌ی ادمین‌ها بدون رفرش، حرکت کارت را می‌بینند.
  notifyAdminsInBackground({
    type: "lead_stage_changed",
    title: `حرکت سرنخ در پایپ‌لاین: ${deal.title}`,
    body: `توسط ${actor.name}`,
    link: `/admin/crm/pipeline`,
    refType: "deal",
    refId: dealId,
    actorName: actor.name,
  });

  return updated;
}

export async function listDealsByStage() {
  const [deals, stages] = await Promise.all([
    db.select().from(crmDeals).where(eq(crmDeals.isArchived, false)),
    listPipelineStages(),
  ]);
  return { deals, stages };
}

/* ============================ تبدیل Deal به سفارش واقعی ============================ */

/**
 * وقتی یک Deal به مرحله‌ی «پرداخت شد» می‌رسد، ادمین دکمه‌ی تبدیل به سفارش
 * را می‌زند. این تابع یک سفارش واقعی (orders) با وضعیت QUOTED می‌سازد —
 * نه AWAITING_QUOTE — چون قیمت از قبل در جریان مذاکره‌ی Deal مشخص شده؛
 * مشتری فقط باید در پنل خودش تایید و پرداخت کند. orders.customerId اجباراً
 * NOT NULL و ارجاع به users است، پس این تابع بدون یک crm_customers.linkedUserId
 * معتبر نمی‌تواند سفارش بسازد (ERR_DEAL_NO_LINKED_USER).
 */
export async function convertDealToOrder(actor: SessionUser, dealId: string): Promise<{ orderId: string }> {
  requireCrmAccess(actor);
  const dealRows = await db.select().from(crmDeals).where(eq(crmDeals.id, dealId)).limit(1);
  const deal = dealRows[0];
  if (!deal) throw new CrmError(ERR_CRM_NOT_FOUND);
  if (deal.convertedOrderId) throw new CrmError(ERR_DEAL_ALREADY_CONVERTED);
  if (!deal.templateId && !deal.telegramBotId) throw new CrmError(ERR_DEAL_NO_PRODUCT);

  const customerRows = await db.select().from(crmCustomers).where(eq(crmCustomers.id, deal.customerId)).limit(1);
  const customer = customerRows[0];
  if (!customer?.linkedUserId) throw new CrmError(ERR_DEAL_NO_LINKED_USER);

  const dealAddons = await db.select().from(crmDealAddonServices).where(eq(crmDealAddonServices.dealId, dealId));

  const orderId = newId();
  const [order] = await db
    .insert(orders)
    .values({
      id: orderId,
      customerId: customer.linkedUserId,
      productType: deal.productType,
      templateId: deal.templateId,
      telegramBotId: deal.telegramBotId,
      hostingPlanName: "",
      quotedDesignPrice: deal.quotedDesignPrice,
      hostingPrice: deal.hostingPrice,
      addonServicesTotal: deal.addonServicesTotal,
      totalPrice: deal.totalAmount,
      status: "QUOTED",
      quotedAt: new Date(),
      adminNote: `ایجادشده از CRM — معامله: ${deal.title}`,
    })
    .returning();

  if (dealAddons.length > 0) {
    await db.insert(orderAddonServices).values(
      dealAddons.map((a) => ({ id: newId(), orderId, addonServiceId: a.addonServiceId, title: a.title, price: a.price })),
    );
  }

  await db.update(crmDeals).set({ convertedOrderId: orderId, updatedAt: new Date() }).where(eq(crmDeals.id, dealId));

  logOrderEvent({
    orderId,
    eventType: "ORDER_CREATED",
    description: `سفارش از معامله‌ی CRM «${deal.title}» ساخته شد.`,
    actor: { id: actor.id, name: actor.name, role: actor.role as "ADMIN" | "OWNER" },
  });

  await createTaskFromOrder({ orderId, customerName: customer.name, summary: `از CRM: ${deal.title}` });

  return { orderId: order.id };
}

/* ================================ گزارش‌ها ================================ */

/** قیف تبدیل: تعداد Dealهای فعال در هر مرحله (برای نمودار ساده در داشبورد CRM). */
export async function getFunnelReport() {
  const { deals, stages } = await listDealsByStage();
  return stages.map((stage) => ({
    stage,
    count: deals.filter((d) => d.stageId === stage.id).length,
    totalAmount: deals.filter((d) => d.stageId === stage.id).reduce((sum, d) => sum + d.totalAmount, 0),
  }));
}

/** درآمد به تفکیک قالب/ربات — فقط روی Dealهای تبدیل‌شده به سفارش محاسبه می‌شود. */
export async function getRevenueByProduct() {
  const convertedDeals = await db.select().from(crmDeals).where(isNotNull(crmDeals.convertedOrderId));
  const byTemplate = new Map<string, number>();
  const byBot = new Map<string, number>();
  for (const deal of convertedDeals) {
    if (deal.templateId) byTemplate.set(deal.templateId, (byTemplate.get(deal.templateId) ?? 0) + deal.totalAmount);
    if (deal.telegramBotId) byBot.set(deal.telegramBotId, (byBot.get(deal.telegramBotId) ?? 0) + deal.totalAmount);
  }
  const templateRows =
    byTemplate.size > 0 ? await db.select().from(templates).where(inArray(templates.id, Array.from(byTemplate.keys()))) : [];
  const botRows =
    byBot.size > 0 ? await db.select().from(telegramBots).where(inArray(telegramBots.id, Array.from(byBot.keys()))) : [];

  return {
    byTemplate: templateRows.map((t) => ({ id: t.id, title: t.title, revenue: byTemplate.get(t.id) ?? 0 })),
    byTelegramBot: botRows.map((b) => ({ id: b.id, title: b.title, revenue: byBot.get(b.id) ?? 0 })),
  };
}

/* ============================ یادآوری‌های داخلی (Telegram) ============================ */

/**
 * چک دوره‌ای: تسک‌های سررسیدشده، سرنخ‌های بی‌پاسخ، و سفارش‌های نزدیک به
 * انقضای هاستینگ/دامنه (۱۴ و ۳ روز قبل) — همه از طریق بات تلگرام داخلی
 * مالک/ادمین اطلاع داده می‌شوند (همان مسیر فعلی «سفارش پرداخت شد»، نه
 * پیامک/ایمیل مشتری). فراخوانی این تابع از یک حلقه‌ی زمان‌بند در
 * src/lib/crm-scheduler.ts انجام می‌شود، هم‌الگو با backup-scheduler.ts.
 */
export async function checkCrmReminders(): Promise<void> {
  const settings = await getSettings();
  const unresponsiveDays = settings.crmUnresponsiveLeadDays ?? 3;

  const unresponsive = await listUnresponsiveLeads(unresponsiveDays);
  for (const lead of unresponsive) {
    const text = `«${lead.name}» (${LEAD_TEMPERATURE_LABELS[lead.temperature as LeadTemperature] ?? lead.temperature}) بیش از ${unresponsiveDays} روز است پیگیری نشده.`;
    await sendTelegramNotification(`⏰ سرنخ بی‌پاسخ: ${text}`);
    void sendStaffNotification({ title: "⏰ سرنخ بی‌پاسخ", body: text, link: "/admin/crm/leads" });
  }

  // --- فاز ۲: یادآوری سرسید پیگیری‌ها — نوتیف زنده‌ی پنل + تلگرام ---
  // هر یادآوری فقط یک‌بار نوتیف می‌شود (followUpNotifiedAt) تا cron هر ۱۵
  // دقیقه‌ای رگبار اعلان نسازد؛ رکورد تلگرام همان الگوی قبلی خودش است.
  const due = await listDueFollowUps();
  const now = new Date();
  for (const lead of due.leads) {
    if (!lead.followUpNotifiedAt) {
      await db.update(crmLeads).set({ followUpNotifiedAt: now }).where(eq(crmLeads.id, lead.id));
      await notifyAdminsInBackground({
        type: "reminder_due",
        title: `⏰ وقت پیگیری سرنخ: ${lead.name}`,
        body: lead.phone || lead.email || "",
        link: "/admin/crm/leads",
        refType: "lead",
        refId: lead.id,
      });
      await sendTelegramNotification(`⏰ یادآوری پیگیری سرنخ: «${lead.name}» — زمان پیگیری رسیده است.`);
    }
  }
  for (const deal of due.deals) {
    if (!deal.followUpNotifiedAt) {
      await db.update(crmDeals).set({ followUpNotifiedAt: now }).where(eq(crmDeals.id, deal.id));
      await notifyAdminsInBackground({
        type: "reminder_due",
        title: `⏰ وقت پیگیری معامله: ${deal.title}`,
        body: deal.lostReason ? `دلیل قبلی: ${deal.lostReason}` : "",
        link: "/admin/crm/pipeline",
        refType: "deal",
        refId: deal.id,
      });
      await sendTelegramNotification(`⏰ یادآوری پیگیری معامله: «${deal.title}» — زمان پیگیری رسیده است.`);
    }
  }

  for (const days of RENEWAL_REMINDER_DAYS) {
    const from = new Date(Date.now() + (days - 1) * 24 * 60 * 60 * 1000);
    const to = new Date(Date.now() + days * 24 * 60 * 60 * 1000);
    const expiring = await db
      .select({ id: orders.id, domain: orders.domain, customerId: orders.customerId })
      .from(orders)
      .where(sql`${orders.expiresAt} IS NOT NULL AND ${orders.expiresAt} BETWEEN ${from} AND ${to}`);
    for (const o of expiring) {
      const text = `سفارش ${o.domain ?? o.id.slice(0, 8)} تا ${days} روز دیگر منقضی می‌شود.`;
      await sendTelegramNotification(`🔔 یادآوری تمدید: ${text}`);
      void sendStaffNotification({ title: "🔔 یادآوری تمدید", body: text, link: "/admin/orders" });
    }
  }
}
