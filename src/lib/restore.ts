import { gunzipSync } from "node:zlib";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { revalidatePath } from "next/cache";

import { pool } from "@/db";
import { decryptBackup, isEncryptedBackup } from "@/lib/backup-crypto";
import { ensureSchema } from "@/lib/migrate";
import { ensureSeed } from "@/lib/seed";
import { clearMediaCache, isSafeMediaPath } from "@/lib/media-store";
import { clearBrandLogoCache } from "@/lib/brand-logo-cache";
import { invalidateSettingsCache } from "@/lib/settings";
import {
  BACKUP_DATABASE_FILE,
  envMb,
  isZipBuffer,
  readBackupEntries,
  readBackupManifest,
  sha256Hex,
  type BackupDeliverableEntry,
  type BackupManifest,
  type BackupMediaEntry,
} from "@/lib/backup-zip";

/**
 * بازیابی سایت از بکاپ — ZIP کامل یا فرمت قدیمی JSON.
 *
 * ZIP کامل (خروجی `buildFullBackup`):
 *   ۱) manifest خوانده و اعتبارسنجی می‌شود (فرمت، تعداد، نام‌های امن)
 *   ۲) database.json و همه‌ی media/deliverables با sha256 بررسی می‌شوند
 *   ۳) جداول در یک تراکنش جایگزین می‌شوند؛ media هم داخل همان تراکنش
 *   ۴) فایل‌های تحویل بعد از commit روی دیسک نوشته می‌شوند
 *   ۵) کش‌ها (تنظیمات/media/لوگو) و صفحات ISR باطل می‌شوند
 *
 * حالت `full` تنظیمات سایت (لوگو، نام، متن‌ها و کلیدها) را هم برمی‌گرداند؛
 * حالت `db` (بکاپ ایمیلی/فرمت قدیمی) تنظیمات فعلی را دست‌نخورده نگه می‌دارد.
 *
 * جدول‌های state زنده (OTP، تلاش ورود، beacon، سشن‌ها و کدهای SSO) هرگز از
 * فایل وارد نمی‌شوند؛ بازیابی آن‌ها فقط وضعیت امنیتی را خراب می‌کند.
 */

export type RestoreReport = {
  ok: boolean;
  error?: string;
  mode?: "full" | "db" | "legacy";
  tablesImported: number;
  /** جدول‌هایی که عمداً وارد نشدند (reserved) یا در دیتابیس فعلی وجود ندارند */
  tablesSkipped: string[];
  rowsImported: number;
  skippedRows: number;
  backupGeneratedAt: string | null;
  mediaRestored: number;
  mediaBytes: number;
  deliverablesRestored: number;
  settingsRestored: boolean;
};

type TableDump = { table: string; rows: Record<string, unknown>[] };
type BackupPayload = { generatedAt?: string; source?: string; version?: number; tables?: TableDump[] };

type ZipMedia = { entry: BackupMediaEntry; data: Buffer };
type ZipDeliverable = { entry: BackupDeliverableEntry; data: Buffer };

/** حداکثر جدول‌ها در یک فایل بک‌آپ (دفاع عمقی در برابر فایل غلط) */
const MAX_TABLES = 500;
/** حداکثر ردیف در کل فایل */
const MAX_ROWS = 2_000_000;
/** الگوی مجاز برای نام ستون در بک‌آپ — هر چیز خارج از این الگو skip می‌شود */
const SAFE_COLUMN = /^[a-zA-Z_][a-zA-Z0-9_]*$/;
const DELIVERABLE_NAME = /^[A-Za-z0-9_-][A-Za-z0-9._-]{0,160}$/;

/**
 * state زنده‌ی سرور: هرگز از بکاپ وارد نمی‌شود.
 * `media_files` هم این‌جاست چون بایت‌هایش مسیر جداگانه‌ی ZIP دارد و در
 * database.json اصلاً وجود ندارد.
 */
const RESERVED_TABLES = new Set([
  "otp_codes",
  "login_attempts",
  "visit_beacons",
  "user_sessions",
  "sso_codes",
  "sso_access_tokens",
  "media_files",
]);

function fail(error: string): RestoreReport {
  return {
    ok: false,
    error,
    tablesImported: 0,
    tablesSkipped: [],
    rowsImported: 0,
    skippedRows: 0,
    backupGeneratedAt: null,
    mediaRestored: 0,
    mediaBytes: 0,
    deliverablesRestored: 0,
    settingsRestored: false,
  };
}

function stripSchema(name: string): string {
  return name.replace(/^"?\w+"?\./, "").replace(/"/g, "");
}

/** ستون‌های واقعی هر جدول از information_schema + تشخیص ستون‌های آرایه‌ی text[] */
async function loadSchema(): Promise<Map<string, { cols: Set<string>; arrayCols: Set<string> }>> {
  const columns = await pool.query<{ table_name: string; column_name: string; udt_name: string }>(
    `SELECT table_name, column_name, udt_name
     FROM information_schema.columns
     WHERE table_schema = 'public'`,
  );
  const map = new Map<string, { cols: Set<string>; arrayCols: Set<string> }>();
  for (const column of columns.rows) {
    if (!map.has(column.table_name)) {
      map.set(column.table_name, { cols: new Set(), arrayCols: new Set() });
    }
    const entry = map.get(column.table_name)!;
    entry.cols.add(column.column_name);
    if (column.udt_name.startsWith("_")) entry.arrayCols.add(column.column_name);
  }
  return map;
}

/** نقشه‌ی وابستگی FK (فرزند → والدین) از pg_constraint */
async function loadFkDependencies(): Promise<Map<string, Set<string>>> {
  const fks = await pool.query<{ child: string; parent: string }>(
    `SELECT conrelid::regclass::text AS child, confrelid::regclass::text AS parent
     FROM pg_constraint
     WHERE contype = 'f' AND connamespace = 'public'::regnamespace`,
  );
  const deps = new Map<string, Set<string>>();
  for (const fk of fks.rows) {
    const child = stripSchema(fk.child);
    const parent = stripSchema(fk.parent);
    if (child === parent) continue;
    if (!deps.has(child)) deps.set(child, new Set());
    deps.get(child)!.add(parent);
  }
  return deps;
}

/** ترتیب درج امن از نظر FK: والد قبل از فرزند؛ دورها با پردازش visiting قطع می‌شوند. */
async function resolveInsertOrder(requested: string[], existing: Set<string>): Promise<string[]> {
  const deps = await loadFkDependencies();
  const wanted = new Set(requested.filter((table) => existing.has(table)));
  const result: string[] = [];
  const state = new Map<string, "visiting" | "done">();

  const visit = (table: string) => {
    if (state.get(table) === "done") return;
    if (state.get(table) === "visiting") {
      state.set(table, "done");
      result.push(table);
      return;
    }
    state.set(table, "visiting");
    for (const parent of deps.get(table) ?? []) {
      if (wanted.has(parent)) visit(parent);
    }
    state.set(table, "done");
    result.push(table);
  };

  for (const table of requested) {
    if (existing.has(table)) visit(table);
  }
  return result;
}

function parseDatabasePayload(json: string): { payload: BackupPayload; totalRows: number } {
  let payload: BackupPayload;
  try {
    payload = JSON.parse(json) as BackupPayload;
  } catch {
    throw new Error("محتوای database.json معتبر نیست.");
  }
  if (!payload || typeof payload !== "object" || !Array.isArray(payload.tables) || payload.tables.length === 0) {
    throw new Error("ساختار فایل بک‌آپ معتبر نیست (خروجی بک‌آپ همین سایت لازم است).");
  }
  if (payload.tables.length > MAX_TABLES) {
    throw new Error(`تعداد جدول‌های فایل (${payload.tables.length}) بیشتر از حد مجاز (${MAX_TABLES}) است.`);
  }
  let totalRows = 0;
  for (const table of payload.tables) {
    if (!table || typeof table.table !== "string" || !table.table.trim() || !Array.isArray(table.rows)) {
      throw new Error("ساختار جداول داخل فایل بک‌آپ معتبر نیست.");
    }
    totalRows += table.rows.length;
  }
  if (totalRows > MAX_ROWS) {
    throw new Error(`تعداد ردیف‌های فایل (${totalRows}) بیشتر از حد مجاز (${MAX_ROWS}) است.`);
  }
  return { payload, totalRows };
}

async function writeDeliverables(items: ZipDeliverable[]): Promise<number> {
  if (items.length === 0) return 0;
  const dir = path.join(process.cwd(), "private", "deliverables");
  await mkdir(dir, { recursive: true });
  let written = 0;
  for (const item of items) {
    if (!DELIVERABLE_NAME.test(item.entry.name)) continue;
    try {
      await writeFile(path.join(dir, item.entry.name), item.data);
      written += 1;
    } catch (error) {
      console.error(`[restore] نوشتن فایل تحویل ${item.entry.name} ناموفق بود:`, error);
    }
  }
  return written;
}

async function restoreDatabase(params: {
  payload: BackupPayload;
  mode: "full" | "db" | "legacy";
  restoreSettings: boolean;
  media: ZipMedia[] | null;
  deliverables: ZipDeliverable[];
  generatedAt: string | null;
}): Promise<RestoreReport> {
  try {
    // ساختار را تازه کن: بکاپ قدیمی ممکن است جدول‌های نسخه‌ی جدید را نداشته باشد.
    await ensureSchema();
  } catch (error) {
    const message = error instanceof Error ? error.message : "خطای ناشناخته";
    return fail(`به‌روزرسانی ساختار دیتابیس ناموفق بود: ${message}`);
  }

  const schema = await loadSchema();
  const existing = new Set(schema.keys());
  const byName = new Map((params.payload.tables ?? []).map((table) => [table.table, table]));
  const order = await resolveInsertOrder(
    (params.payload.tables ?? []).map((table) => table.table),
    existing,
  );

  const reserved = new Set(RESERVED_TABLES);
  if (!params.restoreSettings) reserved.add("site_settings");

  const client = await pool.connect();
  let rowsImported = 0;
  let skippedRows = 0;
  const tablesSkipped: string[] = [];
  let settingsRestored = false;
  let mediaRestored = 0;
  let mediaBytes = 0;

  try {
    await client.query("BEGIN");

    for (const table of order) {
      if (reserved.has(table)) {
        tablesSkipped.push(table);
        continue;
      }
      const dump = byName.get(table);
      const tableSchema = schema.get(table);
      if (!dump || !tableSchema) {
        tablesSkipped.push(table);
        continue;
      }

      await client.query(`DELETE FROM "${table}"`);
      if (table === "site_settings") settingsRestored = true;

      for (const row of dump.rows) {
        if (!row || typeof row !== "object" || Array.isArray(row)) {
          skippedRows += 1;
          continue;
        }
        const cols = Object.keys(row).filter((column) => SAFE_COLUMN.test(column) && tableSchema.cols.has(column));
        if (cols.length === 0) {
          skippedRows += 1;
          continue;
        }
        const quotedCols = cols.map((column) => `"${column}"`).join(", ");
        const placeholders = cols.map((_, index) => `$${index + 1}`).join(", ");
        const values = cols.map((column) => {
          const value = row[column];
          if (value === null || value === undefined) return null;
          if (tableSchema.arrayCols.has(column)) {
            if (Array.isArray(value)) return value;
            if (typeof value === "string") {
              const trimmed = value.trim();
              if (trimmed.startsWith("{") && trimmed.endsWith("}")) {
                const inner = trimmed.slice(1, -1).trim();
                return inner ? inner.split(",").map((item) => item.replace(/^"|"$/g, "")) : [];
              }
              return value;
            }
            try {
              const parsed = JSON.parse(String(value));
              return Array.isArray(parsed) ? parsed : value;
            } catch {
              return value;
            }
          }
          if (typeof value === "object") {
            // jsonb — pg رشته‌ی JSON می‌خواهد
            return JSON.stringify(value);
          }
          return value;
        });
        try {
          await client.query(`INSERT INTO "${table}" (${quotedCols}) VALUES (${placeholders})`, values);
          rowsImported += 1;
        } catch {
          skippedRows += 1;
        }
      }
    }

    // ---------- media (فقط ZIP کامل) ----------
    if (params.media !== null) {
      await client.query(`DELETE FROM "media_files"`);
      for (const item of params.media) {
        await client.query(
          `INSERT INTO "media_files"
             ("path", "mime_type", "byte_size", "sha256", "width", "height", "data")
           VALUES ($1, $2, $3, $4, $5, $6, $7)`,
          [
            item.entry.path,
            item.entry.mimeType,
            item.entry.byteSize,
            item.entry.sha256,
            item.entry.width ?? null,
            item.entry.height ?? null,
            item.data,
          ],
        );
        mediaRestored += 1;
        mediaBytes += item.data.byteLength;
      }
    }

    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    client.release();
    const message = error instanceof Error ? error.message : "خطای ناشناخته";
    return fail(`بازیابی نیمه‌کاره متوقف و به حالت قبل برگردانده شد (rollback): ${message}`);
  }
  client.release();

  const deliverablesRestored = await writeDeliverables(params.deliverables);

  // ---------- باطل‌کردن کش‌ها ----------
  try {
    clearMediaCache();
    clearBrandLogoCache();
    invalidateSettingsCache();
    revalidatePath("/", "layout");
    revalidatePath("/admin/backup");
  } catch (error) {
    // بازیابی انجام شده؛ خطای revalidate نباید نتیجه را «ناموفق» نشان دهد.
    console.error("[restore] cache invalidation failed (non-fatal)", error);
  }

  // اگر جدولی خالی ماند، seed همان مقادیر پیش‌فرض را برمی‌گرداند؛ حساب مالک
  // هم اگر در بک‌آپ نبود و OWNER_* در env باشد دوباره ساخته می‌شود.
  try {
    await ensureSeed({ skipSettings: true });
  } catch {
    /* seed هرگز نباید مانع اعلام موفقیت بازیابی شود */
  }

  // اتصال‌های تلگرام بک‌آپ عمداً از بک‌آپ بازگردانی نمی‌شوند: chat_id به
  // محیط/بات فعلی گره خورده و کدهای داخل بک‌آپ ممکن است هنوز معتبر به نظر
  // برسند. با پاک‌کردن، هر عضو باید با کد تازه دوباره تأیید شود.
  try {
    await pool.query('DELETE FROM "backup_telegram_recipients"');
  } catch (error) {
    console.error("[restore] پاک‌سازی اتصال‌های تلگرام بک‌آپ ناموفق بود (غیربحرانی)", error);
  }

  return {
    ok: true,
    mode: params.mode,
    tablesImported: order.filter((table) => !reserved.has(table) && byName.has(table) && existing.has(table)).length,
    tablesSkipped,
    rowsImported,
    skippedRows,
    backupGeneratedAt: params.generatedAt,
    mediaRestored,
    mediaBytes,
    deliverablesRestored,
    settingsRestored,
  };
}

async function restoreFromZip(
  buffer: Buffer,
  options: { restoreSettings: boolean },
): Promise<RestoreReport> {
  let manifest: BackupManifest;
  try {
    manifest = await readBackupManifest(buffer);
  } catch (error) {
    return fail(error instanceof Error ? error.message : "خواندن manifest بکاپ ناموفق بود.");
  }

  const maxTotalMb = envMb("BACKUP_MAX_TOTAL_MB", 512, 8, 4096);
  const maxTotalBytes = maxTotalMb * 1024 * 1024 + 128 * 1024 * 1024;

  // نام‌های امن و موردنیاز
  const wanted = new Set<string>([BACKUP_DATABASE_FILE]);
  for (const entry of manifest.media.files) {
    if (!isSafeMediaPath(entry.path)) {
      return fail(`مسیر فایل تصویری در manifest نامعتبر است: ${entry.path}`);
    }
    wanted.add(`media/${entry.path}`);
  }
  for (const entry of manifest.deliverables.files) {
    if (!DELIVERABLE_NAME.test(entry.name)) {
      return fail(`نام فایل تحویل در manifest نامعتبر است: ${entry.name}`);
    }
    wanted.add(`private/deliverables/${entry.name}`);
  }

  let entries: Record<string, Uint8Array>;
  try {
    entries = await readBackupEntries(buffer, wanted, maxTotalBytes);
  } catch (error) {
    return fail(error instanceof Error ? error.message : "باز کردن محتوای ZIP ناموفق بود.");
  }

  const databaseRaw = entries[BACKUP_DATABASE_FILE];
  if (!databaseRaw) {
    return fail("فایل database.json داخل ZIP پیدا نشد.");
  }
  const databaseBuffer = Buffer.from(databaseRaw);
  if (sha256Hex(databaseBuffer) !== manifest.database.sha256) {
    return fail("checksum فایل database.json با manifest نمی‌خواند؛ فایل بکاپ ناقص یا دست‌کاری‌شده است.");
  }

  let payload: BackupPayload;
  try {
    payload = parseDatabasePayload(databaseBuffer.toString("utf8")).payload;
  } catch (error) {
    return fail(error instanceof Error ? error.message : "ساختار database.json معتبر نیست.");
  }

  const media: ZipMedia[] = [];
  for (const entry of manifest.media.files) {
    const raw = entries[`media/${entry.path}`];
    if (!raw) return fail(`فایل تصویری ${entry.path} داخل ZIP نیست.`);
    const data = Buffer.from(raw);
    if (data.byteLength !== entry.byteSize || sha256Hex(data) !== entry.sha256) {
      return fail(`checksum فایل ${entry.path} با manifest نمی‌خواند.`);
    }
    media.push({ entry, data });
  }

  const deliverables: ZipDeliverable[] = [];
  for (const entry of manifest.deliverables.files) {
    const raw = entries[`private/deliverables/${entry.name}`];
    if (!raw) return fail(`فایل تحویل ${entry.name} داخل ZIP نیست.`);
    const data = Buffer.from(raw);
    if (data.byteLength !== entry.byteSize || sha256Hex(data) !== entry.sha256) {
      return fail(`checksum فایل تحویل ${entry.name} با manifest نمی‌خواند.`);
    }
    deliverables.push({ entry, data });
  }

  return restoreDatabase({
    payload,
    mode: manifest.mode === "full" ? "full" : "db",
    // ZIP کامل می‌تواند تنظیمات را هم برگرداند؛ ZIP نوع db هرگز.
    restoreSettings: manifest.mode === "full" && options.restoreSettings,
    // در ZIP نوع db، media عمداً null است تا فایل‌های فعلی حفظ شوند.
    media: manifest.mode === "full" ? media : null,
    deliverables: manifest.mode === "full" ? deliverables : [],
    generatedAt: manifest.generatedAt ?? null,
  });
}

/**
 * نقطه‌ی ورود بازیابی. هرگز throw نمی‌کند؛ همیشه RestoreReport برمی‌گرداند.
 */
export async function restoreFromBuffer(
  buffer: Buffer,
  options: { restoreSettings?: boolean } = {},
): Promise<RestoreReport> {
  // ---------- ۱) رمزگشایی (اختیاری) ----------
  try {
    if (isEncryptedBackup(buffer)) buffer = decryptBackup(buffer);
  } catch (error) {
    return fail(error instanceof Error ? error.message : "باز کردن بک‌آپ رمزشده ناموفق بود.");
  }

  // ---------- ۲) ZIP کامل ----------
  if (isZipBuffer(buffer)) {
    return restoreFromZip(buffer, { restoreSettings: options.restoreSettings ?? true });
  }

  // ---------- ۳) فرمت قدیمی: JSON یا JSON گزیپ‌شده ----------
  let json: string;
  try {
    json = gunzipSync(buffer).toString("utf8");
  } catch {
    const raw = buffer.toString("utf8");
    if (!raw.trim().startsWith("{")) {
      return fail("فایل قابل خواندن نیست؛ خروجی بک‌آپ باید ZIP یا JSON/JSON گزیپ‌شده باشد.");
    }
    json = raw;
  }

  let payload: BackupPayload;
  try {
    payload = parseDatabasePayload(json).payload;
  } catch (error) {
    return fail(error instanceof Error ? error.message : "ساختار فایل بک‌آپ معتبر نیست.");
  }

  return restoreDatabase({
    payload,
    mode: "legacy",
    // فرمت قدیمی تنظیمات را برنمی‌گرداند (رفتار قبلی حفظ می‌شود).
    restoreSettings: false,
    media: null,
    deliverables: [],
    generatedAt: typeof payload.generatedAt === "string" ? payload.generatedAt : null,
  });
}
