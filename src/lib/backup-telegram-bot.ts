import { and, eq, inArray, isNotNull, isNull, lt, sql } from "drizzle-orm";

import { db } from "@/db";
import { backupTelegramRecipients, siteSettings, users } from "@/db/schema";
import { SETTINGS_ID } from "@/lib/settings";
import { ensureSchema } from "@/lib/migrate";
import { fetchWithTimeout } from "@/lib/http";
import { isBackupEncryptionEnabled } from "@/lib/backup-crypto";
import {
  BACKUP_TELEGRAM_CODE_MAX_ATTEMPTS,
  hashBackupTelegramCode,
  looksLikeBackupTelegramCode,
} from "@/lib/backup-telegram-code";
import type { BackupBuildResult } from "@/lib/backup";

/**
 * ربات تلگرام بک‌آپ — کاملاً مجزا از بات اطلاع‌رسانی سفارش.
 *
 * چرا جدا؟ هر توکن بات در Bot API فقط یک مصرف‌کننده‌ی getUpdates می‌پذیرد؛
 * اگر همان توکن بات اطلاع‌رسانی اینجا هم استفاده شود، تلگرام 409 می‌دهد.
 * توکن از پنل /admin/backup ذخیره می‌شود و این حلقه هر دور آن را تازه از
 * دیتابیس می‌خواند، بنابراین تغییر توکن بدون ری‌استارت سرور اعمال می‌شود.
 *
 * جریان تأیید:
 *   ۱) مالک برای عضو تیم کد یک‌بارمصرف می‌سازد و به خودش می‌دهد.
 *   ۲) عضو کد را در چت خصوصی بات می‌فرستد.
 *   ۳) سرور هش کد را در DB پیدا می‌کند و chat_id را به‌صورت اتمیک به حساب
 *      همان عضو وصل می‌کند؛ کد پاک می‌شود.
 *   ۴) از آن پس هر بک‌آپ دوره‌ای و همه‌ی اعلان‌های پنل (سفارش، پشتیبانی،
 *      امنیت و ...) در همان لحظه برای گیرنده‌های تأییدشده ارسال می‌شود.
 *
 * امنیت: فقط چت خصوصی، کد هش‌شده/۲۴ساعته/یک‌بارمصرف، محدودیت ۵ تلاش در ۱۰
 * دقیقه برای هر چت، عدم افشای وجود/عدم وجود کد، و عدم لاگ‌کردن توکن یا کد.
 */

const CLOUD_API_BASE = "https://api.telegram.org";
const TOKEN_PATTERN = /^\d{6,12}:[A-Za-z0-9_-]{30,}$/;
const CODE_WINDOW_MS = 10 * 60 * 1000;
const CODE_WINDOW_LIMIT = 5;

type TelegramApiResponse<T> = { ok: boolean; result?: T; description?: string };
type TelegramMe = { id: number; is_bot?: boolean; first_name?: string; username?: string };
type TelegramWebhookInfo = { url?: string };
type TelegramUpdate = {
  update_id: number;
  message?: {
    chat: { id: number; type: string };
    from?: { first_name?: string; username?: string };
    text?: string;
  };
};

export type BackupBotConnection = {
  ok: boolean;
  username?: string;
  name?: string;
  webhookRemoved?: boolean;
  error?: string;
};

export type TelegramBackupDelivery = {
  total: number;
  sent: number;
  failed: number;
  errors: string[];
  error?: string;
};

/** اعتبارسنجی شکل توکن BotFather (بدون تماس شبکه). */
export function isTelegramBotTokenShape(token: string): boolean {
  return TOKEN_PATTERN.test(token.trim());
}

function apiBase(): string {
  const custom = (process.env.TELEGRAM_BOT_API_BASE ?? "").trim();
  return (custom || CLOUD_API_BASE).replace(/\/+$/, "");
}

function apiUrl(token: string, method: string): string {
  return `${apiBase()}/bot${token}/${method}`;
}

async function telegramApi<T>(
  token: string,
  method: string,
  body?: Record<string, unknown>,
  timeoutMs = 15_000,
): Promise<TelegramApiResponse<T>> {
  try {
    const res = await fetchWithTimeout(apiUrl(token, method), {
      method: body ? "POST" : "GET",
      headers: body ? { "Content-Type": "application/json" } : undefined,
      body: body ? JSON.stringify(body) : undefined,
      timeoutMs,
    });
    const raw = await res.text();
    let data: TelegramApiResponse<T> = { ok: false };
    try {
      data = JSON.parse(raw) as TelegramApiResponse<T>;
    } catch {
      data = { ok: false, description: `پاسخ نامعتبر از تلگرام (HTTP ${res.status})` };
    }
    if (!res.ok || !data.ok) {
      return { ok: false, description: data.description || `HTTP ${res.status}` };
    }
    return data;
  } catch (error) {
    // عمداً URL/توکن در پیام خطا نیست؛ فقط علت شبکه‌ای.
    return {
      ok: false,
      description: error instanceof Error ? error.message : "خطای شبکه در تماس با تلگرام",
    };
  }
}

/**
 * اتصال/اعتبارسنجی توکن در زمان ذخیره: getMe + حذف وبهوک قبلی.
 * اگر بات وبهوک داشته باشد، getUpdates کار نمی‌کند؛ چون این بات اختصاصی
 * بک‌آپ است، حذف وبهوک امن و لازم است.
 */
export async function connectBackupTelegramBot(token: string): Promise<BackupBotConnection> {
  const clean = token.trim();
  if (!isTelegramBotTokenShape(clean)) {
    return { ok: false, error: "فرمت توکن معتبر نیست؛ توکن کامل BotFather را وارد کنید." };
  }
  const me = await telegramApi<TelegramMe>(clean, "getMe");
  if (!me.ok || !me.result?.is_bot) {
    return { ok: false, error: me.description ?? "توکن معتبر نیست یا اتصال به تلگرام برقرار نشد." };
  }

  let webhookRemoved = false;
  const hook = await telegramApi<TelegramWebhookInfo>(clean, "getWebhookInfo");
  if (hook.ok && hook.result?.url) {
    const removed = await telegramApi<boolean>(clean, "deleteWebhook", { drop_pending_updates: false });
    if (!removed.ok) {
      return {
        ok: false,
        error: "این بات وبهوک فعال دارد و حذف آن ناموفق بود؛ برای دریافت کد باید polling فعال باشد.",
      };
    }
    webhookRemoved = true;
  }

  return {
    ok: true,
    username: me.result.username ?? "",
    name: me.result.first_name ?? "",
    webhookRemoved,
  };
}

function escapeHtml(input: string): string {
  return input.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

async function sendBotMessage(token: string, chatId: string, text: string): Promise<void> {
  await telegramApi(token, "sendMessage", {
    chat_id: chatId,
    text,
    parse_mode: "HTML",
    disable_web_page_preview: true,
  });
}

async function readBackupBotToken(): Promise<string> {
  await ensureSchema();
  const rows = await db
    .select({ token: siteSettings.backupTelegramBotToken })
    .from(siteSettings)
    .where(eq(siteSettings.id, SETTINGS_ID))
    .limit(1);
  return rows[0]?.token?.trim() ?? "";
}

/** نام نمایشی کاربر برای پاسخ تأیید؛ فقط پس از تطبیق کد خوانده می‌شود. */
async function getUserName(userId: string): Promise<string> {
  const rows = await db.select({ name: users.name }).from(users).where(eq(users.id, userId)).limit(1);
  return rows[0]?.name ?? "عضو تیم";
}

/* -------------------------------------------------------------------------- */
/*                            ارسال فایل به گیرندگان                          */
/* -------------------------------------------------------------------------- */

/** تعداد گیرنده‌های تأییدشده‌ی فعال — برای جلوگیری از ساخت ZIP بی‌مصرف. */
export async function countBackupTelegramRecipients(): Promise<number> {
  const rows = await db
    .select({ id: backupTelegramRecipients.id })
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
  return rows.length;
}

/**
 * ارسال ZIP بک‌آپ به همه‌ی گیرنده‌های تأییدشده و فعال. فایل یک‌بار به Blob
 * تبدیل می‌شود و به‌صورت ترتیبی ارسال می‌شود تا حافظه/نرخ تلگرام کنترل شود.
 * وضعیت هر گیرنده مستقل ثبت می‌شود.
 */
export async function sendBackupToTelegramRecipients(
  result: BackupBuildResult,
): Promise<TelegramBackupDelivery> {
  const token = await readBackupBotToken();
  if (!token) {
    return { total: 0, sent: 0, failed: 0, errors: [], error: "توکن ربات تلگرام بک‌آپ تنظیم نشده است." };
  }
  if (!isBackupEncryptionEnabled() && process.env.ALLOW_UNENCRYPTED_BACKUPS !== "true") {
    return {
      total: 0,
      sent: 0,
      failed: 0,
      errors: [],
      error: "BACKUP_ENCRYPTION_KEY تنظیم نشده است؛ ارسال بک‌آپ رمزنگاری‌نشده به تلگرام مسدود شد.",
    };
  }

  const me = await telegramApi<TelegramMe>(token, "getMe");
  if (!me.ok) {
    return {
      total: 0,
      sent: 0,
      failed: 0,
      errors: [],
      error: "توکن ربات تلگرام معتبر نیست یا اتصال به تلگرام برقرار نشد.",
    };
  }

  const recipients = await db
    .select({
      id: backupTelegramRecipients.id,
      chatId: backupTelegramRecipients.chatId,
      name: users.name,
    })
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

  if (recipients.length === 0) {
    return {
      total: 0,
      sent: 0,
      failed: 0,
      errors: [],
      error: "هیچ گیرنده‌ی تأییدشده‌ی فعالی برای تلگرام وجود ندارد؛ برای اعضا کد تأیید بسازید.",
    };
  }

  const mimeType = result.fileName.endsWith(".enc") ? "application/octet-stream" : "application/zip";
  // یک کپی مستقل با ArrayBuffer معمولی؛ Blob در تایپ‌های Node با
  // ArrayBufferLike (Buffer) سازگار نیست.
  const bytes = new Uint8Array(result.buffer);
  const blob = new Blob([bytes], { type: mimeType });
  const includesMediaText = result.includedMedia
    ? `بله — ${result.mediaCount.toLocaleString("fa-IR")} فایل`
    : "خیر — فقط دیتابیس (حجم از سقف تلگرام بیشتر بود)";

  let sent = 0;
  let failed = 0;
  const errors: string[] = [];

  for (const recipient of recipients) {
    const caption = [
      "📦 <b>بک‌آپ سایت</b>",
      `برای: <b>${escapeHtml(recipient.name)}</b>`,
      `${result.tableCount.toLocaleString("fa-IR")} جدول • ${result.totalRows.toLocaleString("fa-IR")} ردیف`,
      `فایل‌ها: ${includesMediaText}`,
      result.notice ? escapeHtml(result.notice) : "",
      `زمان: ${new Intl.DateTimeFormat("fa-IR", { dateStyle: "short", timeStyle: "short" }).format(new Date())}`,
      "این نسخه برای شما تأیید شده است.",
    ]
      .filter(Boolean)
      .join("\n")
      .slice(0, 1024);

    const form = new FormData();
    form.append("chat_id", recipient.chatId as string);
    form.append("caption", caption);
    form.append("parse_mode", "HTML");
    form.append("document", blob, result.fileName);

    let ok = false;
    let errorText = "";
    try {
      const res = await fetchWithTimeout(apiUrl(token, "sendDocument"), {
        method: "POST",
        body: form,
        timeoutMs: 180_000,
      });
      const raw = await res.text();
      let data: { ok?: boolean; description?: string } = {};
      try {
        data = JSON.parse(raw) as { ok?: boolean; description?: string };
      } catch {
        data = {};
      }
      ok = res.ok && data.ok === true;
      if (!ok) errorText = data.description ?? `HTTP ${res.status}`;
    } catch (error) {
      errorText = error instanceof Error ? error.message : "خطای شبکه در ارسال فایل";
    }

    if (ok) sent += 1;
    else {
      failed += 1;
      errors.push(`${recipient.name}: ${errorText.slice(0, 180)}`);
    }

    try {
      await db
        .update(backupTelegramRecipients)
        .set({
          lastSentAt: new Date(),
          lastStatus: ok ? (result.includedMedia ? "SENT" : "SENT_PARTIAL") : "FAILED",
          lastError: ok ? "" : errorText.slice(0, 500),
          updatedAt: new Date(),
        })
        .where(eq(backupTelegramRecipients.id, recipient.id));
    } catch (error) {
      console.error("[backup-bot] ثبت وضعیت گیرنده ناموفق بود:", error instanceof Error ? error.message : error);
    }
  }

  return { total: recipients.length, sent, failed, errors };
}

/* -------------------------------------------------------------------------- */
/*                              تأیید کد در بات                               */
/* -------------------------------------------------------------------------- */

const attemptsByChat = new Map<string, { count: number; resetAt: number }>();

function canAttemptCode(chatId: string): boolean {
  const now = Date.now();
  // جلوگیری از رشد بی‌مرز حافظه با چت‌های ناشناسی که پیام کد-like می‌فرستند.
  if (attemptsByChat.size > 500) {
    for (const [key, value] of attemptsByChat) {
      if (value.resetAt <= now) attemptsByChat.delete(key);
    }
  }
  const current = attemptsByChat.get(chatId);
  if (!current || current.resetAt <= now) {
    attemptsByChat.set(chatId, { count: 1, resetAt: now + CODE_WINDOW_MS });
    return true;
  }
  if (current.count >= CODE_WINDOW_LIMIT) return false;
  current.count += 1;
  return true;
}

async function clearCode(recipientId: string): Promise<void> {
  await db
    .update(backupTelegramRecipients)
    .set({ codeHash: "", codeExpiresAt: null, updatedAt: new Date() })
    .where(eq(backupTelegramRecipients.id, recipientId));
}

async function verifyBackupCode(params: {
  token: string;
  chatId: string;
  rawCode: string;
  telegramName: string;
  telegramUsername: string;
}): Promise<void> {
  const { token, chatId, rawCode } = params;
  if (!canAttemptCode(chatId)) {
    await sendBotMessage(token, chatId, "⛔️ تعداد تلاش‌های شما زیاد بود. چند دقیقه بعد دوباره امتحان کنید.");
    return;
  }

  const codeHash = hashBackupTelegramCode(rawCode);
  const rows = await db
    .select()
    .from(backupTelegramRecipients)
    .where(eq(backupTelegramRecipients.codeHash, codeHash))
    .limit(1);
  const pending = rows[0];
  if (!pending) {
    await sendBotMessage(token, chatId, "کد نامعتبر یا منقضی شده است. از مالک سایت کد تازه بگیرید.");
    return;
  }
  if (
    pending.verifiedAt ||
    !pending.codeExpiresAt ||
    pending.codeExpiresAt.getTime() < Date.now() ||
    pending.codeAttempts >= BACKUP_TELEGRAM_CODE_MAX_ATTEMPTS
  ) {
    await clearCode(pending.id);
    await sendBotMessage(token, chatId, "کد نامعتبر یا منقضی شده است. از مالک سایت کد تازه بگیرید.");
    return;
  }

  const userRows = await db
    .select({ name: users.name, role: users.role, isActive: users.isActive })
    .from(users)
    .where(eq(users.id, pending.userId))
    .limit(1);
  const user = userRows[0];
  if (!user || !user.isActive || user.role === "CUSTOMER") {
    await clearCode(pending.id);
    await sendBotMessage(token, chatId, "این کد دیگر معتبر نیست. از مالک سایت بخواهید وضعیت حساب شما را بررسی کند.");
    return;
  }

  const alreadyLinked = await db
    .select({ id: backupTelegramRecipients.id })
    .from(backupTelegramRecipients)
    .where(eq(backupTelegramRecipients.chatId, chatId))
    .limit(1);
  if (alreadyLinked[0] && alreadyLinked[0].id !== pending.id) {
    await sendBotMessage(token, chatId, "این چت قبلاً به حساب دیگری متصل شده است. برای تغییر، ابتدا مالک اتصال قبلی را قطع کند.");
    return;
  }

  try {
    const updated = await db
      .update(backupTelegramRecipients)
      .set({
        chatId,
        telegramName: params.telegramName.slice(0, 200),
        telegramUsername: params.telegramUsername.slice(0, 200),
        verifiedAt: new Date(),
        codeHash: "",
        codeExpiresAt: null,
        codeAttempts: 0,
        lastStatus: "",
        lastError: "",
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(backupTelegramRecipients.id, pending.id),
          eq(backupTelegramRecipients.codeHash, codeHash),
          isNull(backupTelegramRecipients.verifiedAt),
          sql`${backupTelegramRecipients.codeExpiresAt} > now()`,
          lt(backupTelegramRecipients.codeAttempts, BACKUP_TELEGRAM_CODE_MAX_ATTEMPTS),
        ),
      )
      .returning({ id: backupTelegramRecipients.id });

    if (updated.length === 0) {
      await db
        .update(backupTelegramRecipients)
        .set({
          codeAttempts: sql`${backupTelegramRecipients.codeAttempts} + 1`,
          updatedAt: new Date(),
        })
        .where(eq(backupTelegramRecipients.id, pending.id));
      await sendBotMessage(token, chatId, "کد نامعتبر یا منقضی شده است. از مالک سایت کد تازه بگیرید.");
      return;
    }
  } catch (error) {
    console.error("[backup-bot] اتصال چت به حساب ناموفق بود:", error instanceof Error ? error.message : error);
    await sendBotMessage(token, chatId, "این چت قبلاً به حساب دیگری متصل شده است. برای تغییر، ابتدا مالک اتصال قبلی را قطع کند.");
    return;
  }

  await sendBotMessage(
    token,
    chatId,
    `✅ تأیید شد، <b>${escapeHtml(user.name)}</b>.\n` +
      "از این پس بک‌آپ دوره‌ای و همه‌ی اعلان‌های پنل (سفارش، پشتیبانی، امنیت و ...) در همین لحظه برای شما ارسال می‌شود.\n" +
      "اگر دیگر نباید بک‌آپ/اعلان دریافت کنید، به مالک سایت اطلاع دهید تا اتصال را قطع کند.",
  );
}

/* -------------------------------------------------------------------------- */
/*                                  Polling                                   */
/* -------------------------------------------------------------------------- */

let pollingStarted = false;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function handleBackupBotUpdate(token: string, update: TelegramUpdate): Promise<void> {
  const msg = update.message;
  if (!msg?.text) return;
  const chatId = String(msg.chat.id);

  if (msg.chat.type !== "private") {
    await sendBotMessage(token, chatId, "⛔️ این بات فقط در چت خصوصی کار می‌کند. کد تأیید را در چت خصوصی بات بفرستید.");
    return;
  }

  const text = msg.text.trim();
  const linkedRows = await db
    .select({ id: backupTelegramRecipients.id, userId: backupTelegramRecipients.userId })
    .from(backupTelegramRecipients)
    .where(eq(backupTelegramRecipients.chatId, chatId))
    .limit(1);
  const linked = linkedRows[0];

  if (text === "/start" || text === "/help") {
    if (linked) {
      const name = await getUserName(linked.userId);
      await sendBotMessage(
        token,
        chatId,
        `✅ این چت قبلاً به حساب <b>${escapeHtml(name)}</b> متصل شده است.\n` +
          "بک‌آپ دوره‌ای و اعلان‌های لحظه‌ای پنل به‌صورت خودکار برای شما ارسال می‌شود.",
      );
    } else {
      await sendBotMessage(
        token,
        chatId,
        `سلام${msg.from?.first_name ? ` ${escapeHtml(msg.from.first_name)}` : ""}!\n` +
          "برای دریافت بک‌آپ دوره‌ای و اعلان‌های لحظه‌ای پنل، کد تأیید یک‌بارمصرفی را که مالک سایت به شما داده است در همین چت بفرستید.\n\n" +
          "این بات فقط در چت خصوصی کار می‌کند و بک‌آپ/اعلان‌های سایت را برای اعضای تأییدشده می‌فرستد.",
      );
    }
    return;
  }

  if (linked) {
    await sendBotMessage(
      token,
      chatId,
      "✅ این چت قبلاً تأیید شده است؛ نیازی به فرستادن کد دوباره نیست. برای تغییر حساب، مالک ابتدا اتصال را قطع کند.",
    );
    return;
  }

  if (!looksLikeBackupTelegramCode(text)) {
    await sendBotMessage(token, chatId, "کد نامعتبر است. کد تأیید را دقیقاً همان‌طور که مالک سایت فرستاده بفرستید.");
    return;
  }

  await verifyBackupCode({
    token,
    chatId,
    rawCode: text,
    telegramName: msg.from?.first_name ?? "",
    telegramUsername: msg.from?.username ?? "",
  });
}

/**
 * حلقه‌ی دریافت پیام‌ها — یک‌بار در instrumentation بوت می‌شود. توکن هر دور
 * تازه خوانده می‌شود؛ بنابراین تغییر توکن از پنل بدون ری‌استارت اعمال می‌شود
 * (حداکثر با تاخیر یک long-poll). خطای 409 (توکن تکراری/مصرف‌کننده‌ی دیگر)
 * فقط لاگ می‌شود و حلقه ادامه می‌دهد.
 */
export function startBackupTelegramPolling(): void {
  if (pollingStarted) return;
  pollingStarted = true;

  void (async () => {
    await sleep(20_000); // فرصت به boot/migration
    let activeToken = "";
    let offset = 0;
    let lastConflictLog = 0;

    while (true) {
      try {
        const token = await readBackupBotToken();
        if (!token) {
          await sleep(30_000);
          continue;
        }
        if (token !== activeToken) {
          activeToken = token;
          offset = 0;
          console.log("[backup-bot] توکن ربات بک‌آپ بارگذاری/تغییر کرد.");
        }

        const res = await telegramApi<TelegramUpdate[]>(
          token,
          "getUpdates",
          { timeout: 20, offset, allowed_updates: ["message"] },
          35_000,
        );
        if (!res.ok) {
          const description = res.description ?? "";
          if (/409|conflict/i.test(description) && Date.now() - lastConflictLog > 5 * 60 * 1000) {
            lastConflictLog = Date.now();
            console.error(
              "[backup-bot] تعارض getUpdates (احتمالاً همین توکن در بات دیگری استفاده می‌شود):",
              description,
            );
          }
          await sleep(10_000);
          continue;
        }

        for (const update of res.result ?? []) {
          offset = Math.max(offset, update.update_id + 1);
          await handleBackupBotUpdate(token, update);
        }
      } catch (error) {
        console.error("[backup-bot] خطای حلقه‌ی دریافت پیام:", error instanceof Error ? error.message : error);
        await sleep(10_000);
      }
    }
  })();
}
