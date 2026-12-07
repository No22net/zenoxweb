import { NextResponse } from "next/server";

/**
 * Rate limiter سبک درون‌حافظه‌ای (بدون Redis — تصمیم معماری پروژه).
 *
 * کاربرد: endpointهای عمومی که مهاجم می‌تواند بدون احراز هویت سربار دیتابیس
 * بسازد (فعلا /api/track). محدودیت‌های حساس‌تر (لاگین، OTP) از قبل در
 * login-security.ts و منطق OTP مبتنی بر دیتابیس هستند و این‌جا تکرار نمی‌شوند.
 *
 * محدودیت‌های این روش (عمداً پذیرفته‌شده برای این پروژه):
 * - با ری‌استارت کانتینر صفر می‌شود (برای محافظت از flood کافی است)
 * - چند نمونه‌ی هم‌زمان اپ (scale افقی) را پوشش نمی‌دهد — پروژه تک‌کانتینری است
 * - پاک‌سازی دوره‌ای، رشد حافظه را محدود نگه می‌دارد
 */

type Bucket = { count: number; resetAt: number };

const buckets = new Map<string, Bucket>();
let lastSweep = Date.now();

function sweepIfNeeded(now: number): void {
  if (now - lastSweep < 60_000) return;
  lastSweep = now;
  for (const [key, bucket] of buckets) {
    if (bucket.resetAt <= now) buckets.delete(key);
  }
}

export type RateLimitResult = {
  allowed: boolean;
  /** ثانیه‌های باقی‌مانده تا رفع محدودیت (وقتی allowed=false) */
  retryAfterSeconds: number;
};

/**
 * اسلایدینگ-ویندوز ساده بر اساس IP + کلید مسیر.
 * max: حداکثر درخواست در پنجره‌ی windowMs میلی‌ثانیه‌ای.
 */
export function checkRateLimit(key: string, max: number, windowMs: number): RateLimitResult {
  const now = Date.now();
  sweepIfNeeded(now);

  const bucket = buckets.get(key);
  if (!bucket || bucket.resetAt <= now) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    return { allowed: true, retryAfterSeconds: 0 };
  }
  if (bucket.count >= max) {
    return {
      allowed: false,
      retryAfterSeconds: Math.max(1, Math.ceil((bucket.resetAt - now) / 1000)),
    };
  }
  bucket.count += 1;
  return { allowed: true, retryAfterSeconds: 0 };
}

/**
 * IP مؤثر کلاینت — بازنویسی نسخه ۴.۰.۲ (اصلاح امنیتی)
 *
 * آسیب‌پذیری نسخه‌ی قبل: `cf-connecting-ip` پیش از همه و **بدون هیچ قید
 * استقراری** خوانده می‌شد. کلادفلر این هدر را از سمت کاربر پاک و از نو می‌نویسد،
 * اما اگر سایت پشت کلادفلر نبود (استقرار مستند پروژه: 1Panel/OpenResty)، هیچ
 * لایه‌ای آن را حذف نمی‌کرد؛ یعنی هر کلاینتی می‌توانست با فرستادن
 * `CF-Connecting-IP: <هر مقدار>` تمام سقف‌های مبتنی بر IP را دور بزند:
 * ورود (۲۰/۱۵دقیقه)، OTP (۴۰/ساعت)، endpointهای `/id/*` و `/api/track`.
 *
 * حالا زنجیره‌ی اعتماد صریح و قابل‌تنظیم است و پیش‌فرض با توپولوژی واقعی
 * همین سایت (کلادفلر نیست؛ **ArvanCloud CDN → 1Panel/OpenResty → اپ**) هم‌خوان
 * است. در این زنجیره `X-Real-IP` که nginx از `$remote_addr` می‌نویسد همان IP
 * لبه‌ی آروان است و اگر مبنای محدودیت شود، همه‌ی کاربران یک سقف مشترک می‌گیرند؛
 * هدر درست، `ar-real-ip` است که خود آروان برای مبدأ می‌فرستد:
 *   • `arvancloud` (پیش‌فرض): `ar-real-ip` → `x-real-ip` → آخرین XFF
 *   • `nginx`: `x-real-ip` → آخرین XFF (بدون CDN، مستقیم پشت 1Panel)
 *   • `cloudflare`: `cf-connecting-ip` → `x-real-ip` → آخرین XFF
 *   • `none`: فقط آخرین XFF (برای اجرای بدون پراکسی)
 *
 * «آخرین» مقدار XFF عمدی است: `$proxy_add_x_forwarded_for` مقدار کلاینت را
 * به انتهای لیست اضافه می‌کند و پروکسی از سمت خودش می‌نویسد؛ اولین مقدار اما
 * همان چیزی است که خود مهاجم فرستاده است.
 *
 * مقدار خروجی فقط اگر شکل IPv4/IPv6 معتبر داشته باشد پذیرفته می‌شود؛ وگرنه
 * `unknown` (تا هدر دلخواه، کلید نامحدود در Map نسازد).
 */
type TrustedProxyMode = "arvancloud" | "nginx" | "cloudflare" | "none";

function trustedProxyMode(): TrustedProxyMode {
  const raw = (process.env.TRUSTED_PROXY ?? "").trim().toLowerCase();
  if (raw === "arvancloud" || raw === "nginx" || raw === "cloudflare" || raw === "none") {
    return raw;
  }
  // پیش‌فرض = توپولوژی واقعی سایت: ArvanCloud → 1Panel → اپ.
  // اگر CDN حذف شد، `nginx` بگذارید؛ رفتار fallback هر دو یکی است و تفاوت
  // فقط در اولویت `ar-real-ip` است.
  return "arvancloud";
}

const MAX_IP_LENGTH = 64;
const IPV4_PATTERN = /^\d{1,3}(?:\.\d{1,3}){3}$/;
// IPv6 (شامل شکل IPv4-mapped و zone id) — محافظه‌کارانه و فقط برای جلوگیری از
// کلید دلخواه؛ اعتبارسنجی کامل IPv6 این‌جا لازم نیست.
const IPV6_PATTERN = /^[0-9a-f:.%]+$/i;

function sanitizeIp(raw: string | null | undefined): string {
  const value = (raw ?? "").trim();
  if (!value || value.length > MAX_IP_LENGTH) return "";
  if (IPV4_PATTERN.test(value) || (value.includes(":") && IPV6_PATTERN.test(value))) {
    return value.toLowerCase();
  }
  return "";
}

function lastForwardedIp(header: string | null): string {
  if (!header) return "";
  const parts = header
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean);
  return sanitizeIp(parts[parts.length - 1]);
}

export function clientIpFromHeaders(headers: { get(name: string): string | null }): string {
  const mode = trustedProxyMode();

  if (mode === "arvancloud") {
    // هدر اختصاصی آروان برای مبدأ (مستند رسمی: «CDN adds ar-real-ip header»).
    // اگر سایت از پشت CDN خارج شود، این هدر وجود ندارد و fallback زیر همان
    // رفتار `nginx` را می‌دهد.
    const ar = sanitizeIp(headers.get("ar-real-ip"));
    if (ar) return ar;
  }

  if (mode === "cloudflare") {
    const cf = sanitizeIp(headers.get("cf-connecting-ip"));
    if (cf) return cf;
  }

  if (mode !== "none") {
    const real = sanitizeIp(headers.get("x-real-ip"));
    if (real) return real;
  }

  const forwarded = lastForwardedIp(headers.get("x-forwarded-for"));
  if (forwarded) return forwarded;

  return "unknown";
}

/** IP واقعی از هدرهای پراکسی (کلودفلیر/1Panel) — برای کلید rate limit */
export function rateLimitIpFromRequest(request: Request): string {
  return clientIpFromHeaders(request.headers);
}

/** alias کوتاه برای route handler ها — همان منطق مشترک، بدون تکرار. */
export function clientIpFromRequest(request: Request): string {
  return clientIpFromHeaders(request.headers);
}

/**
 * نسخهٔ Request-محور برای route handler ها.
 *
 * کلید از IP + نام مسیر ساخته می‌شود تا یک کلاینت پرترافیک، سهمیهٔ بقیهٔ
 * مسیرها را مصرف نکند. برای endpointهای عمومی SSO استفاده می‌شود.
 */
export function rateLimit(
  request: Request,
  scope: string,
  max: number,
  windowMs = 60_000,
): { ok: boolean; retryAfterSeconds: number } {
  const result = checkRateLimit(`${scope}:${rateLimitIpFromRequest(request)}`, max, windowMs);
  return { ok: result.allowed, retryAfterSeconds: result.retryAfterSeconds };
}

/** پاسخ یکسان ۴۲۹ برای rate limit های route handler. */
export function tooMany(result: { retryAfterSeconds: number }): NextResponse {
  return new NextResponse(JSON.stringify({ error: "تعداد درخواست‌ها بیش از حد مجاز است." }), {
    status: 429,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "retry-after": String(Math.max(1, result.retryAfterSeconds)),
      "cache-control": "no-store",
    },
  });
}
