/**
 * دامنه‌های رسمی اکوسیستم — تنها منبع حقیقت برای آدرس‌هایی که در UI دیده
 * می‌شوند یا برای SSO استفاده می‌شوند.
 *
 * چرا این فایل؟ قبلاً هر کامپوننت دامنه را جدا hardcode می‌کرد
 * (`zenoxctl.ir`، `zbacklink.ir`، `zenoxweb.ir`)؛ یعنی عوض‌کردن دامنه در `.env`
 * فقط لینک‌ها را عوض می‌کرد و برچسب روی صفحه همچنان دامنه‌ی قدیمی را نشان
 * می‌داد. حالا هر دو (آدرس مقصد و متنی که کاربر می‌بیند) از یک مقدار خوانده
 * می‌شوند.
 *
 * روی سرور، `deploy.sh`/`.env` دامنه‌های واقعی را می‌دهند؛ اگر متغیری نبود،
 * پیش‌فرض همان دامنه‌ی رسمی است — هرگز localhost یا دامنه‌ی نمایشی.
 */

/** origin خالص (پروتکل + هاست) با پیش‌فرض امن؛ مقدار خراب به پیش‌فرض برمی‌گردد. */
export function canonicalOrigin(value: string | undefined, fallback: string): string {
  const raw = (value ?? "").trim();
  if (!raw) return fallback;
  try {
    const url = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`);
    if (url.protocol !== "https:" && url.protocol !== "http:") return fallback;
    return `${url.protocol}//${url.host}`;
  } catch {
    return fallback;
  }
}

/** هاست نمایشی بدون پروتکل — همان چیزی که در چیپ‌های UI نوشته می‌شود. */
export function hostOf(origin: string): string {
  try {
    return new URL(origin).host;
  } catch {
    return origin;
  }
}

/** سایت اصلی — مرجع هویت و دامنه‌ای که مشتری می‌شناسد. */
export const SITE_URL = canonicalOrigin(process.env.NEXT_PUBLIC_SITE_URL, "https://zenoxweb.ir");

/** پنل کنترل — همان دامنه‌ای که در تنظیمات اتصال هم استفاده می‌شود. */
export const CONTROL_URL = canonicalOrigin(
  process.env.ZENOX_CONTROL_URL || process.env.NEXT_PUBLIC_CONTROL_URL,
  "https://zenoxctl.ir",
);

/** سایت بکلینک — مقصد CTAها و نمایش دامنه؛ ورودش مستقل و پیامکی است. */
export const BACKLINK_URL = canonicalOrigin(
  process.env.ZENOX_BACKLINK_URL || process.env.NEXT_PUBLIC_BACKLINK_URL,
  "https://zbacklink.ir",
);

export const SITE_HOST = hostOf(SITE_URL);
export const CONTROL_HOST = hostOf(CONTROL_URL);
export const BACKLINK_HOST = hostOf(BACKLINK_URL);
