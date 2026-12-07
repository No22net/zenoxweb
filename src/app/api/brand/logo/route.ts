import { readFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";

import { getSettings } from "@/lib/settings";
import { safeUploadFileName, sniffImageType } from "@/lib/media";
import { getMediaFile } from "@/lib/media-store";
import { clearBrandLogoCache, getBrandLogoCache, setBrandLogoCache } from "@/lib/brand-logo-cache";

/**
 * لوگوی سازمان برای موتورهای جست‌وجو — نسخه ۳.۶
 *
 * ── مشکلی که این روت حل می‌کند ──────────────────────────────────────────────
 * بعد از بازطراحی سئو، لوگوی اعلام‌شده به گوگل یا ۶۴×۶۴ بود (زیر حد ۱۱۲px)
 * یا مسیر نسبی/غیرقابل‌خزش. گوگل برای نمایش لوگو در نتایج جست‌وجو و پنل
 * دانش، یک تصویر مربعی، حداقل ۱۱۲×۱۱۲ (توصیه‌شده ۵۱۲×۵۱۲)، با URL
 * قابل‌خزش و Content-Type درست می‌خواهد.
 *
 * این روت همیشه یک PNG مربعی ۵۱۲×۵۱۲ برمی‌گرداند:
 *   • لوگوی آپلودی مالک (هر فرمتی که sharp بخواند) → داخل قاب مربعی شفاف
 *   • اگر لوگو نبود/خوانده نشد → آیکون رسمی برند ۵۱۲×۵۱۲
 * بنابراین JSON-LD همیشه یک URL مطلق، ثابت و معتبر اعلام می‌کند — مستقل از
 * اینکه مالک چه فرمت/ابعادی آپلود کرده باشد.
 *
 * امنیت: فقط فایل تخت داخل public/uploads خوانده می‌شود (بدون path traversal
 * و بدون fetch آدرس بیرونی — پس SSRF ممکن نیست). خروجی همیشه PNG تولیدشده
 * توسط sharp است، نه بایت خام آپلود کاربر.
 */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const SIZE = 512;
const UPLOADS_DIR = path.join(process.cwd(), "public", "uploads");
const FALLBACK_PATH = path.join(process.cwd(), "public", "brand", "favicon-512.png");

const CACHE_HEADERS: Record<string, string> = {
  // یک روز تازه + یک هفته سرو کهنه؛ تغییر لوگو در پنل بلافاصله روی HTML
  // اعمال می‌شود و این تصویر حداکثر یک روز بعد در خزنده‌های گوگل تازه می‌شود.
  "Cache-Control": "public, max-age=86400, stale-while-revalidate=604800",
  "CDN-Cache-Control": "max-age=604800, stale-while-revalidate=2592000",
  "Content-Type": "image/png",
  "X-Content-Type-Options": "nosniff",
};

/** تبدیل هر تصویر ورودی به PNG مربعی ۵۱۲×۵۱۲ با پس‌زمینه‌ی شفاف. */
async function squarePng(input: Buffer): Promise<Buffer> {
  const meta = await sharp(input).metadata();
  // SVG/WebP/PNG/JPEG همه با sharp خوانده می‌شوند؛ اگر ابعاد نامعلوم باشد
  // (مثلاً SVG بدون width/height) باز هم resize داخل قاب کار می‌کند.
  if (!meta.format) throw new Error("unsupported image");
  return sharp(input, { failOn: "warning" })
    .resize(SIZE - 32, SIZE - 32, { fit: "inside", withoutEnlargement: false })
    .extend({
      top: 16,
      bottom: 16,
      left: 16,
      right: 16,
      background: { r: 0, g: 0, b: 0, alpha: 0 },
    })
    .png({ compressionLevel: 9 })
    .toBuffer();
}

async function fallbackPng(): Promise<Buffer | null> {
  try {
    const buffer = await readFile(FALLBACK_PATH);
    return await squarePng(buffer);
  } catch {
    return null;
  }
}

/**
 * کش درون‌فرایندی خروجی نهایی — نسخه ۳.۶.۱
 *
 * sharp با compressionLevel 9 برای هر درخواست چند ده میلی‌ثانیه CPU می‌گیرد؛
 * این روت در proxy از rate-limit بیرون است و برای خزنده‌ها/مرورگرها ممکن است
 * بارها صدا زده شود. کلید کش همان `logoUrl` تنظیمات است (که خودش کش ساعتی
 * دارد)، پس بعد از تعویض لوگو در پنل، ورودی تازه خودکار ساخته می‌شود.
 * single-flight: درخواست‌های هم‌زمان همان Promise را await می‌کنند.
 */
function buildLogo(key: string): Promise<Buffer | null> {
  return (async () => {
    // فقط آپلودهای محلی: آدرس بیرونی عمداً دنبال نمی‌شود (SSRF + وابستگی به
    // سرویس ثالث). در آن حالت آیکون برند نمایش داده می‌شود.
    const fileName = safeUploadFileName(key);
    if (fileName) {
      // اول دیتابیس؛ فایل قدیمی روی دیسک fallback است.
      const stored = await getMediaFile(fileName);
      if (stored && sniffImageType(stored.data)) {
        try {
          return await squarePng(stored.data);
        } catch {
          /* پایین‌تر به دیسک/آیکون برند می‌رویم */
        }
      }
      try {
        const buffer = await readFile(path.join(UPLOADS_DIR, fileName));
        if (sniffImageType(buffer)) return await squarePng(buffer);
      } catch {
        /* پایین‌تر به آیکون برند می‌رویم */
      }
    }
    return fallbackPng();
  })();
}

function getLogoPng(key: string): Promise<Buffer | null> {
  const cached = getBrandLogoCache(key);
  if (cached) return cached;
  const png = buildLogo(key);
  setBrandLogoCache(key, png);
  // خطای موقت (مثلاً خواندن نشد) برای همیشه کش نشود.
  png.catch(() => clearBrandLogoCache());
  return png;
}

export async function GET() {
  let raw = "";
  try {
    const settings = await getSettings().catch(() => null);
    raw = settings?.logoUrl ?? "";
  } catch {
    /* تنظیمات در دسترس نیست → آیکون برند */
  }

  const png = await getLogoPng(raw);
  if (png) return new Response(new Uint8Array(png), { headers: CACHE_HEADERS });
  return new Response("Not found", { status: 404 });
}
