import { readFile } from "node:fs/promises";
import path from "node:path";

import { parseVariantWidth, resizeImageToWidth } from "@/lib/image";
import { extensionOf, mimeForExtension, safeUploadFileName, sniffImageType } from "@/lib/media";
import { getMediaFile } from "@/lib/media-store";

/**
 * روت امن نمایش لوگو — نسخه ۳.۱
 *
 * چرا این روت وجود دارد؟ روی سرور، لوگوی آپلودی مالک یک **PNG با پسوند .jpg**
 * بود؛ Next فایل‌های public را بر اساس پسوند سرو می‌کند، پس پاسخ با
 * `Content-Type: image/jpeg` می‌رفت و مرورگر ناحیه‌های شفاف را **مشکی** رندر
 * می‌کرد (باگ «بک‌گراند سیاه لوگو در وایت‌مود» — نوبار، فوتر و موشن ورودی).
 *
 * این روت نوع واقعی فایل را از بایت‌های جادویی می‌خواند و همان MIME درست را
 * می‌دهد — پس دیگر هیچ اهمیت ندارد که فایل با چه پسوندی ذخیره شده باشد.
 *
 * نکات کارایی/امنیت:
 *  - فقط داخل `public/uploads` و فقط نام فایل تخت (سگمنت واحد؛ بدون / و \ و
 *    ..) خوانده می‌شود؛ درخواست مسیردار ۴۰۰ می‌گیرد (گارد path traversal).
 *  - `Cache-Control: immutable` یک‌ساله + `CDN-Cache-Control` برای کش لبه؛
 *    این مسیر در middleware از «ضدکش» مستثنا شده (matcher و STATIC_PREFIXES).
 *  - متن پاسخ (SVG) با CSP همین سایت سرو می‌شود و هرگز HTML تفسیر نمی‌شود
 *    (`nosniff`) — پس حتی فایل مخرب هم به‌عنوان صفحه اجرا نمی‌شود.
 *  - اگر فایل نبود، به لوگوی پیش‌فرض برند fallback می‌شود تا سایت هرگز لوگوی
 *    شکسته نشان ندهد.
 */

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const UPLOADS_DIR = path.join(process.cwd(), "public", "uploads");

const CACHE_HEADERS: Record<string, string> = {
  "Cache-Control": "public, max-age=31536000, immutable",
  "CDN-Cache-Control": "max-age=31536000",
  "Cloudflare-CDN-Cache-Control": "max-age=31536000",
  Vary: "Accept-Encoding",
  "X-Content-Type-Options": "nosniff",
  // نسخه ۳.۲.۲ — حتی اگر فایل SVG قدیمی در uploads باشد، هنگام باز شدن
  // مستقیم هیچ اسکریپت/منبعی اجرا نمی‌شود (دفاع در برابر XSS مبتنی بر SVG).
  "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; sandbox",
};

/** فقط فرمت‌های تصویری مجاز — uploads به‌طور عادی WebP می‌سازد. */
const ALLOWED_EXTENSIONS = new Set(["webp", "png", "jpg", "jpeg", "gif", "avif"]);

/** لوگوی پیش‌فرض برند در صورت نبودن فایل — صفحه هرگز تصویر شکسته نمی‌بیند. */
const FALLBACK_LOGO = "brand/logo-indigo-64.png";

async function serveBrandFallback() {
  try {
    const buf = await readFile(path.join(process.cwd(), "public", FALLBACK_LOGO));
    return new Response(new Uint8Array(buf), {
      status: 200,
      headers: { ...CACHE_HEADERS, "Content-Type": "image/png" },
    });
  } catch {
    return new Response("Not found", { status: 404 });
  }
}

export async function GET(
  request: Request,
  { params }: { params: Promise<{ name: string }> },
) {
  const { name } = await params;
  // نسخه ۴.۰.۱ — نسخه‌ی عرض‌دار (?w=128). لوگو در جای ۳۲/۶۴px دیده می‌شود
  // ولی فایل ذخیره‌شده ۵۱۲×۵۱۲ است؛ این نسخه ~۸۰٪ حجم را کم می‌کند.
  const width = parseVariantWidth(new URL(request.url).searchParams.get("w"));
  // نام امن: فقط یک سگمنت تخت (بدون اسلش/بک‌اسلش/..). مسیرهای تودرتو رد می‌شوند.
  const fileName = safeUploadFileName(`/uploads/${String(name ?? "")}`);
  if (!fileName || !ALLOWED_EXTENSIONS.has(extensionOf(fileName))) {
    return new Response("Bad request", { status: 400 });
  }

  // اول دیتابیس (منبع حقیقت)، بعد دیسک برای فایل‌های legacy.
  const stored = await getMediaFile(fileName);
  if (stored) {
    const sniffed = sniffImageType(stored.data);
    const contentType = sniffed?.mime ?? stored.mimeType ?? mimeForExtension(extensionOf(fileName));
    const resized = width ? await resizeImageToWidth(stored.data, width, `logo:${fileName}`) : null;
    return new Response(new Uint8Array(resized ?? stored.data), {
      status: 200,
      headers: { ...CACHE_HEADERS, "Content-Type": resized ? "image/webp" : contentType },
    });
  }

  let buffer: Buffer;
  try {
    buffer = await readFile(path.join(UPLOADS_DIR, fileName));
  } catch {
    return serveBrandFallback();
  }

  const sniffed = sniffImageType(buffer);
  const contentType = sniffed?.mime ?? mimeForExtension(extensionOf(fileName));
  const resized = width ? await resizeImageToWidth(buffer, width, `logo:${fileName}`) : null;

  return new Response(new Uint8Array(resized ?? buffer), {
    status: 200,
    headers: { ...CACHE_HEADERS, "Content-Type": resized ? "image/webp" : contentType },
  });
}
