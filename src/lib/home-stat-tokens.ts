/**
 * ثابت‌های توکن آمار صفحه اصلی — فایل جدا از home-stats.ts تا «فقط دیتا»
 * باشد و بدون pg/drizzle ایمپورت شود؛ BlockEditor (کلاینت) از همین فایل
 * می‌خواند و توکن‌ها به باندل مرورگر وابستگی دیتابیس نمی‌کشند.
 *
 *   {{portfolio_count}}  → تعداد نمونه‌کارهای منتشرشده (بدون آیتم‌های داخلی)
 *   {{delivered_orders}} → تعداد سفارش‌های واقعاً تحویل‌شده
 *   {{customers}}        → تعداد مشتریان ثبت‌نام‌شده (بدون کارکنان/مالک)
 *   {{supported_sites}}  → سایت‌هایی که همین حالا پشتیبانی فعال دارند
 *
 * نسخه ۲.۱ — عدد دستی مالک (تصمیم مالک):
 * داخل توکن می‌توان یک عدد دستی هم نوشت که «به» عدد واقعی «اضافه» می‌شود:
 *
 *   {{customers+50}}   → تعداد واقعی مشتری‌ها + ۵۰
 *   {{customers-2}}    → تعداد واقعی منهای ۲ (حداقل صفر نمایش داده می‌شود)
 *   {{customers+0}}    → فقط آمار واقعی (بدون دست‌کاری)
 *   {{customers}}      → فقط آمار واقعی (همان +0)
 *
 * یعنی: عدد نمایش‌داده‌شده = آمار واقعی دیتابیس + عدد دستی مالک.
 * اگر مالک صفر بنویسد (یا هیچ عددی ننویسد)، عدد کاملاً واقعی است.
 */

export type HomeStatToken =
  | "portfolio_count"
  | "delivered_orders"
  | "customers"
  | "supported_sites";

export const HOME_STAT_TOKENS: { token: HomeStatToken; label: string; example: string }[] = [
  {
    token: "portfolio_count",
    label: "تعداد نمونه‌کارهای منتشرشده",
    example: "{{portfolio_count}} نمونه‌کار تحویل داده‌شده",
  },
  {
    token: "delivered_orders",
    label: "تعداد سفارش‌های تحویل‌شده",
    example: "{{delivered_orders+10}}+ پروژه تحویل شد",
  },
  {
    token: "customers",
    label: "تعداد مشتریان ثبت‌نام‌شده",
    example: "{{customers}} مشتری به ما اعتماد کردند",
  },
  {
    token: "supported_sites",
    label: "تعداد سایت‌های دارای پشتیبانی فعال",
    example: "{{supported_sites}} سایت تحت پشتیبانی",
  },
];

/**
 * الگوی مشترک توکن (با آفست اختیاری) — هم applyHomeStatTokens سرور و هم
 * راهنمای BlockEditor از همین ساختار استفاده می‌کنند.
 * شکل کلی: {{ token }} یا {{ token+N }} یا {{ token-N }} (فاصله اختیاری)
 */
export const HOME_STAT_TOKEN_PATTERN =
  /\{\{\s*(portfolio_count|delivered_orders|customers|supported_sites)\s*(?:([+-])\s*(\d+))?\s*\}\}/g;

/** ارقام فارسی — هم‌الگوی toFa در src/lib/format.ts؛ بدون وابستگی سرور. */
export function toFaDigits(value: number | string): string {
  return String(value).replace(/\d/g, (d) => "۰۱۲۳۴۵۶۷۸۹"[Number(d)]);
}
