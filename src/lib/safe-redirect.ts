/**
 * فقط مسیر داخلی سایت را برای «بعد از ورود» می‌پذیرد.
 *
 * ورودی ممکن است از query string بیاید (`/login?next=…`)؛ بدون این اعتبارسنجی
 * یک لینک `next=https://evil.example` یا `next=//evil.example` کاربر را بعد از
 * ورود به دامنه‌ی دیگری می‌فرستاد (open redirect). مسیرهای ورود/ثبت‌نام هم رد
 * می‌شوند تا حلقه‌ی ریدایرکت ساخته نشود.
 */
export function safeInternalNext(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const raw = value.trim();
  if (!raw || raw.length > 1024) return null;
  if (!raw.startsWith("/") || raw.startsWith("//") || raw.includes("\\")) return null;
  if (/[\u0000-\u001f\u007f]/.test(raw)) return null;

  try {
    const url = new URL(raw, "https://zenoxweb.ir");
    if (url.origin !== "https://zenoxweb.ir") return null;
    if (url.pathname === "/login" || url.pathname === "/register" || url.pathname === "/forgot-password") {
      return null;
    }
    return `${url.pathname}${url.search}`;
  } catch {
    return null;
  }
}
