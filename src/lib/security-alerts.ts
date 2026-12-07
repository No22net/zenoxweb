import { sendTelegramNotification } from "@/lib/telegram-notify-bot";
import { sendStaffTelegramHtml } from "@/lib/telegram-staff";

/**
 * نسخه ۲.۴ — اعلان‌های امنیتی لحظه‌ای به ربات تلگرام مالک.
 *
 * رویدادها: ورود موفق هر نقش staff، اخراج خودکار سشن (سقف ۲ دستگاه)،
 * اخراج دستی از پنل، خروج خودی، تغییر رمز. هدف: مالک بلافاصله بفهمد اگر
 * کسی با حساب ادمین/مالک از دستگاه یا IP ناشناسی وارد شده باشد.
 *
 * ایمنی: هر تابع هرگز throw نمی‌کند؛ اگر بات پیکربندی نشده باشد سکوت می‌شود.
 * تماس‌ها از after() یا جریان پس‌زمینه انجام می‌شود تا مسیر لاگین کند نشود.
 */

const FA_TIME = new Intl.DateTimeFormat("fa-IR", { dateStyle: "short", timeStyle: "short" });

/**
 * هشدار امنیتی را هم به گیرندگان تنظیم‌شده‌ی بات اطلاع‌رسانی و هم به همه‌ی
 * اعضای تأییدشده‌ی ربات تلگرام می‌فرستد. ارسال به اعضا fire-and-forget است
 * تا مسیر لاگین/خروج هرگز منتظر شبکه‌ی تلگرام نماند.
 */
function sendSecurityAlert(text: string): Promise<void> {
  void sendStaffTelegramHtml(text);
  return sendTelegramNotification(text);
}

function fmtTime(d: Date | string | null | undefined): string {
  try {
    return FA_TIME.format(d ? new Date(d) : new Date());
  } catch {
    return "—";
  }
}

export async function alertLogin(user: {
  name: string;
  role: string;
  email: string;
}, device: { ip: string; deviceLabel: string }): Promise<void> {
  try {
    const roleFa: Record<string, string> = {
      OWNER: "مالک",
      ADMIN: "ادمین",
      SUPPORT: "پشتیبانی",
      CUSTOMER: "مشتری",
    };
    await sendSecurityAlert(
      `🔐 <b>ورود موفق</b>\n` +
        `کاربر: ${user.name || user.email} (${roleFa[user.role] ?? user.role})\n` +
        `IP: <code>${device.ip}</code>\n` +
        `دستگاه: ${device.deviceLabel || "ناشناس"}\n` +
        `زمان: ${fmtTime(new Date())}`,
    );
  } catch {
    /* اعلان هرگز نباید لاگین را بشکند */
  }
}

export async function alertSessionEvicted(params: {
  userName: string;
  evictedLabel: string;
  evictedLastSeen: Date | string | null;
}): Promise<void> {
  try {
    await sendSecurityAlert(
      `📤 <b>خروج خودکار دستگاه (سقف ۲ دستگاه)</b>\n` +
        `کاربر: ${params.userName}\n` +
        `دستگاه اخراج‌شده: ${params.evictedLabel || "ناشناس"}\n` +
        `آخرین فعالیت: ${params.evictedLastSeen ? fmtTime(params.evictedLastSeen) : "—"}`,
    );
  } catch {
    /* ignore */
  }
}

export async function alertSessionRevoked(params: {
  by: string;
  userName: string;
  deviceLabel: string;
  ip: string;
  reason: string;
}): Promise<void> {
  try {
    const reasons: Record<string, string> = {
      OWNER_REVOKED: "اخراج دستی از پنل مالک",
      SELF_LOGOUT: "خروج خود کاربر",
      SELF_REVOKE: "خروج دستگاه توسط خود کاربر",
      PASSWORD_CHANGED: "تغییر رمز عبور",
      SESSION_LIMIT: "سقف ۲ دستگاه",
    };
    await sendSecurityAlert(
      `🚫 <b>سشن اخراج شد</b>\n` +
        `کاربر: ${params.userName}\n` +
        `دستگاه: ${params.deviceLabel || "ناشناس"} • IP <code>${params.ip}</code>\n` +
        `دلیل: ${reasons[params.reason] ?? params.reason}\n` +
        `توسط: ${params.by}`,
    );
  } catch {
    /* ignore */
  }
}

export async function alertPasswordChanged(user: { name: string; role: string }): Promise<void> {
  try {
    await sendSecurityAlert(
      `🔑 <b>رمز عبور تغییر کرد</b>\nکاربر: ${user.name || "—"} (${user.role})\nزمان: ${fmtTime(new Date())}`,
    );
  } catch {
    /* ignore */
  }
}
