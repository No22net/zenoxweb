import { eq, gt, isNull, sql, desc } from "drizzle-orm";
import { db } from "@/db";
import { errorLogs, orders, siteSettings, userSessions } from "@/db/schema";
import { SETTINGS_ID } from "@/lib/settings";
import { ensureSchema } from "@/lib/migrate";
import { fetchWithTimeout } from "@/lib/http";

/**
 * بات تلگرام داخلی اطلاع‌رسانی — کاملاً مجزا از جدول telegramBots (که محصول
 * قابل‌فروش سایت است). این بات فقط برای اطلاع دادن سفارش‌های جدید/پرداخت‌شده
 * به مالک سایت و ادمین‌ها استفاده می‌شود و هیچ صفحه یا محصولی در سایت عمومی
 * ندارد. توکن و شناسه‌های چت گیرندگان از پنل تنظیمات (فقط OWNER) در دیتابیس
 * ذخیره می‌شوند (siteSettings.telegramNotifyBotToken / telegramNotifyChatIds).
 *
 * روش کارکرد کشف chat_id: ادمین توکن بات را (از BotFather) در تنظیمات وارد
 * می‌کند، بعد به بات در تلگرام پیام /start می‌فرستد؛ سرور با long-polling
 * (getUpdates) پیام‌های جدید را می‌خواند، chat_id و نام فرستنده را در
 * حافظه‌ی پروسه (pendingChats پایین همین فایل) نگه می‌دارد و در پنل
 * تنظیمات نمایش می‌دهد تا ادمین آن را به لیست گیرندگان اضافه کند.
 */

const API_BASE = "https://api.telegram.org/bot";

type PendingChat = { chatId: string; name: string; username: string; seenAt: number };

// شناسه‌های چتی که اخیراً /start زده‌اند ولی هنوز به لیست گیرندگان اضافه
// نشده‌اند — فقط در حافظه‌ی همین پروسه نگه داشته می‌شود (نیازی به ماندگاری
// در دیتابیس نیست؛ اگر سرور ری‌استارت شود، ادمین کافی است دوباره /start بزند).
const pendingChats = new Map<string, PendingChat>();

export function listPendingTelegramChats(): PendingChat[] {
  // فقط چت‌های ۲۴ ساعت اخیر را نشان می‌دهیم تا لیست با گذر زمان شلوغ نشود.
  const cutoff = Date.now() - 24 * 60 * 60 * 1000;
  return Array.from(pendingChats.values())
    .filter((c) => c.seenAt > cutoff)
    .sort((a, b) => b.seenAt - a.seenAt);
}

async function getNotifyConfig(): Promise<{ token: string; chatIds: string[] }> {
  await ensureSchema();
  const rows = await db.select().from(siteSettings).where(eq(siteSettings.id, SETTINGS_ID)).limit(1);
  const settings = rows[0];
  return {
    token: settings?.telegramNotifyBotToken?.trim() ?? "",
    chatIds: (settings?.telegramNotifyChatIds ?? []).filter(Boolean),
  };
}

/** ارسال یک پیام متنی به همه‌ی گیرندگان تنظیم‌شده. هرگز throw نمی‌کند — شکست ارسال نباید فرآیند اصلی (سفارش) را متوقف کند. */
export async function sendTelegramNotification(text: string): Promise<void> {
  try {
    const { token, chatIds } = await getNotifyConfig();
    if (!token || chatIds.length === 0) return;

    await Promise.all(
      chatIds.map(async (chatId) => {
        try {
          const res = await fetchWithTimeout(`${API_BASE}${token}/sendMessage`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ chat_id: chatId, text, parse_mode: "HTML" }),
            timeoutMs: 10_000,
          });
          if (!res.ok) {
            const raw = await res.text();
            console.error("Telegram notify sendMessage failed", chatId, raw.slice(0, 300));
          }
        } catch (error) {
          console.error("Telegram notify sendMessage error", chatId, error);
        }
      }),
    );
  } catch (error) {
    console.error("sendTelegramNotification failed", error);
  }
}

/**
 * نسخه ۲.۴ — وضعیت کلی سایت برای فرمان /status ربات (فقط گیرندگان مجاز).
 */
async function buildStatusText(): Promise<string> {
  const since24h = new Date(Date.now() - 24 * 60 * 60 * 1000);
  const [errCount, activeSessions, pendingOrders] = await Promise.all([
    db
      .select({ c: sql<number>`count(*)::int` })
      .from(errorLogs)
      .where(gt(errorLogs.createdAt, since24h)),
    db
      .select({ c: sql<number>`count(*)::int` })
      .from(userSessions)
      .where(isNull(userSessions.revokedAt)),
    db.select({ c: sql<number>`count(*)::int` }).from(orders).where(eq(orders.status, "PENDING")),
  ]);
  const rows = await db.select().from(siteSettings).where(eq(siteSettings.id, SETTINGS_ID)).limit(1);
  const backup = rows[0];
  return (
    `🟢 <b>وضعیت سایت</b>\n` +
    `خطاهای ۲۴ ساعت گذشته: <b>${errCount[0]?.c ?? 0}</b>\n` +
    `سشن‌های فعال: <b>${activeSessions[0]?.c ?? 0}</b>\n` +
    `سفارش‌های در انتظار: <b>${pendingOrders[0]?.c ?? 0}</b>\n` +
    `بک‌آپ آخر: ${backup?.backupLastRunAt ? new Intl.DateTimeFormat("fa-IR", { dateStyle: "short", timeStyle: "short" }).format(new Date(backup.backupLastRunAt)) : "—"} (${backup?.backupLastStatus || "—"})`
  );
}

/** آخرین خطاها برای فرمان /errors ربات */
async function buildErrorsText(): Promise<string> {
  const rows = await db.select().from(errorLogs).orderBy(desc(errorLogs.createdAt)).limit(10);
  if (rows.length === 0) return "✅ در ۱۰ خطای اخیر چیزی ثبت نشده — سایت سالم است.";
  const lines = rows.map(
    (e, i) =>
      `${i + 1}. [${e.severity}] ${e.message.slice(0, 120)}\n   📍 ${e.path || "—"} • ${e.userName || "مهمان"} • ${new Intl.DateTimeFormat("fa-IR", { dateStyle: "short", timeStyle: "short" }).format(new Date(e.createdAt))}`,
  );
  return `🚨 <b>۱۰ خطای اخیر:</b>\n${lines.join("\n")}`;
}

/** پاسخ به فرمان‌های مالک در ربات — فقط برای chat_id های ثبت‌شده در گیرندگان. */
async function handleOwnerCommand(token: string, chatId: string, text: string): Promise<void> {
  const { chatIds } = await getNotifyConfig();
  if (!chatIds.includes(chatId)) {
    // چت ناشناس/غیرمجاز — هیچ اطلاعاتی فاش نمی‌شود
    try {
      await fetchWithTimeout(`${API_BASE}${token}/sendMessage`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          chat_id: chatId,
          text: "⛔️ شما مجاز به استفاده از این بات نیستید. شناسه چت شما در لیست گیرندگان پنل ثبت نشده است.",
        }),
        timeoutMs: 10_000,
      });
    } catch {
      /* ignore */
    }
    return;
  }

  try {
    if (text === "/status") {
      await sendTelegramNotification(await buildStatusText()); // ارسال فقط به گیرندگان — همان چت
    } else if (text === "/errors") {
      await sendTelegramNotification(await buildErrorsText());
    }
    // سایر متن‌ها نادیده گرفته می‌شوند
  } catch (error) {
    console.error("[telegram-bot] owner command failed", error);
  }
}

/* ---------------------------------------------------------------------------
 * Long-polling برای کشف chat_id (فقط برای پیام‌های /start که کاربر به بات
 * می‌فرستد؛ برای ارسال هیچ polling ای لازم نیست، sendTelegramNotification
 * بالا مستقیم صدا زده می‌شود). این بخش داخل instrumentation.ts در زمان بوت
 * سرور یک‌بار start می‌شود، نه در هر درخواست HTTP.
 * ------------------------------------------------------------------------- */

let pollingStarted = false;
let pollingToken: string | null = null;
let stopRequested = false;

type TelegramUpdate = {
  update_id: number;
  message?: {
    chat: { id: number; type: string };
    from?: { first_name?: string; username?: string };
    text?: string;
  };
};

async function pollOnce(token: string, offset: number): Promise<{ nextOffset: number }> {
  const res = await fetchWithTimeout(
    `${API_BASE}${token}/getUpdates?timeout=25&offset=${offset}`,
    { timeoutMs: 35_000 },
  );
  if (!res.ok) {
    // توکن نامعتبر یا خطای موقت شبکه — کمی صبر می‌کنیم و loop دوباره تلاش می‌کند
    return { nextOffset: offset };
  }
  const data = (await res.json()) as { ok: boolean; result?: TelegramUpdate[] };
  if (!data.ok || !data.result) return { nextOffset: offset };

  let nextOffset = offset;
  for (const update of data.result) {
    nextOffset = Math.max(nextOffset, update.update_id + 1);
    const msg = update.message;
    if (!msg) continue;
    const chatId = String(msg.chat.id);
    pendingChats.set(chatId, {
      chatId,
      name: msg.from?.first_name ?? "",
      username: msg.from?.username ?? "",
      seenAt: Date.now(),
    });

    // پاسخ کوتاه به کاربر تا بداند chat_id او دریافت شده و باید در پنل ادمین ثبت شود
    if (msg.text === "/start") {
      try {
        await fetchWithTimeout(`${API_BASE}${token}/sendMessage`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            chat_id: chatId,
            text: `شناسه‌ی چت شما: ${chatId}\nاین شناسه را در پنل ادمین (تنظیمات اطلاع‌رسانی) به لیست گیرندگان اضافه کنید تا اعلان سفارش‌های جدید را دریافت کنید.\n\nفرمان‌های مالک:\n/status — وضعیت سایت\n/errors — ۱۰ خطای اخیر`,
          }),
        });
      } catch {
        // ignore — پاسخ راهنما صرفاً جهت کمک است، شکست آن مانع کارکرد اصلی نیست
      }
    } else if (msg.text === "/status" || msg.text === "/errors") {
      await handleOwnerCommand(token, chatId, msg.text);
    }
  }
  return { nextOffset };
}

/**
 * حلقه‌ی polling را برای توکن مشخص‌شده راه می‌اندازد. اگر توکن در تنظیمات
 * تغییر کند (ادمین توکن جدید وارد کند)، سرور باید ری‌استارت شود تا حلقه با
 * توکن جدید دوباره ساخته شود (این پروژه چون روی docker compose با restart
 * دستی دیپلوی می‌شود، این محدودیت قابل قبول است و از پیچیدگی غیرضروری
 * hot-reload کردن یک polling loop جلوگیری می‌کند).
 */
export async function startTelegramNotifyPolling(): Promise<void> {
  if (pollingStarted) return;
  pollingStarted = true;

  await ensureSchema();
  const rows = await db.select().from(siteSettings).where(eq(siteSettings.id, SETTINGS_ID)).limit(1);
  const token = rows[0]?.telegramNotifyBotToken?.trim();
  if (!token) {
    pollingStarted = false; // هنوز پیکربندی نشده؛ اجازه بده بار بعد دوباره تلاش شود
    return;
  }
  pollingToken = token;

  let offset = 0;
  (async () => {
    while (!stopRequested && pollingToken === token) {
      try {
        const result = await pollOnce(token, offset);
        offset = result.nextOffset;
      } catch (error) {
        console.error("Telegram notify polling error", error);
        await new Promise((r) => setTimeout(r, 5000));
      }
    }
  })();
}
