/**
 * نسخه ۳.۴ — سیاست امنیتی محتوا (CSP) در یک نقطه.
 *
 * ── چرا دو نسخه؟ ─────────────────────────────────────────────────────────
 * Next در هر صفحه چند اسکریپت اینلاینِ خودش را می‌نویسد (payloadهای RSC برای
 * hydration). این‌ها فقط با nonce مجاز می‌شوند و nonce باید در هر پاسخ یکتا
 * باشد. اما صفحات عمومی سایت با ISR ساعتی و کش CDN سرو می‌شوند: HTML کش‌شده
 * nonce دفعه‌ی قبل را دارد و با nonce تازه‌ی همان پاسخ، hydration می‌شکند.
 * پس:
 *   • مسیرهای پویا و حساس (پنل‌ها، پرداخت، verify) که هرگز کش نمی‌شوند →
 *     سیاست سخت: nonce + هش اسکریپت‌های خودمان، بدون 'unsafe-inline'.
 *   • صفحات عمومی کش‌پذیر → همان سیاست قبلی (unsafe-inline برای اسکریپت).
 *     این تنها راهی است که هم hydration سالم بماند هم کش/CDN از دست نرود.
 *
 * اسکریپت‌های اینلاین خودمان (تم/موشن/پرداخت) در هر دو حالت با هش مجازند؛
 * هش با Web Crypto حساب می‌شود تا این ماژول در middleware (edge) هم کار کند.
 */
import {
  INTRO_GATE_SCRIPT,
  OBSERVER_SCRIPT,
  PARALLAX_SCRIPT,
  PAYMENT_SUBMIT_SCRIPT,
  SPLASH_DOCK_SCRIPT,
  THEME_INIT_SCRIPT,
} from "./inline-scripts";

const INLINE_SOURCES = [
  THEME_INIT_SCRIPT,
  OBSERVER_SCRIPT,
  PARALLAX_SCRIPT,
  INTRO_GATE_SCRIPT,
  SPLASH_DOCK_SCRIPT,
  PAYMENT_SUBMIT_SCRIPT,
];

/** سیاست برای مسیرهای پویا/حساس: بدون هیچ 'unsafe-inline' برای اسکریپت. */
export const STRICT_CSP_PREFIXES = [
  "/admin",
  "/account",
  "/support",
  "/verify",
  "/payment",
  // نسخه ۳.۶ — مسیرهای ورود با گوگل: پویا، بدون کش و با داده‌ی نشست.
  "/complete-phone",
  "/auth",
  // نسخه ۳.۶ — صفحات ورود/ثبت‌نام/فراموشی رمز: پیام خطای گوگل در HTML می‌آید
  // و نباید هیچ نسخه‌ای از آن کش شود (و nonce امن‌تر از unsafe-inline است).
  "/login",
  "/register",
  "/forgot-password",
];

let hashesPromise: Promise<string[]> | null = null;

/** هش‌های sha256 — یک‌بار در هر isolate حساب و کش می‌شوند. */
function inlineHashes(): Promise<string[]> {
  hashesPromise ??= Promise.all(
    INLINE_SOURCES.map(async (source) => {
      const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(source));
      const bytes = Array.from(new Uint8Array(digest));
      return `'sha256-${btoa(String.fromCharCode(...bytes))}'`;
    }),
  );
  return hashesPromise;
}

export function isStrictPath(pathname: string): boolean {
  return STRICT_CSP_PREFIXES.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}

/**
 * ساخت مقدار هدر CSP. `nonce` فقط برای مسیرهای سخت داده می‌شود؛ صفحات عمومی
 * کش‌پذیر باید همان نسخه‌ی قبلی (unsafe-inline) را بگیرند تا hydration نشکند.
 */
export async function buildCsp(nonce: string | null): Promise<string> {
  // نسخه ۴.۰.۱ — THEME_INIT_SCRIPT هم اینلاین شده؛ هشش در هر دو حالت در
  // INLINE_SOURCES هست تا مسیرهای strict (پنل/پرداخت) بدون 'unsafe-inline'
  // هم تم را قبل از paint ست کنند.
  const scriptSources = nonce
    ? ["'self'", `'nonce-${nonce}'`, ...(await inlineHashes())]
    : ["'self'", "'unsafe-inline'"];
  const scriptSrc = [
    ...scriptSources,
    // 'unsafe-eval' فقط در توسعه (React DevTools/خطایابی Next)
    process.env.NODE_ENV !== "production" ? "'unsafe-eval'" : "",
    "https://www.googletagmanager.com",
    // Clarity از داخل GTM لود می‌شود (مالک تگ را در کانتینر می‌سازد)؛ بدون
    // این دو دامنه، مرورگر اسکریپت Clarity را بلاک می‌کند.
    "https://www.clarity.ms",
    "https://*.clarity.ms",
    "https://trustseal.enamad.ir",
  ]
    .filter(Boolean)
    .join(" ");

  return [
    "default-src 'self'",
    `script-src ${scriptSrc}`,
    "style-src 'self' 'unsafe-inline'",
    "font-src 'self' data:",
    "img-src 'self' data: blob: https: https://www.googletagmanager.com https://*.clarity.ms https://c.bing.com",
    "connect-src 'self' https://www.google-analytics.com https://*.google-analytics.com https://www.googletagmanager.com https://*.clarity.ms https://c.bing.com",
    // frame-src برای پیش‌نمایش/تگ‌های GTM و مسیرهای Clarity؛ بقیه مثل قبل.
    "frame-src 'self' https://trustseal.enamad.ir https://www.youtube.com https://www.youtube-nocookie.com https://www.aparat.com https://www.googletagmanager.com https://www.clarity.ms https://*.clarity.ms",
    "form-action 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "frame-ancestors 'self'",
    // "upgrade-insecure-requests" عمداً اینجا نیست: لبه (ArvanCloud/1Panel)
    // همین دستور را به هدر اضافه می‌کند و تکرارش خطای کنسول می‌داد.
  ].join("; ");
}
