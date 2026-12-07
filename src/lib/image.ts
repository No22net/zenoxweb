import sharp from "sharp";

/**
 * تبدیل خودکار تصاویر به WebP (تصمیم مالک، نسخه ۲.۱):
 * هر تصویری که از مسیر /api/upload آپلود می‌شود، قبل از ذخیره به WebP تبدیل
 * می‌شود. WebP در کیفیت مشابه معمولا ۲۵ تا ۳۴٪ حجم کمتری دارد و چون خروجی
 * زیرساخت ما (مرورگرهای مدرن + اینماد) همیشه پشتیبانی‌اش می‌کند، فرمت قدیمی
 * را نگه نمی‌داریم — یک فایل، یک فرمت، ساده و سریع.
 *
 * - کیفیت ۸۲ (تعادل حجم/کیفیت)
 * - بدون upscale: اگر تصویر کوچک‌تر از ۱۹۲۰ پیکسل باشد، همان‌طور می‌ماند
 * - حداکثر ۱۹۲۰ پیکسل ضلع بزرگ (برای کاور نمونه‌کار/وبلاگ کاملا کافی است)
 * - بدون حفظ EXIF (حریم خصوصی + حجم کمتر)
 */

/** حداقل بایت‌های یک تصویر قابل تبدیل — فایل‌های خراب را زودتر رد می‌کنیم */
const MIN_IMAGE_BYTES = 64;

export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024; // 10MB (بالا از 5MB قبلی)

/**
 * سقف پیکسل ورودی — نسخه ۳.۲.۲
 * یک PNG 10MB می‌تواند پس از decode چند صد مگابایت رم شود (decompression bomb).
 * ۴۰ مگاپیکسل برای لوگو/کاور/مقاله بیش از اندازه کافی است و sharp را از
 * تخصیص حافظه‌ی خارج از کنترل دور می‌کند.
 */
const MAX_INPUT_PIXELS = 40_000_000;

export type ImageConversionResult =
  | { ok: true; buffer: Buffer; width: number; height: number; bytes: number }
  | { ok: false; error: string };

export async function convertToWebp(buffer: Buffer): Promise<ImageConversionResult> {
  if (buffer.length < MIN_IMAGE_BYTES) {
    return { ok: false, error: "فایل تصویر نامعتبر یا خراب است." };
  }
  try {
    const pipeline = sharp(buffer, { failOn: "warning", limitInputPixels: MAX_INPUT_PIXELS }).rotate(); // rotate() = احترام به EXIF orientation
    const meta = await sharp(buffer, { limitInputPixels: MAX_INPUT_PIXELS }).metadata();
    const width = meta.width ?? 0;
    const height = meta.height ?? 0;

    // فقط اگر بزرگ‌تر از سقف است کوچک کن — هرگز بزرگ‌تر نمی‌کنیم
    if (width > 1920 || height > 1920) {
      pipeline.resize({ width: 1920, height: 1920, fit: "inside", withoutEnlargement: true });
    }
    const out = await pipeline.webp({ quality: 82, effort: 4 }).toBuffer({ resolveWithObject: true });
    return {
      ok: true,
      buffer: out.data,
      width: out.info.width,
      height: out.info.height,
      bytes: out.data.length,
    };
  } catch (error) {
    console.error("[image] تبدیل WebP ناموفق بود:", error);
    return { ok: false, error: "فایل ارسالی تصویر معتبری نیست (یا فرمت پشتیبانی نمی‌شود)." };
  }
}

/**
 * نسخه ۲.۵ — ریسایز سبک برای کارت‌ها (نمونه‌کار/وبلاگ/ویترین): حداکثر ۹۶۰px
 * ضلع بزرگ با کیفیت ۷۸. تصاویر کارت هرگز به ۱۹۲۰px نیاز ندارند؛ سرو کردن
 * نسخه‌ی سبک‌تر = لود سریع‌تر موبایل با همین یک فایل.
 */
export async function convertToCardWebp(buffer: Buffer): Promise<ImageConversionResult> {
  if (buffer.length < MIN_IMAGE_BYTES) {
    return { ok: false, error: "فایل تصویر نامعتبر یا خراب است." };
  }
  try {
    const pipeline = sharp(buffer, { failOn: "warning", limitInputPixels: MAX_INPUT_PIXELS }).rotate();
    const out = await pipeline
      .resize({ width: 960, height: 960, fit: "inside", withoutEnlargement: true })
      .webp({ quality: 78, effort: 4 })
      .toBuffer({ resolveWithObject: true });
    return {
      ok: true,
      buffer: out.data,
      width: out.info.width,
      height: out.info.height,
      bytes: out.data.length,
    };
  } catch (error) {
    console.error("[image] تبدیل WebP کارت ناموفق بود:", error);
    return { ok: false, error: "فایل ارسالی تصویر معتبری نیست (یا فرمت پشتیبانی نمی‌شود)." };
  }
}


export type ServiceImageVariant = { width: number; height: number; buffer: Buffer; bytes: number };

export type ServiceImageResult =
  | { ok: true; buffer: Buffer; width: number; height: number; bytes: number; variants: ServiceImageVariant[] }
  | { ok: false; error: string };

/**
 * نسخه ۳.۳.۱ — تصویر خدمت: یک نسخه‌ی اصلی حداکثر ۱۶۰۰px و دو نسخه‌ی
 * ۴۸۰/۹۶۰px برای موبایل و کارت. نام فایل‌ها را مسیر آپلود می‌سازد؛ این تابع
 * فقط بایت‌ها را برمی‌گرداند. اگر تصویر اصلی کوچک‌تر از یک breakpoint باشد،
 * آن نسخه ساخته نمی‌شود تا فایل تکراری/بزرگ‌شده نداشته باشیم.
 */
export async function convertToServiceWebp(buffer: Buffer): Promise<ServiceImageResult> {
  if (buffer.length < MIN_IMAGE_BYTES) {
    return { ok: false, error: "فایل تصویر نامعتبر یا خراب است." };
  }
  try {
    const base = sharp(buffer, { failOn: "warning", limitInputPixels: MAX_INPUT_PIXELS }).rotate();
    const out = await base
      .resize({ width: 1600, height: 1600, fit: "inside", withoutEnlargement: true })
      .webp({ quality: 80, effort: 4 })
      .toBuffer({ resolveWithObject: true });
    const variants: ServiceImageVariant[] = [];
    for (const target of [480, 960]) {
      if (target >= out.info.width) continue;
      const v = await sharp(buffer, { failOn: "warning", limitInputPixels: MAX_INPUT_PIXELS })
        .rotate()
        .resize({ width: target, fit: "inside", withoutEnlargement: true })
        .webp({ quality: 78, effort: 4 })
        .toBuffer({ resolveWithObject: true });
      variants.push({ width: v.info.width, height: v.info.height, buffer: v.data, bytes: v.data.length });
    }
    return {
      ok: true,
      buffer: out.data,
      width: out.info.width,
      height: out.info.height,
      bytes: out.data.length,
      variants,
    };
  } catch (error) {
    console.error("[image] تبدیل WebP خدمت ناموفق بود:", error);
    return { ok: false, error: "فایل ارسالی تصویر معتبری نیست (یا فرمت پشتیبانی نمی‌شود)." };
  }
}

/* -------------------------------------------------------------------------- */
/*        نسخه ۴.۰.۱ — نسخه‌های عرض‌دار برای لوگو و کاور کارت‌ها              */
/* -------------------------------------------------------------------------- */

/**
 * عرض‌های مجازِ نسخه‌ی ریسایز. عدد دلخواه از query پذیرفته نمی‌شود تا هر
 * درخواست نتواند یک resize تازه روی سرور بسازد (ضد DoS حافظه/CPU).
 */
const VARIANT_WIDTHS = new Set([64, 96, 128, 192, 256, 384, 480, 768, 960, 1280, 1600, 1920]);

export function parseVariantWidth(value: string | null): number | null {
  if (!value) return null;
  const width = Number(value);
  return Number.isInteger(width) && VARIANT_WIDTHS.has(width) ? width : null;
}

/**
 * کش کوچک نسخه‌های ریسایز. هر نسخه فقط یک‌بار ساخته می‌شود و بعد از آن
 * هم از همین کش و هم از کش CDN (هدر immutable) سرو می‌شود.
 */
const variantCache = new Map<string, Buffer>();
const VARIANT_CACHE_MAX = 48;

/**
 * اگر عرض فایل اصلی از عرض هدف بزرگ‌تر باشد، همان تصویر را به WebP با عرض
 * مشخص تبدیل می‌کند؛ در غیر این صورت `null` (فایل اصلی، بدون upscale).
 */
export async function resizeImageToWidth(
  buffer: Buffer,
  width: number,
  cacheKey: string,
): Promise<Buffer | null> {
  const key = `${cacheKey}:${width}`;
  const cached = variantCache.get(key);
  if (cached) return cached;
  try {
    const meta = await sharp(buffer, { limitInputPixels: MAX_INPUT_PIXELS }).metadata();
    if (!meta.width || meta.width <= width) return null;
    const out = await sharp(buffer, { failOn: "warning", limitInputPixels: MAX_INPUT_PIXELS })
      .rotate()
      .resize({ width, withoutEnlargement: true })
      .webp({ quality: 80, effort: 4 })
      .toBuffer();
    variantCache.set(key, out);
    if (variantCache.size > VARIANT_CACHE_MAX) {
      const oldest = variantCache.keys().next().value;
      if (oldest !== undefined) variantCache.delete(oldest);
    }
    return out;
  } catch {
    // فایل خراب/فرمت پشتیبانی‌نشده — مسیر اصلی همان فایل را سرو می‌کند.
    return null;
  }
}
