import { createHmac } from "node:crypto";

/**
 * توکن مشترک endpoint داخلی تازه‌سازی ISR — بدون راز جدید.
 *
 * چرا: endpoint `/api/internal/revalidate-public` قبلاً فقط با چک IP
 * (loopback / شبکه‌ی خصوصی) محافظت می‌شد. پشت Reverse Proxy، اگر پروکسی هدر
 * `X-Forwarded-For` کلاینت را نگه دارد/اضافه کند، مهاجم می‌تواند اولین مقدار
 * را `127.0.0.1` بفرستد و با وجود اینکه از اینترنت می‌آید، شرط IP را رد کند
 * و با POST تکراری، بازتولید ISR و بار CPU/DB ایجاد کند. چک IP می‌ماند
 * (دفاع لایه‌ای)، ولی توکن از این دور زدن جلوگیری می‌کند.
 *
 * توکن از `AUTH_SECRET` (که در استقرار اجباری و ۳۲+ کاراکتری است) مشتق
 * می‌شود؛ بنابراین متغیر محیطی تازه‌ای به استقرار اضافه نمی‌شود و خود راز
 * هرگز روی شبکه نمی‌رود — فقط HMAC یک هدف ثابت.
 */
const PURPOSE = "zenoxweb:internal-revalidate:v1";

/** توکن خالی یعنی AUTH_SECRET تنظیم نشده؛ در آن حالت endpoint 503 می‌دهد. */
export function internalRevalidateToken(): string {
  const secret = (process.env.AUTH_SECRET ?? "").trim();
  if (secret.length < 32) return "";
  return createHmac("sha256", secret).update(PURPOSE).digest("hex");
}

/** هدرهای لازم برای فراخوانی داخلی (instrumentation و deploy.sh). */
export function internalRevalidateHeaders(): Record<string, string> {
  const token = internalRevalidateToken();
  return token ? { "x-internal-token": token } : {};
}
