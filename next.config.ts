import type { NextConfig } from "next";
import bundleAnalyzer from "@next/bundle-analyzer";

import { LEGACY_PARAM_REDIRECTS, LEGACY_REDIRECTS } from "./src/lib/legacy-redirects";

// نسخه ۳.۵ — گزارش حجم باندل فقط وقتی ANALYZE=true باشد (روی build معمولی
// هیچ هزینه‌ای ندارد). دستور: `ANALYZE=true npm run build`
// خروجی: .next/analyze/client.html و server.html
const withBundleAnalyzer = bundleAnalyzer({
  enabled: process.env.ANALYZE === "true",
  analyzerMode: "static",
  openAnalyzer: false,
  logLevel: "warn",
});

// نسخه ۳.۵ — ریدایرکت‌های دائمی SEO.
// `permanent: true` در Next یعنی ۳۰۸ (نه ۳۰۷): ارزش لینک و اعتبار آدرس قدیمی
// به مقصد منتقل می‌شود و گوگل نسخه‌ی قدیمی را از ایندکس حذف می‌کند. مقصدها
// همه صفحه‌ی نهایی ۲۰۰ هستند تا زنجیره‌ی ریدایرکت ساخته نشود.
const legacyRedirects = [...LEGACY_REDIRECTS, ...LEGACY_PARAM_REDIRECTS].map((r) => ({
  source: r.source,
  destination: r.destination,
  permanent: true,
}));

const nextConfig: NextConfig = {
  // نسخه ۲.۵ — بهینه‌سازی تصویر: چون تصاویر آپلودی قبلاً با sharp به WebP
  // تبدیل و ریسایز می‌شوند، بهینه‌ساز داخلی Next برای آنها لازم نیست؛ اما
  // formats صریح AVIF/WebP را برای هر تصویر دیگری که از این مسیر عبور کند فعال
  // می‌کنیم و deviceSizes/simageSizes را سبک می‌کنیم تا هیچ‌وقت نسخه‌ی
  // ۱۹۲۰px برای کارت ۱۷۶px سرو نشود (یکی از دلایل اصلی کندی موبایل).
  images: {
    formats: ["image/avif", "image/webp"],
    deviceSizes: [360, 414, 640, 768, 1024, 1280, 1920],
    imageSizes: [16, 32, 48, 64, 96, 128, 176, 256, 384],
    minimumCacheTTL: 2678400, // ۳۱ روز — با کش immutable آپلودها هم‌راستا
  },
  // آپلود فایل نهایی تحویل سفارش (تا ۵۰۰ مگابایت) از مسیر اختصاصی
  // /api/admin/deliverable-upload انجام می‌شود، نه server action — چون server
  // actionها برای بدنه‌های حجیم مناسب نیستند. این حد فقط برای فرم‌های عادی است.
  // نسخه ۳.۲.۲ — سقف بدنه‌ی Server Action از ۱۰MB به ۲MB کاهش یافت.
  // همه‌ی آپلودها (تصویر، ZIP تحویل، ZIP مشتری) از route handler اختصاصی
  // می‌روند و به این سقف کاری ندارند؛ ۱۰MB فقط سطح DoS اکشن‌هایی مثل ورود
  // و ثبت‌نام را بی‌دلیل بزرگ می‌کرد.
  experimental: {
    serverActions: {
      bodySizeLimit: "2mb",
    },
  },
  // هدر X-Powered-By: Next.js را حذف می‌کند — اطلاعات نسخه‌ی فریم‌ورک برای
  // مهاجم ارزش اطلاعاتی دارد (شناسایی حفره‌های نسخه‌ی مشخص). هزینه‌ای ندارد.
  poweredByHeader: false,
  // خروجی standalone فقط فایل‌های واقعاً لازم برای اجرا (نه کل node_modules با
  // devDependencies) را در .next/standalone می‌سازد؛ این باعث می‌شود ایمیج
  // نهایی داکر چند برابر کوچک‌تر شود و سرور Next.js با مصرف RAM کمتر و
  // سرعت استارت بالاتر اجرا شود — روی VPS با منابع محدود تفاوت محسوسی در
  // سرعت واقعی سایت ایجاد می‌کند.
  output: "standalone",
  // هدرهای امنیتی HTTP استاندارد — پیش از این هیچ‌کدام تنظیم نشده بودند.
  // این هدرها روی همه‌ی مسیرهای سایت اعمال می‌شوند و در برابر چند دسته حمله‌ی
  // شناخته‌شده محافظت می‌کنند (clickjacking، MIME sniffing، نشت referrer).
  async redirects() {
    return legacyRedirects;
  },
  // فایل کشف Zenox ID در مسیر استاندارد well-known سرو می‌شود؛ route handler
  // آن در app/zenox-site.json است تا پوشه‌ی نقطه‌دار (که Next ممکن است نادیده
  // بگیرد) وارد روتینگ نشود.
  async rewrites() {
    return [
      {
        source: "/.well-known/zenox-site.json",
        destination: "/zenox-site.json",
      },
      // نسخه ۳.۳ — فایل‌های ریشه‌ای تأیید مالکیت (Google HTML / BingSiteAuth.xml)
      // و فایل کلید IndexNow. این rewriteها فقط مسیرهای فایل‌مانند را می‌گیرند
      // و چون rewriteهای آرایه‌ای بعد از فایل‌های واقعی اجرا می‌شوند،
      // robots.txt، sitemap.xml و فایل‌های public دست‌نخورده می‌مانند.
      // نکته: امتداد باید در destination هم بیاید. پارامتر `:file` فقط بخش
      // قبل از پسوند را capture می‌کند؛ بدون آن، مسیر مقصد `/seo-file/<name>`
      // بدون `.txt` می‌شد و route handler فایل را پیدا نمی‌کرد (این باگ در
      // تست واقعی سرور دیده شد).
      { source: "/:file.txt", destination: "/seo-file/:file.txt" },
      { source: "/:file.html", destination: "/seo-file/:file.html" },
      { source: "/:file.xml", destination: "/seo-file/:file.xml" },
    ];
  },
  async headers() {
    return [
      // نسخه ۳.۵ — لایه‌ی دوم noindex برای مسیرهای خصوصی. robots.txt هم
      // همین‌ها را می‌بندد، ولی این هدر مستقل از آن عمل می‌کند (اگر رباتی
      // robots.txt را نادیده بگیرد یا مسیر با پارامتر کشف شود). صفحات عمومی
      // هیچ‌وقت این هدر را نمی‌گیرند.
      ...[
        "admin",
        "account",
        "support",
        // نسخه ۳.۶ — «api» عمداً این‌جا نیست: لوگوی سازمان در /api/brand/logo
        // باید برای گوگل قابل‌ایندکس باشد و X-Robots-Tag: noindex روی همان
        // مسیر، لوگو را از نتایج جست‌وجو حذف می‌کند. بقیه‌ی مسیرهای API در
        // src/proxy.ts همین هدر را می‌گیرند (و robots.txt هم بسته است).
        "payment",
        "pay",
        "contract",
        // نسخه ۳.۶ — مسیرهای ورود/ثبت‌نام/احراز هویت never-index هستند.
        "auth",
        "complete-phone",
        "verify",
        "login",
        "register",
        "forgot-password",
        "id",
      ].flatMap((prefix) => [
        {
          source: `/${prefix}`,
          headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }],
        },
        {
          source: `/${prefix}/:path*`,
          headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }],
        },
      ]),
      {
        source: "/:path*",
        headers: [
          // از قرارگرفتن سایت داخل iframe یک سایت دیگر جلوگیری می‌کند
          // (محافظت در برابر clickjacking — مثلا صفحه‌ی پرداخت یا ورود که
          // داخل یک iframe نامرئی روی سایت مهاجم بارگذاری شود)
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          // از حدس‌زدن نوع فایل توسط مرورگر جلوگیری می‌کند (محافظت در برابر
          // برخی حملات مبتنی بر آپلود فایل)
          { key: "X-Content-Type-Options", value: "nosniff" },
          // کنترل می‌کند چه اطلاعاتی از URL فعلی هنگام کلیک روی لینک‌های
          // خروجی به سایت مقصد فرستاده می‌شود
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          // دسترسی به دوربین/میکروفون/مکان جغرافیایی را برای این سایت
          // به‌طور پیش‌فرض غیرفعال می‌کند (سایت به هیچ‌کدام نیاز ندارد)
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
          // به مرورگر می‌گوید که برای این دامنه همیشه فقط از HTTPS استفاده کند،
          // حتی اگر کاربر آدرس را بدون https:// وارد کند — از حملات
          // downgrade/SSL-stripping در شبکه‌های نامطمئن (وای‌فای عمومی و
          // مشابه) جلوگیری می‌کند. چون 1Panel گواهی SSL را در لایه‌ی
          // Reverse Proxy مدیریت می‌کند، این هدر یک لایه‌ی محافظتی اضافه در
          // برنامه است، نه جایگزین آن؛ در صورت اجرای موقت روی HTTP خالص
          // (مثلا محیط توسعه)، این هدر بی‌ضرر است چون مرورگرها آن را فقط
          // زمانی که پاسخ روی HTTPS دریافت شود اعمال می‌کنند.
          {
            key: "Strict-Transport-Security",
            value: "max-age=63072000; includeSubDomains; preload",
          },
          // نسخه ۳.۴ — CSP از این‌جا حذف شد و به proxy (جانشین middleware) منتقل شد.
          // دلیل: سیاست دو حالته است (nonce برای پنل‌ها/پرداخت، unsafe-inline
          // برای صفحات عمومیِ کش‌شده) و nonce باید در همان پاسخ ساخته شود.
          // دو هدر هم‌زمان CSP بدتر بود: مرورگر هر دو را اعمال می‌کند و
          // اشتراکشان سیاست سخت‌تر را تحمیل می‌کرد — یعنی صفحات ISR با nonce
          // کهنه بلاک می‌شدند. جزئیات در src/lib/csp.ts و src/proxy.ts.
          // کشف متقاطع دامنه‌ها را محدود می‌کند (تقویت حریم خصوصی + کمکی به CSP)
          { key: "Cross-Origin-Opener-Policy", value: "same-origin-allow-popups" },
          // نسخه ۳.۵ — جلوگیری از جاسازی منابع ما (تصویر/فونت/اسکریپت) در
          // سایت‌های دیگر: هم پهنای باند هات‌لینک را می‌بندد، هم سطح حمله را
          // کم می‌کند. same-site است تا دامنه‌ی اصلی و www یکدیگر را ببینند.
          { key: "Cross-Origin-Resource-Policy", value: "same-site" },
          // سیاست فایل‌های سیاست‌نامه‌ی متقاطع دامنه را می‌بندد (فقط Adobe و
          // فلش قدیمی از آن استفاده می‌کردند؛ امروز صرفاً سطح حمله است).
          { key: "X-Permitted-Cross-Domain-Policies", value: "none" },
        ],
      },
      // نسخه ۲.۵.۱: قاعده‌ی «CDN-Cache-Control: no-store برای همه‌ی HTML» حذف شد
      // (ریشه‌ی ریسک پرسونال‌بودن HTML برطرف شده) — سیاست کش HTML فقط در
      // src/proxy.ts اعمال می‌شود تا هرگز دو لایه با هم متناقض نشوند.
      {
        // نسخه ۲.۱ — تصاویر آپلودشده (نمونه‌کار/وبلاگ/لوگو) دیگر هیچ‌وقت تغییر
        // نمی‌کنند: هر آپلود یک نام UUID کاملا جدید می‌گیرد (باگ قدیمی "بعد از
        // ۱۰ دقیقه عکس لود می‌شود" از کش شدن URL تکراری/هم‌نام بود). پس می‌توانیم
        // با خیال راحت کش بلندمدت immutable بدهیم — بازدید دوم و بازدید همه‌ی
        // کاربرهای بعدی از همان عکس، مستقیم از کش مرورگر/CDN سرو می‌شود و به
        // سرور نمی‌رسد. این دقیقا همان جایی است که کندی "لود عکس" قبلا حس
        // می‌شد؛ حالا عملا یک‌بار برای همیشه لود می‌شود.
        source: "/uploads/:path*",
        headers: [
          { key: "Cache-Control", value: "public, max-age=31536000, immutable" },
          // کش CDN صریح — با Cache Everything کلودفلر هم درست کار می‌کند
          { key: "CDN-Cache-Control", value: "max-age=31536000" },
          { key: "Cloudflare-CDN-Cache-Control", value: "max-age=31536000" },
          // Surrogate-Control برای CDNهایی که این هدر را ترجیح می‌دهند
          { key: "Surrogate-Control", value: "max-age=31536000" },
          // برخلاف صفحات داینامیک، تصاویر برای همه یکسان‌اند؛ Vary نباید کوکی را در نظر بگیرد
          { key: "Vary", value: "Accept-Encoding" },
        ],
      },
      // نسخه ۲.۸ — کش اسکریپت بلاک‌کننده‌ی head. theme-init.js قبل از هر paint
      // اجرا می‌شود (تم + تصمیم موون ورودی)، یعنی هر بازدید منتظر اعتبارسنجیِ
      // آن از سرور می‌ماند. Next فایل‌های public/ را با max-age=0 می‌فرستد، پس
      // بدون این قاعده هر لود یک رفت‌وبرگشت اضافه در مسیر رندر داشت. یک ساعت
      // کش + must-revalidate یعنی فایل تازه است و بازدید معمولی از کش می‌خواند.
      {
        // نسخه ۳.۲ — کش از یک ساعت به ۵ دقیقه کاهش یافت. این فایل قبل از هر
        // paint اجرا می‌شود و اصلاحاتش باید سریع به کاربر برسد؛ نسخه‌ی کهنه‌ی
        // کش‌شده در CDN همان چیزی بود که موشن ورودی را خاموش نشان می‌داد.
        // علاوه بر این، آدرس اسکریپت با ?v=<نسخه> کش‌باست می‌شود.
        source: "/theme-init.js",
        headers: [
          { key: "Cache-Control", value: "public, max-age=300, stale-while-revalidate=3600" },
          { key: "CDN-Cache-Control", value: "max-age=300, stale-while-revalidate=3600" },
          { key: "Cloudflare-CDN-Cache-Control", value: "max-age=300, stale-while-revalidate=3600" },
        ],
      },
      // نسخه ۳.۲ — قاعده‌ی قبلیِ /_next/image حذف شد: پس از یکسان‌سازی همه‌ی
      // کاورها روی CoverMedia، هیچ کامپوننتی از next/image استفاده نمی‌کند و
      // این قاعده فقط هشدار build («Cache-Control سفارشی روی /_next/image»)
      // تولید می‌کرد. اگر روزی next/image برگشت، کش پیش‌فرض خودش کافی است.
      // نسخه ۳.۱ — امن‌ترین بُرد در سرعت: دارایی‌های **بدون هش و کم‌تغییر**
      // سایت. Next فایل‌های public را با `max-age=0` سرو می‌کند؛ یعنی هر بازدید
      // منتظر اعتبارسنجی (304) لوگو، آیکون‌ها و فونت‌ برند می‌ماند. در سنجش
      // واقعی روی سایت زنده، همین فایل‌ها `public, max-age=0, no-cache` می‌گرفتند.
      //
      // چرا immutable یک‌ساله نیست؟ چون مالک می‌تواند همین نام‌ها را عوض کند
      // (لوگو/فاویکون از پنل، آیکون‌ها از volume سرور). ترکیب «کش یک‌روزه +
      // stale-while-revalidate طولانی» هم سرعت بازدید را می‌دهد و هم تغییر
      // محتوا حداکثر یک روز بعد (و بلافاصله برای کسی که هدر را تازه کند) دیده
      // می‌شود. فونت‌ها کم‌تغییرترند → ۳۰ روز با SWR یک‌ساله.
      {
        source: "/brand/:path*",
        headers: [
          { key: "Cache-Control", value: "public, max-age=86400, stale-while-revalidate=604800" },
          { key: "CDN-Cache-Control", value: "max-age=604800, stale-while-revalidate=2592000" },
          { key: "Vary", value: "Accept-Encoding" },
        ],
      },
      {
        source: "/fonts/:path*",
        headers: [
          { key: "Cache-Control", value: "public, max-age=2592000, stale-while-revalidate=31536000" },
          { key: "CDN-Cache-Control", value: "max-age=31536000" },
          { key: "Vary", value: "Accept-Encoding" },
        ],
      },
      {
        source: "/icons/:path*",
        headers: [
          { key: "Cache-Control", value: "public, max-age=86400, stale-while-revalidate=604800" },
          { key: "CDN-Cache-Control", value: "max-age=604800, stale-while-revalidate=2592000" },
          { key: "Vary", value: "Accept-Encoding" },
        ],
      },
      {
        source: "/social/:path*",
        headers: [
          { key: "Cache-Control", value: "public, max-age=604800, stale-while-revalidate=2592000" },
          { key: "CDN-Cache-Control", value: "max-age=2592000" },
          { key: "Vary", value: "Accept-Encoding" },
        ],
      },
      // نسخه ۳.۱ — روت امن لوگو (Content-Type واقعی برای فایل‌های بدنام).
      // این مسیر در matcher میان‌وره بیرون است، پس همین قاعده کشش را تعیین می‌کند.
      // نسخه ۴.۰.۱ — نام فایل‌های uploads یک UUID یکتاست و هیچ‌وقت بازنویسی نمی‌شود؛
      // پس یک‌ساله‌ی immutable امن است و ایراد «efficient cache lifetimes»
      // (لوگوی ۲۴KB با کش ۷ روزه) را می‌بندد.
      {
        source: "/api/media/:path*",
        headers: [
          { key: "Cache-Control", value: "public, max-age=31536000, immutable" },
          { key: "CDN-Cache-Control", value: "max-age=31536000" },
          { key: "Vary", value: "Accept-Encoding" },
        ],
      },
      // نسخه ۳.۶ — لوگوی ۵۱۲×۵۱۲ برای JSON-LD/گوگل (src/app/api/brand/logo).
      // کش کوتاه‌تر از لوگوی معمولی است تا تغییر لوگو در پنل سریع دیده شود.
      {
        source: "/api/brand/:path*",
        headers: [
          { key: "Cache-Control", value: "public, max-age=86400, stale-while-revalidate=604800" },
          { key: "CDN-Cache-Control", value: "max-age=604800, stale-while-revalidate=2592000" },
          { key: "Vary", value: "Accept-Encoding" },
        ],
      },
      // نسخه ۲.۵.۱ (کش پوسته‌ی عمومی): قاعده‌ی قدیمی «همه‌ی HTML = no-store»
      // حذف شد. ریشه‌ی آن ریسک، رندر نام/نقش کاربر داخل HTML بود که در این
      // نسخه به‌طور کامل به سمت کلاینت منتقل شد (useMe + /api/me)؛ حالا سیاست
      // کش HTML در «src/proxy.ts» به‌صورت متمرکز اعمال می‌شود:
      //   مهمان روی صفحات عمومی → public, max-age=60, stale-while-revalidate=300
      //   لاگین‌شده / api / پرداخت / قرارداد → private, no-store
      // و فایل‌های استاتیک (uploads و ...) طبق قاعده‌ی بالا immutable می‌مانند.
    ];
  },
};

export default withBundleAnalyzer(nextConfig);
