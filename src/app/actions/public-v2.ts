"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { db } from "@/db";
import { consultationRequests, chatThreads, chatMessages } from "@/db/schema";
import { getCurrentUser, newId } from "@/lib/auth";
import { checkRateLimit, clientIpFromHeaders } from "@/lib/rate-limit";
import { notifyAdminsInBackground } from "@/lib/realtime";
import { consumeOtp, isRateLimited, issueOtp } from "@/lib/otp";
import { createTicket } from "@/lib/support";
import { auditLogInBackground } from "@/lib/audit";
import { SERVICE_PAGE_IDS } from "@/lib/service-pages";
import { createTaskFromChat, claimTaskForSupportRef, completeTaskForSupportRef, createTaskFromConsultation } from "@/lib/tasks";

const normalizePhone = (p: string) => p.replace(/\s|-/g, "").trim();

export type ConsultationOtpState = { ok: boolean; message: string; step?: "FORM" | "VERIFY"; phone?: string; draft?: Record<string, string> };

/**
 * مرحله‌ی ۱ درخواست مشاوره (فاز ۲.۰.۱ — ضد اسپم): اعتبارسنجی فیلدها + ارسال
 * کد تایید به شماره. اطلاعات فرم برای اینکه کاربر مجبور به پر کردن دوباره
 * نباشد به‌صورت draft در state برمی‌گردد (بدون هیچ داده‌ی حساس — فقط متنی
 * که خودش تایپ کرده) و در مرحله‌ی آخر با consumeOtp ثبت نهایی می‌شود.
 * محدودیت نرخ از همان زیرساخت OTP (isRateLimited) می‌آید.
 */
export async function requestConsultationOtpAction(
  _prev: ConsultationOtpState,
  formData: FormData,
): Promise<ConsultationOtpState> {
  const name = String(formData.get("name") ?? "").trim();
  const phone = normalizePhone(String(formData.get("phone") ?? ""));
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const serviceKind = String(formData.get("serviceKind") ?? "WEBSITE");
  const message = String(formData.get("message") ?? "").trim();
  const preferredTime = String(formData.get("preferredTime") ?? "").trim();
  // نسخه ۴.۰.۱ — صفحه‌ی مبدأ (اسلاگ /services/*)؛ فقط مقدار مجاز ذخیره می‌شود.
  const sourcePageRaw = String(formData.get("sourcePage") ?? "").trim();
  const sourcePage = SERVICE_PAGE_IDS.some((id) => id === sourcePageRaw) ? sourcePageRaw : "";
  // honeypot — مثل فرم تماس
  const website = String(formData.get("website") ?? "");

  if (website) return { ok: true, message: "درخواست شما ثبت شد.", step: "VERIFY" };
  if (name.length < 3) return { ok: false, message: "نام باید حداقل ۳ کاراکتر باشد." };
  if (!/^09\d{9}$/.test(phone)) return { ok: false, message: "شماره موبایل معتبر نیست." };
  if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return { ok: false, message: "ایمیل معتبر نیست." };
  if (message.length < 10) return { ok: false, message: "توضیح درخواست را کمی کامل‌تر بنویسید (حداقل ۱۰ کاراکتر)." };

  const limit = await isRateLimited(`consult:${phone}`);
  if (limit.limited) return { ok: false, message: limit.message };

  try {
    await issueOtp(`consult:${phone}`, "PHONE");
  } catch {
    return { ok: false, message: "ارسال کد تایید ناموفق بود. چند لحظه دیگر دوباره تلاش کنید." };
  }

  return {
    ok: true,
    step: "VERIFY",
    phone,
    message: `کد تایید به ${phone} پیامک شد.`,
    draft: { name, phone, email, serviceKind, message, preferredTime, sourcePage },
  };
}

/**
 * مرحله‌ی ۲ (ثبت نهایی): کد تایید مصرف می‌شود و فقط با consumeOtp موفق رکورد
 * درج می‌گردد — یعنی حتی اگر کسی Server Action را مستقیم صدا بزند، بدون کد
 * پیامکی معتبر هیچ درخواستی ثبت نمی‌شود (اعتبارسنجی سرور، نه فقط UI).
 */
export async function submitConsultationAction(
  _prev: ConsultationOtpState,
  formData: FormData,
): Promise<ConsultationOtpState> {
  const name = String(formData.get("name") ?? "").trim();
  const phone = normalizePhone(String(formData.get("phone") ?? ""));
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const serviceKind = String(formData.get("serviceKind") ?? "WEBSITE");
  const message = String(formData.get("message") ?? "").trim();
  const preferredTime = String(formData.get("preferredTime") ?? "").trim();
  const sourcePageRaw = String(formData.get("sourcePage") ?? "").trim();
  const sourcePage = SERVICE_PAGE_IDS.some((id) => id === sourcePageRaw) ? sourcePageRaw : "";
  const code = String(formData.get("code") ?? "").trim();
  const website = String(formData.get("website") ?? "");

  if (website) return { ok: true, message: "درخواست شما ثبت شد." };
  if (name.length < 3 || !/^09\d{9}$/.test(phone) || message.length < 10) {
    return { ok: false, message: "اطلاعات ناقص است — از ابتدا فرم را پر کنید." };
  }
  if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return { ok: false, message: "ایمیل معتبر نیست." };
  if (!code) return { ok: false, step: "VERIFY", message: "کد تایید پیامک‌شده را وارد کنید." };

  const valid = await consumeOtp(`consult:${phone}`, code);
  if (!valid) {
    return {
      ok: false,
      step: "VERIFY",
      message: "کد وارد شده نامعتبر یا منقضی شده است.",
      draft: { name, phone, email, serviceKind, message, preferredTime, sourcePage },
    };
  }

  const user = await getCurrentUser();
  const id = newId();
  await db.insert(consultationRequests).values({
    id,
    name,
    phone,
    email,
    serviceKind,
    sourcePage,
    message,
    preferredTime,
    userId: user?.id ?? null,
    // ضد اسپم: فقط در این مسیر (با کد تایید موفق) true می‌شود
    phoneVerified: true,
  });

  notifyAdminsInBackground({
    type: "consultation_new",
    title: `درخواست مشاوره جدید (تاییدشده): ${name}`,
    body: phone,
    link: "/support/consultations",
    refType: "consultation",
    refId: id,
  });

  // اتوماسیون پشتیبانی ↔ تسک‌ها: درخواست مشاوره جدید بلافاصله در «تسک‌های جدید» ظاهر می‌شود.
  void createTaskFromConsultation({ consultId: id, name, phone, kind: serviceKind });

  return {
    ok: true,
    message: "درخواست شما ثبت شد. کارشناس ما در اولین فرصت (ساعات کاری) با شما تماس می‌گیرد.",
  };
}

export type ChatState = { ok: boolean; message: string; threadId?: string };

/** سقف طول پیام چت — هم برای پایگاه‌داده و هم برای جلوگیری از DoS حافظه. */
const MAX_CHAT_BODY = 2000;
const MAX_CHAT_NAME = 80;
const MAX_CHAT_CONTACT = 120;

/** IP فعلی درخواست برای محدودیت نرخ در Server Action. */
async function actionClientIp(): Promise<string> {
  return clientIpFromHeaders(await headers());
}

/** شروع مکالمه چت (ویجت گوشه سایت) — مهمان هم می‌تواند */
export async function startChatAction(
  _prev: ChatState,
  formData: FormData,
): Promise<ChatState> {
  const name = String(formData.get("name") ?? "").trim().slice(0, MAX_CHAT_NAME) || "مهمان";
  const contact = String(formData.get("contact") ?? "").trim().slice(0, MAX_CHAT_CONTACT);
  const body = String(formData.get("body") ?? "").trim();

  if (body.length < 2) return { ok: false, message: "پیام را بنویسید." };
  if (body.length > MAX_CHAT_BODY) return { ok: false, message: "پیام بیش از حد طولانی است." };

  // نسخه ۳.۲.۲ — ساخت مکالمه‌ی مهمان بدون هیچ محدودیتی بود؛ هر اسکریپتی
  // می‌توانست هزاران ردیف و اعلان ادمین بسازد. ۶ مکالمه در ۱۰ دقیقه برای
  // یک IP کافی است و کاربر واقعی را اذیت نمی‌کند.
  const ip = await actionClientIp();
  const limit = checkRateLimit(`chat-start:${ip}`, 6, 10 * 60_000);
  if (!limit.allowed) {
    return { ok: false, message: "تعداد گفتگوهای جدید زیاد است؛ چند دقیقه دیگر دوباره تلاش کنید." };
  }

  const user = await getCurrentUser();
  const threadId = newId();
  await db.insert(chatThreads).values({
    id: threadId,
    visitorName: user?.name ?? name,
    visitorContact: contact,
    userId: user?.id ?? null,
    status: "OPEN",
  });
  await db.insert(chatMessages).values({
    id: newId(),
    threadId,
    sender: "VISITOR",
    body,
  });

  notifyAdminsInBackground({
    type: "chat_new",
    title: `چت جدید: ${user?.name ?? name}`,
    body: body.slice(0, 80),
    link: `/support/chat/${threadId}`,
    refType: "chat",
    refId: threadId,
  });

  // اتوماسیون: گفتگوی جدید در صف تسک‌های پشتیبانی هم ظاهر می‌شود.
  void createTaskFromChat({ threadId, visitorName: user?.name ?? name, preview: body });

  return { ok: true, message: "پیام شما ارسال شد.", threadId };
}

/* ========================================================================= */
/* درخواست‌های مشاوره — عملیات تیم پشتیبانی (نسخه ۲.۰.۲)                      */
/* ========================================================================= */

export type ConsultationActionState = { ok: boolean; message: string };

/**
 * تغییر وضعیت درخواست مشاوره + یادداشت داخلی — از پنل پشتیبانی
 * (/support/consultations). تا پیش از این آن صفحه فقط جدول خواندنی بود و
 * تغییر وضعیت هیچ مسیری نداشت. requireSupportAgent یعنی SUPPORT/ADMIN/OWNER.
 */
export async function updateConsultationStatusAction(
  _prev: ConsultationActionState,
  formData: FormData,
): Promise<ConsultationActionState> {
  const user = await getCurrentUser();
  if (!user || !["SUPPORT", "ADMIN", "OWNER"].includes(user.role)) {
    return { ok: false, message: "دسترسی ندارید." };
  }

  const id = String(formData.get("id") ?? "").trim();
  const status = String(formData.get("status") ?? "").trim();
  const adminNote = String(formData.get("adminNote") ?? "").trim();

  if (!id) return { ok: false, message: "درخواست پیدا نشد." };
  const validStatuses = ["NEW", "CONTACTED", "DONE", "CLOSED"] as const;
  if (!validStatuses.includes(status as (typeof validStatuses)[number])) {
    return { ok: false, message: "وضعیت نامعتبر است." };
  }

  const rows = await db
    .select({ id: consultationRequests.id })
    .from(consultationRequests)
    .where(eq(consultationRequests.id, id))
    .limit(1);
  if (!rows[0]) return { ok: false, message: "درخواست پیدا نشد." };

  await db
    .update(consultationRequests)
    .set({
      status: status as (typeof validStatuses)[number],
      adminNote,
      handledAt: status === "DONE" || status === "CLOSED" ? new Date() : null,
    })
    .where(eq(consultationRequests.id, id));

  // اتوماسیون + لاگ (نسخه ۲.۰.۳):
  //  - CONTACTED یعنی کارشناس کار را شروع کرده → تسک برای همان کارشناس claim می‌شود
  //  - DONE/CLOSED یعنی کار تمام است → تسک به ستون «انجام شد» می‌رود
  if (status === "CONTACTED") {
    void claimTaskForSupportRef({ consultRef: id, actorId: user.id });
  } else if (status === "DONE" || status === "CLOSED") {
    void completeTaskForSupportRef({ consultRef: id });
  }
  auditLogInBackground({
    actorId: user.id,
    actorName: user.name,
    action: "CONSULTATION_STATUS_CHANGED",
    entityType: "consultation",
    entityId: id,
    details: { label: "تغییر وضعیت درخواست مشاوره", to: status },
  });

  revalidatePath("/support/consultations");
  revalidatePath("/support");
  return { ok: true, message: "وضعیت درخواست به‌روزرسانی شد." };
}

/** ارسال پیام بعدی در همان مکالمه */
export async function sendChatMessageAction(
  _prev: ChatState,
  formData: FormData,
): Promise<ChatState> {
  const threadId = String(formData.get("threadId") ?? "");
  const body = String(formData.get("body") ?? "").trim();
  if (!threadId || body.length < 1) return { ok: false, message: "پیام خالی است." };
  if (body.length > MAX_CHAT_BODY) return { ok: false, message: "پیام بیش از حد طولانی است." };

  const rows = await db.select().from(chatThreads).where(eq(chatThreads.id, threadId)).limit(1);
  const thread = rows[0];
  if (!thread) return { ok: false, message: "مکالمه پیدا نشد." };

  // نسخه ۳.۲.۲ — IDOR: هر کسی با دانستن threadId می‌توانست در مکالمه‌ی
  // دیگران پیام بگذارد. مکالمه‌ی وصل‌شده به حساب فقط برای صاحبش؛ مکالمه‌ی
  // مهمان همان الگوی capability (شناسه‌ی تصادفی) را دارد.
  const user = await getCurrentUser();
  if (thread.userId && thread.userId !== user?.id) {
    return { ok: false, message: "مکالمه پیدا نشد." };
  }
  if (thread.status === "CLOSED") {
    return { ok: false, message: "این گفتگو بسته شده است — گفتگوی جدیدی شروع کنید.", threadId };
  }

  const ip = await actionClientIp();
  const limit = checkRateLimit(`chat-send:${threadId}:${ip}`, 20, 60_000);
  if (!limit.allowed) {
    return { ok: false, message: "تعداد پیام‌ها زیاد است؛ چند لحظه صبر کنید." };
  }

  await db.insert(chatMessages).values({ id: newId(), threadId, sender: "VISITOR", body });
  await db
    .update(chatThreads)
    .set({ lastMessageAt: new Date(), status: "OPEN" })
    .where(eq(chatThreads.id, threadId));

  return { ok: true, message: "ارسال شد.", threadId };
}

/**
 * بستن گفتگو توسط کارشناس پشتیبانی (نسخه ۲.۰.۳):
 *  - گفتگو status=CLOSED می‌گیرد و دیگر هیچ‌کس (نه بازدیدکننده، نه کارشناس) نمی‌تواند در آن پیام بدهد.
 *  - تسکِ خودکارِ همین گفتگو به‌صورت خودکار «انجام شد» می‌شود.
 *  - برای مخاطب لاگین‌شده، تعامل CRM هم ثبت می‌شود تا تایم‌لاین پروفایل کامل بماند.
 *  - عملیات در لاگ فعالیت (/support/activity) ثبت می‌شود.
 */
export async function closeChatThreadAction(
  _prev: ConsultationActionState,
  formData: FormData,
): Promise<ConsultationActionState> {
  const user = await getCurrentUser();
  if (!user || !["SUPPORT", "ADMIN", "OWNER"].includes(user.role)) {
    return { ok: false, message: "دسترسی ندارید." };
  }
  const threadId = String(formData.get("threadId") ?? "").trim();
  if (!threadId) return { ok: false, message: "گفتگو پیدا نشد." };

  const rows = await db.select().from(chatThreads).where(eq(chatThreads.id, threadId)).limit(1);
  const thread = rows[0];
  if (!thread) return { ok: false, message: "گفتگو پیدا نشد." };
  if (thread.status === "CLOSED") return { ok: true, message: "این گفتگو قبلاً بسته شده است." };

  await db
    .update(chatThreads)
    .set({ status: "CLOSED", lastMessageAt: new Date() })
    .where(eq(chatThreads.id, threadId));

  // اتوماسیون: بستن گفتگو = اتمام تسک + تعامل CRM (برای مخاطب لینک‌شده).
  void completeTaskForSupportRef({ chatRef: threadId });
  if (thread.userId) {
    void (async () => {
      try {
        const customer = (
          await db.execute(
            // بدون import سنگین crm.ts — کوئری مستقیم برای یافتن پروفایل متصل
            (await import("drizzle-orm")).sql`SELECT id FROM crm_customers WHERE linked_user_id = ${thread.userId} LIMIT 1`,
          )
        ).rows[0] as { id: string } | undefined;
        if (customer) {
          const { addInteraction } = await import("@/lib/crm");
          await addInteraction(user, {
            customerId: customer.id,
            type: "CHAT",
            summary: `گفتگوی آنلاین (${thread.visitorName}) توسط ${user.name} بسته شد.`,
          });
        }
      } catch (error) {
        console.error("[support-tasks] chat crm interaction failed", error);
      }
    })();
  }

  auditLogInBackground({
    actorId: user.id,
    actorName: user.name,
    action: "CHAT_CLOSED",
    entityType: "chat",
    entityId: threadId,
    details: { label: "بستن گفتگوی چت", visitor: thread.visitorName },
  });

  revalidatePath("/support/chat");
  revalidatePath(`/support/chat/${threadId}`);
  revalidatePath("/support");
  return { ok: true, message: "گفتگو بسته شد و تسک آن تمام شد." };
}

export type ConvertChatState = { ok: boolean; message: string; ticketId?: string };

/**
 * تبدیل گفتگوی چت به تیکت پشتیبانی — عمداً فقط برای کاربر لاگین‌شده.
 *
 * رفع باگ «پیام تبدیل به تیکت شده»: تا پیش از این ویجت بعد از ۲ دقیقه بی‌
 * پاسخی می‌گفت «پیامت به‌صورت تیکت ثبت شده» ولی هیچ تیکتی ساخته نمی‌شد و
 * پیام مهمان فقط در صندوق چت می‌ماند. حالا:
 *  - کاربر لاگین‌شده: پیامِ بی‌پاسخی تبدیل به تیکتِ واقعی می‌شود (شامل کل
 *    تاریخچه‌ی گفتگو) و badge «ادامه در تیکت #...» می‌گیرد.
 *  - مهمان (بدون حساب): تیکت نمی‌سازیم چون تیکت صاحب حساب می‌خواهد و ساختن
 *    حساب از این مسیر ممکن نیست؛ متن hint صادقانه به «فرم مشاوره» اشاره
 *    می‌کند (اصلاح متن در ChatWidget).
 * تبدیل idempotent است: اگر این گفتگو قبلاً تبدیل شده باشد، همان تیکت قبلی
 * برمی‌گردد (chat_threads.converted_ticket_id).
 */
export async function convertChatToTicketAction(
  threadId: string,
): Promise<ConvertChatState> {
  const user = await getCurrentUser();
  if (!user) {
    return { ok: false, message: "برای تبدیل گفتگو به تیکت، ابتدا وارد حساب شوید." };
  }
  if (!threadId) return { ok: false, message: "گفتگو پیدا نشد." };

  const rows = await db.select().from(chatThreads).where(eq(chatThreads.id, threadId)).limit(1);
  const thread = rows[0];
  if (!thread) return { ok: false, message: "گفتگو پیدا نشد." };

  // مالکیت (نسخه ۳.۲.۲): فقط صاحب همان مکالمه. پیش از این مکالمه‌ی مهمان
  // (userId=null) را هر کاربر لاگین‌شده‌ای می‌توانست تبدیل کند و کل تاریخچه‌ی
  // گفتگوی آن مهمان را در تیکت خودش بخواند — IDOR واقعی. مهمان بدون حساب
  // تیکت نمی‌سازد (راهنمای فرم مشاوره در ویجت).
  if (thread.userId !== user.id) {
    return { ok: false, message: "برای تبدیل این گفتگو به تیکت باید با همان حساب سازنده وارد شوید." };
  }

  // idempotency: قبلاً تبدیل شده؟ همان تیکت را برگردان.
  if (thread.convertedTicketId) {
    return { ok: true, message: "این گفتگو قبلاً به تیکت تبدیل شده است.", ticketId: thread.convertedTicketId };
  }

  // تاریخچه‌ی گفتگو را به متن تیکت اضافه کن تا پشتیبانی همه‌چیز را یک‌جا ببیند.
  const history = await db
    .select()
    .from(chatMessages)
    .where(eq(chatMessages.threadId, threadId));
  const transcript = history
    .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())
    .map((m) => `[${m.sender === "STAFF" ? "پشتیبانی" : "شما"}] ${m.body}`)
    .join("\n");

  const lastVisitor = [...history].reverse().find((m) => m.sender === "VISITOR");
  const ticketId = await createTicket({
    customerId: user.id,
    subject: lastVisitor?.body.slice(0, 60) || `ادامه‌ی گفتگوی آنلاین ${thread.visitorName}`,
    message:
      `این تیکت از گفتگوی چت آنلاین ساخته شده است (مکالمه‌ی ${thread.id.slice(0, 8)}).\n\n` +
      (transcript || "(تاریخچه‌ای ثبت نشده)"),
    priority: "NORMAL",
  });

  await db
    .update(chatThreads)
    .set({ convertedTicketId: ticketId, status: "CLOSED" })
    .where(eq(chatThreads.id, threadId));

  revalidatePath("/support/chat");
  return { ok: true, message: "گفتگو به تیکت تبدیل شد — از پنل کاربری پیگیری کنید.", ticketId };
}
