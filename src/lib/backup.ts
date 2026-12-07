import { gzipSync } from "node:zlib";
import type { Dirent } from "node:fs";
import { readdir, readFile, stat } from "node:fs/promises";
import path from "node:path";
import nodemailer from "nodemailer";
import { eq } from "drizzle-orm";
import { strToU8, type AsyncZippable, type ZipOptions } from "fflate";

import { db, pool } from "@/db";
import { siteSettings } from "@/db/schema";
import { SETTINGS_ID, invalidateSettingsCache } from "@/lib/settings";
import { htmlTemplate } from "@/lib/email";
import { encryptBackup, isBackupEncryptionEnabled } from "@/lib/backup-crypto";
import { getSiteVersion } from "@/lib/version";
import {
  aggregateBackupStatus,
  chooseBackupVariant,
  type BackupRunStatus,
} from "@/lib/backup-delivery-policy";
import {
  BACKUP_DATABASE_FILE,
  BACKUP_FORMAT,
  BACKUP_FORMAT_VERSION,
  BACKUP_MANIFEST_FILE,
  BACKUP_README_FILE,
  MAX_DELIVERABLE_ENTRIES,
  MAX_MEDIA_ENTRIES,
  envMb,
  sha256Hex,
  zipAsync,
  type BackupDeliverableEntry,
  type BackupManifest,
  type BackupMediaEntry,
} from "@/lib/backup-zip";

/**
 * بک‌آپ کامل سایت — نسخه‌ی ZIP.
 *
 * ساختار فایل خروجی:
 *   manifest.json          — نسخه فرمت، زمان، تعداد/حجم و sha256 هر فایل
 *   database.json          — همه‌ی جدول‌های public (بدون بایت‌های media)
 *   media/<path>           — همه‌ی تصاویر/لوگو/PDFهای آپلودی از جدول media_files
 *   private/deliverables/* — فایل‌های تحویل سفارش (در DB ذخیره نمی‌شوند)
 *   README.txt             — راهنمای کوتاه بازیابی
 *
 * اگر `BACKUP_ENCRYPTION_KEY` تنظیم شده باشد، کل ZIP با AES-256-GCM رمز
 * می‌شود (`.zip.enc`)؛ همان قرارداد قبلی، فقط روی ZIP.
 *
 * برای سازگاری عقب‌رو، `buildDatabaseBackup()` همان خروجی قدیمی JSON+gzip را
 * می‌سازد (بدون media) و مسیر `?scope=db`/بازیابی فایل‌های قدیمی از آن استفاده
 * می‌کند.
 */

export const BACKUP_MIN_INTERVAL_HOURS = 1;
export const BACKUP_MAX_INTERVAL_HOURS = 168; // یک هفته

const STORE: ZipOptions = { level: 0 };
const FAST: ZipOptions = { level: 1 };
const TEXT: ZipOptions = { level: 6 };

type TableDump = {
  table: string;
  rowCount: number;
  rows: Record<string, unknown>[];
};

type DatabasePayload = {
  generatedAt: string;
  source: string;
  version: number;
  tableCount: number;
  totalRows: number;
  tables: TableDump[];
};

export type BackupBuildResult = {
  buffer: Buffer;
  fileName: string;
  mode: "full" | "db";
  tableCount: number;
  totalRows: number;
  mediaCount: number;
  mediaBytes: number;
  deliverableCount: number;
  deliverableBytes: number;
  includedMedia: boolean;
  notice?: string;
};

export class BackupTooLargeError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "BackupTooLargeError";
  }
}

/* -------------------------------------------------------------------------- */
/*                              Database dump                                 */
/* -------------------------------------------------------------------------- */

/**
 * لیست همه‌ی جدول‌های واقعی schema عمومی — `media_files` عمداً کنار گذاشته
 * می‌شود چون بایت‌هایش در `media/` زیپ می‌آید و تکرار آن هم حجم را دو برابر
 * می‌کند هم JSON را غیرقابل‌مدیریت.
 */
async function listPublicTables(): Promise<string[]> {
  const result = await pool.query<{ table_name: string }>(
    `SELECT table_name FROM information_schema.tables
     WHERE table_schema = 'public' AND table_type = 'BASE TABLE'
       AND table_name <> 'media_files'
     ORDER BY table_name;`,
  );
  return result.rows.map((row) => row.table_name);
}

async function dumpTable(table: string): Promise<TableDump> {
  // نام جدول از information_schema خودمان می‌آید (نه ورودی کاربر).
  const result = await pool.query(`SELECT * FROM "${table}";`);
  return { table, rowCount: result.rowCount ?? result.rows.length, rows: result.rows };
}

async function buildDatabasePayload(): Promise<{
  json: string;
  tableCount: number;
  totalRows: number;
}> {
  const tables = await listPublicTables();
  const dumps: TableDump[] = [];
  for (const table of tables) {
    dumps.push(await dumpTable(table));
  }
  const totalRows = dumps.reduce((sum, dump) => sum + dump.rowCount, 0);
  const payload: DatabasePayload = {
    generatedAt: new Date().toISOString(),
    source: "ZeNOxWeb backup",
    version: 2,
    tableCount: dumps.length,
    totalRows,
    tables: dumps,
  };
  return {
    json: JSON.stringify(payload),
    tableCount: dumps.length,
    totalRows,
  };
}

function stamp(date = new Date()): string {
  return date.toISOString().slice(0, 19).replace(/[:T]/g, "-");
}

/** خروجی قدیمی (JSON همه‌ی جدول‌ها + gzip) — برای `?scope=db` و سازگاری. */
export async function buildDatabaseBackup(): Promise<{
  buffer: Buffer;
  fileName: string;
  tableCount: number;
  totalRows: number;
}> {
  const { json, tableCount, totalRows } = await buildDatabasePayload();
  const gzipped = gzipSync(Buffer.from(json, "utf-8"));
  const encrypted = encryptBackup(gzipped);
  const buffer = encrypted ?? gzipped;
  const fileName = encrypted
    ? `zenoxweb-backup-${stamp()}.json.gz.enc`
    : `zenoxweb-backup-${stamp()}.json.gz`;
  return { buffer, fileName, tableCount, totalRows };
}

/* -------------------------------------------------------------------------- */
/*                                  Files                                     */
/* -------------------------------------------------------------------------- */

const DELIVERABLE_NAME = /^[A-Za-z0-9_-][A-Za-z0-9._-]{0,160}$/;

async function readDeliverables(budgetBytes: number): Promise<{
  files: { name: string; data: Buffer; entry: BackupDeliverableEntry }[];
  totalBytes: number;
}> {
  const dir = path.join(process.cwd(), "private", "deliverables");
  let entries: Dirent[];
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch {
    return { files: [], totalBytes: 0 };
  }

  const files: { name: string; data: Buffer; entry: BackupDeliverableEntry }[] = [];
  let totalBytes = 0;
  for (const entry of entries) {
    if (!entry.isFile() || entry.name.startsWith(".") || !DELIVERABLE_NAME.test(entry.name)) continue;
    if (files.length >= MAX_DELIVERABLE_ENTRIES) {
      throw new BackupTooLargeError(
        `تعداد فایل‌های تحویل از سقف ${MAX_DELIVERABLE_ENTRIES} فایل بیشتر است؛ بکاپ کامل بدون حذف بی‌صدا متوقف شد.`,
      );
    }
    try {
      const info = await stat(path.join(dir, entry.name));
      if (!info.isFile() || info.size <= 0) continue;
      if (totalBytes + info.size > budgetBytes) {
        throw new BackupTooLargeError(
          "حجم فایل‌های تحویل سفارش از سقف بکاپ بیشتر است؛ ابتدا فایل‌های قدیمی را پاک‌سازی کنید.",
        );
      }
      const data = await readFile(path.join(dir, entry.name));
      totalBytes += data.byteLength;
      files.push({
        name: entry.name,
        data,
        entry: { name: entry.name, byteSize: data.byteLength, sha256: sha256Hex(data) },
      });
    } catch (error) {
      if (error instanceof BackupTooLargeError) throw error;
      // بکاپ ناقص هرگز نباید «موفق» گزارش شود؛ یک فایل تحویل غیرقابل‌خواندن
      // کل بکاپ را متوقف می‌کند تا مهاجرت با فایل گم‌شده انجام نشود.
      console.error(`[backup] خواندن فایل تحویل ${entry.name} ناموفق بود:`, error);
      throw new Error(
        `خواندن فایل تحویل ${entry.name} ناموفق بود؛ بکاپ برای جلوگیری از فایل ناقص متوقف شد.`,
      );
    }
  }
  return { files, totalBytes };
}

async function readMedia(maxTotalBytes: number): Promise<{
  files: { path: string; data: Buffer; entry: BackupMediaEntry }[];
  totalBytes: number;
  count: number;
}> {
  const stats = await pool.query<{ count: number; bytes: string }>(
    `SELECT count(*)::int AS count, coalesce(sum(byte_size), 0)::bigint AS bytes FROM "media_files"`,
  );
  const count = Number(stats.rows[0]?.count ?? 0);
  const totalBytes = Number(stats.rows[0]?.bytes ?? 0);
  if (count > MAX_MEDIA_ENTRIES) {
    throw new BackupTooLargeError(
      `تعداد فایل‌های تصویری (${count}) از سقف ${MAX_MEDIA_ENTRIES} فایل بیشتر است؛ بکاپ کامل بدون حذف بی‌صدا متوقف شد.`,
    );
  }
  if (totalBytes > maxTotalBytes) {
    throw new BackupTooLargeError(
      `حجم فایل‌های تصویری (${Math.round(totalBytes / 1024 / 1024)}MB) از سقف بکاپ ` +
        `(${Math.round(maxTotalBytes / 1024 / 1024)}MB) بیشتر است. سقف را با BACKUP_MAX_TOTAL_MB بالا ببرید.`,
    );
  }

  const result = await pool.query<{
    path: string;
    mimeType: string;
    byteSize: number;
    sha256: string;
    width: number | null;
    height: number | null;
    data: Buffer;
  }>(
    `SELECT path, mime_type AS "mimeType", byte_size AS "byteSize", sha256,
            width, height, data
     FROM "media_files" ORDER BY path`,
  );

  return {
    count,
    totalBytes,
    files: result.rows.map((row) => {
      const data = Buffer.isBuffer(row.data) ? row.data : Buffer.from(row.data);
      return {
        path: row.path,
        data,
        entry: {
          path: row.path,
          mimeType: row.mimeType,
          byteSize: Number(row.byteSize),
          sha256: row.sha256,
          width: row.width,
          height: row.height,
        },
      };
    }),
  };
}

function readmeText(): string {
  return [
    "ZeNOxWeb — بکاپ کامل سایت",
    "",
    "این ZIP شامل database.json (همه‌ی جدول‌ها)، media/ (همه‌ی تصاویر، لوگو، آواتار و PDFهای آپلودی)",
    "و در صورت وجود، private/deliverables/ (فایل‌های تحویل سفارش) است.",
    "",
    "بازیابی:",
    "  ۱) وارد پنل ادمین شوید: /admin/backup",
    "  ۲) فایل ZIP (یا ZIP رمزشده با پسوند .zip.enc) را در بخش «بازگردانی بک‌آپ» بارگذاری کنید.",
    "  ۳) گزینه‌ی «بازگردانی تنظیمات سایت» را برای مهاجرت کامل روشن بگذارید.",
    "",
    "اگر فایل .zip.enc است، مقدار BACKUP_ENCRYPTION_KEY سرور قبلی را روی سرور جدید هم بگذارید؛",
    "بدون همان کلید، بازیابی ممکن نیست.",
    "",
    "توجه: فایل .env (رمز دیتابیس، AUTH_SECRET و ...) عمداً داخل بکاپ نیست و باید جدا منتقل شود.",
    "",
  ].join("\n");
}

/* -------------------------------------------------------------------------- */
/*                               ZIP builder                                  */
/* -------------------------------------------------------------------------- */

async function buildZipBackup(options: {
  includeMedia: boolean;
  includeDeliverables: boolean;
  siteVersion: string;
}): Promise<BackupBuildResult> {
  const maxTotalMb = envMb("BACKUP_MAX_TOTAL_MB", 512, 8, 4096);
  const maxTotalBytes = maxTotalMb * 1024 * 1024;
  const maxUploadMb = envMb("BACKUP_MAX_UPLOAD_MB", 256, 8, 4096);

  const database = await buildDatabasePayload();
  const media = options.includeMedia
    ? await readMedia(maxTotalBytes)
    : { files: [], totalBytes: 0, count: 0 };
  const deliverables = options.includeDeliverables
    ? await readDeliverables(Math.max(0, maxTotalBytes - media.totalBytes))
    : { files: [], totalBytes: 0 };

  const generatedAt = new Date().toISOString();
  const manifest: BackupManifest = {
    format: BACKUP_FORMAT,
    formatVersion: BACKUP_FORMAT_VERSION,
    generatedAt,
    siteVersion: options.siteVersion,
    mode: options.includeMedia || options.includeDeliverables ? "full" : "db",
    includesSettings: true,
    database: {
      file: BACKUP_DATABASE_FILE,
      sha256: sha256Hex(Buffer.from(database.json, "utf8")),
      tableCount: database.tableCount,
      totalRows: database.totalRows,
    },
    media: {
      count: media.count,
      totalBytes: media.totalBytes,
      files: media.files.map((file) => file.entry),
    },
    deliverables: {
      count: deliverables.files.length,
      totalBytes: deliverables.totalBytes,
      files: deliverables.files.map((file) => file.entry),
    },
    limits: {
      maxTotalMb,
      maxUploadMb,
    },
  };

  const files: AsyncZippable = {};
  files[BACKUP_DATABASE_FILE] = [strToU8(database.json), TEXT];
  // تصاویر WebP/PDF از قبل فشرده‌اند؛ deflate فقط CPU می‌سوزاند.
  for (const file of media.files) {
    files[`media/${file.path}`] = [new Uint8Array(file.data), STORE];
  }
  for (const file of deliverables.files) {
    files[`private/deliverables/${file.name}`] = [new Uint8Array(file.data), FAST];
  }
  files[BACKUP_README_FILE] = [strToU8(readmeText()), TEXT];
  files[BACKUP_MANIFEST_FILE] = [strToU8(JSON.stringify(manifest, null, 2)), TEXT];

  const zipBuffer = await zipAsync(files, { level: 6 });
  const encrypted = encryptBackup(zipBuffer);
  const buffer = encrypted ?? zipBuffer;
  const fileName = encrypted
    ? `zenoxweb-backup-${stamp(new Date(generatedAt))}.zip.enc`
    : `zenoxweb-backup-${stamp(new Date(generatedAt))}.zip`;

  return {
    buffer,
    fileName,
    mode: manifest.mode,
    tableCount: database.tableCount,
    totalRows: database.totalRows,
    mediaCount: media.count,
    mediaBytes: media.totalBytes,
    deliverableCount: deliverables.files.length,
    deliverableBytes: deliverables.totalBytes,
    includedMedia: options.includeMedia,
  };
}

/** بکاپ کامل برای دکمه‌ی دانلود پنل. */
export async function buildFullBackup(): Promise<BackupBuildResult> {
  const rows = await db.select().from(siteSettings).where(eq(siteSettings.id, SETTINGS_ID)).limit(1);
  const siteVersion = getSiteVersion(rows[0]?.siteVersion);
  return buildZipBackup({ includeMedia: true, includeDeliverables: true, siteVersion });
}

/** بکاپ فقط‌دیتابیس — بدون فایل‌ها؛ برای کانال‌هایی که از سقف‌شان بزرگ‌تر است. */
export async function buildDatabaseOnlyBackup(): Promise<BackupBuildResult> {
  const rows = await db.select().from(siteSettings).where(eq(siteSettings.id, SETTINGS_ID)).limit(1);
  const siteVersion = getSiteVersion(rows[0]?.siteVersion);
  return buildZipBackup({ includeMedia: false, includeDeliverables: false, siteVersion });
}

/**
 * سقف ارسال تلگرام. Bot API ابری ۵۰MB است؛ اگر مالک یک Local Bot API Server
 * با TELEGRAM_BOT_API_BASE بالا آورده باشد، سقف مستند تلگرام ۲۰۰۰MB می‌شود.
 */
export function backupTelegramMaxMb(): number {
  const localApi = Boolean((process.env.TELEGRAM_BOT_API_BASE ?? "").trim());
  return envMb("BACKUP_TELEGRAM_MAX_MB", localApi ? 2000 : 50, 1, localApi ? 2000 : 50);
}

export type BackupRunResult = {
  success: boolean;
  status: BackupRunStatus;
  error?: string;
  includedMedia?: boolean;
  notice?: string;
  emailAttempted: boolean;
  telegramAttempted: boolean;
  telegramSent: number;
  telegramFailed: number;
};

export type BackupRunOptions = {
  /** آیا کانال ایمیل امتحان شود؟ پیش‌فرض true. */
  email?: boolean;
  /** آیا کانال تلگرام امتحان شود؟ پیش‌فرض true. */
  telegram?: boolean;
  /** مقصد موقت ایمیل (فرم بک‌آپ فوری) — بر backupEmail اولویت دارد. */
  emailOverride?: string;
  /** در اجرای دستی ایمیل، نبود مقصد خطاست؛ در اجرای زمان‌بندی‌شده فقط یعنی «ایمیل خاموش». */
  requireEmail?: boolean;
  /** در اجرای دستی تلگرام، کلید backupTelegramEnabled نادیده گرفته می‌شود. */
  requireTelegramEnabled?: boolean;
};

/**
 * یک چرخه‌ی کامل بک‌آپ: ساخت فایل (یک‌بار) + تحویل به کانال‌های فعال + ثبت
 * وضعیت نهایی. هرگز throw نمی‌کند؛ خطاها در backupLastStatus/LastError می‌آیند.
 *
 * چرا یک orchestrator؟ قبلاً زمان‌بند برای تلگرام یک ZIP می‌ساخت و برای ایمیل
 * یک ZIP دیگر؛ و اگر ایمیل خالی بود، backupLastRunAt هرگز به‌روز نمی‌شد و هر
 * ۵ دقیقه یک بک‌آپ کامل دوباره فرستاده می‌شد. اینجا یک ZIP ساخته می‌شود، برای
 * هر کانال فقط در صورت نیاز نسخه‌ی فقط‌دیتابیس، و در پایان یک وضعیت واحد ثبت
 * می‌شود.
 */
export async function runBackupCycle(options: BackupRunOptions = {}): Promise<BackupRunResult> {
  const rows = await db.select().from(siteSettings).where(eq(siteSettings.id, SETTINGS_ID)).limit(1);
  const settings = rows[0];
  const emailWanted = options.email !== false;
  const telegramWanted = options.telegram !== false;
  const to = (options.emailOverride ?? settings?.backupEmail ?? "").trim();
  const token = settings?.backupTelegramBotToken?.trim() ?? "";
  const telegramEnabledBySetting =
    options.requireTelegramEnabled === false ? true : Boolean(settings?.backupTelegramEnabled);

  const emailAttempted = emailWanted && Boolean(to);
  const telegramAttempted = telegramWanted && telegramEnabledBySetting;

  const finish = async (status: BackupRunStatus, error?: string, extra: Partial<BackupRunResult> = {}) => {
    await db
      .update(siteSettings)
      .set({
        backupLastRunAt: new Date(),
        backupLastStatus: status,
        backupLastError: (error ?? "").slice(0, 2000),
      })
      .where(eq(siteSettings.id, SETTINGS_ID));
    invalidateSettingsCache();
    return {
      success: status !== "FAILED",
      status,
      error,
      emailAttempted,
      telegramAttempted,
      telegramSent: 0,
      telegramFailed: 0,
      ...extra,
    } satisfies BackupRunResult;
  };

  if (emailWanted && options.requireEmail && !to) {
    return finish("FAILED", "ایمیل مقصد بک‌آپ تنظیم نشده است.");
  }
  if (!emailAttempted && !telegramAttempted) {
    return finish(
      "FAILED",
      "هیچ مقصدی برای بک‌آپ تنظیم نشده است؛ ایمیل مقصد خالی است و ارسال تلگرام هم فعال/دارای توکن نیست.",
    );
  }
  if (!emailAttempted && telegramAttempted && !token) {
    return finish("FAILED", "توکن ربات تلگرام بک‌آپ تنظیم نشده است.");
  }
  if (!isBackupEncryptionEnabled() && process.env.ALLOW_UNENCRYPTED_BACKUPS !== "true") {
    return finish(
      "FAILED",
      "BACKUP_ENCRYPTION_KEY تنظیم نشده است؛ ارسال بک‌آپ رمزنگاری‌نشده مسدود شد. " +
        "کلید را تنظیم کنید (حداقل ۳۲ کاراکتر) یا اگر عمداً می‌خواهید بدون رمز ارسال شود، ALLOW_UNENCRYPTED_BACKUPS=true بگذارید.",
    );
  }

  // برای جلوگیری از ساخت ZIP چندصد مگابایتی وقتی هیچ گیرنده‌ی تأییدشده‌ای
  // نیست، تعداد را پیش از ساخت می‌خوانیم. اگر ایمیل هم فعال باشد، چرخه
  // ادامه می‌یابد و فقط تلگرام به‌عنوان «ناموفق» ثبت می‌شود.
  let telegramRecipientCount: number | null = null;
  if (telegramAttempted) {
    try {
      const { countBackupTelegramRecipients } = await import("@/lib/backup-telegram-bot");
      telegramRecipientCount = await countBackupTelegramRecipients();
    } catch {
      telegramRecipientCount = null;
    }
    if (!emailAttempted && telegramRecipientCount === 0) {
      return finish(
        "FAILED",
        "هیچ گیرنده‌ی تأییدشده‌ی فعالی برای تلگرام وجود ندارد؛ برای اعضا کد تأیید بسازید.",
      );
    }
  }

  const siteVersion = getSiteVersion(settings?.siteVersion);
  let full: BackupBuildResult | null = null;
  let tooLargeNotice = "";
  try {
    full = await buildZipBackup({ includeMedia: true, includeDeliverables: true, siteVersion });
  } catch (error) {
    if (!(error instanceof BackupTooLargeError)) {
      return finish("FAILED", error instanceof Error ? error.message : "خطای ناشناخته در ساخت بک‌آپ");
    }
    tooLargeNotice = error.message;
  }

  let dbOnly: BackupBuildResult | null = null;
  const getDbOnly = async (): Promise<BackupBuildResult> => {
    if (!dbOnly) dbOnly = await buildDatabaseOnlyBackup();
    return dbOnly;
  };

  const emailMaxBytes = envMb("BACKUP_EMAIL_MAX_MB", 15, 1, 100) * 1024 * 1024;
  const telegramMaxBytes = backupTelegramMaxMb() * 1024 * 1024;
  let usedDbOnly = Boolean(tooLargeNotice);

  let emailSent = false;
  let emailError: string | undefined;
  let emailPartial = false;
  if (emailAttempted) {
    const variant =
      full && chooseBackupVariant(full.buffer.byteLength, emailMaxBytes) === "full" ? full : await getDbOnly();
    const result = await sendBackupEmail({ to, result: variant });
    emailSent = result.success;
    emailError = result.error;
    emailPartial = result.success && !variant.includedMedia;
    if (!variant.includedMedia) usedDbOnly = true;
  }

  let telegramSent = 0;
  let telegramFailed = 0;
  let telegramError: string | undefined;
  const telegramErrors: string[] = [];
  let telegramPartial = 0;
  if (telegramAttempted) {
    if (!token) {
      telegramFailed += 1;
      telegramError = "توکن ربات تلگرام بک‌آپ تنظیم نشده است.";
    } else if (telegramRecipientCount === 0) {
      telegramFailed += 1;
      telegramError = "هیچ گیرنده‌ی تأییدشده‌ی فعالی برای تلگرام وجود ندارد.";
    } else {
      const variant =
        full && chooseBackupVariant(full.buffer.byteLength, telegramMaxBytes) === "full" ? full : await getDbOnly();
      try {
        const { sendBackupToTelegramRecipients } = await import("@/lib/backup-telegram-bot");
        const result = await sendBackupToTelegramRecipients(variant);
        telegramSent = result.sent;
        telegramFailed = result.failed;
        telegramError = result.error;
        telegramErrors.push(...result.errors);
        if (result.total === 0) telegramFailed += 1;
        if (!variant.includedMedia) {
          telegramPartial = result.sent;
          usedDbOnly = true;
        }
      } catch (error) {
        telegramFailed += 1;
        telegramError = error instanceof Error ? error.message : "خطای ناشناخته ارسال تلگرام";
      }
    }
  }

  let delivered = 0;
  let failed = 0;
  let partial = 0;
  if (emailAttempted) {
    if (emailSent) {
      delivered += 1;
      if (emailPartial) partial += 1;
    } else {
      failed += 1;
    }
  }
  if (telegramAttempted) {
    delivered += telegramSent;
    failed += telegramFailed;
    partial += telegramPartial;
  }

  const status = aggregateBackupStatus({ delivered, failed, partial });
  const errors: string[] = [];
  if (emailAttempted && !emailSent && emailError) errors.push(`ایمیل: ${emailError}`);
  if (telegramAttempted) {
    if (telegramError) errors.push(`تلگرام: ${telegramError}`);
    errors.push(...telegramErrors.map((e) => `تلگرام: ${e}`));
  }
  if (status === "FAILED" && errors.length === 0) errors.push("هیچ ارسالی موفق نشد.");

  const sizeNotice = usedDbOnly
    ? tooLargeNotice ||
      `حجم بکاپ کامل از سقف یکی از کانال‌ها بیشتر بود؛ برای آن کانال فقط دیتابیس ارسال شد ` +
        `(سقف ایمیل ${envMb("BACKUP_EMAIL_MAX_MB", 15, 1, 100)}MB، سقف تلگرام ${backupTelegramMaxMb()}MB). ` +
        "برای نسخه‌ی کامل از دکمه‌ی «دانلود بک‌آپ کامل (ZIP)» استفاده کنید."
    : "";
  const errorText = errors.length > 0 ? errors.join(" | ") : sizeNotice;

  const result = await finish(status, errorText, {
    includedMedia: !usedDbOnly,
    notice: sizeNotice || undefined,
    telegramSent,
    telegramFailed,
  });
  if (status !== "FAILED" && sizeNotice) {
    console.log(`[backup] ${sizeNotice}`);
  }
  return result;
}

/** اجرای دستی ایمیل (دکمه‌ی پنل) — مستقل از تلگرام. */
export async function runBackupNow(emailOverride?: string): Promise<BackupRunResult> {
  return runBackupCycle({ email: true, telegram: false, emailOverride, requireEmail: true });
}

/** اجرای دستی تلگرام (دکمه‌ی پنل) — مستقل از ایمیل و بدون نیاز به کلید دوره‌ای. */
export async function runTelegramBackupNow(): Promise<BackupRunResult> {
  return runBackupCycle({ email: false, telegram: true, requireTelegramEnabled: false });
}

/* -------------------------------------------------------------------------- */
/*                                  Email                                     */
/* -------------------------------------------------------------------------- */

async function sendBackupEmail(params: {
  to: string;
  result: BackupBuildResult;
}): Promise<{ success: boolean; error?: string }> {
  // فایل بکاپ شامل هش رمزها، راز گوگل و توکن درگاه/پیامک/ایمیل است. اگر
  // BACKUP_ENCRYPTION_KEY تنظیم نشده باشد، فایل نباید از سرور بیرون برود مگر
  // مالک صریحاً اجازه داده باشد. دانلود محلی از پنل دست‌نخورده است.
  if (!isBackupEncryptionEnabled() && process.env.ALLOW_UNENCRYPTED_BACKUPS !== "true") {
    return {
      success: false,
      error:
        "BACKUP_ENCRYPTION_KEY تنظیم نشده است؛ ارسال بک‌آپ رمزنگاری‌نشده مسدود شد. " +
        "کلید را تنظیم کنید (حداقل ۳۲ کاراکتر) یا اگر عمداً می‌خواهید بدون رمز ارسال شود، ALLOW_UNENCRYPTED_BACKUPS=true بگذارید.",
    };
  }

  if (!process.env.SMTP_HOST) {
    return { success: false, error: "SMTP_HOST تنظیم نشده است؛ ارسال ایمیل بک‌آپ ممکن نیست." };
  }
  try {
    const port = Number(process.env.SMTP_PORT ?? 25);
    const hasAuth = Boolean(process.env.SMTP_USER && process.env.SMTP_PASS);
    const transport = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port,
      secure: port === 465,
      auth: hasAuth ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } : undefined,
      tls: process.env.SMTP_STRICT_TLS === "true" ? undefined : { rejectUnauthorized: false },
      connectionTimeout: 15_000,
      greetingTimeout: 15_000,
      socketTimeout: 15_000,
    });

    const encrypted = isBackupEncryptionEnabled();
    const includesMediaText = params.result.includedMedia
      ? `بله — ${params.result.mediaCount} فایل (${Math.round(params.result.mediaBytes / 1024)}KB)`
      : "خیر — فایل‌های تصویری همراه این ایمیل نیستند";
    const html = htmlTemplate(`
      <h1>بک‌آپ سایت</h1>
      <p>یک نسخه از داده‌های سایت (${params.result.tableCount} جدول، ${params.result.totalRows} ردیف) پیوست این ایمیل شده است.</p>
      <p>شامل فایل‌های تصویری/لوگو: <strong>${includesMediaText}</strong></p>
      ${params.result.notice ? `<div class="alert">${params.result.notice}</div>` : ""}
      <div class="alert">
        ${
          encrypted
            ? "فایل پیوست با AES-256-GCM رمز شده است و فقط با BACKUP_ENCRYPTION_KEY همین سرور قابل بازیابی است. کلید را جدا از ایمیل نگه دارید."
            : "فایل پیوست رمزنگاری نشده. برای محرمانگی، BACKUP_ENCRYPTION_KEY را در تنظیمات سرور فعال کنید."
        }
      </div>
      <p style="font-size:12px;color:#64748b;">این ایمیل به‌صورت خودکار توسط سیستم بک‌آپ سایت ارسال شده است.</p>
    `);

    await transport.sendMail({
      from: process.env.MAIL_FROM ?? "support@zenoxweb.ir",
      to: params.to,
      subject: `بکاپ سایت | ${new Date().toLocaleDateString("fa-IR")}`,
      html,
      attachments: [{ filename: params.result.fileName, content: params.result.buffer }],
    });
    return { success: true };
  } catch (error) {
    return { success: false, error: error instanceof Error ? error.message : "خطای ناشناخته ارسال ایمیل بک‌آپ" };
  }
}


