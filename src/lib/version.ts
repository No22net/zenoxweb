/**
 * نسخه‌ی نمایشی سایت — سه لایه با اولویت روشن:
 *
 *  ۱) **تنظیمات دستی پنل ادمین** (`site_settings.site_version`). تصمیم مالک در
 *     نسخه ۲.۱۰: نسخه را خودش در تنظیمات می‌نویسد و همان در فوتر نمایش داده
 *     می‌شود. این لایه همیشه بالاتر از بقیه است، وگرنه نوشتن دستی بی‌اثر می‌شد.
 *  ۲) متغیر محیطی `NEXT_PUBLIC_SITE_VERSION` — `deploy.sh` در هر اجرا نام پوشه‌ی
 *     جاری (basename "$PWD") را در `.env` همگام می‌کند. چرا env و نه خواندن
 *     مستقیم نام پوشه در runtime؟ چون داخل کانتینر داکر نام پوشه همیشه `/app`
 *     است و نام پوشه‌ی اصلی (مثلاً «v 2.1.8») آنجا وجود ندارد؛ همگام‌سازی در
 *     سمت build/استقرار انجام می‌شود و در هر دو محیط نتیجه یکی است، بدون هک
 *     ماژول Node در زمان اجرا.
 *  ۳) `FALLBACK_SITE_VERSION` — تور ایمنیِ اجرای محلی بدون `.env` تا نسخه هرگز
 *     `undefined` نشود.
 *
 * تابع خالص است (بدون I/O) پس هم در سرور (فوتر) و هم در کامپوننت‌های کلاینت
 * قابل استفاده است.
 */

/**
 * مقدار پیش‌فرض وقتی نه تنظیمات دستی هست و نه متغیر محیطی. با `deploy.sh`
 * لایه‌ی دوم همیشه پر است؛ این فقط تور ایمنی است.
 */
export const FALLBACK_SITE_VERSION = "v 3.0.4";

/**
 * نسخه‌ی نمایشی سایت.
 *
 * @param override مقدار ذخیره‌شده در پنل تنظیمات (`settings.siteVersion`).
 *   خالی/سفید بودن یعنی «از لایه‌ی بعدی استفاده کن».
 */
export function getSiteVersion(override?: string | null): string {
  const manual = typeof override === "string" ? override.trim() : "";
  if (manual) return manual;
  const raw = process.env.NEXT_PUBLIC_SITE_VERSION?.trim();
  return raw && raw.length > 0 ? raw : FALLBACK_SITE_VERSION;
}
