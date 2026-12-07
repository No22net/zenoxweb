import type { Metadata } from "next";
import Link from "next/link";
import Icon from "@/components/Icon";
import { SectionHead, ArrowLink } from "@/components/editorial";
import CopyPageHeader from "@/components/CopyPageHeader";
import BrandLogoMark from "@/components/BrandLogoMark";
import FaqAccordion from "@/components/FaqAccordion";
import PartnerMarquee from "@/components/PartnerMarquee";
import { Reveal, StaggerGroup, StaggerItem } from "@/components/motion/primitives";
import { getSettings, parseFaqItems, resolveIcon } from "@/lib/settings";
import { parsePartnerLogos, parseServicesContent } from "@/lib/services-content";
import { parseServicePages } from "@/lib/service-pages";
import { buildPageMetadata, jsonLdHtml } from "@/lib/seo";
import { absoluteUrl, breadcrumbJsonLd, siteBaseUrl } from "@/lib/structured-data";

// نسخه ۲.۶ — ایستا: تنظیمات کش ISR ساعتی دارد؛ تغییر ادمین با revalidatePath فوری اعمال می‌شود.
// نسخه ۳.۳.۱ — متن/تصویر/متای خدمات از دیتابیس می‌آید، نه آرایه‌ی hardcoded.

/** شناسه‌ی خدمات داخلی صفحه → مسیر صفحه‌ی تخصصی (خدماتی که صفحه دارند) */
const SERVICE_PAGE_FOR_CONTENT: Record<string, string> = {
  web: "/services/web-design",
  brand: "/services/brand-identity",
  seo: "/services/seo",
  automation: "/services/automation",
};

export async function generateMetadata(): Promise<Metadata> {
  return buildPageMetadata("services", await getSettings());
}

export default async function ServicesPage() {
  const settings = await getSettings();
  const services = parseServicesContent(settings.servicesContent);
  const partnerLogos = parsePartnerLogos(settings.partnerLogos);
  const faqItems = parseFaqItems(settings.faqItems);
  // نسخه ۴.۰.۰ — فهرست صفحات تخصصی از همان منبع DB (پنل «صفحات خدمات»)
  const servicePages = parseServicePages(settings.servicePages);

  const servicesJsonLd = {
    "@context": "https://schema.org",
    "@type": "OfferCatalog",
    name: "خدمات زنوکس وب",
    url: absoluteUrl("/services"),
    itemListElement: services.map((service, index) => ({
      "@type": "Offer",
      position: index + 1,
      itemOffered: {
        "@type": "Service",
        name: service.title,
        description: service.seoDescription || service.summary,
        url: absoluteUrl("/services"),
        image: service.image ? absoluteUrl(service.image) : undefined,
        provider: { "@id": `${siteBaseUrl()}/#organization` },
        areaServed: "IR",
      },
    })),
  };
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
    { name: "خدمات", path: "/services" },
  ]);

  return (
    <div className="space-y-10">
      <script
        type="application/ld+json"
        suppressHydrationWarning
        dangerouslySetInnerHTML={{
          __html: jsonLdHtml([servicesJsonLd, faqJsonLd, breadcrumbJson].filter(Boolean)),
        }}
      />
      <CopyPageHeader settings={settings} page="services" fallbackDescription={settings.servicesIntro} />

      {/* نسخه ۴.۰.۰ — هر خدمت یک صفحه‌ی مستقل دارد؛ این گرید مسیر ورود است. */}
      <section className="space-y-4">
        <Reveal>
          <SectionHead
            title="خدمات تخصصی زنوکس"
            subtitle="برای هر خدمت یک صفحه‌ی کامل: مخاطب، محدوده، مراحل، تحویل‌دادنی و عوامل قیمت."
          />
        </Reveal>
        <StaggerGroup className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {servicePages.map((servicePage) => (
            <StaggerItem key={servicePage.id}>
              <Link
                href={servicePage.path}
                className="card group block h-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-raised)] p-5 transition hover-lift"
              >
                {servicePage.image ? (
                  // eslint-disable-next-line @next/next/no-img-element -- آپلود مستقیم WebP با کش immutable؛ قانون پروژه
                  <img
                    src={servicePage.image}
                    srcSet={servicePage.imageSrcSet || undefined}
                    sizes="(min-width: 1024px) 380px, 100vw"
                    alt={servicePage.imageAlt || servicePage.title}
                    loading="lazy"
                    decoding="async"
                    className="mb-3 h-32 w-full rounded-md object-cover"
                  />
                ) : null}
                <span className="grid h-10 w-10 place-items-center rounded-full border border-[var(--border-subtle)] text-[var(--brand)] transition-colors group-hover:border-[var(--brand)]">
                  <Icon src={servicePage.icon} size={20} />
                </span>
                <h2 className="display mt-3 text-base text-[var(--text-primary)]">{servicePage.title}</h2>
                <p className="mt-1 text-[12px] leading-6 text-[var(--text-secondary)]">{servicePage.summary}</p>
                <span className="mt-3 inline-flex items-center gap-1 text-[11px] font-bold text-[var(--brand)]">
                  جزئیات کامل
                  <span className="material-symbols text-sm" aria-hidden>arrow_back</span>
                </span>
              </Link>
            </StaggerItem>
          ))}
        </StaggerGroup>
      </section>

      <StaggerGroup className="border-y border-[var(--border-subtle)]">
        {services.map((service) => {
          const paragraphs = service.details
            .split(/\n\s*\n/)
            .map((part) => part.trim())
            .filter(Boolean);
          return (
            <StaggerItem key={service.id} className="border-b border-[var(--border-subtle)] last:border-b-0">
              <details className="service-disclosure group">
                <summary className="grid cursor-pointer items-start gap-3 py-6 transition-colors hover:bg-[var(--glass-soft-bg)]/40 md:grid-cols-[3rem_15rem_minmax(0,1fr)_2rem] md:items-center md:gap-4">
                  <span className="grid h-10 w-10 place-items-center rounded-full border border-[var(--border-subtle)] text-[var(--brand)] transition-colors group-open:border-[var(--brand)]">
                    {service.icon === "LOGO_BRAND" ? (
                      <BrandLogoMark
                        logoUrl={settings.logoUrl}
                        logoDarkUrl={settings.logoDarkUrl}
                        size={24}
                        alt="لوگو و هویت بصری"
                        className="h-6 w-6"
                      />
                    ) : (
                      <Icon src={resolveIcon(settings, `ui_${service.icon}`) || service.icon} size={20} />
                    )}
                  </span>
                  <h2 className="display text-lg leading-7 text-[var(--text-primary)]">{service.title}</h2>
                  <p className="max-w-2xl text-sm leading-7 text-[var(--text-secondary)]">{service.summary}</p>
                  <span className="material-symbols hidden text-[var(--text-tertiary)] transition-transform duration-300 group-open:rotate-180 md:block" aria-hidden>
                    expand_more
                  </span>
                </summary>

                <div className="pb-8 md:pr-[4.25rem]">
                  <div className={service.image ? "grid gap-5 md:grid-cols-[minmax(0,0.95fr)_minmax(0,1.05fr)] md:items-start" : ""}>
                    {service.image ? (
                      <figure className="overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-2)]">
                        {/* eslint-disable-next-line @next/next/no-img-element -- آپلود مستقیم WebP با کش immutable؛ قانون پروژه */}
                        <img
                          src={service.image}
                          srcSet={service.imageSrcSet || undefined}
                          sizes="(min-width: 1024px) 520px, 100vw"
                          width={service.imageWidth || undefined}
                          height={service.imageHeight || undefined}
                          alt={service.imageAlt || service.title}
                          loading="lazy"
                          decoding="async"
                          className="h-full w-full object-cover"
                          style={service.imageWidth && service.imageHeight ? undefined : { aspectRatio: "16 / 10" }}
                        />
                      </figure>
                    ) : null}
                    <div className="space-y-4">
                      <div className="space-y-3">
                        {paragraphs.map((paragraph) => (
                          <p key={paragraph.slice(0, 40)} className="text-sm leading-8 text-[var(--text-secondary)]">
                            {paragraph}
                          </p>
                        ))}
                      </div>
                      {service.highlights.length > 0 && (
                        <ul className="grid gap-2 border-t border-[var(--border-subtle)] pt-4">
                          {service.highlights.map((highlight) => (
                            <li key={highlight} className="flex items-start gap-2 text-xs leading-6 text-[var(--text-primary)]">
                              <span className="material-symbols mt-0.5 text-base text-[var(--brand)]" aria-hidden>
                                check_circle
                              </span>
                              {highlight}
                            </li>
                          ))}
                        </ul>
                      )}
                      <div className="flex flex-wrap items-center gap-4">
                        <Link href={`/consultation?service=${encodeURIComponent(service.id)}`} className="arrow-link inline-flex text-xs">
                          سفارش این خدمت
                          <span className="material-symbols" aria-hidden>arrow_back</span>
                        </Link>
                        {/** نسخه ۴.۰.۰ — مسیر صفحه‌ی کامل همان خدمت، اگر وجود داشته باشد */}
                        {SERVICE_PAGE_FOR_CONTENT[service.id] ? (
                          <Link href={SERVICE_PAGE_FOR_CONTENT[service.id]} className="u-link text-[11px] text-[var(--text-tertiary)]">
                            جزئیات کامل خدمت
                          </Link>
                        ) : null}
                      </div>
                    </div>
                  </div>
                </div>
              </details>
            </StaggerItem>
          );
        })}
      </StaggerGroup>

      <PartnerMarquee logos={partnerLogos} />

      {faqItems.length > 0 && (
        <section className="space-y-5" data-rail="سوالات متداول">
          <Reveal>
            <SectionHead
              title="سوالات متداول خدمات"
              subtitle="پاسخ کوتاه به سوال‌هایی که قبل از سفارش بیشتر پرسیده می‌شود."
            />
          </Reveal>
          <Reveal delay={0.08}>
            <FaqAccordion items={faqItems} />
          </Reveal>
          <Reveal className="text-center">
            <ArrowLink href="/faq">همه‌ی سوالات متداول</ArrowLink>
          </Reveal>
        </section>
      )}


      <Reveal as="section" className="rounded-lg bg-[var(--text-primary)] px-5 py-12 text-center sm:px-10">
        <h2 className="display mx-auto max-w-2xl text-balance text-2xl text-[var(--text-invert)] sm:text-3xl">
          مطمئن نیستی کدام خدمت برای توست؟
        </h2>
        <p className="mx-auto mt-3 max-w-xl text-sm leading-8 text-[var(--text-invert)] opacity-80">
          در یک جلسه مشاوره رایگان، نیازهای کسب‌وکارت را بررسی می‌کنیم و بهترین مسیر را پیشنهاد می‌دهیم.
        </p>
        <Link
          href="/consultation"
          className="btn mt-6 !border-[var(--bg-base)] !bg-[var(--bg-base)] !px-8 !py-3 text-base !text-[var(--text-primary)] hover:!border-[var(--brand)] hover:!bg-[var(--brand)] hover:!text-[var(--text-invert)]"
        >
          درخواست مشاوره رایگان
        </Link>
      </Reveal>

      <Reveal className="text-center">
        <ArrowLink href="/ideas">اول نمونه‌کارها را ببین</ArrowLink>
      </Reveal>
    </div>
  );
}
