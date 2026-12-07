import { and, eq, inArray, isNotNull } from "drizzle-orm";

import { db } from "@/db";
import { backupTelegramRecipients, siteSettings, users } from "@/db/schema";
import { SETTINGS_ID } from "@/lib/settings";
import { ensureSchema } from "@/lib/migrate";
import { fetchWithTimeout } from "@/lib/http";

/**
 * ارسال اعلان لحظه‌ای به اعضای تأییدشده‌ی ربات تلگرام.
 *
 * این ماژول عمداً از «بات بک‌آپ» استفاده می‌کند، چون همان بات است که اعضای
 * تیم با کد یک‌بارمصرف به چت خصوصی خودشان وصل کرده‌اند. اعلان‌های پنل
 * (سفارش، پشتیبانی، تماس، قرارداد، امنیت و ...) از همین مسیر در همان لحظه
 * ارسال می‌شوند؛ جدا از ارسال دوره‌ای ZIP که در backup-telegram-bot.ts است.
 *
 * امنیت: فقط ردیف‌های تأییدشده (chatId + verifiedAt) و کاربران فعال با نقش
 * OWNER/ADMIN/SUPPORT دریافت می‌کنند. توکن/کد هرگز لاگ نمی‌شود و همه‌ی
 * خطاها بلعیده می‌شوند تا اعلان هیچ‌وقت جریان اصلی را نشکند.
 */

const CLOUD_API_BASE = "https://api.telegram.org";
const MAX_TEXT_LENGTH = 3_900;

function apiBase(): string {
  const custom = (process.env.TELEGRAM_BOT_API_BASE ?? "").trim();
  return (custom || CLOUD_API_BASE).replace(/\/+$/, "");
}

function apiUrl(token: string, method: string): string {
  return `${apiBase()}/bot${token}/${method}`;
}

export function escapeTelegramHtml(input: string): string {
  return input.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

/**
 * لینک داخلی پنل را مطلق می‌کند. اگر NEXT_PUBLIC_SITE_URL تنظیم نشده باشد،
 * لینک حذف می‌شود (بهتر از فرستادن لینک نسبیِ بی‌فایده به تلگرام).
 */
function absolutePanelLink(link?: string): string {
  const clean = (link ?? "").trim();
  if (!clean) return "";
  if (/^https?:\/\//i.test(clean)) {
    try {
      return new URL(clean).toString();
    } catch {
      return "";
    }
  }
  if (!clean.startsWith("/")) return "";
  const base = (process.env.NEXT_PUBLIC_SITE_URL ?? "").trim().replace(/\/+$/, "");
  if (!base) return "";
  try {
    return new URL(`${base}${clean}`).toString();
  } catch {
    return "";
  }
}

export type StaffNotification = {
  title: string;
  body?: string;
  link?: string;
};

/** متن HTML اعلان را می‌سازد؛ escape کردن ورودی‌ها اینجا متمرکز است. */
export function buildStaffNotificationHtml(notification: StaffNotification): string {
  const title = notification.title.trim().slice(0, 200) || "اعلان پنل";
  const body = (notification.body ?? "").trim().slice(0, 3_000);
  const lines = [`🔔 <b>${escapeTelegramHtml(title)}</b>`];
  if (body) lines.push(escapeTelegramHtml(body));
  const link = absolutePanelLink(notification.link);
  if (link) lines.push(`<a href="${escapeTelegramHtml(link)}">مشاهده در پنل</a>`);
  return lines.join("\n").slice(0, MAX_TEXT_LENGTH);
}

/**
 * ارسال متن HTML آماده به همه‌ی چت‌های تأییدشده. برای اعلان‌هایی که خودشان
 * از قبل HTML دارند (مثل هشدارهای امنیتی) استفاده می‌شود.
 */
export async function sendStaffTelegramHtml(html: string): Promise<void> {
  try {
    const text = html.trim();
    if (!text) return;

    await ensureSchema();
    const settingsRows = await db
      .select({ token: siteSettings.backupTelegramBotToken })
      .from(siteSettings)
      .where(eq(siteSettings.id, SETTINGS_ID))
      .limit(1);
    const token = settingsRows[0]?.token?.trim() ?? "";
    if (!token) return;

    const recipients = await db
      .select({ chatId: backupTelegramRecipients.chatId })
      .from(backupTelegramRecipients)
      .innerJoin(users, eq(users.id, backupTelegramRecipients.userId))
      .where(
        and(
          isNotNull(backupTelegramRecipients.chatId),
          isNotNull(backupTelegramRecipients.verifiedAt),
          inArray(users.role, ["OWNER", "ADMIN", "SUPPORT"]),
          eq(users.isActive, true),
        ),
      );
    if (recipients.length === 0) return;

    await Promise.all(
      recipients.map(async (recipient) => {
        try {
          const res = await fetchWithTimeout(apiUrl(token, "sendMessage"), {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              chat_id: recipient.chatId as string,
              text,
              parse_mode: "HTML",
              disable_web_page_preview: true,
            }),
            timeoutMs: 10_000,
          });
          if (!res.ok) {
            const raw = await res.text();
            console.error("[telegram-staff] sendMessage failed", recipient.chatId, raw.slice(0, 200));
          }
        } catch (error) {
          console.error(
            "[telegram-staff] sendMessage error",
            recipient.chatId,
            error instanceof Error ? error.message : error,
          );
        }
      }),
    );
  } catch (error) {
    // اعلان یک مزیت است، نه بخشی از تراکنش اصلی؛ هرگز نباید اکشن را بشکند.
    console.error("[telegram-staff] notification failed", error instanceof Error ? error.message : error);
  }
}

/** ساخت و ارسال اعلان متنی امن (title/body/link) به اعضای تأییدشده. */
export async function sendStaffNotification(notification: StaffNotification): Promise<void> {
  await sendStaffTelegramHtml(buildStaffNotificationHtml(notification));
}
