import type { Metadata } from "next";
import { getSettings, parseFaqItems } from "@/lib/settings";
import { buildPageMetadata, jsonLdHtml } from "@/lib/seo";
import { breadcrumbJsonLd } from "@/lib/structured-data";
import FaqAccordion from "@/components/FaqAccordion";
import CopyPageHeader from "@/components/CopyPageHeader";
import { Reveal } from "@/components/motion/primitives";

// نسخه ۲.۶ — ایستا: تنظیمات/FAQ کش ISR ساعتی دارد؛ تغییر ادمین فوری اعمال می‌شود.
// نسخه ۳.۲ — متادیتا از تب سئوی پنل تنظیمات می‌آید.

export async function generateMetadata(): Promise<Metadata> {
  return buildPageMetadata("faq", await getSettings());
}

export default async function FaqPage() {
  const settings = await getSettings();
  const faqItems = parseFaqItems(settings.faqItems);

  // نسخه ۳.۵ — FAQPage از همان سؤالاتی که در صفحه دیده می‌شوند ساخته می‌شود
  // (شرط گوگل: پاسخ باید در صفحه قابل مشاهده باشد؛ آکاردئون <details> همین
  // را برآورده می‌کند). متن‌ها از پنل می‌آیند، نه hardcode.
  const faqJsonLd =
    faqItems.length > 0
      ? {
          "@context": "https://schema.org",
          "@type": "FAQPage",
          mainEntity: faqItems.map((item) => ({
            "@type": "Question",
            name: item.question,
            acceptedAnswer: { "@type": "Answer", text: item.answer },
          })),
        }
      : null;
  const breadcrumbJson = breadcrumbJsonLd([
    { name: "خانه", path: "/" },
    { name: "سوالات متداول", path: "/faq" },
  ]);

  return (
    <div className="space-y-10">
      <script
        type="application/ld+json"
        suppressHydrationWarning
        dangerouslySetInnerHTML={{ __html: jsonLdHtml([faqJsonLd, breadcrumbJson].filter(Boolean)) }}
      />
      {/* نسخه ۲.۱۰ — متن سربرگ + لینک کمکی از پنل تنظیمات */}
      <CopyPageHeader settings={settings} page="faq" />

      <Reveal delay={0.1}>
        <FaqAccordion items={faqItems} />
      </Reveal>
    </div>
  );
}
