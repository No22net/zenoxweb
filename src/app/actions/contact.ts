"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { db } from "@/db";
import { contactMessages, notificationLogs } from "@/db/schema";
import { newId, requirePermission } from "@/lib/auth";
import { notifyAdminsInBackground } from "@/lib/realtime";
import { htmlTemplate } from "@/lib/email";
import { getClientIp } from "@/lib/login-security";
import { getEmailProvider } from "@/lib/notifications/registry";
import { getSettings } from "@/lib/settings";
import { checkRateLimit } from "@/lib/rate-limit";

export type ContactActionState = { ok: boolean; message: string };

/**
 * فرار دادن HTML — نسخه ۳.۲.۲
 *
 * نام/موضوع/متن فرم تماس بدون احراز هویت و بدون محدودیت طول بود و مستقیم
 * داخل قالب HTML ایمیل مالک می‌رفت؛ یعنی یک کاربر ناشناس می‌توانست با
 * `<a href=...>` یا تصویر ردیاب، ایمیل «سیستمی» جعل کند. از این نسخه همه‌ی
 * فیلدهای کاربر پیش از قرارگرفتن در HTML فرار داده می‌شوند.
 */
function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

const MAX_CONTACT_MESSAGE = 5000;

function isValidEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

/**
 * فرم عمومی «تماس با ما» — بدون نیاز به ورود به حساب.
 *
 * نسخه ۲.۲.۰ — بازطراحی کامل:
 *  - نام قبلی sendEnamadContactAction بود و کل جریان حول «درخواست اینماد»
 *    نوشته شده بود؛ حالا فرم یک فرم تماس عمومی مدرن با فیلد «موضوع» است.
 *  - گیرنده‌ی ایمیل دیگر هاردکد info@zenoxweb.ir نیست — از تنظیمات سایت
 *    (supportEmail) خوانده می‌شود.
 *
 * دو مسیر مستقل و مکمل هم دارد:
 * ۱. پیام همیشه ابتدا در جدول contactMessages ذخیره می‌شود — یعنی حتی اگر
 *    ارسال ایمیل شکست بخورد یا هنوز SMTP پیکربندی نشده باشد، خودِ پیام از
 *    دست نمی‌رود و از پنل ادمین (/admin/contact-messages) همیشه قابل مشاهده است.
 * ۲. تلاش برای ارسال ایمیل با همان EmailProvider پیکربندی‌شده، که نتیجه‌اش هم
 *    در notification_logs (event مخصوص خودش) لاگ می‌شود تا در صورت شکست، از
 *    بخش «اطلاع‌رسانی» هم قابل ارسال مجدد باشد.
 */
export async function sendContactAction(
  _prev: ContactActionState,
  formData: FormData,
): Promise<ContactActionState> {
  const name = String(formData.get("name") ?? "").trim();
  const email = String(formData.get("email") ?? "").trim();
  const phone = String(formData.get("phone") ?? "").trim();
  const subject = String(formData.get("subject") ?? "").trim();
  const message = String(formData.get("message") ?? "").trim();
  // honeypot: فیلد مخفی که کاربر واقعی هرگز پر نمی‌کند؛ فقط ربات‌های فرم‌پرکن
  // آن را پر می‌کنند. اگر پر شده باشد، بی‌سروصدا موفق وانمود می‌کنیم تا ربات
  // متوجه فیلتر شدن نشود و دوباره تلاش نکند.
  const honeypot = String(formData.get("website") ?? "").trim();

  if (honeypot) {
    return { ok: true, message: "پیام شما با موفقیت ارسال شد." };
  }

  if (name.length < 2) return { ok: false, message: "لطفاً نام خود را وارد کنید." };
  if (!isValidEmail(email)) return { ok: false, message: "ایمیل وارد شده معتبر نیست." };
  if (message.length < 5) return { ok: false, message: "لطفاً پیام خود را کامل‌تر بنویسید." };
  if (
    name.length > 100 ||
    email.length > 254 ||
    phone.length > 30 ||
    subject.length > 200 ||
    message.length > MAX_CONTACT_MESSAGE
  ) {
    return { ok: false, message: "طول یکی از فیلدها بیش از حد مجاز است." };
  }

  // محدودیت نرخ مشترک (با پاک‌سازی خودکار) جای Map بی‌سقف قبلی؛ همان قاعده‌ی
  // «یک پیام در دقیقه از هر IP» حفظ می‌شود.
  const ipKey = await getClientIp();
  const limit = checkRateLimit(`contact:${ipKey}`, 1, 60_000);
  if (!limit.allowed) {
    return { ok: false, message: "لطفاً کمی صبر کنید و دوباره تلاش کنید." };
  }

  // ثبت دائمی پیام در دیتابیس — این بخش مستقل از نتیجه‌ی ارسال ایمیل است و
  // همیشه قبل از تلاش برای ایمیل انجام می‌شود، تا شکست SMTP هرگز باعث گم‌شدن
  // اصل پیام مشتری نشود.
  await db.insert(contactMessages).values({
    id: newId(),
    name,
    email,
    phone,
    subject: subject.slice(0, 200),
    message,
  });
  revalidatePath("/admin/contact-messages");

  const settings = await getSettings();
  const recipient = settings.supportEmail || "info@zenoxweb.ir";

  // اعلان زنده‌ی ادمین‌ها — پیام جدید فرم تماس
  notifyAdminsInBackground({
    type: "new_contact_message",
    title: `پیام تماس جدید از ${name}`,
    body: (subject ? `[${subject}] ` : "") + message.slice(0, 120),
    link: `/admin/contact-messages`,
    refType: "contact",
  });

  const emailProvider = await getEmailProvider();
  const safeSubject = subject.slice(0, 200);
  const emailSubject = safeSubject
    ? `پیام تماس سایت: ${safeSubject}`
    : "پیام جدید از فرم تماس سایت";
  const body = `
    <h1>پیام جدید از فرم تماس سایت</h1>
    <p><b>نام:</b> ${escapeHtml(name)}</p>
    <p><b>ایمیل:</b> ${escapeHtml(email)}</p>
    <p><b>موبایل:</b> ${phone ? escapeHtml(phone) : "وارد نشده"}</p>
    ${safeSubject ? `<p><b>موضوع:</b> ${escapeHtml(safeSubject)}</p>` : ""}
    <p><b>پیام:</b></p>
    <p>${escapeHtml(message).replace(/\n/g, "<br/>")}</p>
    <p style="margin-top:16px;font-size:12px;color:#64748b;">این پیام در پنل ادمین (بخش «پیام‌های تماس») نیز ثبت شده است.</p>
  `;
  const html = htmlTemplate(body);

  if (!emailProvider) {
    // در محیط توسعه یا وقتی هنوز SMTP تنظیم نشده، فقط لاگ می‌کنیم تا فرم
    // خطا ندهد؛ ادمین بعداً از مرکز اتصالات، ایمیل را پیکربندی می‌کند.
    console.log(`[DEV-EMAIL] (CONTACT) ${recipient}: ${emailSubject}`);
    await db.insert(notificationLogs).values({
      id: newId(),
      channel: "EMAIL",
      provider: "NONE",
      event: "CONTACT",
      recipient,
      subject: emailSubject,
      body,
      status: "FAILED",
      errorMessage: "هیچ Provider ایمیلی پیکربندی نشده است (فقط لاگ توسعه).",
      attempts: 1,
    });
    // با اینکه ایمیل ارسال نشد، پیام در پنل ادمین ثبت شده و از دست نرفته —
    // پس به کاربر خطا نمی‌دهیم؛ او فقط از طریق ایمیل جواب نمی‌گیرد، بلکه از
    // طریق بررسی پنل توسط تیم پشتیبانی.
    return { ok: true, message: "پیام شما ثبت شد. به‌زودی با شما تماس می‌گیریم." };
  }

  const result = await emailProvider.send({ to: recipient, subject: emailSubject, html });

  await db.insert(notificationLogs).values({
    id: newId(),
    channel: "EMAIL",
    provider: emailProvider.key,
    event: "CONTACT",
    recipient,
    subject: emailSubject,
    body,
    status: result.success ? "SENT" : "FAILED",
    errorMessage: result.error,
    attempts: 1,
    sentAt: result.success ? new Date() : undefined,
  });

  // این‌جا هم صرف‌نظر از موفقیت ایمیل، پیام قبلاً در contactMessages ذخیره
  // شده — پس به کاربر همیشه پیام موفقیت می‌دهیم؛ شکست احتمالی ایمیل فقط در
  // notification_logs لاگ شده و از پنل ادمین قابل ارسال مجدد است.
  return { ok: true, message: "پیام شما با موفقیت ارسال شد. به‌زودی با شما تماس می‌گیریم." };
}

/** علامت‌گذاری یک پیام تماس به‌عنوان خوانده‌شده — از پنل ادمین. */
export async function markContactMessageReadAction(formData: FormData): Promise<void> {
  await requirePermission("contact_messages");
  const id = String(formData.get("id") ?? "").trim();
  if (!id) return;
  await db.update(contactMessages).set({ isRead: true }).where(eq(contactMessages.id, id));
  revalidatePath("/admin/contact-messages");
}

/** حذف دائمی یک پیام تماس — از پنل ادمین. */
export async function deleteContactMessageAction(formData: FormData): Promise<void> {
  await requirePermission("contact_messages");
  const id = String(formData.get("id") ?? "").trim();
  if (!id) return;
  await db.delete(contactMessages).where(eq(contactMessages.id, id));
  revalidatePath("/admin/contact-messages");
}
