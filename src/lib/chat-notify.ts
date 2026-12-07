/**
 * اطلاع‌رسانی پاسخ چت به بازدیدکننده — رفع باگ «پاسخ پشتیبان به مشتری نمی‌رسد».
 *
 * تا پیش از این، پاسخ کارشناس فقط وقتی دیده می‌شد که بازدیدکننده ویجت چت را
 * باز نگه می‌داشت (polling فقط داخل ویجت باز بود). حالا بعد از ثبت هر پاسخ
 * STAFF، اگر بتوانیم به مخاطب برسیم، اطلاع‌رسانی می‌فرستیم:
 *  - اگر مکالمه به حساب کاربری وصل است (userId) → ایمیل + پیامک به داده‌های
 *    حساب (هم‌الگوی اطلاع‌رسانی تیکت).
 *  - وگرنه اگر visitorContact ایمیل یا موبایل معتبر است → فقط همان کانال.
 *
 * شکست هر مرحله فقط در لاگ ثبت می‌شود و هرگز پاسخ/درخواست اصلی را ناموفق
 * نمی‌کند — دقیقاً هم‌الگوی قرارداد اطلاع‌رسانی بقیه‌ی پروژه (realtime.ts).
 */

import { eq } from "drizzle-orm";
import { db } from "@/db";
import { notificationLogs, users } from "@/db/schema";
import { newId } from "@/lib/auth";
import { htmlTemplate } from "@/lib/email";
import { getEmailProvider, getSmsProviderFor } from "@/lib/notifications/registry";
import { SITE_URL_FALLBACK } from "@/lib/site-url";

function isEmail(v: string): boolean {
  return /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v);
}
function isPhone(v: string): boolean {
  return /^09\d{9}$/.test(v.replace(/\s|-/g, ""));
}

async function logFailed(channel: "SMS" | "EMAIL", provider: string, recipient: string, error?: string) {
  try {
    await db.insert(notificationLogs).values({
      id: newId(),
      channel,
      provider,
      event: "CHAT_REPLY_NOTIFICATION",
      recipient,
      subject: channel === "EMAIL" ? "پاسخ جدید در گفتگوی آنلاین" : "",
      body: "",
      status: "FAILED",
      errorMessage: error,
      attempts: 1,
    });
  } catch {
    /* لاگ هم شکست — فقط کنسول */
  }
}

export async function notifyChatReply(params: {
  threadId: string;
  userId: string | null;
  visitorContact: string;
  staffName: string;
}): Promise<void> {
  try {
    let email: string | null = null;
    let phone: string | null = null;

    // اولویت ۱: حساب کاربری وصل به مکالمه
    if (params.userId) {
      const rows = await db.select().from(users).where(eq(users.id, params.userId)).limit(1);
      if (rows[0]) {
        email = rows[0].email || null;
        // حساب‌های تازه‌ی گوگل تا تکمیل شماره، phone = null دارند.
        const storedPhone = rows[0].phone ?? "";
        phone = /^09\d{9}$/.test(storedPhone) ? storedPhone : null;
      }
    }

    // اولویت ۲: اطلاعات تماسی که بازدیدکننده در ویجت نوشته
    const contact = params.visitorContact.trim();
    if (!email && isEmail(contact)) email = contact;
    if (!phone && isPhone(contact)) phone = contact.replace(/\s|-/g, "");

    if (!email && !phone) return; // راهی برای رسیدن نیست — بی‌سروصدا رد شو

    const chatUrl = `${SITE_URL_FALLBACK}/?chat=1`;
    const siteUrl = SITE_URL_FALLBACK;

    // --- ایمیل ---
    if (email) {
      const provider = await getEmailProvider();
      if (provider) {
        const html = htmlTemplate(`
          <div class="header"><h1>پاسخ جدید در گفتگوی آنلاین</h1></div>
          <p>سلام،</p>
          <p><strong>${params.staffName}</strong> از تیم پشتیبانی به گفتگوی شما پاسخ داد:</p>
          <div style="background:#f1f5f9;padding:12px;border-radius:8px;">برای دیدن پاسخ، سایت را باز کنید و روی آیکون چت گوشه‌ی صفحه بزنید — تاریخچه‌ی گفتگوی شما حفظ شده است.</div>
          <a href="${chatUrl}" class="btn">مشاهده گفتگو</a>
          <p style="margin-top:16px;">اگر گفتگو ادامه پیدا نکند، پیام شما به‌صورت تیکت پشتیبانی ثبت و از همان‌جا پیگیری می‌شود.</p>
        `);
        try {
          const result = await provider.send({
            to: email,
            subject: `پاسخ جدید در گفتگوی آنلاین — ${siteUrl.replace(/^https?:\/\//, "")}`,
            html,
          });
          await db.insert(notificationLogs).values({
            id: newId(),
            channel: "EMAIL",
            provider: provider.key,
            event: "CHAT_REPLY_NOTIFICATION",
            recipient: email,
            subject: "پاسخ جدید در گفتگوی آنلاین",
            body: html,
            status: result.success ? "SENT" : "FAILED",
            errorMessage: result.error,
            attempts: 1,
            sentAt: result.success ? new Date() : undefined,
          });
        } catch (error) {
          console.error("chat reply email failed", error);
          await logFailed("EMAIL", provider.key, email, error instanceof Error ? error.message : String(error));
        }
      }
    }

    // --- پیامک ---
    if (phone) {
      const provider = await getSmsProviderFor("ORDER"); // اطلاع‌رسانی خدمت، نه تبلیغاتی
      if (provider) {
        const text = `ZeNOxWeb: ${params.staffName} به گفتگوی آنلاین شما پاسخ داد. برای مشاهده وارد سایت شوید و ویجت چت را باز کنید.`;
        try {
          const result = await provider.send({ to: phone, text });
          await db.insert(notificationLogs).values({
            id: newId(),
            channel: "SMS",
            provider: provider.key,
            event: "CHAT_REPLY_NOTIFICATION",
            recipient: phone,
            body: text,
            status: result.success ? "SENT" : "FAILED",
            errorMessage: result.error,
            attempts: 1,
            sentAt: result.success ? new Date() : undefined,
          });
        } catch (error) {
          console.error("chat reply sms failed", error);
          await logFailed("SMS", provider.key, phone, error instanceof Error ? error.message : String(error));
        }
      }
    }
  } catch (error) {
    console.error("notifyChatReply failed", error);
  }
}
