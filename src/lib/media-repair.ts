import { readdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { eq } from "drizzle-orm";

import { db } from "@/db";
import { siteSettings } from "@/db/schema";
import { SETTINGS_ID } from "@/lib/settings";
import { extensionMatchesContent, extensionOf, safeUploadFileName, sniffImageType } from "@/lib/media";

/**
 * خودترمیمی فایل‌های تصویری بدنام — نسخه ۳.۱
 *
 * مسئله: فایل‌های `public/uploads` بر اساس **پسوند** سرو می‌شوند. اگر محتوای
 * فایل با پسوندش نخواند (مثلاً PNG ذخیره‌شده با نام `.jpg` — همان چیزی که روی
 * سرور لوگوی سایت را به باکس سیاه تبدیل کرده بود)، مرورگر MIME اشتباه می‌گیرد.
 *
 * این ماژول هنگام بوت (instrumentation) اجرا می‌شود و:
 *  ۱) فقط فایل‌هایی را بررسی می‌کند که در **ستون‌های تصویری تنظیمات** ارجاع
 *     داده شده‌اند (لوگو روشن/تاریک و نماد اعتماد)؛
 *  ۲) اگر محتوای فایل با پسوندش نخواند، فایل را با پسوند واقعی بازنویسی
 *     (rename) می‌کند و همان ارجاع در تنظیمات را به آدرس جدید به‌روزرسانی
 *     می‌کند ⇒ هیچ لینکی ۴۰۴ نمی‌شود.
 *  ۳) هرگز throw نمی‌کند: خودترمیمی یک «بهبود» است، نه شرط بالا آمدن سرور.
 *
 * ── چرا فقط همین چند فایل؟ ──
 * عکس‌های نمونه‌کار/وبلاگ هم می‌توانند بدنام باشند، اما آن‌ها در چند جدول
 * دیگر (cover_image، تصاویر مقاله، آلبوم نمونه‌کار) ارجاع دارند؛ rename کردن
 * آن‌ها بدون آپدیت همه‌ی آن جدول‌ها به عکس ۴۰۴ تبدیل می‌شود. برای آن‌ها
 * سر جای خود می‌مانند و اگر روزی لازم شد، می‌توان با دقت هر جدول را جدا
 * مهاجرت کرد. باگ واقعی مالک (لوگو) اینجا کامل و بی‌ریسک حل می‌شود.
 *
 * اجرا idempotent است: بار اول فایل/تنظیمات را درست می‌کند و از آن به بعد
 * چیزی برای تغییر نمی‌بیند. اگر فایل روی سرور نبود یا دسترسی نوشتن نبود،
 * فقط لاگ می‌کند و ادامه می‌دهد (روت امن لوگو مستقل از این، درست سرو می‌کند).
 */

const UPLOADS_DIR = path.join(process.cwd(), "public", "uploads");

/** ستون‌های تصویری تنظیمات که ارزش اصلاح دارند (لوگو و نماد اعتماد). */
const SETTINGS_IMAGE_COLUMNS = ["logoUrl", "logoDarkUrl", "enamadImage"] as const;
type SettingsImageColumn = (typeof SETTINGS_IMAGE_COLUMNS)[number];

type SettingsRow = Record<SettingsImageColumn, string> & { id: string };

export type RepairReport = {
  scanned: number;
  renamed: { from: string; to: string }[];
  settingsUpdated: string[];
};

/** نام فایل تازه برای همان محتوا با پسوند درست (بدون بازنویسی فایل‌های موجود). */
async function availableTargetName(fileName: string, ext: string, taken: Set<string>): Promise<string> {
  const stem = fileName.replace(/\.[^./\\]+$/, "") || fileName;
  let candidate = `${stem}.${ext}`;
  let i = 1;
  while (taken.has(candidate) || candidate === fileName) {
    candidate = `${stem}-${i}.${ext}`;
    i += 1;
  }
  return candidate;
}

/** اصلاح یک فایل بدنام و برگرداندن نام جدید (یا null اگر نیازی نبود). */
async function repairFile(
  fileName: string,
  taken: Set<string>,
): Promise<string | null> {
  let buffer: Buffer;
  try {
    buffer = await readFile(path.join(UPLOADS_DIR, fileName));
  } catch {
    return null; // فایل روی سرور نیست (مثلاً فقط در دیتابیس مانده) — رد شو
  }

  const sniffed = sniffImageType(buffer);
  const ext = extensionOf(fileName);
  if (!sniffed || extensionMatchesContent(sniffed, ext)) return null;

  const target = await availableTargetName(fileName, sniffed.ext, taken);
  const targetPath = path.join(UPLOADS_DIR, target);
  const sourcePath = path.join(UPLOADS_DIR, fileName);
  try {
    // اول rename (اتمیک و ارزان)؛ اگر ناکامی (مثلاً فایل قفل باشد) کپی می‌کنیم.
    await rename(sourcePath, targetPath).catch(async () => {
      await writeFile(targetPath, buffer);
    });
  } catch (error) {
    console.error(`[media-repair] rename failed for ${fileName}`, error);
    return null;
  }
  taken.add(target);
  return target;
}

/**
 * یک‌بار در طول عمر پروسه اجرا می‌شود (پرچم ماژول-لول) — هم در بوت و هم اگر
 * اکشن ادمین بخواهد فوراً بعد از ذخیره‌ی لوگو صدا بزند.
 */
let alreadyRan = false;

export async function repairMislabeledUploads(options?: { force?: boolean }): Promise<RepairReport | null> {
  if (alreadyRan && !options?.force) return null;
  alreadyRan = true;

  const report: RepairReport = { scanned: 0, renamed: [], settingsUpdated: [] };

  let names: string[] = [];
  try {
    names = await readdir(UPLOADS_DIR);
  } catch {
    return report; // پوشه هنوز ساخته نشده — چیزی برای اصلاح نیست
  }

  const taken = new Set(names);
  const mapping = new Map<string, string>();

  // فقط تنظیمات را می‌خوانیم (خطای دیتابیس کل ترمیم را متوقف نمی‌کند)
  let settings: SettingsRow | null = null;
  try {
    const rows = await db
      .select({
        id: siteSettings.id,
        logoUrl: siteSettings.logoUrl,
        logoDarkUrl: siteSettings.logoDarkUrl,
        enamadImage: siteSettings.enamadImage,
      })
      .from(siteSettings)
      .where(eq(siteSettings.id, SETTINGS_ID))
      .limit(1);
    settings = rows[0] ?? null;
  } catch (error) {
    console.error("[media-repair] settings read failed", error);
  }

  const referenced = new Set<string>();
  for (const column of SETTINGS_IMAGE_COLUMNS) {
    const name = safeUploadFileName(settings?.[column] ?? "");
    if (name) referenced.add(name);
  }

  // فقط فایل‌های ارجاع‌داده‌شده در تنظیمات (توضیح بالا: rename کردن بقیه‌ی
  // فایل‌ها می‌تواند ارجاع‌های جدول‌های محتوا را ۴۰۴ کند).
  for (const fileName of referenced) {
    if (fileName.startsWith(".") || fileName.includes("/")) continue;
    report.scanned += 1;
    const fixed = await repairFile(fileName, taken);
    if (fixed) {
      mapping.set(`/uploads/${fileName}`, `/uploads/${fixed}`);
      report.renamed.push({ from: fileName, to: fixed });
    }
  }

  if (settings && mapping.size > 0) {
    const patch: Partial<Record<SettingsImageColumn, string>> = {};
    for (const column of SETTINGS_IMAGE_COLUMNS) {
      const current = settings[column];
      const name = safeUploadFileName(current);
      if (!name) continue;
      const fixedUrl = mapping.get(`/uploads/${name}`);
      if (fixedUrl) {
        patch[column] = fixedUrl;
        report.settingsUpdated.push(`${column} → ${fixedUrl}`);
      }
    }
    if (Object.keys(patch).length > 0) {
      try {
        await db.update(siteSettings).set(patch).where(eq(siteSettings.id, SETTINGS_ID));
      } catch (error) {
        console.error("[media-repair] settings update failed", error);
      }
    }
  }

  if (report.renamed.length > 0) {
    console.log(
      `[media-repair] fixed ${report.renamed.length} mislabeled upload(s):`,
      JSON.stringify(report.renamed),
    );
  }
  return report;
}

/**
 * اصلاح یک آدرس مشخص. اکشنِ ذخیره‌ی لوگو با هر ذخیره این را صدا می‌زند تا اگر
 * مالکی فایلی با نام/پسوند ناهمخوان را دستی وارد کرد، همان لحظه با پسوند درست
 * بازنویسی شود (بدون نیاز به ری‌استارت سرور).
 *
 * نکته: `force` لازم است چون ترمیم بوت ممکن است قبلاً یک‌بار اجرا شده باشد.
 */
export async function repairUploadUrl(url: string): Promise<string> {
  const name = safeUploadFileName(url);
  if (!name) return url;

  // مسیر سریع: اگر محتوا با پسوند می‌خواند، هیچ کاری لازم نیست و به دیتابیس
  // دست نمی‌زنیم (اکثر ذخیره‌ها این حالت را دارند).
  try {
    const buffer = await readFile(path.join(UPLOADS_DIR, name));
    if (extensionMatchesContent(sniffImageType(buffer), extensionOf(name))) return url;
  } catch {
    return url; // فایل روی سرور نیست — آدرس را دست‌کاری نمی‌کنیم
  }

  const report = await repairMislabeledUploads({ force: true });
  const fixed = report?.renamed.find((r) => r.from === name);
  return fixed ? `/uploads/${fixed.to}` : url;
}
