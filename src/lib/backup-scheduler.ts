import { eq } from "drizzle-orm";

import { db } from "@/db";
import { siteSettings } from "@/db/schema";
import { SETTINGS_ID } from "@/lib/settings";
import { ensureSchema } from "@/lib/migrate";
import { runBackupCycle } from "@/lib/backup";

/**
 * حلقه‌ی زمان‌بند بک‌آپ خودکار — ایمیل و تلگرام در یک چرخه.
 *
 * هر ۵ دقیقه فقط بررسی می‌شود «آیا وقتش رسیده؟» (بر اساس backupLastRunAt +
 * backupIntervalHours). اگر بله، `runBackupCycle` یک ZIP کامل می‌سازد و به
 * کانال‌های فعال (ایمیل و/یا گیرنده‌های تأییدشده‌ی تلگرام) می‌فرستد.
 *
 * اصلاح مهم نسبت به نسخه‌ی قبل: قبلاً ارسال تلگرام پیش از `runBackupNow`
 * انجام می‌شد و `backupLastRunAt` فقط داخل مسیر ایمیل به‌روز می‌شد؛ یعنی اگر
 * ایمیل خالی بود، هر ۵ دقیقه یک بک‌آپ کامل دوباره ارسال می‌شد. حالا حتی وقتی
 * فقط تلگرام فعال است، وضعیت و زمان اجرا یک‌بار و درست ثبت می‌شود.
 *
 * تنظیمات هر دور تازه از دیتابیس خوانده می‌شود؛ تغییر بازه/وضعیت/توکن از پنل
 * بدون ری‌استارت کانتینر اعمال می‌شود.
 */

const CHECK_INTERVAL_MS = 5 * 60 * 1000;

let loopStarted = false;

async function checkAndRunIfDue(): Promise<void> {
  await ensureSchema();
  const rows = await db.select().from(siteSettings).where(eq(siteSettings.id, SETTINGS_ID)).limit(1);
  const settings = rows[0];
  if (!settings || !settings.backupEnabled) return;

  const intervalMs = Math.max(1, settings.backupIntervalHours) * 60 * 60 * 1000;
  const lastRun = settings.backupLastRunAt ? new Date(settings.backupLastRunAt).getTime() : 0;
  const dueAt = lastRun + intervalMs;
  if (Date.now() < dueAt) return;

  console.log("[backup] زمان بک‌آپ خودکار رسیده — ساخت یک نسخه و ارسال به کانال‌های فعال...");
  const result = await runBackupCycle({ email: true, telegram: true });
  console.log(
    `[backup] نتیجه: ${result.status}` +
      ` — ایمیل: ${result.emailAttempted ? "تلاش شد" : "غیرفعال/بدون مقصد"}` +
      ` — تلگرام: ${result.telegramAttempted ? `${result.telegramSent} موفق / ${result.telegramFailed} ناموفق` : "غیرفعال"}` +
      (result.error ? ` — ${result.error}` : ""),
  );
}

/**
 * راه‌اندازی حلقه — یک‌بار در بوت (instrumentation.ts) صدا زده می‌شود و تا
 * پایان عمر پروسه ادامه دارد. خطای هر چرخه هرگز حلقه یا سرور را متوقف نمی‌کند.
 */
export function startBackupScheduler(): void {
  if (loopStarted) return;
  loopStarted = true;

  void (async () => {
    // تاخیر کوتاه اولیه تا سرور بالا بیاید و migration تمام شود
    await new Promise((resolve) => setTimeout(resolve, 15_000));
    while (true) {
      try {
        await checkAndRunIfDue();
      } catch (error) {
        console.error("[backup] خطای حلقه‌ی زمان‌بند بک‌آپ:", error);
      }
      await new Promise((resolve) => setTimeout(resolve, CHECK_INTERVAL_MS));
    }
  })();
}
