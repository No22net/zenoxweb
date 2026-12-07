/**
 * اعتبارسنجی آدرس‌های قابل‌کلیک که از پنل ذخیره می‌شوند — نسخه ۳.۲.۲
 *
 * React 19 خودش `javascript:` را در href/src خنثی می‌کند، اما هر مسیر
 * دیگری (open redirect، فیشینگ با لینک «نماد اعتماد»، مقصد نامعتبر) باز
 * می‌ماند. این تابع فقط مقصدهای قابل‌قبول را نگه می‌دارد و بقیه را به رشته‌ی
 * خالی تبدیل می‌کند؛ یعنی بدترین حالت «لینک نمایش داده نمی‌شود» است، نه
 * «لینک به دامنه‌ی مهاجم می‌رود».
 *
 * مجاز: مسیر داخلی مطلق (`/x`، ولی نه `//host`)، `http(s)://`، و در صورت
 * نیاز `mailto:`/`tel:`.
 */
export function safeNavigationUrl(
  value: unknown,
  { allowMailto = true, maxLength = 2048 }: { allowMailto?: boolean; maxLength?: number } = {},
): string {
  const raw = typeof value === "string" ? value.trim() : "";
  if (!raw || raw.length > maxLength) return "";
  // کاراکترهای کنترلی (از جمله CR/LF) در هدر/URL جای ندارند.
  if (/[\u0000-\u001f\u007f]/.test(raw)) return "";

  // مسیر داخلی؛ `//evil.tld` یک URL پروتکل-نسبی است و باید رد شود.
  if (raw.startsWith("/")) {
    if (raw.startsWith("//") || raw.includes("\\")) return "";
    return raw;
  }

  if (/^https?:\/\//i.test(raw)) {
    try {
      const url = new URL(raw);
      if (url.protocol === "http:" || url.protocol === "https:") return url.toString();
    } catch {
      return "";
    }
    return "";
  }

  if (allowMailto && /^mailto:[^\s<>"]+$/i.test(raw)) return raw;
  if (allowMailto && /^tel:\+?[0-9().\-\s]{3,24}$/i.test(raw)) return raw;

  return "";
}
