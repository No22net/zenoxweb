import { createHash } from "node:crypto";
import type { Dirent } from "node:fs";
import { readFile, readdir, stat } from "node:fs/promises";
import path from "node:path";

import { pool } from "@/db";
import { mediaFiles } from "@/db/schema";
import { extensionOf, mimeForExtension, sniffImageType } from "@/lib/media";

/**
 * ذخیره‌سازی فایل‌های آپلودی داخل PostgreSQL — منبع حقیقت.
 *
 * چرا؟ پیش از این تصاویر/لوگو روی volume داکر `public/uploads` بودند و بکاپ
 * پنل فقط JSON دیتابیس را می‌گرفت؛ یعنی مهاجرت به سرور دیگر همیشه یک فایل
 * جداگانه (و احتمالاً فراموش‌شده) داشت. حالا بایت‌ها در جدول `media_files`
 * هستند و بکاپ ZIP می‌تواند کل سایت را با خودش ببرد.
 *
 * قواعد:
 *  - همه‌ی URLهای قبلی `/uploads/<path>` دست‌نخورده‌اند؛ کلید جدول همان path
 *    نسبی است.
 *  - فایل‌های قدیمی روی دیسک حذف نمی‌شوند؛ فقط یک‌بار (idempotent) ایمپورت
 *    می‌شوند تا هیچ داده‌ای از دست نرود.
 *  - کش LRU کوچک برای لوگو/هیرو، تا سرو هر تصویر یک کوئری کامل bytea نزند.
 */

export type MediaMeta = {
  path: string;
  mimeType: string;
  byteSize: number;
  sha256: string;
  width: number | null;
  height: number | null;
  createdAt: Date;
};

export type MediaFile = MediaMeta & { data: Buffer };
export type MediaInput = {
  path: string;
  mimeType: string;
  data: Buffer;
  width?: number | null;
  height?: number | null;
};

const SAFE_SEGMENT = /^[A-Za-z0-9_-][A-Za-z0-9._-]{0,120}$/;
const MAX_LEGACY_FILE_BYTES = 32 * 1024 * 1024;

/** مسیر مجاز: یک یا دو سگمنت تخت، بدون .. و بدون شروع با نقطه. */
export function isSafeMediaPath(value: string): boolean {
  if (typeof value !== "string" || !value) return false;
  const parts = value.split("/");
  if (parts.length < 1 || parts.length > 2) return false;
  return parts.every((part) => SAFE_SEGMENT.test(part));
}

export function sha256Hex(buffer: Buffer | Uint8Array): string {
  return createHash("sha256").update(buffer).digest("hex");
}

function mimeForMediaPath(filePath: string): string {
  const ext = extensionOf(filePath);
  if (ext === "pdf") return "application/pdf";
  return mimeForExtension(ext);
}

/* -------------------------------------------------------------------------- */
/*                                   LRU                                      */
/* -------------------------------------------------------------------------- */

type CacheEntry = { data: Buffer; meta: MediaMeta };
const cache = new Map<string, CacheEntry>();
let cacheBytes = 0;

function cacheLimitBytes(): number {
  const mb = Number(process.env.MEDIA_CACHE_MB ?? "64");
  const safe = Number.isFinite(mb) && mb >= 0 ? Math.min(mb, 512) : 64;
  return Math.round(safe * 1024 * 1024);
}

function cacheSet(key: string, entry: CacheEntry): void {
  const limit = cacheLimitBytes();
  if (limit <= 0) return;
  const existing = cache.get(key);
  if (existing) {
    cacheBytes -= existing.data.byteLength;
    cache.delete(key);
  }
  cache.set(key, entry);
  cacheBytes += entry.data.byteLength;
  // eviction از قدیمی‌ترین (Map insertion order)
  while (cacheBytes > limit && cache.size > 0) {
    const oldestKey = cache.keys().next().value;
    if (oldestKey === undefined) break;
    const oldest = cache.get(oldestKey);
    if (oldest) cacheBytes -= oldest.data.byteLength;
    cache.delete(oldestKey);
  }
}

function cacheGet(key: string): CacheEntry | null {
  const entry = cache.get(key);
  if (!entry) return null;
  // touch: به انتهای Map منتقل کن
  cache.delete(key);
  cache.set(key, entry);
  return entry;
}

export function clearMediaCache(): void {
  cache.clear();
  cacheBytes = 0;
}

/* -------------------------------------------------------------------------- */
/*                                Queries                                     */
/* -------------------------------------------------------------------------- */

type MetaRow = {
  path: string;
  mimeType: string;
  byteSize: number;
  sha256: string;
  width: number | null;
  height: number | null;
  createdAt: Date | string;
};

function mapMeta(row: MetaRow): MediaMeta {
  return {
    path: row.path,
    mimeType: row.mimeType,
    byteSize: Number(row.byteSize),
    sha256: row.sha256,
    width: row.width,
    height: row.height,
    createdAt: row.createdAt instanceof Date ? row.createdAt : new Date(row.createdAt),
  };
}

/** متادیتای فایل بدون خواندن بایت‌ها — برای پاسخ 304 و بکاپ. */
export async function getMediaMeta(mediaPath: string): Promise<MediaMeta | null> {
  if (!isSafeMediaPath(mediaPath)) return null;
  try {
    const result = await pool.query<MetaRow>(
      `SELECT path, mime_type AS "mimeType", byte_size AS "byteSize", sha256,
              width, height, created_at AS "createdAt"
       FROM "media_files" WHERE path = $1 LIMIT 1`,
      [mediaPath],
    );
    const row = result.rows[0];
    return row ? mapMeta(row) : null;
  } catch {
    // جدول هنوز ساخته نشده (مثلاً فاز build) — مسیر قدیمی دیسک ادامه می‌دهد.
    return null;
  }
}

/** فایل کامل از دیتابیس؛ کش‌شده. */
export async function getMediaFile(mediaPath: string): Promise<MediaFile | null> {
  if (!isSafeMediaPath(mediaPath)) return null;
  const cached = cacheGet(mediaPath);
  if (cached) return { ...cached.meta, data: cached.data };

  try {
    const result = await pool.query<MetaRow & { data: Buffer }>(
      `SELECT path, mime_type AS "mimeType", byte_size AS "byteSize", sha256,
              width, height, created_at AS "createdAt", data
       FROM "media_files" WHERE path = $1 LIMIT 1`,
      [mediaPath],
    );
    const row = result.rows[0];
    if (!row) return null;
    const meta = mapMeta(row);
    const data = Buffer.isBuffer(row.data) ? row.data : Buffer.from(row.data);
    cacheSet(mediaPath, { data, meta });
    return { ...meta, data };
  } catch {
    return null;
  }
}

/** ردیف آماده برای insert داخل تراکنش آپلود. */
export function buildMediaRow(input: MediaInput): typeof mediaFiles.$inferInsert {
  if (!isSafeMediaPath(input.path)) {
    throw new Error("مسیر فایل نامعتبر است.");
  }
  return {
    path: input.path,
    mimeType: input.mimeType,
    byteSize: input.data.byteLength,
    sha256: sha256Hex(input.data),
    width: input.width ?? null,
    height: input.height ?? null,
    data: input.data,
  };
}

/** ذخیره‌ی یک فایل (idempotent) — برای PDF قرارداد و ابزارهای سرور. */
export async function putMediaFile(input: MediaInput): Promise<MediaMeta> {
  const row = buildMediaRow(input);
  await pool.query(
    `INSERT INTO "media_files"
       ("path", "mime_type", "byte_size", "sha256", "width", "height", "data")
     VALUES ($1, $2, $3, $4, $5, $6, $7)
     ON CONFLICT ("path") DO UPDATE SET
       "mime_type" = EXCLUDED."mime_type",
       "byte_size" = EXCLUDED."byte_size",
       "sha256" = EXCLUDED."sha256",
       "width" = EXCLUDED."width",
       "height" = EXCLUDED."height",
       "data" = EXCLUDED."data"`,
    [row.path, row.mimeType, row.byteSize, row.sha256, row.width, row.height, row.data],
  );
  const meta: MediaMeta = {
    path: row.path,
    mimeType: row.mimeType,
    byteSize: row.byteSize,
    sha256: row.sha256,
    width: row.width ?? null,
    height: row.height ?? null,
    createdAt: new Date(),
  };
  cacheSet(row.path, { data: input.data, meta });
  return meta;
}

/** حذف یک فایل (برای پاک‌سازی PDF نیمه‌کاره‌ی قرارداد). */
export async function deleteMediaFile(mediaPath: string): Promise<void> {
  if (!isSafeMediaPath(mediaPath)) return;
  await pool.query(`DELETE FROM "media_files" WHERE path = $1`, [mediaPath]);
  const existing = cache.get(mediaPath);
  if (existing) {
    cacheBytes -= existing.data.byteLength;
    cache.delete(mediaPath);
  }
}

export async function mediaStats(): Promise<{ count: number; bytes: number }> {
  try {
    const result = await pool.query<{ count: number; bytes: string }>(
      `SELECT count(*)::int AS count, coalesce(sum(byte_size), 0)::bigint AS bytes
       FROM "media_files"`,
    );
    return {
      count: Number(result.rows[0]?.count ?? 0),
      bytes: Number(result.rows[0]?.bytes ?? 0),
    };
  } catch {
    return { count: 0, bytes: 0 };
  }
}

/* -------------------------------------------------------------------------- */
/*                         Legacy disk import (one-time)                      */
/* -------------------------------------------------------------------------- */

export type LegacyImportReport = {
  scanned: number;
  imported: number;
  skipped: number;
  bytes: number;
};

/**
 * فایل‌های موجود در `public/uploads` (نسخه‌های قبل از انتقال به دیتابیس) را
 * یک‌بار به `media_files` می‌آورد. idempotent است: اگر path قبلاً در DB باشد،
 * دوباره نوشته نمی‌شود. هرگز فایلی را حذف/جابه‌جا نمی‌کند و هرگز throw نمی‌کند.
 */
export async function importLegacyUploads(): Promise<LegacyImportReport> {
  const report: LegacyImportReport = { scanned: 0, imported: 0, skipped: 0, bytes: 0 };
  const root = path.join(process.cwd(), "public", "uploads");

  let top: Dirent[];
  try {
    top = await readdir(root, { withFileTypes: true });
  } catch {
    return report; // پوشه وجود ندارد (نصب تازه) — کاری نیست
  }

  const candidates: { mediaPath: string; absolutePath: string }[] = [];
  for (const entry of top) {
    if (entry.name.startsWith(".")) continue;
    if (entry.isFile()) {
      candidates.push({ mediaPath: entry.name, absolutePath: path.join(root, entry.name) });
      continue;
    }
    if (!entry.isDirectory()) continue;
    try {
      const children = await readdir(path.join(root, entry.name), { withFileTypes: true });
      for (const child of children) {
        if (child.name.startsWith(".") || !child.isFile()) continue;
        candidates.push({
          mediaPath: `${entry.name}/${child.name}`,
          absolutePath: path.join(root, entry.name, child.name),
        });
      }
    } catch {
      /* زیرپوشه خوانده نشد — رد شو */
    }
  }

  for (const candidate of candidates) {
    report.scanned += 1;
    if (!isSafeMediaPath(candidate.mediaPath)) {
      report.skipped += 1;
      continue;
    }
    try {
      const info = await stat(candidate.absolutePath);
      if (!info.isFile() || info.size <= 0 || info.size > MAX_LEGACY_FILE_BYTES) {
        report.skipped += 1;
        continue;
      }
      const exists = await pool.query(
        `SELECT 1 FROM "media_files" WHERE path = $1 LIMIT 1`,
        [candidate.mediaPath],
      );
      if ((exists.rowCount ?? 0) > 0) {
        report.skipped += 1;
        continue;
      }
      const data = await readFile(candidate.absolutePath);
      const sniffed = sniffImageType(data);
      const mimeType = sniffed?.mime ?? mimeForMediaPath(candidate.mediaPath);
      await pool.query(
        `INSERT INTO "media_files"
           ("path", "mime_type", "byte_size", "sha256", "data")
         VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT ("path") DO NOTHING`,
        [candidate.mediaPath, mimeType, data.byteLength, sha256Hex(data), data],
      );
      report.imported += 1;
      report.bytes += data.byteLength;
    } catch (error) {
      report.skipped += 1;
      console.error(`[media-import] ${candidate.mediaPath} ناموفق بود:`, error);
    }
  }

  if (report.scanned > 0) {
    console.log(
      `[media-import] ${report.imported} فایل (${Math.round(report.bytes / 1024)}KB) به دیتابیس منتقل شد؛ ` +
        `${report.skipped} مورد رد شد.`,
    );
  }
  return report;
}
