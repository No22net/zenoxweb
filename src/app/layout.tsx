import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import Script from "next/script";
import AnalyticsScripts from "@/components/AnalyticsScripts";
import { THEME_INIT_SCRIPT } from "@/lib/inline-scripts";
import "./globals.css";
import { getSettings, minimalSettingsFallback, parseSocials } from "@/lib/settings";
import { DEFAULT_OG_IMAGE, defaultOgImage, jsonLdHtml } from "@/lib/seo";

/**
 * نسخه ۲.۶ — force-dynamic از روت حذف شد. همه‌ی خواندن‌های تنظیمات با catch
 * محافظت شده‌اند (الگوی قبلی مقاوم‌سازی) و getSettings حالا کش ISR ساعتی دارد؛
 * یعنی build بدون دیتابیس سبز می‌ماند و صفحات عمومی می‌توانند ایستا رندر شوند.
 */

// viewport-fit=cover لازم است تا env(safe-area-inset-bottom) در نوار پایین
// موبایل (BottomNav) روی گوشی‌های دارای Home Indicator (مثل آیفون‌های بدون
// دکمه‌ی فیزیکی) درست محاسبه شود و محتوا زیر آن نوار گیر نکند.
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#4f46e5" },
    { media: "(prefers-color-scheme: dark)", color: "#0b0f1a" },
  ],
};

export async function generateMetadata(): Promise<Metadata> {
  // نسخه ۲.۳ — مقاوم‌سازی سئو (رفع مشکل fetch در Google Search Console):
  // خواندن تنظیمات به دیتابیس وابسته است؛ اگر دیتابیس لحظه‌ای کند/غیرقابل
  // دسترس باشد، قبلاً کل generateMetadata خطا می‌داد و گوگل‌بات (و کاربر)
  // 500 می‌گرفت — این‌جور پاسخ‌ها در Search Console به‌عنوان «fetch ناموفق»
  // ثبت می‌شدند. الان با یک تنظیم حداقلی placeholder ادامه می‌دهیم؛ صفحه
  // سالم رندر می‌شود و متادیتای درست با اولین درخواست موفق برمی‌گردد.
  const settings = (await getSettings().catch(() => null)) ?? minimalSettingsFallback();
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL ?? "https://zenoxweb.ir";
  const brandName = settings.siteName || "زنوکس وب";

  // نسخه ۳.۵ — ریشه‌ی یکی از باگ‌های Search Console اینجا بود: متای صفحه‌ی
  // اصلی (canonical، robots، description) در layout ریشه تعریف می‌شد و Next
  // آن را **به همه‌ی صفحاتی که مقدار خودشان را ندارند ارث می‌داد**. نتیجه:
  // /login، /register، /forgot-password، /verify، /account/** و /payment/*
  // همه canonical صفحه‌ی اصلی می‌گرفتند («Alternative page with proper
  // canonical tag») و اگر مالک در پنل خانه را noindex می‌کرد، همان noindex
  // روی کل سایت پخش می‌شد.
  //
  // حالا ریشه فقط «زیرساخت مشترک» دارد: metadataBase، قالب عنوان، آیکون‌ها،
  // تأیید مالکیت و OG پایه. عنوان/توضیح/canonical/robots صفحه‌ی اصلی در
  // src/app/(site)/page.tsx تعریف می‌شود و هر صفحه‌ی خصوصی هم robots خودش را
  // صریح می‌نویسد.
  return {
    metadataBase: new URL(siteUrl),
    title: {
      default: `${brandName} | استودیوی دیجیتال`,
      template: `%s | ${brandName}`,
    },
    description:
      "زنوکس وب، استودیو طراحی وبسایت و سایت اختصاصی: طراحی سایت شرکتی و فروشگاهی با Next.js، لوگو، بنر و اتوماسیون کسب‌وکار.",
    applicationName: brandName,
    openGraph: {
      type: "website",
      locale: "fa_IR",
      siteName: brandName,
      // پیش‌نمایش لینک در تلگرام/واتساپ/توییتر: کارت ۱۲۰۰×۶۳۰ برند، نه
      // favicon — تصویر مربع کوچک در تلگرام تار و ناخوانا دیده می‌شد.
      images: [defaultOgImage(brandName)],
    },
    twitter: {
      card: "summary_large_image",
      images: [DEFAULT_OG_IMAGE],
    },
    // نسخه ۳.۶ — فاوآیکون به مجموعه‌ی مربعی رسمی برند برمی‌گردد. قبلاً لوگوی
    // آپلودی داربست‌شده این‌جا می‌نشست: اگر مالک لوگوی افقی/غیرمربعی آپلود
    // می‌کرد، همان به‌عنوان favicon اعلام می‌شد و گوگل (که favicon مربعی با
    // ابعاد مضرب ۴۸ می‌خواهد) آن را نادیده می‌گرفت. لوگوی رسمی سازمان برای
    // نتایج جست‌وجو جداگانه در JSON-LD (Organization.logo → /api/brand/logo،
    // همیشه ۵۱۲×۵۱۲) اعلام می‌شود؛ این‌جا فقط فایل‌های مربعی و پایدار برند.
    icons: {
      icon: [
        { url: "/brand/favicon-48.png", sizes: "48x48", type: "image/png" },
        { url: "/brand/favicon-192.png", sizes: "192x192", type: "image/png" },
        { url: "/brand/favicon-512.png", sizes: "512x512", type: "image/png" },
      ],
      shortcut: "/brand/favicon-48.png",
      apple: "/brand/favicon-192.png",
    },
    // تایید مالکیت سایت در گوگل سرچ کنسول و بینگ وبمستر — این کدها اکنون از
    // پنل تنظیمات سایت (تب سئو) خوانده می‌شوند؛ اگر مالک سایت آن‌جا چیزی وارد
    // نکرده باشد، به متغیر محیطی .env (روش قدیمی) بازمی‌گردیم تا استقرارهای
    // موجود که فقط از .env استفاده می‌کردند همچنان کار کنند.
    verification: {
      google: settings.googleSiteVerification || process.env.GOOGLE_SITE_VERIFICATION || undefined,
      other:
        settings.bingSiteVerification || process.env.BING_SITE_VERIFICATION
          ? { "msvalidate.01": settings.bingSiteVerification || process.env.BING_SITE_VERIFICATION! }
          : undefined,
    },
  };
}

export default async function RootLayout({ children }: { children: ReactNode }) {
  // شناسه Google Analytics 4 — اختیاری. اگر در .env تنظیم نشود، هیچ اسکریپت
  // ردیابی‌ای به سایت اضافه نمی‌شود (بدون هزینه‌ی عملکردی برای سایتی که
  // نمی‌خواهد از آن استفاده کند).
  const gaId = process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID;
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL ?? "https://zenoxweb.ir";
  // مقاوم‌سازی: خطای گذرای دیتابیس رندر کل سایت را نمی‌شکند (هم‌الگوی generateMetadata).
  // نسخه ۲.۶ — getSettings کش ISR ساعتی دارد؛ این catch فقط برای build بدون DB است.
  const settings = await getSettings().catch(() => null);

  // نسخه ۲.۵.۱ (کش پوسته‌ی عمومی): تا پیش از این دو چیز پرسونال در سرور خوانده
  // می‌شد و در HTML رندر می‌شد — کاربر جاری (برای CacheGuard با data-user-hint)
  // و تم از کوکی (برای data-theme سمت سرور). همین‌ها باعث می‌شد HTML هیچ صفحه‌ای
  // قابل کش‌شدن امن نباشد. حالا:
  //  - هویت کاربر فقط سمت کلاینت از /api/me خوانده می‌شود (useMe) — و چون HTML
  //    پوسته دیگر هیچ داده‌ی کاربری ندارد، «HTML کاربر A برای کاربر B» عملاً
  //    بی‌معنا شده و CacheGuard هم حذف شد.
  //  - تم همیشه سمت کلاینت با THEME_INIT_SCRIPT (اینلاین در head، قبل از
  //    اولین paint) اعمال می‌شود — بدون فلاش، بدون درخواست مسدودکننده و
  //    مستقل از کوکیِ سمت سرور.

  // داده‌ی ساخت‌یافته (JSON-LD) — به موتورهای جست‌وجو کمک می‌کند سایت را به‌عنوان
  // یک «سازمان/سرویس سایت‌سازی» بشناسند (نه فقط یک صفحه‌ی متنی ساده)، که برای
  // نتایج غنی‌تر گوگل و رتبه‌بندی بهتر روی عبارت‌هایی مثل «سایت ساز» مفید است.
  // نسخه ۳.۵ — Organization حالا اطلاعات واقعیِ تنظیمات را هم دارد (تلفن،
  // ایمیل، آدرس، شبکه‌های اجتماعی) و لوگو مطلق است. SearchAction عمداً حذف شد
  // تا از خزش URL قالبی `?q={search_term_string}` جلوگیری شود؛ sitelinks
  // searchbox گوگل هم بازنشسته شده است. هیچ مقدار حدسی اینجا hardcode نشده.
  const siteName = settings?.siteName || "زنوکس وب";
  const socialUrls = settings ? parseSocials(settings.socials).filter((s) => s.enabled && s.url).map((s) => s.url) : [];
  // نسخه ۳.۶ — لوگوی اعلام‌شده به گوگل همیشه یک PNG مربعی ۵۱۲×۵۱۲ با URL
  // مطلق و قابل‌خزش است (توضیح کامل در src/app/api/brand/logo/route.ts).
  // قبلاً این مقدار یا ۶۴×۶۴ بود (زیر حد ۱۱۲px گوگل) یا مسیر نسبی؛ نتیجه:
  // لوگو در نتایج جست‌وجو/پنل دانش نمایش داده نمی‌شد.
  const siteBase = siteUrl.replace(/\/$/, "");
  const organizationLogo = `${siteBase}/api/brand/logo`;

  const structuredData = {
    "@context": "https://schema.org",
    "@graph": [
      {
        // چندنوعی: گوگل برای لوگو/پنل دانش، «Organization» را می‌شناسد و
        // ProfessionalService هم همان موجودیت با جزئیات خدمات است.
        "@type": ["Organization", "ProfessionalService"],
        "@id": `${siteUrl}/#organization`,
        name: siteName,
        url: siteUrl,
        logo: {
          "@type": "ImageObject",
          url: organizationLogo,
          contentUrl: organizationLogo,
          width: 512,
          height: 512,
          caption: siteName,
        },
        image: organizationLogo,
        description:
          "استودیو طراحی دیجیتال زنوکس وب: طراحی وبسایت اختصاصی، طراحی سایت شرکتی، لوگو، بنر، ارتقای کسب‌وکار و اتوماسیون.",
        priceRange: "$$",
        areaServed: "IR",
        knowsAbout: [
          "طراحی وبسایت",
          "طراحی وبسایت اختصاصی",
          "طراحی سایت",
          "طراحی لوگو",
          "طراحی بنر",
          "ارتقای کسب‌وکار",
          "اتوماسیون کسب‌وکار",
        ],
        ...(settings?.supportPhone ? { telephone: settings.supportPhone } : {}),
        ...(settings?.supportEmail ? { email: settings.supportEmail } : {}),
        ...(settings?.supportPhone || settings?.supportEmail
          ? {
            contactPoint: {
              "@type": "ContactPoint",
              contactType: "customer service",
              ...(settings.supportPhone ? { telephone: settings.supportPhone } : {}),
              ...(settings.supportEmail ? { email: settings.supportEmail } : {}),
              availableLanguage: ["fa", "en"],
            },
          }
          : {}),
        ...(settings?.address
          ? { address: { "@type": "PostalAddress", streetAddress: settings.address, addressCountry: "IR" } }
          : {}),
        ...(socialUrls.length > 0 ? { sameAs: socialUrls } : {}),
      },
      {
        "@type": "WebSite",
        "@id": `${siteUrl}/#website`,
        url: siteUrl,
        name: siteName,
        inLanguage: "fa-IR",
        publisher: { "@id": `${siteUrl}/#organization` },
      },
    ],
  };

  return (
    // suppressHydrationWarning: اسکریپت‌های عمدیِ قبل از هیدریشن (تم اینلاین
    // → data-theme و reveal observer → js-ready) روی
    // <html> صفت اضافه می‌کنند. React 19 این تفاوت را ارور هیدریشن (بَج قرمز
    // «Issues» در overlay توسعه) گزارش می‌کند؛ چون تغییر عمداً و پیش از اولین
    // paint انجام می‌شود، اینجا ساکت می‌شود — فقط همین سطح، نه فرزندان.
    <html lang="fa" dir="rtl" suppressHydrationWarning>
      <head>
        {/* فونت‌ها (استعداد + وزیرمتن + Inter) سلف‌هاست شدند: public/fonts +
            @font-face در globals.css. هم با CSP سازگار است، هم یک درخواست CDN
            خارجی کمتر در هر لود صفحه. preload فقط برای دو فونت حیاتی اول
            (فونت نمایشی تیترها و بدنه) انجام می‌شود تا FOT کمینه باشد. */}
        <link rel="preload" href="/fonts/Estedad-VF.woff2" as="font" type="font/woff2" crossOrigin="anonymous" />
        <link rel="preload" href="/fonts/Vazirmatn-Regular.woff2" as="font" type="font/woff2" crossOrigin="anonymous" />
        {/* Material Symbols (فونت آیکون‌ها) هم سلف‌هاست شد (public/fonts +
            @font-face در globals.css) — دیگر هیچ درخواستی به fonts.googleapis.com
            نمی‌رود: هم آیکون‌ها در ایران همیشه لود می‌شوند، هم یک CSS
            رندر-بلاک‌کننده‌ی خارجی از head حذف شده که سرعت اولین رندر را
            (به‌خصوص در لود اول و صفحات سنگین مثل صفحه‌ی اصلی) بالا می‌برد.
            font-display: block به‌جای swap تا آیکون‌ها لحظه‌ای با متن خام
            (نام آیکون) فلاش نزنند. */}
        {/* نسخه ۳.۶ — فونت آیکون: فقط subset ~۵۵KB پیش‌بار می‌شود. نسخه‌ی کامل
            (۱٫۳۸MB) عمداً preload نمی‌شود و فقط به‌عنوان fallback در CSS مانده
            است؛ در حالت عادی هیچ بایتی از آن منتقل نمی‌شود. */}
        <link rel="preload" href="/fonts/MaterialSymbolsRounded-subset.woff2?v=4.0" as="font" type="font/woff2" crossOrigin="anonymous" />
        {/* JSON-LD — اسکریپت خام type=application/ld+json (اجراشدنی نیست،
            فقط داده‌ی خزنده‌هاست) + suppressHydrationWarning تا هیچ ارور
            «script tag while rendering» در کنسول dev تولید نشود. */}
        <script
          type="application/ld+json"
          suppressHydrationWarning
          dangerouslySetInnerHTML={{ __html: jsonLdHtml(structuredData) }}
        />
        {/* اسکریپت ضدفلاش تم — یک‌بار، inline و مستقیم در HTML سرور؛ قبل از
            اولین paint اجرا می‌شود. نسخه ۴.۰.۱: از فایل خارجی parser-blocking
            به اینلاین منتقل شد تا یک رفت‌وبرگشت از مسیر رندر کم شود؛ منبع
            واحد در lib/inline-scripts.ts است و هش آن در CSP هست. */}
        <script
          suppressHydrationWarning
          dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }}
        />
      </head>
      <body className="antialiased">
                {/* GTM فقط روی صفحات عمومی و فقط production — توضیح در خود کامپوننت.
            GA4 مستقیم پایین‌تر دست‌نخورده می‌ماند (تصمیم مالک: GTM برای تگ‌های
            دیگر، نه تکرار GA4). */}
        <AnalyticsScripts />
        {gaId ? (
          // نسخه ۳.۴ — راه‌اندازی GA به فایل خارجی منتقل شد. با CSP سخت‌گیرانه‌ی
          // جدید (بدون 'unsafe-inline' برای اسکریپت) بلوک inline قبلی بلاک
          // می‌شد؛ و چون شناسه‌ی GA از تنظیمات دیتابیس می‌آید، هش ثابت هم
          // ممکن نبود. حالا /ga-init.js (همین دامنه) شناسه را از query می‌خواند.
          <Script
            src={`/ga-init.js?id=${encodeURIComponent(gaId)}`}
            strategy="lazyOnload"
          />
        ) : null}
        {children}
      </body>
    </html>
  );
}
