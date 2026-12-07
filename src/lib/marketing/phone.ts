/**
 * نرمال‌سازی شماره موبایل ایرانی — یک منبع واحد برای همه‌ی مسیرهای تبلیغاتی.
 *
 * چرا جدا؟ دیتابیس شماره‌ها را در قالب‌های مختلف دارد (ورودی دستی، OTP، Google،
 * ایمپورت قدیمی): `0912…`, `912…`, `+98 912…`, `0098-912…`, حتی رقم فارسی.
 * اگر هر گیرنده فقط «همان رشته‌ی خام» در نظر گرفته شود، یک نفر چند بار پیامک
 * می‌گیرد و شمارش کمپین هم غلط می‌شود. همه‌ی ارسال‌ها بعد از این تابع یک قالب
 * ثابت `09XXXXXXXXX` دارند.
 *
 * این فایل عمداً هیچ وابستگی به Node/دیتابیس ندارد تا هم در کلاینت (پیش‌نمایش
 * فرم) و هم در سرور قابل استفاده باشد.
 */

const PERSIAN_DIGITS = "۰۱۲۳۴۵۶۷۸۹";
const ARABIC_DIGITS = "٠١٢٣٤٥٦٧٨٩";

/** تبدیل ارقام فارسی/عربی به لاتین؛ بقیه‌ی کاراکترها دست‌نخورده می‌مانند. */
export function toLatinDigits(value: string): string {
  return value.replace(/[۰-۹٠-٩]/g, (char) => {
    const persian = PERSIAN_DIGITS.indexOf(char);
    if (persian >= 0) return String(persian);
    const arabic = ARABIC_DIGITS.indexOf(char);
    return arabic >= 0 ? String(arabic) : char;
  });
}

/**
 * تبدیل هر ورودی به `09XXXXXXXXX` یا `null` اگر شماره‌ی موبایل معتبر نباشد.
 * پشتیبانی: `+98`, `0098`, `98` (فقط ۱۲رقمی)، `0` ابتدایی، فاصله/خط تیره/پرانتز.
 */
export function normalizeIranianMobile(raw: unknown): string | null {
  const digits = toLatinDigits(String(raw ?? "")).replace(/\D/g, "");
  if (!digits) return null;

  let local = digits;
  if (local.startsWith("0098")) {
    local = local.slice(4);
  } else if (local.startsWith("98") && local.length === 12) {
    local = local.slice(2);
  } else if (local.startsWith("0") && local.length === 11) {
    local = local.slice(1);
  }

  // بعد از حذف پیشوند، باید ۱۰ رقم و با ۹ شروع شود (اپراتورهای موبایل ایران).
  if (!/^9\d{9}$/.test(local)) return null;
  return `0${local}`;
}/**
 * حذف تکراری‌ها با حفظ ترتیب ورودی. `key` باید مقدار نرمال‌شده برگرداند؛
 * برای ایمیل هم پایین‌آورده‌شده استفاده می‌شود.
 */
export function dedupeBy<T>(items: T[], key: (item: T) => string): T[] {
  const seen = new Set<string>();
  const result: T[] = [];
  for (const item of items) {
    const value = key(item);
    if (seen.has(value)) continue;
    seen.add(value);
    result.push(item);
  }
  return result;
}
