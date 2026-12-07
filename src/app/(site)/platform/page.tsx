import type { Metadata } from "next";
import SectionRail from "@/components/motion/SectionRail";
import PlatformHero from "@/components/platform/PlatformHero";
import PlatformRoles from "@/components/platform/PlatformRoles";
import PlatformLoop from "@/components/platform/PlatformLoop";
import PlatformControlSpotlight from "@/components/platform/PlatformControlSpotlight";
import PlatformBacklinkSpotlight from "@/components/platform/PlatformBacklinkSpotlight";
import PlatformUnifiedLogin from "@/components/platform/PlatformUnifiedLogin";
import {
  PlatformAudiences,
  PlatformCta,
  PlatformFaq,
  PlatformFeatures,
  PlatformFlow,
  PlatformMetrics,
  PlatformShowcase,
} from "@/components/platform/PlatformSections";
import { getPublishedPlatformLite } from "@/lib/queries-v2";
import { readHomeStatValues } from "@/lib/home-stats";
import { getSettings } from "@/lib/settings";
import { parsePlatformContent } from "@/lib/platform-content";
import { resolvePageCopy } from "@/lib/site-copy";
import { buildPageMetadata, jsonLdHtml } from "@/lib/seo";

/**
 * صفحه‌ی «زنوکس اکوسیستم» — سه محصول، یک چرخه.
 *
 * مفهوم تازه: اکوسیستم مجموعه‌ی ابزارهای داخلی نیست؛ سه محصول است که برای
 * مشتری یک نتیجه می‌سازند — سایت ساخته می‌شود، زنده می‌ماند و دیده می‌شود.
 *
 * ساختار صفحه:
 *  ۱) هیرو دوستونی با بنر دسکتاپ/موبایل (از تنظیمات)
 *  ۲) نوار اعتماد با اعداد واقعی دیتابیس
 *  ۳) حلقه‌ی اکوسیستم: ساخت → پایش → رشد (نمودار CSS بدون JS)
 *  ۴) ۰۱ زنوکس کنترل (zenoxctl.ir) + نمای انتزاعی پنل
 *  ۵) ۰۲ زنوکس بکلینک (zbacklink.ir) — پروفایل، انتشار محتوا و لینک
 *  ۶) ۰۳ ورود یکپارچه (Zenox ID): یک حساب برای سایت و کنترل
 *  ۷) شش قابلیت اکوسیستم (شماره‌دار، ادیتوریال)
 *  ۸) مسیر چهارمرحله‌ای با خط پیشروی اسکرولی
 *  ۹) دو پنل مخاطب: سازمان‌ها و کسب‌وکارهای شخصی
 *  ۱۰) ویترین پروژه‌های واقعی (پورتفولیوی platform)
 *  ۱۱) پرسش‌های متداول اکوسیستم (+ JSON-LD نوع FAQPage)
 *  ۱۲) CTA پایانی
 *
 * همه‌ی متن‌ها از تنظیمات می‌آیند (تب «زنوکس اکوسیستم» + «متن‌های صفحات»)،
 * داده‌ها با کش ISR ساعتی خوانده می‌شوند و صفحه بدون searchParams کاملاً
 * ایستا رندر می‌شود.
 */

// نسخه ۳.۲ — متادیتا از تب سئوی پنل تنظیمات (override صفحه) می‌آید.
export async function generateMetadata(): Promise<Metadata> {
  return buildPageMetadata("platform", await getSettings());
}

export default async function PlatformPage() {
  const settings = await getSettings();
  const [items, values] = await Promise.all([getPublishedPlatformLite(), readHomeStatValues()]);

  const copy = resolvePageCopy(settings.pageCopy, "platform");
  const content = parsePlatformContent(settings.platformContent);

  // ساخت‌داده‌ی پرسش‌ها فقط وقتی که واقعاً پرسشی هست؛ پاسخ‌ها در همان صفحه و
  // در <details> بومی دیده می‌شوند، پس شرط «محتوا قابل‌مشاهده» برقرار است.
  const faqJsonLd =
    content.faq.length > 0
      ? {
          "@context": "https://schema.org",
          "@type": "FAQPage",
          mainEntity: content.faq.map((item) => ({
            "@type": "Question",
            name: item.q,
            acceptedAnswer: { "@type": "Answer", text: item.a },
          })),
        }
      : null;

  // فهرست پروژه‌ها به‌عنوان ItemList — به گوگل می‌گوید این صفحه یک مجموعه است،
  // نه یک مقاله‌ی تکی.
  const itemsJsonLd =
    items.length > 0
      ? {
          "@context": "https://schema.org",
          "@type": "ItemList",
          name: content.toolsTitle,
          itemListElement: items.map((item, index) => ({
            "@type": "ListItem",
            position: index + 1,
            name: item.title,
            url: `/ideas/${item.slug}`,
          })),
        }
      : null;

  return (
    <div className="space-y-14 pb-4 md:space-y-20">
      <script
        type="application/ld+json"
        suppressHydrationWarning
        dangerouslySetInnerHTML={{
          __html: jsonLdHtml([...(faqJsonLd ? [faqJsonLd] : []), ...(itemsJsonLd ? [itemsJsonLd] : [])]),
        }}
      />

      <SectionRail />

      <PlatformHero
        copy={copy}
        content={content}
        siteName={settings.siteName}
        banner={{
          desktop: settings.platformBannerDesktop,
          mobile: settings.platformBannerMobile,
          alt: settings.platformBannerAlt,
          href: settings.platformBannerHref,
        }}
      />

      <PlatformMetrics metrics={content.metrics} values={values} />

      {/* مفهوم صفحه قبل از جزئیات هر محصول: سه حلقه‌ی ساخت، پایش و رشد */}
      <PlatformLoop content={content} />

      {/* نسخه ۴.۰.۰ — تفکیک نقش سه دامنه: خدمت انسانی در مقابل محصول نرم‌افزاری */}
      <PlatformRoles />

      {/* محصول زیرساخت — بیشترین وزن بصری بعد از هیرو */}
      <PlatformControlSpotlight content={content} index="۰۱" />

      {/* محصول محتوا و لینک — جایگزین سکشن CRM؛ پروفایل، مقاله و لینک */}
      <PlatformBacklinkSpotlight content={content} index="۰۲" />

      {/* هویت مشترک هر سه محصول — همان چیزی که در کد با Zenox ID پیاده شده */}
      <PlatformUnifiedLogin content={content} index="۰۳" />

      <PlatformFeatures content={content} />

      <PlatformFlow content={content} />

      <PlatformAudiences content={content} />

      <PlatformShowcase content={content} items={items} />

      <PlatformFaq content={content} />

      <PlatformCta content={content} />
    </div>
  );
}
