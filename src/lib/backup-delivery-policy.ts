/**
 * سیاست خالص تحویل بک‌آپ — بدون دیتابیس و بدون شبکه.
 *
 * چرا جدا شد؟ `src/lib/backup.ts` به pg و nodemailer وابسته است؛ منطق
 * «کدام نسخه (کامل/فقط‌دیتابیس) برای کدام کانال» و «وضعیت نهایی چرخه چیست»
 * باید مستقل و قابل‌تست باشد. این ماژول فقط توابع خالص دارد.
 */

export type BackupRunStatus = "SENT" | "SENT_PARTIAL" | "PARTIAL" | "FAILED";

export type BackupDeliveryCounters = {
  /** تعداد ارسال‌های موفق (ایمیل یا هر گیرنده‌ی تلگرام) */
  delivered: number;
  /** تعداد ارسال‌های ناموفق */
  failed: number;
  /** زیرمجموعه‌ی ارسال‌های موفق که فقط نسخه‌ی بدون فایل را گرفتند */
  partial: number;
};

/**
 * وضعیت نهایی یک چرخه:
 *  - هیچ ارسال موفقی نداشته → FAILED
 *  - بعضی موفق و بعضی ناموفق → PARTIAL
 *  - همه موفق ولی بعضی فقط دیتابیس → SENT_PARTIAL
 *  - همه موفق با فایل کامل → SENT
 */
export function aggregateBackupStatus(counters: BackupDeliveryCounters): BackupRunStatus {
  const delivered = Math.max(0, Math.trunc(counters.delivered));
  const failed = Math.max(0, Math.trunc(counters.failed));
  const partial = Math.max(0, Math.trunc(counters.partial));

  if (delivered === 0) return "FAILED";
  if (failed > 0) return "PARTIAL";
  if (partial > 0) return "SENT_PARTIAL";
  return "SENT";
}

/**
 * انتخاب نسخه‌ی ارسال بر اساس حجم ZIP کامل و سقف کانال.
 * سقف نامعتبر یا صفر یعنی «هیچ فایل کاملی مجاز نیست» و نتیجه db است.
 */
export function chooseBackupVariant(fullBytes: number, maxBytes: number): "full" | "db" {
  if (!Number.isFinite(fullBytes) || fullBytes < 0) return "db";
  const cap = Number.isFinite(maxBytes) && maxBytes > 0 ? maxBytes : 0;
  return fullBytes <= cap ? "full" : "db";
}

/** برچسب فارسی وضعیت چرخه برای پنل و پیام‌ها. */
export function backupStatusLabelFa(status: BackupRunStatus | string): string {
  switch (status) {
    case "SENT":
      return "موفق";
    case "SENT_PARTIAL":
      return "موفق (بدون فایل‌ها)";
    case "PARTIAL":
      return "موفق (بعضی گیرنده‌ها ناموفق)";
    case "FAILED":
      return "ناموفق";
    default:
      return "—";
  }
}
