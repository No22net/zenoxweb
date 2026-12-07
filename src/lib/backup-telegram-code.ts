import { createHash, randomInt } from "node:crypto";

/**
 * کد تأیید گیرنده‌ی بک‌آپ تلگرام — یک‌بارمصرف و ۲۴ ساعته.
 *
 * چرا کد؟ ربات تلگرام نمی‌تواند به کاربر پیام اول بدهد؛ مالک کد را به عضو
 * تیم می‌دهد و عضو آن را به بات می‌فرستد. کد در دیتابیس فقط به‌صورت
 * SHA-256 ذخیره می‌شود (مثل توکن‌های SSO) و پس از مصرف پاک می‌شود.
 *
 * الفبا عمداً بدون 0/O/1/I است تا کد در پیام تلگرام قابل‌خواندن باشد.
 * ۱۰ کاراکتر از ۳۲ کاراکتر = ۵۰ بیت آنتروپی؛ همراه با محدودیت تلاش و
 * انقضای ۲۴ ساعته برای این کاربرد کافی است.
 */

const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const PREFIX = "ZXB";
const SEGMENT_LENGTH = 5;
const SEGMENTS = 2;
const BODY_LENGTH = SEGMENT_LENGTH * SEGMENTS;

export const BACKUP_TELEGRAM_CODE_TTL_MS = 24 * 60 * 60 * 1000;
export const BACKUP_TELEGRAM_CODE_MAX_ATTEMPTS = 10;

/** تولید کد تازه با قالب ZXB-XXXXX-XXXXX. */
export function generateBackupTelegramCode(): string {
  let body = "";
  for (let i = 0; i < BODY_LENGTH; i++) {
    body += ALPHABET[randomInt(ALPHABET.length)];
  }
  return `${PREFIX}-${body.slice(0, SEGMENT_LENGTH)}-${body.slice(SEGMENT_LENGTH)}`;
}

/**
 * نرمال‌سازی ورودی کاربر: حذف فاصله/خط تیره/کاراکترهای غیرمجاز و uppercase.
 * خروجی شامل پیشوند ZXB است؛ هش روی همین شکل محاسبه می‌شود.
 */
export function normalizeBackupTelegramCode(raw: string): string {
  return String(raw ?? "")
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "");
}

/** هش قطعی کد برای ذخیره/جستجو؛ کد خام هرگز در DB نمی‌ماند. */
export function hashBackupTelegramCode(raw: string): string {
  return createHash("sha256").update(normalizeBackupTelegramCode(raw), "utf8").digest("hex");
}

/** آیا ورودی شکل یک کد این ماژول را دارد؟ (برای پاسخ سریع به پیام‌های نامربوط) */
export function looksLikeBackupTelegramCode(raw: string): boolean {
  const normalized = normalizeBackupTelegramCode(raw);
  return normalized.length === PREFIX.length + BODY_LENGTH && normalized.startsWith(PREFIX);
}

/** زمان انقضای کد؛ جدا شده تا تست بدون دست‌کاری ساعت سیستم ممکن باشد. */
export function backupTelegramCodeExpiry(now = Date.now()): Date {
  return new Date(now + BACKUP_TELEGRAM_CODE_TTL_MS);
}
