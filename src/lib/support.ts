import { and, count, desc, eq, ilike, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { notificationLogs, supportTickets, ticketReplies, users, siteSettings } from "@/db/schema";
import { newId } from "@/lib/auth";
import { notifyAdminsInBackground } from "@/lib/realtime";
import { htmlTemplate } from "@/lib/email";
import { getEmailProvider, getSmsProviderFor } from "@/lib/notifications/registry";
import { SETTINGS_ID } from "@/lib/settings";
import { claimTaskForSupportRef, completeTaskForSupportRef, createTaskFromTicket } from "@/lib/tasks";
import { auditLogInBackground } from "@/lib/audit";

async function sendTicketEmail(params: { to: string; subject: string; html: string; event: string }) {
  const provider = await getEmailProvider();
  if (!provider) {
    console.log(`[DEV-EMAIL] (${params.event}) ${params.to}: ${params.subject}`);
    return;
  }
  const result = await provider.send({ to: params.to, subject: params.subject, html: params.html });
  await db.insert(notificationLogs).values({
    id: newId(),
    channel: "EMAIL",
    provider: provider.key,
    event: params.event,
    recipient: params.to,
    subject: params.subject,
    body: params.html,
    status: result.success ? "SENT" : "FAILED",
    errorMessage: result.error,
    attempts: 1,
    sentAt: result.success ? new Date() : undefined,
  });
}

/**
 * پیامک کوتاه اطلاع‌رسانی به مشتری وقتی تیم پشتیبانی به تیکتش پاسخ می‌دهد.
 * کنار sendTicketEmail (نه به‌جای آن) اجرا می‌شود چون بعضی مشتری‌ها ایمیل را
 * دیر می‌بینند ولی پیامک بلافاصله می‌رسد. اگر هیچ Provider پیامکی پیکربندی
 * نشده باشد، بی‌سروصدا رد می‌شویم (نه throw) — دقیقاً مثل رفتار ایمیل بالا.
 */
async function sendTicketReplySms(params: { to: string; ticketShortId: string; subject: string }) {
  // پاسخ تیکت یک اطلاع‌رسانی سفارش/خدمات‌مشتری است (نه تبلیغاتی، نه OTP)،
  // پس از همان خط اختصاصی «اطلاع‌رسانی سفارش» استفاده می‌کند.
  const provider = await getSmsProviderFor("ORDER");
  if (!provider) {
    console.log(`[DEV-SMS] (SUPPORT_TICKET_REPLY_SMS) ${params.to}: پاسخ تیکت #${params.ticketShortId}`);
    return;
  }
  const text = `پاسخ جدید برای تیکت #${params.ticketShortId} («${params.subject}») ثبت شد. برای مشاهده به پنل کاربری مراجعه کنید.`;
  const result = await provider.send({ to: params.to, text });
  await db.insert(notificationLogs).values({
    id: newId(),
    channel: "SMS",
    provider: provider.key,
    event: "SUPPORT_TICKET_REPLY_SMS",
    recipient: params.to,
    body: text,
    status: result.success ? "SENT" : "FAILED",
    errorMessage: result.error,
    attempts: 1,
    sentAt: result.success ? new Date() : undefined,
  });
}

export type TicketStatus = "OPEN" | "ANSWERED" | "CLOSED";
export type TicketPriority = "LOW" | "NORMAL" | "HIGH" | "URGENT";

export const TICKET_STATUS_LABELS: Record<TicketStatus, string> = {
  OPEN: "باز",
  ANSWERED: "پاسخ داده شده",
  CLOSED: "بسته شده",
};

export const TICKET_PRIORITY_LABELS: Record<TicketPriority, string> = {
  LOW: "کم",
  NORMAL: "عادی",
  HIGH: "بالا",
  URGENT: "فوری",
};

export async function createTicket(params: {
  customerId: string;
  orderId?: string;
  subject: string;
  message: string;
  priority?: TicketPriority;
}): Promise<string> {
  const ticketId = newId();
  await db.insert(supportTickets).values({
    id: ticketId,
    customerId: params.customerId,
    orderId: params.orderId,
    subject: params.subject,
    message: params.message,
    priority: params.priority || "NORMAL",
  });

  // اعلان زنده‌ی ادمین‌ها — تیکت جدید همیشه برای تیم پشتیبانی مهم است.
  notifyAdminsInBackground({
    type: "new_ticket",
    title: `تیکت جدید: ${params.subject}`,
    body: params.message.slice(0, 140),
    link: `/admin/support`,
    refType: "ticket",
    refId: ticketId,
  });

  // اتوماسیون پشتیبانی ↔ تسک‌ها (نسخه ۲.۰.۳): تیکت جدید بلافاصله در «تسک‌های
  // جدید» ظاهر می‌شود؛ شناسه‌ی مشتری هم برای پروفایل CRM لازم است.
  void (async () => {
    try {
      const [customer] = await db.select({ name: users.name }).from(users).where(eq(users.id, params.customerId)).limit(1);
      await createTaskFromTicket({
        ticketId,
        customerName: customer?.name ?? "مشتری",
        subject: params.subject,
        priority: params.priority || "NORMAL",
      });
    } catch (error) {
      console.error("[support-tasks] ticket task creation failed", error);
    }
  })();

  const [user, settings] = await Promise.all([
    db.select().from(users).where(eq(users.id, params.customerId)).limit(1),
    db.select().from(siteSettings).where(eq(siteSettings.id, SETTINGS_ID)).limit(1),
  ]);

  if (user[0] && settings[0]) {
    const html = htmlTemplate(`
      <div class="header"><h1>درخواست پشتیبانی شما ثبت شد</h1></div>
      <p>سلام <strong>${user[0].name}</strong>،</p>
      <p>تیکت شماره <strong>#${ticketId.slice(0, 8)}</strong> با موضوع "<strong>${params.subject}</strong>" ثبت شده است.</p>
      <div class="alert success">
        <strong>وضعیت:</strong> منتظر بررسی<br/>
        <strong>اولویت:</strong> ${TICKET_PRIORITY_LABELS[params.priority || "NORMAL"]}
      </div>
      <p><strong>پیام شما:</strong></p>
      <p style="background: #f1f5f9; padding: 12px; border-radius: 8px; white-space: pre-wrap;">${params.message}</p>
      <p>ما در اسرع وقت به شما پاسخ خواهیم داد.</p>
      <a href="${process.env.NEXT_PUBLIC_SITE_URL || "https://zenoxweb.ir"}/account/tickets/${ticketId}" class="btn">مشاهده تیکت</a>
    `);

    await sendTicketEmail({
      to: user[0].email,
      subject: `تیکت پشتیبانی #${ticketId.slice(0, 8)} - ${params.subject}`,
      html,
      event: "SUPPORT_TICKET_CREATED",
    });
  }

  return ticketId;
}

export async function replyToTicket(params: {
  ticketId: string;
  senderId: string;
  message: string;
  isStaff: boolean;
}): Promise<string> {
  // تیکتی که با دکمه‌ی «پایان تیکت» بسته شده، برای همیشه بسته است — نه
  // مشتری و نه تیم پشتیبانی نمی‌توانند دوباره در آن پیام بدهند. این چک باید
  // همین‌جا (در هسته‌ی منطق) باشد، نه فقط در UI، وگرنه با فراخوانی مستقیم
  // server action می‌شد این محدودیت را دور زد.
  const [existing] = await db.select().from(supportTickets).where(eq(supportTickets.id, params.ticketId)).limit(1);
  if (existing?.status === "CLOSED") {
    throw new Error("این تیکت برای همیشه بسته شده و امکان ارسال پیام جدید در آن وجود ندارد.");
  }

  const replyId = newId();
  await db.insert(ticketReplies).values({
    id: replyId,
    ticketId: params.ticketId,
    senderId: params.senderId,
    message: params.message,
    isStaff: params.isStaff,
  });

  await db
    .update(supportTickets)
    .set({
      status: "ANSWERED",
      updatedAt: new Date(),
    })
    .where(eq(supportTickets.id, params.ticketId));

  // اتوماسیون: اولین پاسخ کارشناس، تسکِ تیکت را برای همان کارشناس شروع می‌کند.
  if (params.isStaff) {
    void claimTaskForSupportRef({ supportRef: params.ticketId, actorId: params.senderId });
  }

  // اعلان زنده‌ی پاسخ جدید تیکت — برای همه‌ی ادمین‌ها (چه پاسخ مشتری باشد چه
  // همکار دیگری؛ ادمینی که تیکت را پیگیری می‌کند باید فوری بداند).
  notifyAdminsInBackground({
    type: "new_ticket_message",
    title: params.isStaff ? "پاسخ پشتیبانی روی تیکت ثبت شد" : "پیام جدید مشتری روی تیکت",
    body: params.message.slice(0, 140),
    link: `/admin/support`,
    refType: "ticket",
    refId: params.ticketId,
  });

  const [ticket, sender] = await Promise.all([
    db.select().from(supportTickets).where(eq(supportTickets.id, params.ticketId)).limit(1),
    db.select().from(users).where(eq(users.id, params.senderId)).limit(1),
  ]);

  if (ticket[0]) {
    const recipientId = params.isStaff ? ticket[0].customerId : undefined;
    if (recipientId) {
      const [recipient] = await Promise.all([
        db.select().from(users).where(eq(users.id, recipientId)).limit(1),
      ]);

      if (recipient[0]) {
        const html = htmlTemplate(`
          <div class="header"><h1>پاسخ جدید برای تیکت شما</h1></div>
          <p>سلام <strong>${recipient[0].name}</strong>،</p>
          <p>پاسخ جدیدی برای تیکت <strong>#${params.ticketId.slice(0, 8)}</strong> ثبت شده است.</p>
          <p><strong>پاسخ از:</strong> ${sender[0]?.name || "تیم پشتیبانی"}</p>
          <p><strong>محتوا:</strong></p>
          <div style="background: #f1f5f9; padding: 12px; border-radius: 8px; white-space: pre-wrap;">${params.message}</div>
          <a href="${process.env.NEXT_PUBLIC_SITE_URL || "https://zenoxweb.ir"}/account/tickets/${params.ticketId}" class="btn">مشاهده تیکت</a>
        `);

        await sendTicketEmail({
          to: recipient[0].email,
          subject: `پاسخ جدید: تیکت #${params.ticketId.slice(0, 8)} - ${ticket[0].subject}`,
          html,
          event: "SUPPORT_TICKET_REPLY",
        });

        // پیامک کوتاه هم علاوه بر ایمیل بالا ارسال می‌شود (نه به‌جایش) — مطابق
        // توضیح sendTicketReplySms، چون بعضی مشتری‌ها ایمیل را دیر می‌بینند.
        // isStaff بالا تضمین کرده این فقط وقتی است که پاسخ از طرف تیم
        // پشتیبانی برای مشتری است، نه برعکس.
        // نسخه ۳.۶ — کاربر گوگل ممکن است هنوز شماره نداشته باشد؛ بدون شماره
        // پیامک ارسال نمی‌شود (ایمیل بالا مستقلاً رفته است).
        if (recipient[0].phone) {
          await sendTicketReplySms({
            to: recipient[0].phone,
            ticketShortId: params.ticketId.slice(0, 8),
            subject: ticket[0].subject,
          });
        }
      }
    }
  }

  return replyId;
}

export async function getTicket(ticketId: string, userId?: string, isStaff = false) {
  const ticket = await db
    .select()
    .from(supportTickets)
    .where(eq(supportTickets.id, ticketId))
    .limit(1);

  if (!ticket[0]) return null;
  // فقط برای کاربر عادی (غیر staff) مالکیت را چک می‌کنیم؛ اعضای تیم پشتیبانی
  // باید بتوانند تیکت هر مشتری را ببینند. قبلاً این چک برای همه (از جمله
  // staff) اجرا می‌شد که باعث می‌شد پنل ادمین هرگز نتواند تیکت مشتریان را باز
  // کند (چون customerId هرگز برابر آیدی کارمند نیست).
  if (!isStaff && userId && ticket[0].customerId !== userId) return null;

  const [customer, replies] = await Promise.all([
    db.select().from(users).where(eq(users.id, ticket[0].customerId)).limit(1),
    db.select().from(ticketReplies).where(eq(ticketReplies.ticketId, ticketId)).orderBy(desc(ticketReplies.createdAt)),
  ]);

  const repliesWithSender = await Promise.all(
    replies.map(async (r) => {
      const [sender] = await db.select().from(users).where(eq(users.id, r.senderId)).limit(1);
      return { ...r, sender: sender?.name || "Unknown" };
    }),
  );

  return { ticket: ticket[0], customer: customer[0], replies: repliesWithSender.reverse() };
}

export async function getCustomerTickets(customerId: string) {
  return db
    .select()
    .from(supportTickets)
    .where(eq(supportTickets.customerId, customerId))
    .orderBy(desc(supportTickets.updatedAt));
}

export async function getAllTickets() {
  const rows = await db
    .select({
      ticket: supportTickets,
      customer: users,
    })
    .from(supportTickets)
    .innerJoin(users, eq(supportTickets.customerId, users.id))
    .orderBy(desc(supportTickets.updatedAt));

  return rows.map((r) => ({ ...r.ticket, customerName: r.customer.name, customerEmail: r.customer.email }));
}

/* ------------------------- اینباکس تیکت‌های پنل پشتیبانی ------------------------- */

export type TicketInboxFilters = {
  /** OPEN | ANSWERED | CLOSED — بدون مقدار یعنی همه */
  status?: string;
  /** LOW | NORMAL | HIGH | URGENT — بدون مقدار یعنی همه */
  priority?: string;
  /** جستجو در موضوع تیکت و نام مشتری */
  q?: string;
  /** newest (پیش‌فرض) | oldest | priority */
  sort?: string;
};

const VALID_STATUSES = new Set(["OPEN", "ANSWERED", "CLOSED"]);
const VALID_PRIORITIES = new Set(["LOW", "NORMAL", "HIGH", "URGENT"]);

export type TicketInboxRow = {
  id: string;
  subject: string;
  status: string;
  priority: string;
  createdAt: Date;
  updatedAt: Date;
  customerName: string;
  customerEmail: string;
  replyCount: number;
  lastReplyAt: Date | null;
};

/**
 * لیست تیکت‌ها با فیلتر/جستجو/مرتب‌سازی — منبع تغذیه‌ی اینباکس /support/tickets.
 * برخلاف getAllTickets (که همه‌چیز را می‌خواند) این تابع فیلترها را داخل SQL
 * اعمال می‌کند و شمارش پاسخ‌ها را هم می‌آورد تا UI ردیف‌ها غنی باشد.
 */
export async function listSupportTickets(filters: TicketInboxFilters): Promise<TicketInboxRow[]> {
  const conds = [];
  if (filters.status && VALID_STATUSES.has(filters.status)) {
    conds.push(eq(supportTickets.status, filters.status));
  }
  if (filters.priority && VALID_PRIORITIES.has(filters.priority)) {
    conds.push(eq(supportTickets.priority, filters.priority));
  }
  const q = (filters.q ?? "").trim();
  if (q.length > 0) {
    conds.push(or(ilike(supportTickets.subject, `%${q}%`), ilike(users.name, `%${q}%`))!);
  }
  const where = conds.length > 0 ? and(...conds) : undefined;

  const priorityOrder = sql`case ${supportTickets.priority}
    when 'URGENT' then 4 when 'HIGH' then 3 when 'NORMAL' then 2 else 1 end`;
  const order =
    filters.sort === "oldest"
      ? [sql`${supportTickets.createdAt} asc`]
      : filters.sort === "priority"
        ? [sql`${priorityOrder} desc`, sql`${supportTickets.updatedAt} desc`]
        : [sql`${supportTickets.updatedAt} desc`];

  const rows = await db
    .select({
      ticket: supportTickets,
      customerName: users.name,
      customerEmail: users.email,
      replyCount: count(ticketReplies.id),
      lastReplyAt: sql<Date | null>`max(${ticketReplies.createdAt})`,
    })
    .from(supportTickets)
    .innerJoin(users, eq(supportTickets.customerId, users.id))
    .leftJoin(ticketReplies, eq(ticketReplies.ticketId, supportTickets.id))
    .where(where)
    .groupBy(supportTickets.id, users.id)
    .orderBy(...order)
    .limit(300);

  return rows.map((r) => ({
    id: r.ticket.id,
    subject: r.ticket.subject,
    status: r.ticket.status,
    priority: r.ticket.priority,
    createdAt: r.ticket.createdAt,
    updatedAt: r.ticket.updatedAt,
    customerName: r.customerName,
    customerEmail: r.customerEmail,
    replyCount: r.replyCount,
    lastReplyAt: r.lastReplyAt,
  }));
}

/** شمارشگر نوار فیلتر: تعداد تیکت به تفکیک وضعیت (بدون توجه به فیلتر فعلی). */
export async function getTicketStatusCounts(): Promise<Record<string, number>> {
  const rows = await db
    .select({ status: supportTickets.status, n: count() })
    .from(supportTickets)
    .groupBy(supportTickets.status);
  const out: Record<string, number> = { OPEN: 0, ANSWERED: 0, CLOSED: 0 };
  for (const r of rows) out[r.status] = r.n;
  return out;
}

/**
 * پایان دائمی یک تیکت — جایگزین updateTicketStatus قبلی (که یک select با
 * وضعیت‌های قابل‌تغییر بود). این عملیات یک‌طرفه است: پس از این، status
 * همیشه CLOSED می‌ماند و replyToTicket دیگر اجازه‌ی پیام جدید نمی‌دهد. هم
 * تیم پشتیبانی (staff) و هم خودِ مشتریِ صاحب تیکت می‌توانند این دکمه را
 * بزنند؛ closedByName برای شفافیت در تاریخچه ثبت می‌شود.
 */
export async function closeTicketPermanently(ticketId: string, closedByName: string, closedById?: string): Promise<void> {
  await db
    .update(supportTickets)
    .set({ status: "CLOSED", closedAt: new Date(), closedByName, updatedAt: new Date() })
    .where(eq(supportTickets.id, ticketId));

  // اتوماسیون: بستن تیکت، تسکِ متناظرش را در ستون «انجام شد» می‌گذارد + لاگ.
  void completeTaskForSupportRef({ supportRef: ticketId });
  auditLogInBackground({
    actorId: closedById ?? null,
    actorName: closedByName,
    action: "TICKET_CLOSED",
    entityType: "ticket",
    entityId: ticketId,
    details: { label: "بستن تیکت" },
  });
}
