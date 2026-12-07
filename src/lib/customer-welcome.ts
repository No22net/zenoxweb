import { after } from "next/server";
import { db } from "@/db";
import { notificationLogs } from "@/db/schema";
import { newId } from "@/lib/auth";
import { htmlTemplate } from "@/lib/email";
import { getEmailProvider, getSmsProviderFor } from "@/lib/notifications/registry";

/**
 * نسخه ۲.۳ — پیام خوش‌آمد خودکار برای حسابی که از پنل ادمین ساخته می‌شود.
 *
 * ادمین نام/ایمیل/موبایل و رمز اولیه را برای مشتری تعیین می‌کند؛ این ماژول
 * همان اطلاعات ورود را با ایمیل (و در صورت پیکربندی، پیامک) برای خود مشتری
 * می‌فرستد تا اطلاعات ورود بدون وابستگی به گفتگوی دستی به دستش برسد.
 *
 * نکات:
 *  - شکست ارسال هرگز فرآیند ساخت حساب را نمی‌شکند — نتیجه در notification_logs
 *    ثبت می‌شود تا در پنل (اطلاع‌رسانی و لاگ پیام‌ها) قابل مشاهده و ارسال مجدد باشد.
 *  - ارسال واقعی با after() به بعد از پاسخ به کاربر موکول می‌شود (هم‌الگوی
 *    notifyOrderEvent) — ادمین بلافاصله جواب می‌گیرد.
 *  - اگر SMTP/پیامک پیکربندی نشده باشد فقط لاگ توسعه چاپ می‌شود.
 */

type WelcomeParams = {
  name: string;
  email: string;
  phone: string;
  /** رمز اولیه‌ای که ادمین تعیین کرده — فقط در همین پیام اول به مشتری می‌رسد. */
  password: string;
};

function buildWelcomeMessages(params: WelcomeParams) {
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL ?? "https://zenoxweb.ir";
  const smsText = `سلام ${params.name} عزیز، به زنوکس‌وب خوش آمدید! حساب کاربری شما ساخته شد — ورود: ${siteUrl}/login با ایمیل ${params.email} و رمز عبور تعیین‌شده. پشتیبانی ما همیشه در دسترس شماست.`;
  const emailSubject = "به زنوکس‌وب خوش آمدید — اطلاعات ورود شما";
  const emailBody = `
<h1>خوش آمدید، ${params.name} عزیز 🎉</h1>
<p>حساب کاربری شما در زنوکس‌وب توسط تیم ما ساخته شد. با اطلاعات زیر می‌توانید وارد پنل کاربری خود شوید:</p>
<div class="alert">
  <p><b>آدرس ورود:</b> ${siteUrl}/login</p>
  <p><b>ایمیل:</b> ${params.email}</p>
  <p><b>رمز عبور اولیه:</b> همان رمزی که برای شما تعیین شده است</p>
</div>
<p>پیشنهاد می‌کنیم پس از اولین ورود، از بخش «امنیت حساب» رمز عبور خود را شخصی کنید.</p>
<p>تیم پشتیبانی زنوکس‌وب همیشه در کنار شماست — از طریق تیکت، تلگرام و واتساپ در دسترسیم.</p>
<a class="btn" href="${siteUrl}/login">ورود به پنل کاربری</a>`;

  return { smsText, emailSubject, emailBody };
}

async function logWelcome(entry: {
  channel: "SMS" | "EMAIL";
  provider: string;
  recipient: string;
  subject?: string;
  body?: string;
  status: "SENT" | "FAILED";
  errorMessage?: string;
}) {
  await db.insert(notificationLogs).values({
    id: newId(),
    channel: entry.channel,
    provider: entry.provider,
    event: "CUSTOMER_WELCOME",
    recipient: entry.recipient,
    subject: entry.subject ?? "",
    body: entry.body ?? "",
    status: entry.status,
    errorMessage: entry.errorMessage,
    attempts: 1,
    sentAt: entry.status === "SENT" ? new Date() : undefined,
  });
}

async function sendCustomerWelcome(params: WelcomeParams): Promise<void> {
  try {
    const { smsText, emailSubject, emailBody } = buildWelcomeMessages(params);

    // --- ایمیل ---
    try {
      const emailProvider = await getEmailProvider();
      if (emailProvider) {
        const result = await emailProvider.send({
          to: params.email,
          subject: emailSubject,
          html: htmlTemplate(emailBody),
        });
        await logWelcome({
          channel: "EMAIL",
          provider: emailProvider.key,
          recipient: params.email,
          subject: emailSubject,
          body: emailBody,
          status: result.success ? "SENT" : "FAILED",
          errorMessage: result.error,
        });
      } else {
        console.log(`[DEV-EMAIL] (CUSTOMER_WELCOME) ${params.email}: ${emailSubject}`);
        await logWelcome({
          channel: "EMAIL",
          provider: "NONE",
          recipient: params.email,
          subject: emailSubject,
          body: emailBody,
          status: "FAILED",
          errorMessage: "هیچ Provider ایمیلی پیکربندی نشده است (فقط لاگ توسعه).",
        });
      }
    } catch (error) {
      console.error("customer welcome email failed", error);
    }

    // --- پیامک (اختیاری؛ اگر Provider پیکربندی شده باشد) ---
    try {
      const smsProvider = await getSmsProviderFor("ORDER");
      if (smsProvider) {
        const result = await smsProvider.send({ to: params.phone, text: smsText });
        await logWelcome({
          channel: "SMS",
          provider: smsProvider.key,
          recipient: params.phone,
          body: smsText,
          status: result.success ? "SENT" : "FAILED",
          errorMessage: result.error,
        });
      }
    } catch (error) {
      console.error("customer welcome sms failed", error);
    }
  } catch (error) {
    // پیام خوش‌آمد هرگز نباید فرآیند اصلی (ساخت حساب) را بشکند
    console.error("sendCustomerWelcome failed", error);
  }
}

/** ارسال در پس‌زمینه — همان الگوی notifyOrderEvent. */
export function sendCustomerWelcomeInBackground(params: WelcomeParams): void {
  after(() => sendCustomerWelcome(params));
}
