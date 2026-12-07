/**
 * ابزارهای «شناسایی نوع واقعی تصویر» و «مسیر امن لوگو» — نسخه ۳.۱
 *
 * ── باگی که این فایل برای آن نوشته شد (کشف‌شده روی سایت زنده) ──
 * روی سرور پروداکشن، لوگوی آپلودی مالک یک فایل **PNG** با پسوند `.jpg` بود
 * (`/uploads/b29438ef-….jpg`؛ بایت‌های جادویی `89 50 4E 47`). چون سرور فایل‌های
 * public را بر اساس **پسوند** سرو می‌کند، پاسخ با `Content-Type: image/jpeg`
 * می‌آمد. مرورگرهایی که به MIME اعلام‌شده تکیه می‌کنند (Safari/Firefox و بعضی
 * مسیرهای decode کروم) ناحیه‌های **شفاف** تصویر را مشکی رندر می‌کنند — یعنی
 * «لوگو در وایت‌مود یک بک‌گراند سیاه می‌گیرد». همین یک فایل در نوبار، فوتر و
 * موشن ورودی استفاده می‌شد، پس هر سه شکایت کاربر یک ریشه داشت.
 *
 * راه‌حل دو لایه است:
 *  ۱) خواندن نوع واقعی از بایت‌های جادویی (`sniffImageType`) و سرو لوگو از یک
 *     روت امن (`/api/media/logo/…`) که همیشه Content-Type درست می‌دهد —
 *     مستقل از نام فایل. پس این باگ هرگز تکرار نمی‌شود.
 *  ۲) خودترمیمی هنگام بوت (`src/lib/media-repair.ts`) که فایل‌های بدنام را با
 *     پسوند درست بازنویسی می‌کند.
 */

export type ImageTypeInfo = {
  /** MIME واقعی محتوا */
  mime: string;
  /** پسوند متعارف همین نوع (بدون نقطه) */
  ext: string;
  /** پسوندهای جایگزینی که همین محتوا با آن‌ها هم پذیرفته می‌شود (مثل jpeg/jpg) */
  aliases: string[];
};

const PNG: ImageTypeInfo = { mime: "image/png", ext: "png", aliases: ["png"] };
const JPEG: ImageTypeInfo = { mime: "image/jpeg", ext: "jpg", aliases: ["jpg", "jpeg", "jpe"] };
const GIF: ImageTypeInfo = { mime: "image/gif", ext: "gif", aliases: ["gif"] };
const WEBP: ImageTypeInfo = { mime: "image/webp", ext: "webp", aliases: ["webp"] };
const AVIF: ImageTypeInfo = { mime: "image/avif", ext: "avif", aliases: ["avif"] };
const SVG: ImageTypeInfo = { mime: "image/svg+xml", ext: "svg", aliases: ["svg"] };

/**
 * تشخیص نوع واقعی تصویر از امضای ابتدای فایل (magic bytes) — بدون هیچ وابستگی.
 * `null` یعنی «نوع شناخته‌شده‌ای پیدا نشد» (نه اینکه فایل خراب است؛ ممکن است
 * فرمت نادری باشد که ما نمی‌شناسیم و باید با پسوند خودش سرو شود).
 */
export function sniffImageType(input: Uint8Array | Buffer): ImageTypeInfo | null {
  const b = input;
  if (b.length < 12) return null;

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47 &&
    b[4] === 0x0d && b[5] === 0x0a && b[6] === 0x1a && b[7] === 0x0a
  ) {
    return PNG;
  }
  // JPEG: FF D8 FF
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return JPEG;
  // GIF: "GIF8"
  if (b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x38) return GIF;
  // WebP: "RIFF"????"WEBP"
  if (
    b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 &&
    b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50
  ) {
    return WEBP;
  }
  // AVIF/HEIF: در بایت ۴..۷ «ftyp»، برند در بایت ۸..۱۱
  if (b[4] === 0x66 && b[5] === 0x74 && b[6] === 0x79 && b[7] === 0x70) {
    const brand = String.fromCharCode(b[8], b[9], b[10], b[11]);
    if (brand === "avif" || brand === "avis") return AVIF;
  }
  // SVG: فایل متنی — ابتدای آن <svg یا <?xml … <svg است.
  const head = Buffer.from(b.slice(0, 512)).toString("utf8").trimStart().toLowerCase();
  if (head.startsWith("<svg") || (head.startsWith("<?xml") && head.includes("<svg"))) {
    return SVG;
  }
  return null;
}

/** MIME متناظر با یک پسوند (برای fallback وقتی sniff چیزی پیدا نکرد). */
export function mimeForExtension(ext: string): string {
  const clean = ext.toLowerCase().replace(/^\./, "");
  for (const t of [PNG, JPEG, GIF, WEBP, AVIF, SVG]) {
    if (t.aliases.includes(clean)) return t.mime;
  }
  if (clean === "ico") return "image/x-icon";
  if (clean === "mp4") return "video/mp4";
  if (clean === "woff2") return "font/woff2";
  return "application/octet-stream";
}

/** پسوند یک مسیر/نام فایل (بدون نقطه، lowercase). */
export function extensionOf(name: string): string {
  const clean = name.split("?")[0].split("#")[0];
  const dot = clean.lastIndexOf(".");
  return dot === -1 ? "" : clean.slice(dot + 1).toLowerCase();
}

/** آیا محتوای واقعی فایل با پسوندش می‌خواند؟ */
export function extensionMatchesContent(contentType: ImageTypeInfo | null, ext: string): boolean {
  if (!contentType) return true; // نوع ناشناخته — دست نمی‌زنیم
  return contentType.aliases.includes(ext.toLowerCase());
}

/** تبدیل مسیر یک تصویر uploads به نام فایل امن (یا null اگر نامعتبر باشد). */
export function safeUploadFileName(url: string): string | null {
  if (typeof url !== "string") return null;
  let pathname = url.trim().split("?")[0].split("#")[0];
  if (!pathname.startsWith("/uploads/")) return null;
  pathname = pathname.slice("/uploads/".length);
  // گارد path traversal: فقط نام فایل تخت (بدون اسلش/بک‌اسلش/..) مجاز است.
  if (!pathname || pathname.includes("/") || pathname.includes("\\") || pathname.includes("..")) {
    return null;
  }
  if (pathname.startsWith(".")) return null;
  return pathname;
}

/** پیشوند روت امن لوگو — در middleware از مسیرهای ضدکش خارج شده است. */
export const LOGO_ROUTE_PREFIX = "/api/media/logo/";

/**
 * مسیر نمایش لوگو. برای فایل‌های `/uploads/*` به روت امن لوگو مپ می‌شود (تا
 * همیشه Content-Type واقعی سرو شود)، و برای بقیه‌ی آدرس‌ها (لوگوی پیش‌فرض
 * برند، آدرس بیرونی، data:) دست‌نخورده برمی‌گردد.
 */
export function resolveLogoSrc(url?: string | null, width?: number): string {
  if (!url) return "";
  const name = safeUploadFileName(url);
  if (!name) return url;
  // نسخه ۴.۰.۱ — نسخه‌ی عرض‌دار (روت با sharp ریسایز می‌کند و immutable کش
  // می‌شود). لوگو در جای ۳۲/۶۴px نمایش داده می‌شود ولی فایل ۵۱۲×۵۱۲ است؛
  // ۱۲۸px برای DPR ۳ هم کافی است و ~۸۰٪ حجم را کم می‌کند.
  const query = width ? `?w=${width}` : "";
  return `${LOGO_ROUTE_PREFIX}${name}${query}`;
}