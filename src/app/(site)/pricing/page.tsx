import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLink, SectionHead } from "@/components/editorial";
import { Reveal, StaggerGroup, StaggerItem } from "@/components/motion/primitives";
import { buildPageMetadata, jsonLdHtml } from "@/lib/seo";
import { parsePricingContent } from "@/lib/page-content";
import { parseServicePages, servicePriceLabel, type ServicePageId } from "@/lib/service-pages";
import { getSettings } from "@/lib/settings";
import { breadcrumbJsonLd } from "@/lib/structured-data";

/**
 * «تعرفه و عوامل قیمت» — این دور
 *
 * تصمیم صریح: تا وقتی مالک قیمت یا بازه‌ی واقعی را تأیید نکند، هیچ عددی روی
 * این صفحه منتشر نمی‌شود. به‌جای عدد ساختگی، همان عواملی که واقعاً هزینه را
 * تعیین می‌کنند (از `service_pages` در دیتابیس) نمایش داده می‌شود و مسیر
 * «درخواست برآورد اختصاصی» باز است.
 *
 * این دور — متن‌های ثابت صفحه از `site_settings.pricing_content` می‌آید
 * (تب «درباره و تعرفه» در پنل تنظیمات)؛ پیش‌فرض همان متن قبلی است.
 */

export async function generateMetadata(): Promise<Metadata> {
  return buildPageMetadata("pricing", await getSettings());
}

const SERVICE_CTA: Record<ServicePageId, string> = {
  "web-design": "برآورد طراحی سایت",
  seo: "برآورد سئو",
  "brand-identity": "برآورد هویت بصری",
  banner: "برآورد بنر",
  automation: "برآورد اتوماسیون",
  support: "برآورد پشتیبانی",
};

export default async function PricingPage() {
  const settings = await getSettings();
  const pages = parseServicePages(settings.servicePages);
  const content = parsePricingContent(settings.pricingContent);

  return (
    <div className="space-y-12">
      <script
        type="application/ld+json"
        suppressHydrationWarning
        dangerouslySetInnerHTML={{
          __html: jsonLdHtml(
            breadcrumbJsonLd([
              { name: "خانه", path: "/" },
              { name: "تعرفه و عوامل قیمت", path: "/pricing" },
            ]),
          ),
        }}
      />

      <header className="space-y-4">
        <p className="eyebrow">{content.eyebrow}</p>
        <h1 className="display max-w-3xl text-3xl leading-[1.35] text-[var(--text-primary)] sm:text-4xl lg:text-[2.9rem]">
          {content.title}
        </h1>
        <p className="max-w-2xl text-sm leading-8 text-[var(--text-secondary)] sm:text-[15px]">
          {content.lead}
        </p>
        <div className="flex flex-wrap gap-3 pt-1">
          <Link href={content.ctaLink} className="btn btn-primary px-6 py-2.5 text-sm">
            {content.ctaText}
          </Link>
          <Link href="/services" className="btn btn-ghost px-5 py-2.5 text-sm">
            دیدن محدوده‌ی خدمات
          </Link>
          <Link href="/about" className="btn btn-ghost px-5 py-2.5 text-sm">
            روش کار ما
          </Link>
        </div>
      </header>

      <Reveal as="section" className="grid gap-6 border-y border-[var(--border-subtle)] py-8 md:grid-cols-[14rem_minmax(0,1fr)] md:gap-10">
        <div>
          <p className="eyebrow">{content.whyTitle}</p>
          <h2 className="display mt-2 text-xl text-[var(--text-primary)]">{content.whyHeading}</h2>
        </div>
        <div className="space-y-4 text-sm leading-8 text-[var(--text-secondary)]">
          {content.whyParagraphs.map((paragraph) => (
            <p key={paragraph}>{paragraph}</p>
          ))}
        </div>
      </Reveal>

      <section className="space-y-5">
        <Reveal>
          <SectionHead
            index="۰۲"
            title={content.factorsTitle}
            subtitle={content.factorsSubtitle}
          />
        </Reveal>
        <StaggerGroup className="grid gap-4 md:grid-cols-2">
          {pages.map((page) => (
            <StaggerItem key={page.id} className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-raised)] p-5">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-sm font-bold text-[var(--text-primary)]">{page.title}</p>
                  <p className="mt-1 text-[11px] text-[var(--text-tertiary)]">{page.summary}</p>
                </div>
                <span className="shrink-0 rounded-full border border-[var(--border-subtle)] px-2 py-1 text-[10px] font-bold text-[var(--text-secondary)]">
                  {servicePriceLabel(page) ?? "برآورد اختصاصی"}
                </span>
              </div>
              {page.priceNote && (
                <p className="mt-2 text-[11px] leading-6 text-[var(--text-tertiary)]">{page.priceNote}</p>
              )}
              <ul className="mt-4 space-y-2">
                {page.pricingFactors.map((factor) => (
                  <li key={factor} className="flex items-start gap-2 text-[12px] leading-6 text-[var(--text-secondary)]">
                    <span className="material-symbols mt-0.5 text-sm text-[var(--brand)]" aria-hidden>tune</span>
                    {factor}
                  </li>
                ))}
              </ul>
              <div className="mt-4 flex flex-wrap items-center gap-4 border-t border-[var(--border-subtle)] pt-3">
                <Link href={`/consultation?service=${encodeURIComponent(page.id)}`} className="arrow-link inline-flex text-xs">
                  {SERVICE_CTA[page.id]}
                  <span className="material-symbols" aria-hidden>arrow_back</span>
                </Link>
                <Link href={page.path} className="u-link text-[11px] text-[var(--text-tertiary)]">
                  جزئیات خدمت
                </Link>
              </div>
            </StaggerItem>
          ))}
        </StaggerGroup>
      </section>

      <Reveal as="section" className="rounded-xl border border-[var(--border-subtle)] p-6 sm:p-8">
        <SectionHead
          index="۰۳"
          title={content.includedTitle}
          subtitle={content.includedSubtitle}
        />
        <ul className="mt-5 grid gap-3 sm:grid-cols-2">
          {content.included.map((item) => (
            <li key={item} className="flex items-start gap-2 text-[13px] leading-7 text-[var(--text-secondary)]">
              <span className="material-symbols mt-0.5 text-base text-[var(--brand)]" aria-hidden>check_circle</span>
              {item}
            </li>
          ))}
        </ul>
      </Reveal>

      <Reveal className="flex flex-wrap items-center justify-between gap-4 border-t border-[var(--border-subtle)] pt-6">
        <p className="text-sm text-[var(--text-secondary)]">برای عدد واقعی، محدوده‌ی پروژه را با هم روشن کنیم.</p>
        <ArrowLink href={content.ctaLink}>{content.ctaText}</ArrowLink>
      </Reveal>

      <p className="text-[11px] text-[var(--text-tertiary)]">
        تیم، روش کار و مرزهای همکاری را در{" "}
        <Link href="/about" className="font-bold text-[var(--brand)] hover:underline">
          صفحه‌ی درباره
        </Link>{" "}
        ببینید و نمونه‌کارهای واقعی را در{" "}
        <Link href="/ideas" className="font-bold text-[var(--brand)] hover:underline">
          بخش نمونه‌کارها
        </Link>{" "}
        مرور کنید.
      </p>
    </div>
  );
}
