import { NextResponse, type NextRequest } from "next/server";

import { buildCsp, isStrictPath } from "@/lib/csp";
import { matchesAnyPathPrefix } from "@/lib/route-prefix";
import { matchSeoRedirect } from "@/lib/seo-redirect-store";

/**
 * Proxy سیاست کش — نسخه ۳.۵ (جانشین middleware در Next 16)
 *
 * نکته‌ی مهاجرت: Next 16.4 کنوانسیون `middleware.ts` را منسوخ کرده و
 * `proxy.ts` را جایش گذاشته است؛ رفتار یکی است، فقط فایل و نام تابع عوض
 * می‌شود (تابع پیش‌فرض `proxy`). منطق زیر بدون تغییر منتقل شده است.
 *
 * تاریخچه: این middleware ابتدا «ضدکش» بود (رفع باگ امنیتی «لاگین مشترک روی
 * یک IP»: HTML پرسونالِ کاربر A کش می‌شد و کاربر B آن را می‌دید). ریشه‌ی آن
 * باگ، رندر نام/نقش کاربر داخل HTML بود — در نسخه ۲.۵.۱ شخصی‌سازی کامل به
 * سمت کلاینت منتقل شد (useMe + /api/me) و HTML صفحات عمومی یک «پوسته‌ی
 * بی‌طرف» شد که برای همه‌ی بازدیدکنندگان یکسان است. پس حالا می‌توانیم
 * برعکس، کش چندلایه (مرورگر + CDN) را برای پوسته فعال کنیم:
 *
 *  ۱) مهمان (بدون کوکی سشن) روی صفحات عمومی:
 *     Cache-Control: public, max-age=60, stale-while-revalidate=300
 *     → «اول از کش لود می‌شود، بعد با دیتابیس تازه می‌شود» (انتخاب مالک).
 *     هر تغییر ادمین علاوه بر SWR، با revalidatePath هم بلافاصله اعمال می‌شود.
 *  ۲) کاربر لاگین‌شده (کوکی سشن دارد): همیشه no-store — دفاع عمقی برای
 *     پنل‌ها/حساب که هنوز داده‌ی پرسونال سمت سرور رندر می‌کنند. پوسته‌ی
 *     عمومی برای او هم یکسان است و شخصی‌سازی‌اش سمت کلاینت انجام می‌شود.
 *  ۳) مسیرهای حساس (/admin, /account, /support, /verify) بدون کوکی سشن:
 *     ریدایرکت به /login (دفاع لایه‌ای؛ چک اصلی در خود صفحات/actionها).
 *  ۴) /api/* و مسیرهای پرمخاطره (پرداخت/قرارداد): هرگز کش عمومی نمی‌گیرند.
 *  ۵) فایل‌های استاتیک (_next/static, uploads, icons, ...) و robots/sitemap:
 *     سیاست جداگانه‌ی خودشان (کش بلندمدت/کوتاه عمومی) — دست نمی‌زنیم.
 *
 * نکته‌ی امنیتی باقی‌مانده: چون HTML عمومی هیچ داده‌ی کاربری ندارد، «HTML
 * کاربر A برای کاربر B» دیگر امکان‌پذیر نیست (داده‌ی پرسونال فقط بعد از لود،
 * با درخواست no-store به /api/me از خود مرورگر کاربر می‌آید).
 */

const SESSION_COOKIE = "zenox_session";

/**
 * مسیرهای سئو — نسخه ۲.۳ (رفع مشکل fetch در Google Search Console):
 * robots.txt و sitemap.xml قبلاً هم هدرهای «private, no-store» و «Vary: Cookie»
 * می‌گرفتند که برای گوگل‌بات دو مشکل می‌ساخت:
 *  ۱) «Vary: Cookie» به هر کش/پراکسی می‌گفت نسخه‌ی هر کوکی جدا است — برخی
 *     fetcherها چنین پاسخی را غیرقابل‌اعتماد یا پارسیل‌نشدن علامت می‌زنند.
 *  ۲) no-store یعنی هیچ لایه‌ای (حتی reverse proxy خود سرور) نمی‌تواند این
 *     فایل‌ها را سریع سرو کند — با دیتابیس شلوغ، fetch سایت‌مپ کند/ناموفق می‌شد.
 * این فایل‌ها کاملاً عمومی و بدون کوکی‌اند؛ کش عمومی کوتاه برایشان امن است.
 */
const SEO_PATHS = ["/robots.txt", "/sitemap.xml", "/sitemaps/"];

/** مسیرهای پنل‌دار که بدون سشن معنا ندارند — برای ریدایرکت پیش از اپ. */
const PROTECTED_PREFIXES = [
  "/admin",
  "/account",
  "/support",
  "/verify",
  // نسخه ۳.۶ — تکمیل شماره پس از گوگل و مقصد بعد از callback OAuth
  "/complete-phone",
  "/auth",
];

/**
 * مسیرهایی که هرگز کش عمومی نمی‌گیرند حتی برای مهمان — API (polling/track)،
 * جریان پرداخت و قرارداد (امضای اختصاصی توکن) و خود مسیرهای محافظت‌شده.
 *
 * این دور — تطبیق با مرز مسیر (matchesAnyPathPrefix): قبلاً `startsWith("/id")`
 * باعث می‌شد `/ideas` و همه‌ی زیرمسیرهایش «خصوصی» تشخیص داده شوند و هدر
 * `private, no-store` بگیرند — یعنی کل بخش نمونه‌کار از کش ISR/CDN محروم بود.
 */
const NEVER_PUBLIC_PREFIXES = [
  // Zenox ID: پاسخ authorize بسته به نشست کاربر است و هرگز نباید کش عمومی شود.
  "/id",
  "/api/",
  "/payment",
  "/pay/",
  "/contract/",
  // نسخه ۳.۶ — صفحات احراز هویت: پیام خطای OAuth و وضعیت دکمه‌ی گوگل
  // (از env) نباید نسخه‌ی کش‌شده داشته باشد.
  "/login",
  "/register",
  "/forgot-password",
  ...PROTECTED_PREFIXES,
];

/** عمر پوسته‌ی عمومی: ۶۰ ثانیه کش تازه + ۵ دقیقه سرو کهنه در حین revalidate. */
const PUBLIC_SHELL_CC = "public, max-age=60, stale-while-revalidate=300";
const PUBLIC_SHELL_CDN_CC = "max-age=60, stale-while-revalidate=300";

export default async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // نسخه ۳.۳ — ریدایرکت‌های مدیریت‌شده از پنل سئو. عمداً قبل از گارد سشن
  // اجرا می‌شود تا آدرس قدیمی حتی برای مهمان هم به مقصد جدید برود. مسیرهای
  // API/سئو/well-known مستثنا هستند تا یک قاعده‌ی اشتباه، endpoint یا
  // robots.txt/sitemap را از کار نیندازد.
  const skipManagedRedirect =
    pathname === "/robots.txt" ||
    pathname === "/sitemap.xml" ||
    pathname.startsWith("/sitemaps/") ||
    pathname.startsWith("/api/") ||
    pathname.startsWith("/_next/") ||
    pathname.startsWith("/.well-known/") ||
    pathname.startsWith("/seo-file/");
  if (!skipManagedRedirect) {
    const rule = await matchSeoRedirect(pathname);
    if (rule) {
      const external = /^https?:\/\//i.test(rule.toPath);
      const destination = external ? new URL(rule.toPath) : new URL(rule.toPath, request.url);
      // query اصلی حفظ می‌شود، مگر این‌که مقصد خودش query داشته باشد.
      if (!external && !rule.toPath.includes("?") && !destination.search && request.nextUrl.search) {
        destination.search = request.nextUrl.search;
      }
      const normalize = (value: string) =>
        value.length > 1 ? value.replace(/\/+$/, "") : value;
      const samePath =
        destination.origin === request.nextUrl.origin &&
        normalize(destination.pathname) === normalize(pathname);
      if (!samePath) {
        return NextResponse.redirect(
          destination,
          rule.statusCode as 301 | 302 | 307 | 308,
        );
      }
    }
  }

  // پاک‌سازی URLهای قدیمی/زائد با یک پرش (بدون زنجیره):
  //  • /shop و هر زیرمسیرش (فروشگاه حذف‌شده) → /ideas؛ query دور ریخته
  //    می‌شود، وگرنه /shop?cat=shop به /ideas?cat=shop می‌رفت و آن‌جا هم
  //    canonical به /ideas بود (زنجیره‌ی ریدایرکت + صفحه‌ی جایگزین در GSC).
  //  • /ideas?cat=... فقط پارامتر قدیمی دسته‌های نسخه‌ی قبل است؛ خود صفحه‌ی
  //    ideas آن را نمی‌خواند. یک ۳۰۸ تمیز به /ideas، بدون query.
  // این‌ها عمداً بعد از ریدایرکت‌های مدیریت‌شده‌ی پنل اجرا می‌شوند تا قاعده‌ی
  // اختصاصی مالک همیشه اولویت داشته باشد.
  if (pathname === "/shop" || pathname.startsWith("/shop/")) {
    return NextResponse.redirect(new URL("/ideas", request.url), 308);
  }
  if (pathname === "/ideas" && request.nextUrl.searchParams.has("cat")) {
    return NextResponse.redirect(new URL("/ideas", request.url), 308);
  }

  // دفاع لایه‌ای: صفحه‌های پنل بدون کوکی سشن را همان‌جا به ورود بفرست.
  // توجه: نبود کوکی صرفاً یعنی «لاگین نیست» — اعتبار کوکی و نقش کاربر در
  // خود صفحات (getCurrentUser + redirect) و server actionها سخت‌گیرانه‌تر
  // چک می‌شود؛ این فقط جلوی رندر بی‌مورد را می‌گیرد.
  const hasSessionCookie = Boolean(request.cookies.get(SESSION_COOKIE)?.value);
  if (!hasSessionCookie) {
    const isProtected = matchesAnyPathPrefix(pathname, PROTECTED_PREFIXES);
    if (isProtected) {
      const loginUrl = new URL("/login", request.url);
      return NextResponse.redirect(loginUrl);
    }
  }

  // نسخه ۳.۴ — CSP دو حالته:
  //  • مسیرهای پویا/حساس (پنل‌ها، پرداخت، verify): nonce یکتا + هش اسکریپت‌های
  //    خودمان، بدون 'unsafe-inline'. چون این مسیرها هیچ‌وقت کش نمی‌شوند،
  //    nonce هیچ‌وقت با HTML کهنه قاطی نمی‌شود.
  //  • صفحات عمومی کش‌پذیر: همان سیاست قبلی؛ با nonce، HTML کش‌شده‌ی ISR
  //    اسکریپت‌های hydration را با nonce قدیمی نگه می‌داشت و سایت می‌شکست.
  const strict = isStrictPath(pathname);
  const nonce = strict ? crypto.randomUUID().replace(/-/g, "") : null;
  const csp = await buildCsp(nonce);

  const requestHeaders = new Headers(request.headers);
  // Next این هدر را می‌خواند و nonce را روی اسکریپت‌های خودش می‌گذارد؛ هدر
  // جداگانه‌ی x-nonce هم برای کامپوننت‌های سروری که خودشان اسکریپت می‌سازند.
  requestHeaders.set("Content-Security-Policy", csp);
  if (nonce) requestHeaders.set("x-nonce", nonce);

  const response = NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set("Content-Security-Policy", csp);

  // نسخه ۳.۶ — لایه‌ی دوم noindex برای API (robots.txt هم همان را می‌بندد).
  // چرا اینجا و نه در next.config؟ چون /api/brand/ از matcher همین فایل بیرون
  // است و باید قابل‌خزش بماند؛ اگر X-Robots-Tag روی کل /api در next.config
  // ست شود، لوگوی سازمان (JSON-LD) هم noindex می‌شود و گوگل نمایشش نمی‌دهد.
  if (pathname.startsWith("/api/")) {
    response.headers.set("X-Robots-Tag", "noindex, nofollow");
  }

  // نسخه ۲.۳ — robots.txt و sitemap.xml: کش عمومی کوتاه، بدون Vary: Cookie.
  // (کش مرورگر/CDN پنج‌دقیقه‌ای؛ fetch گوگل همیشه پاسخ تازه و سریع می‌گیرد.)
  if (matchesAnyPathPrefix(pathname, SEO_PATHS)) {
    response.headers.set("Cache-Control", "public, max-age=300");
    response.headers.set("CDN-Cache-Control", "max-age=300");
    response.headers.set("Cloudflare-CDN-Cache-Control", "max-age=300");
    return response;
  }

  // نسخه ۲.۵.۱ — سیاست HTML: مهمان → پوسته‌ی کش‌پذیر؛ لاگین‌شده → no-store.
  const isPublicShellCandidate = !matchesAnyPathPrefix(pathname, NEVER_PUBLIC_PREFIXES);

  if (isPublicShellCandidate && !hasSessionCookie) {
    // پوسته‌ی عمومی برای مهمان — برای همه یکسان است (شخصی‌سازی سمت کلاینت).
    // Vary: Cookie عمداً نمی‌گذاریم تا کلید کش بین بازدیدکننده‌ها مشترک بماند؛
    // ناامنی قبلی (دیده‌شدن HTML پرسونال دیگری) ممکن نیست چون HTML پرسونال نیست.
    response.headers.set("Cache-Control", PUBLIC_SHELL_CC);
    response.headers.set("CDN-Cache-Control", PUBLIC_SHELL_CDN_CC);
    response.headers.set("Cloudflare-CDN-Cache-Control", PUBLIC_SHELL_CDN_CC);
    return response;
  }

  // همه‌ی بقیه (کاربر لاگین‌شده، /api/*، پرداخت، قرارداد، پنل‌ها): ضدکش کامل.
  response.headers.set("Cache-Control", "private, no-store, no-cache, must-revalidate");
  response.headers.set("CDN-Cache-Control", "no-store");
  response.headers.set("Cloudflare-CDN-Cache-Control", "no-store");
  // به هر کش می‌گوید پاسخ به کوکی‌ها وابسته است؛ با این کار حتی یک کشِ
  // نافرمان که no-store را نادیده بگیرد، نسخه‌ی هر کاربر را جدا نگه می‌دارد.
  response.headers.append("Vary", "Cookie");

  return response;
}

export const config = {
  // همه‌چیز به‌جز فایل‌های استاتیک واقعی. (api هم پوشش داده می‌شود — هدرهای
  // ضدکش برای پاسخ‌های API هم بی‌ضرر و معمولاً مفیدند.)
  matcher: [
    // نسخه ۴.۰.۱ — `social/` هم اضافه شد: بدون این مورد، تصاویر شبکه‌های
    // اجتماعی هدر کش HTML (۶۰ ثانیه) را می‌گرفتند و قاعده‌ی ۷ روزه‌ی
    // next.config هیچ‌وقت اعمال نمی‌شد (Lighthouse: efficient cache lifetimes).
    "/((?!_next/static|_next/image|uploads/|icons/|brand/|fonts/|social/|api/media/|api/brand/|theme-init\\.js|favicon.ico).*)",
  ],
};
