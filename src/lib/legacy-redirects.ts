/**
 * نقشهٔ ریدایرکت‌های دائمی (۳۰۸) — نسخه ۳.۵
 *
 * چرا این فایل؟
 *  - در Search Console سه آدرس «Not found (404)» ثبت شده بود. هیچ ریدایرکتی در
 *    پروژه وجود نداشت، بنابراین هر مسیر قدیمی (از نسخه‌های قبل از ۲.۰ که سایت
 *    فروشگاه قالب بود) مستقیم ۴۰۴ می‌شد.
 *  - `/templates` و `/telegram-bots` بدون slug هیچ صفحه‌ای نداشتند و ۴۰۴
 *    می‌دادند، در حالی که لینک‌های پنل و مسیرهای قدیمی به همان‌ها اشاره دارند.
 *
 * قواعد:
 *  - فقط مسیرهای **عمومی قدیمی** اینجا می‌آیند؛ مسیرهای خصوصی (پرداخت، قرارداد،
 *    پنل‌ها) عمداً ریدایرکت نمی‌شوند.
 *  - همیشه ۳۰۸ (permanent) — ریدایرکت موقت (۳۰۷) برای مسیرهای حذف‌شده اشتباه
 *    است و ارزش لینک را منتقل نمی‌کند.
 *  - زنجیرهٔ ریدایرکت نساز: مقصد هر قاعده باید یک صفحهٔ نهایی ۲۰۰ باشد.
 *
 * اگر لیست واقعی ۳ آدرس ۴۰۴ را از Search Console گرفتی، فقط یک سطر اینجا اضافه
 * کن (و در صورت نیاز یک سطر در `next.config.ts` برای مسیرهای پارامتری).
 */
export type LegacyRedirect = { source: string; destination: string };

export const LEGACY_REDIRECTS: LegacyRedirect[] = [
  // ویترین نمونه‌کارها (نام‌های نسخه‌های قدیمی)
  { source: "/portfolio", destination: "/ideas" },
  { source: "/projects", destination: "/ideas" },
  { source: "/work", destination: "/ideas" },
  { source: "/examples", destination: "/ideas" },
  // نسخه ۴.۰.۰ — `/about` و `/pricing` حالا صفحهٔ واقعی دارند؛ ریدایرکت‌شان
  // حذف شد (در غیر این صورت next.config قبل از روت اجرا می‌شد و صفحه هیچ‌وقت
  // دیده نمی‌شد). نام‌های قدیمی‌تر (`/about-us` و `/plans`) دست‌نخورده می‌مانند.
  { source: "/about-us", destination: "/about" },
  { source: "/plans", destination: "/faq" },
  // تماس
  { source: "/contact-us", destination: "/contact" },
  // مسیرهای قالب/ربات که در نسخه ۲.۰ به نمونه‌کارها ادغام شدند
  { source: "/templates", destination: "/ideas" },
  { source: "/telegram-bots", destination: "/ideas" },
  // /shop در proxy.ts مدیریت می‌شود تا query قدیمی (مثل ?cat=shop) دور
  // ریخته شود؛ اگر این‌جا بماند، next.config اول اجرا می‌شود و query را به
  // مقصد منتقل می‌کند (زنجیره‌ی ریدایرکت).
  { source: "/cart", destination: "/consultation" },
  { source: "/deploy", destination: "/services" },
  // نسخه ۳.۲.۳ — بینگ `/favicon.ico` را ۴۰۴ دیده بود. مرورگر/کراولر به‌جای
  // فایل ICO، به PNG رسمی برند (که در manifest و meta هم استفاده می‌شود) می‌رود.
  { source: "/favicon.ico", destination: "/brand/favicon-192.png" },
  { source: "/apple-touch-icon.png", destination: "/brand/favicon-192.png" },
  { source: "/apple-touch-icon-precomposed.png", destination: "/brand/favicon-192.png" },
];

/**
 * مسیرهای پارامتری (اسلاگ‌دار) — فقط بخش‌های حذف‌شده‌ی نسخه‌های قدیمی.
 *
 * `/templates/:slug` و `/telegram-bots/:slug` عمداً این‌جا نیستند: صفحه‌ی
 * خودشان اول وجود اسلاگ را در نمونه‌کارها بررسی می‌کند و اگر پیدا نشد به
 * `/ideas` می‌رود؛ یک ریدایرکت ثابت این بررسی را دور می‌زد و صفحه‌ی واقعی را
 * از دست می‌داد.
 *
 * این چهار بخش (`/portfolio`, `/projects`, `/work`, `/examples`) در بازطراحی
 * ۲.۰ کامل حذف شدند و هیچ صفحه‌ی معادلی ندارند؛ آدرس‌های اسلاگ‌دارشان قبلاً
 * ۴۰۴ می‌شدند. حالا با یک ۳۰۸ به ایندکس نمونه‌کارها می‌روند.
 */
export const LEGACY_PARAM_REDIRECTS: LegacyRedirect[] = [
  { source: "/portfolio/:slug*", destination: "/ideas" },
  { source: "/projects/:slug*", destination: "/ideas" },
  { source: "/work/:slug*", destination: "/ideas" },
  { source: "/examples/:slug*", destination: "/ideas" },
];
