import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";

/**
 * رمزنگاری اختیاری بک‌آپ دیتابیس — نسخه ۳.۲.۲
 *
 * ── چرا لازم است ──────────────────────────────────────────────────────────
 * فایل بک‌آپ همه‌ی جدول‌ها را دارد، از جمله `site_settings` که توکن آموت،
 * رمز SMTP و کلیدهای درگاه پرداخت در آن است. gzip فقط فشرده می‌کند و هیچ
 * محرمانگی‌ای نمی‌دهد؛ اگر ایمیل بک‌آپ یا فایل دانلودی به دست کسی بیفتد،
 * کل رازهای سایت هم لو می‌رود. با تنظیم `BACKUP_ENCRYPTION_KEY` (حداقل ۳۲
 * کاراکتر) فایل با AES-256-GCM رمز می‌شود و بدون همان کلید قابل بازیابی
 * نیست — حتی اگر فایل عمومی شود.
 *
 * فرمت: `ZENOXBAK1` (۹ بایت) + IV (۱۲ بایت) + AuthTag (۱۶ بایت) + ciphertext
 * کلید واقعی از SHA-256 عبارت محیطی گرفته می‌شود تا طول دلخواه قابل‌قبول باشد.
 * GCM هم محرمانگی و هم یکپارچگی می‌دهد؛ دستکاری فایل در decrypt کشف می‌شود.
 *
 * بدون تنظیم کلید، رفتار قبلی (gzip ساده) حفظ می‌شود تا استقرارهای موجود
 * نشکنند؛ اما تنظیم کلید در پروداکشن به‌شدت توصیه می‌شود.
 */

const MAGIC = Buffer.from("ZENOXBAK1", "ascii");
const IV_LENGTH = 12;
const TAG_LENGTH = 16;

/** آیا این بافر خروجی بک‌آپ رمزشده‌ی همین سایت است؟ */
export function isEncryptedBackup(buffer: Buffer): boolean {
  return buffer.length > MAGIC.length + IV_LENGTH + TAG_LENGTH && buffer.subarray(0, MAGIC.length).equals(MAGIC);
}

/** آیا رمزنگاری بک‌آپ در این استقرار فعال است؟ */
export function isBackupEncryptionEnabled(): boolean {
  return (process.env.BACKUP_ENCRYPTION_KEY ?? "").trim().length >= 32;
}

function backupKey(): Buffer {
  const secret = (process.env.BACKUP_ENCRYPTION_KEY ?? "").trim();
  if (secret.length < 32) {
    throw new Error("BACKUP_ENCRYPTION_KEY تنظیم نشده یا کوتاه‌تر از ۳۲ کاراکتر است.");
  }
  return createHash("sha256").update(secret, "utf8").digest();
}

/** رمزکردن gzip بک‌آپ؛ اگر کلید تنظیم نشده باشد null برمی‌گردد. */
export function encryptBackup(gzipped: Buffer): Buffer | null {
  if (!isBackupEncryptionEnabled()) return null;
  const iv = randomBytes(IV_LENGTH);
  const cipher = createCipheriv("aes-256-gcm", backupKey(), iv);
  const encrypted = Buffer.concat([cipher.update(gzipped), cipher.final()]);
  return Buffer.concat([MAGIC, iv, cipher.getAuthTag(), encrypted]);
}

/** رمزگشایی بک‌آپ رمزشده؛ خطای کلید/دستکاری به پیام فارسی قابل‌فهم تبدیل می‌شود. */
export function decryptBackup(buffer: Buffer): Buffer {
  if (!isEncryptedBackup(buffer)) throw new Error("فایل بک‌آپ رمزشده نیست.");
  if (!isBackupEncryptionEnabled()) {
    throw new Error("این بک‌آپ رمز شده است؛ برای بازیابی، BACKUP_ENCRYPTION_KEY را در محیط تنظیم کنید.");
  }
  const ivStart = MAGIC.length;
  const tagStart = ivStart + IV_LENGTH;
  const dataStart = tagStart + TAG_LENGTH;
  const iv = buffer.subarray(ivStart, tagStart);
  const tag = buffer.subarray(tagStart, dataStart);
  const data = buffer.subarray(dataStart);
  try {
    const decipher = createDecipheriv("aes-256-gcm", backupKey(), iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(data), decipher.final()]);
  } catch {
    throw new Error("رمزگشایی بک‌آپ ناموفق بود؛ کلید BACKUP_ENCRYPTION_KEY یا سالم‌بودن فایل را بررسی کنید.");
  }
}
