/**
 * پیکربندی ردیابی سمت کلاینت — GTM
 *
 * چرا یک فایل جدا؟
 *  - شناسهٔ کانتینر GTM ثابت است ولی نباید در چند کامپوننت تکرار شود.
 *  - فهرست مسیرهای «هرگز ردیابی نشو» باید در یک نقطه باشد؛ هم کامپوننت
 *    ردیابی و هم بازبینی بعدی از همین فهرست می‌خوانند.
 *
 * Clarity از داخل همان کانتینر GTM نصب می‌شود؛ بنابراین کد مستقیم Clarity
 * این‌جا نیست. فقط دامنه‌های CSP و ماسک فیلدهای حساس در AnalyticsScripts
 * آماده شده‌اند تا به‌محض فعال‌شدن تگ Clarity در GTM، داده‌ی حساس ثبت نشود.
 *
 * در development هیچ‌کدام لود نمی‌شوند تا آمار production با localhost آلوده
 * نشود. GTM در root layout و فقط روی صفحات عمومی سوار می‌شود؛ پنل‌ها،
 * پرداخت، حساب کاربری و API عمداً بیرون‌اند (هم امنیت، هم CSP سخت‌گیرانه‌ی
 * همین مسیرها).
 */

/** کانتینر فعلی سایت. تغییر آن = تغییر همین یک مقدار + دیپلوی. */
export const GTM_ID = "GTM-K2GXTJ2F";

/**
 * مسیرهایی که GTM/Clarity نباید در آن‌ها اجرا شوند.
 * «/api» هم عمداً هست: پاسخ‌های JSON و route handlerها صفحه‌ی قابل‌ردیابی
 * نیستند و CSP آن‌ها هم nonce-based است.
 */
export const TRACKING_EXCLUDED_PREFIXES = [
  "/admin",
  "/account",
  "/support",
  "/login",
  "/register",
  "/forgot-password",
  "/verify",
  "/complete-phone",
  "/auth",
  "/payment",
  "/pay",
  "/contract",
  "/cart",
  "/id",
  "/api",
] as const;

/** آیا این مسیر از ردیابی مستثناست؟ (تطبیق دقیق یا زیرمسیر) */
export function isTrackingExcluded(pathname: string): boolean {
  return TRACKING_EXCLUDED_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
}
