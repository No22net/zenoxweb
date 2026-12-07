import { createHash } from "node:crypto";
import { zip, unzip, type AsyncZippable, type AsyncZipOptions, type UnzipFileInfo } from "fflate";

/**
 * لایه‌ی ZIP بکاپ — بدون هیچ وابستگی بومی.
 *
 * چرا ZIP؟ خواسته‌ی مالک این بود که یک فایل واحد هم داده‌ی دیتابیس و هم
 * تصاویر/لوگو/فایل‌های تحویل را داشته باشد و همان فایل روی سرور جدید قابل
 * بازگردانی باشد. JSON گزیپ‌شده‌ی قبلی فقط جداول را داشت.
 *
 * امنیت:
 *  - نام ورودی‌ها از manifest اعتبارسنجی می‌شود؛ هیچ مسیر `..` یا مطلقی مجاز
 *    نیست و فایل‌ها هرگز داخل filesystem باز نمی‌شوند (به‌جز deliverables که
 *    نام تخت دارد).
 *  - قبل از استخراج، تعداد ورودی و مجموع حجم اصلی (originalSize) بررسی
 *    می‌شود تا zip-bomb حافظه‌ی سرور را نخورد.
 */

export const BACKUP_FORMAT = "zenoxweb-full-backup";
export const BACKUP_FORMAT_VERSION = 2;
export const BACKUP_DATABASE_FILE = "database.json";
export const BACKUP_MANIFEST_FILE = "manifest.json";
export const BACKUP_README_FILE = "README.txt";export const MAX_MEDIA_ENTRIES = 10_000;
export const MAX_DELIVERABLE_ENTRIES = 5_000;
export const MAX_MANIFEST_BYTES = 8 * 1024 * 1024;

export type BackupMediaEntry = {
  path: string;
  mimeType: string;
  byteSize: number;
  sha256: string;
  width?: number | null;
  height?: number | null;
};

export type BackupDeliverableEntry = {
  name: string;
  byteSize: number;
  sha256: string;
};

export type BackupManifest = {
  format: typeof BACKUP_FORMAT;
  formatVersion: number;
  generatedAt: string;
  siteVersion: string;
  mode: "full" | "db";
  includesSettings: boolean;
  database: {
    file: string;
    sha256: string;
    tableCount: number;
    totalRows: number;
  };
  media: {
    count: number;
    totalBytes: number;
    files: BackupMediaEntry[];
  };
  deliverables: {
    count: number;
    totalBytes: number;
    files: BackupDeliverableEntry[];
  };
  limits: {
    maxTotalMb: number;
    maxUploadMb: number;
  };
};

export function sha256Hex(input: Buffer | Uint8Array): string {
  return createHash("sha256").update(input).digest("hex");
}

export function envMb(name: string, fallback: number, min = 1, max = 4096): number {
  const parsed = Number(process.env[name] ?? "");
  if (!Number.isFinite(parsed) || parsed < min) return fallback;
  return Math.min(Math.round(parsed), max);
}

/** آیا این بافر یک ZIP است؟ (امضای PK\x03\x04) */
export function isZipBuffer(buffer: Buffer): boolean {
  return (
    buffer.length >= 4 &&
    buffer[0] === 0x50 &&
    buffer[1] === 0x4b &&
    buffer[2] === 0x03 &&
    buffer[3] === 0x04
  );
}

/** نام ورودی مجاز: مسیر نسبی با حداکثر دو سگمنت، بدون .. و بدون شروع با /. */
export function isSafeZipEntryName(name: string): boolean {
  if (typeof name !== "string" || !name || name.length > 300) return false;
  if (name.startsWith("/") || name.includes("\\") || name.includes("\0")) return false;
  const parts = name.split("/");
  if (parts.length > 3) return false;
  return parts.every((part) => part !== "" && part !== "." && part !== "..");
}

export function zipAsync(files: AsyncZippable, options: AsyncZipOptions = { level: 6 }): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    zip(files, options, (error, data) => {
      if (error) reject(error);
      else resolve(Buffer.from(data));
    });
  });
}

export function unzipAsync(
  buffer: Buffer,
  options: { filter?: (file: UnzipFileInfo) => boolean } = {},
): Promise<Record<string, Uint8Array>> {
  return new Promise((resolve, reject) => {
    unzip(new Uint8Array(buffer), options, (error, data) => {
      if (error) reject(error);
      else resolve(data);
    });
  });
}

/** فقط manifest را باز می‌کند (بدون لمس کردن فایل‌های حجیم). */
export async function readBackupManifest(buffer: Buffer): Promise<BackupManifest> {
  const files = await unzipAsync(buffer, {
    filter: (file) => file.name === BACKUP_MANIFEST_FILE && file.originalSize <= MAX_MANIFEST_BYTES,
  });
  const raw = files[BACKUP_MANIFEST_FILE];
  if (!raw) {
    throw new Error("فایل manifest.json داخل ZIP پیدا نشد؛ این فایل بکاپ کامل همین سایت نیست.");
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(Buffer.from(raw).toString("utf8"));
  } catch {
    throw new Error("محتوای manifest.json معتبر نیست.");
  }
  const manifest = parsed as BackupManifest;
  if (!manifest || manifest.format !== BACKUP_FORMAT) {
    throw new Error("فرمت این ZIP با بکاپ کامل ZeNOxWeb نمی‌خواند.");
  }
  if (!Number.isInteger(manifest.formatVersion) || manifest.formatVersion < 1) {
    throw new Error("نسخه‌ی فرمت بکاپ معتبر نیست.");
  }
  if (manifest.formatVersion > BACKUP_FORMAT_VERSION) {
    throw new Error(
      `این بکاپ با فرمت جدیدتر (${manifest.formatVersion}) ساخته شده و نسخه‌ی فعلی سایت از آن پشتیبانی نمی‌کند.`,
    );
  }
  if (!manifest.database || typeof manifest.database.sha256 !== "string") {
    throw new Error("اطلاعات دیتابیس در manifest ناقص است.");
  }
  if (!Array.isArray(manifest.media?.files) || !Array.isArray(manifest.deliverables?.files)) {
    throw new Error("فهرست فایل‌های manifest معتبر نیست.");
  }
  if (manifest.media.files.length > MAX_MEDIA_ENTRIES) {
    throw new Error(`تعداد فایل‌های تصویری (${manifest.media.files.length}) بیشتر از حد مجاز است.`);
  }
  if (manifest.deliverables.files.length > MAX_DELIVERABLE_ENTRIES) {
    throw new Error(`تعداد فایل‌های تحویل (${manifest.deliverables.files.length}) بیشتر از حد مجاز است.`);
  }
  return manifest;
}

/**
 * ورودی‌های مشخص را با سقف حجم استخراج می‌کند. اگر مجموع originalSize از
 * سقف رد شود، به‌جای OOM خطای روشن می‌دهد.
 */
export async function readBackupEntries(
  buffer: Buffer,
  wanted: Set<string>,
  maxTotalBytes: number,
): Promise<Record<string, Uint8Array>> {
  let total = 0;
  let exceeded = false;
  const files = await unzipAsync(buffer, {
    filter: (file) => {
      if (!wanted.has(file.name)) return false;
      if (!isSafeZipEntryName(file.name)) return false;
      if (total + file.originalSize > maxTotalBytes) {
        exceeded = true;
        return false;
      }
      total += file.originalSize;
      return true;
    },
  });
  if (exceeded) {
    throw new Error(
      `حجم باز‌شده‌ی بکاپ از سقف مجاز (${Math.round(maxTotalBytes / 1024 / 1024)}MB) بیشتر است.`,
    );
  }
  return files;
}
