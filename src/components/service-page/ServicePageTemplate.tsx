import Link from "next/link";
import Icon from "@/components/Icon";
import { ArrowLink, IndexNum, SectionHead } from "@/components/editorial";
import { Reveal, StaggerGroup, StaggerItem } from "@/components/motion/primitives";
import { jsonLdHtml } from "@/lib/seo";
import { absoluteUrl, breadcrumbJsonLd, siteBaseUrl } from "@/lib/structured-data";
import { servicePriceLabel, type ServicePage } from "@/lib/service-pages";
import ServiceEvents from "./ServiceEvents";

/**
 * قالب مشترک صفحات تخصصی خدمات — نسخه ۴.۰.۰ (فاز ۱)
 *
 * قالب مشترک است، اما محتوا از `site_settings.service_pages` می‌آید و برای هر
 * خدمت جداگانه نوشته شده است؛ هیچ صفحه‌ای «تعویض عنوان» صفحه‌ی دیگر نیست.
 *
 * ساختار (مطابق سند ارتقا):
 *  هیرو → معرفی → مخاطب → مسئله‌ها → محدوده (داخل/خارج) → مراحل → تحویل‌دادنی
 *  و فناوری → نمونه‌کار مرتبط ‖ عوامل قیمت → پرسش‌های متداول → CTA → لینک‌های داخلی
 *
 * نکته‌ی سئو: `Service` و `FAQPage` فقط از محتوای واقعیِ همین صفحه ساخته
 * می‌شوند؛ هیچ امتیاز، نظر یا ادعای ساختگی در داده‌ی ساختاریافته نیست.
 */

type PortfolioLite = {
  id: string;
  slug: string;
  title: string;
  summary: string;
  coverImage: string;
  kind: string;
};

function paragraphs(value: string): string[] {
  return value
    .split(/\n\s*\n/)
    .map((part) => part.trim())
    .filter(Boolean);
}

export default function ServicePageTemplate({
  page,
  related,
  portfolio,
  siteName,
}: {
  page: ServicePage;
  related: ServicePage[];
  portfolio: PortfolioLite[];
  siteName: string;
}) {
  const crumbs = breadcrumbJsonLd([
    { name: "خانه", path: "/" },
    { name: "خدمات", path: "/services" },
    { name: page.title, path: `/${page.path.replace(/^\//, "")}` },
  ]);
  const serviceJsonLd = {
    "@context": "https://schema.org",
    "@type": "Service",
    name: page.title,
    serviceType: page.title,
    description: page.summary,
    url: absoluteUrl(page.path),
    // فقط تصویر واقعیِ همین خدمت؛ بدون ادعای تازه.
    image: page.image ? absoluteUrl(page.image) : undefined,
    provider: { "@id": `${siteBaseUrl()}/#organization` },
    areaServed: "IR",
    hasOfferCatalog: {
      "@type": "OfferCatalog",
      name: `محدوده‌ی ${page.title}`,
      itemListElement: page.included.slice(0, 8).map((item, index) => ({
        "@type": "Offer",
        position: index + 1,
        itemOffered: { "@type": "Service", name: item },
      })),
    },
  };
  const faqJsonLd =
    page.faq.length > 0
      ? {
          "@context": "https://schema.org",
          "@type": "FAQPage",
          mainEntity: page.faq.map((item) => ({
            "@type": "Question",
            name: item.q,
            acceptedAnswer: { "@type": "Answer", text: item.a },
          })),
        }
      : null;

  return (
    <div className="space-y-12">
      <script
        type="application/ld+json"
        suppressHydrationWarning
        dangerouslySetInnerHTML={{ __html: jsonLdHtml([crumbs, serviceJsonLd, faqJsonLd].filter(Boolean)) }}
      />
      <ServiceEvents serviceId={page.id} />

      {/* هیرو — تصویر خدمت (اگر در پنل آپلود شده باشد) در دسکتاپ کنار متن
          و در موبایل زیر آن قرار می‌گیرد. */}
      <header
        className={
          page.image
            ? "grid items-start gap-6 md:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)] md:gap-10"
            : "space-y-4"
        }
      >
        <div className="space-y-4">
        <nav aria-label="مسیر صفحه" className="flex flex-wrap items-center gap-2 text-[11px] text-[var(--text-tertiary)]">
          <Link href="/" className="hover:text-[var(--text-primary)]">خانه</Link>
          <span aria-hidden>/</span>
          <Link href="/services" className="hover:text-[var(--text-primary)]">خدمات</Link>
          <span aria-hidden>/</span>
          <span className="text-[var(--text-secondary)]">{page.title}</span>
        </nav>
        <p className="eyebrow flex items-center gap-2">
          <Icon src={page.icon} size={16} />
          خدمت زنوکس وب
        </p>
        <h1 className="display max-w-3xl text-3xl leading-[1.35] text-[var(--text-primary)] sm:text-4xl lg:text-[2.9rem]">
          {page.title}
        </h1>
        <p className="max-w-2xl text-sm leading-8 text-[var(--text-secondary)] sm:text-[15px]">
          {page.subtitle}
        </p>
        <div className="flex flex-wrap items-center gap-3 pt-1">
          <Link
            href={`/consultation?service=${encodeURIComponent(page.id)}`}
            className="btn btn-primary px-6 py-2.5 text-sm"
            data-service-cta
          >
            {page.ctaLabel}
            <span className="material-symbols text-base" aria-hidden>arrow_back</span>
          </Link>
          <Link href="/pricing" className="btn btn-ghost px-5 py-2.5 text-sm">
            عوامل مؤثر بر قیمت
          </Link>
        </div>
        </div>
        {page.image ? (
          <figure className="overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-2)]">
            {/* آپلود مستقیم WebP با کش immutable — قانون پروژه: بدون next/image */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={page.image}
              srcSet={page.imageSrcSet || undefined}
              sizes="(min-width: 1024px) 460px, 100vw"
              width={page.imageWidth || undefined}
              height={page.imageHeight || undefined}
              alt={page.imageAlt || page.title}
              loading="lazy"
              decoding="async"
              className="h-full w-full object-cover"
              style={page.imageWidth && page.imageHeight ? undefined : { aspectRatio: "4 / 3" }}
            />
          </figure>
        ) : null}
      </header>

      {/* معرفی */}
      <Reveal as="section" className="grid gap-6 border-y border-[var(--border-subtle)] py-8 md:grid-cols-[14rem_minmax(0,1fr)] md:gap-10">
        <div>
          <p className="eyebrow">۰۱ — این خدمت چیست</p>
          <h2 className="display mt-2 text-xl text-[var(--text-primary)]">تعریف دقیق و خروجی ملموس</h2>
        </div>
        <div className="space-y-4">
          {paragraphs(page.intro).map((paragraph, index) => (
            <p key={index} className="text-sm leading-8 text-[var(--text-secondary)]">{paragraph}</p>
          ))}
        </div>
      </Reveal>

      {/* مخاطب و مسئله */}
      <section className="grid gap-6 md:grid-cols-2 md:gap-10">
        <Reveal className="space-y-4">
          <p className="eyebrow">۰۲ — برای چه کسی</p>
          <h2 className="display text-xl text-[var(--text-primary)]">این خدمت مناسب چه کسب‌وکارهایی است</h2>
          <p className="text-sm leading-8 text-[var(--text-secondary)]">{page.audience.text}</p>
          <ul className="space-y-2">
            {page.audience.points.map((point) => (
              <li key={point} className="flex items-start gap-2 text-[13px] leading-7 text-[var(--text-primary)]">
                <span className="material-symbols mt-0.5 text-base text-[var(--brand)]" aria-hidden>arrow_left</span>
                {point}
              </li>
            ))}
          </ul>
        </Reveal>
        <Reveal delay={0.06} className="space-y-4">
          <p className="eyebrow">۰۳ — چه مشکلی را حل می‌کند</p>
          <h2 className="display text-xl text-[var(--text-primary)]">نشانه‌هایی که می‌گویند این کار لازم است</h2>
          <ul className="space-y-2 border-t border-[var(--border-subtle)] pt-3">
            {page.problems.map((problem) => (
              <li key={problem} className="flex items-start gap-2 text-[13px] leading-7 text-[var(--text-secondary)]">
                <span className="material-symbols mt-0.5 text-base text-[var(--text-tertiary)]" aria-hidden>remove</span>
                {problem}
              </li>
            ))}
          </ul>
        </Reveal>
      </section>

      {/* محدوده */}
      <Reveal as="section" className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-raised)] p-6 sm:p-8">
        <SectionHead index="۰۴" title="محدوده‌ی خدمات" subtitle="شفاف‌بودن محدوده، جلوی انتظار اشتباه و هزینه‌ی پنهان را می‌گیرد." />
        <div className="mt-6 grid gap-6 md:grid-cols-2">
          <div>
            <p className="text-xs font-black text-[var(--text-primary)]">داخل محدوده</p>
            <ul className="mt-3 space-y-2">
              {page.included.map((item) => (
                <li key={item} className="flex items-start gap-2 text-[13px] leading-7 text-[var(--text-secondary)]">
                  <span className="material-symbols mt-0.5 text-base text-[var(--brand)]" aria-hidden>check_circle</span>
                  {item}
                </li>
              ))}
            </ul>
          </div>
          <div>
            <p className="text-xs font-black text-[var(--text-primary)]">خارج از محدوده</p>
            <ul className="mt-3 space-y-2">
              {page.excluded.map((item) => (
                <li key={item} className="flex items-start gap-2 text-[13px] leading-7 text-[var(--text-tertiary)]">
                  <span className="material-symbols mt-0.5 text-base" aria-hidden>cancel</span>
                  {item}
                </li>
              ))}
            </ul>
          </div>
        </div>
      </Reveal>

      {/* مراحل */}
      <section className="space-y-5">
        <Reveal>
          <SectionHead index="۰۵" title="مراحل همکاری" subtitle="هر مرحله یک خروجی قابل‌بررسی دارد؛ قبل از رفتن به مرحله‌ی بعد تأیید می‌شود." />
        </Reveal>
        <StaggerGroup className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {page.steps.map((step, index) => (
            <StaggerItem key={step.title} className="card rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-raised)] p-5">
              <IndexNum n={index + 1} />
              <p className="mt-2 text-sm font-bold text-[var(--text-primary)]">{step.title}</p>
              <p className="mt-1 text-[13px] leading-7 text-[var(--text-secondary)]">{step.text}</p>
            </StaggerItem>
          ))}
        </StaggerGroup>
      </section>

      {/* تحویل و فناوری */}
      <section className="grid gap-6 border-y border-[var(--border-subtle)] py-8 md:grid-cols-2 md:gap-10">
        <Reveal className="space-y-3">
          <p className="eyebrow">۰۶ — تحویل‌دادنی‌ها</p>
          <h2 className="display text-xl text-[var(--text-primary)]">در پایان چه چیزی تحویل می‌گیرید</h2>
          <ul className="space-y-2">
            {page.deliverables.map((item) => (
              <li key={item} className="flex items-start gap-2 text-[13px] leading-7 text-[var(--text-secondary)]">
                <span className="material-symbols mt-0.5 text-base text-[var(--brand)]" aria-hidden>inventory_2</span>
                {item}
              </li>
            ))}
          </ul>
        </Reveal>
        <Reveal delay={0.06} className="space-y-3">
          <p className="eyebrow">۰۷ — ابزار و فناوری</p>
          <h2 className="display text-xl text-[var(--text-primary)]">با چه چیزی اجرا می‌شود</h2>
          <p className="text-[13px] leading-7 text-[var(--text-tertiary)]">
            فقط ابزارهایی که در پروژه‌های واقعی استفاده می‌شوند؛ هیچ فناوری تشریفاتی این‌جا نیست.
          </p>
          <div className="flex flex-wrap gap-2 pt-1">
            {page.tech.map((item) => (
              <span key={item} dir="auto" className="rounded-full border border-[var(--border-subtle)] px-3 py-1 text-[11px] font-bold text-[var(--text-secondary)]">
                {item}
              </span>
            ))}
          </div>
        </Reveal>
      </section>

      {/* نمونه‌کار مرتبط */}
      {portfolio.length > 0 && (
        <section className="space-y-5">
          <Reveal>
            <SectionHead index="۰۸" title="نمونه‌کار مرتبط" subtitle="کارهای واقعی منتشرشده در همین دسته." />
          </Reveal>
          <StaggerGroup className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {portfolio.map((item) => (
              <StaggerItem key={item.id}>
                <Link
                  href={`/ideas/${item.slug}`}
                  className="card group block h-full overflow-hidden rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-raised)] transition hover-lift"
                >
                  {item.coverImage ? (
                    // eslint-disable-next-line @next/next/no-img-element -- آپلود مستقیم WebP با کش immutable؛ قانون پروژه
                    <img
                      src={item.coverImage}
                      alt={item.title}
                      loading="lazy"
                      decoding="async"
                      className="h-40 w-full object-cover"
                    />
                  ) : null}
                  <div className="space-y-2 p-4">
                    <p className="text-sm font-bold text-[var(--text-primary)]">{item.title}</p>
                    <p className="line-clamp-2 text-[12px] leading-6 text-[var(--text-secondary)]">{item.summary}</p>
                  </div>
                </Link>
              </StaggerItem>
            ))}
          </StaggerGroup>
        </section>
      )}

      {/* عوامل قیمت */}
      <Reveal as="section" className="grid gap-6 md:grid-cols-[14rem_minmax(0,1fr)] md:gap-10">
        <div>
          <p className="eyebrow">۰۹ — قیمت</p>
          <h2 className="display mt-2 text-xl text-[var(--text-primary)]">چه چیزی هزینه را تعیین می‌کند</h2>
        </div>
        <div className="space-y-3">
          <ul className="grid gap-2 sm:grid-cols-2">
            {page.pricingFactors.map((factor) => (
              <li key={factor} className="flex items-start gap-2 rounded-lg border border-[var(--border-subtle)] px-4 py-3 text-[13px] leading-7 text-[var(--text-secondary)]">
                <span className="material-symbols mt-0.5 text-base text-[var(--brand)]" aria-hidden>tune</span>
                {factor}
              </li>
            ))}
          </ul>
          {servicePriceLabel(page) ? (
            <p className="text-[13px] font-bold leading-7 text-[var(--text-primary)]">
              بازه‌ی اعلام‌شده: {servicePriceLabel(page)}
              {page.priceNote ? (
                <span className="mt-1 block text-[11px] font-normal text-[var(--text-tertiary)]">
                  {page.priceNote}
                </span>
              ) : null}
            </p>
          ) : (
            <p className="text-[12px] leading-6 text-[var(--text-tertiary)]">
              عدد قطعی فقط بعد از دیدن محدوده و نیاز واقعی اعلام می‌شود؛ برآورد اختصاصی بگیرید.
            </p>
          )}
          <ArrowLink href={`/consultation?service=${encodeURIComponent(page.id)}`}>درخواست برآورد اختصاصی</ArrowLink>
        </div>
      </Reveal>

      {/* FAQ */}
      {page.faq.length > 0 && (
        <section className="space-y-4">
          <Reveal>
            <SectionHead index="۱۰" title="پرسش‌های متداول این خدمت" />
          </Reveal>
          <div className="divide-y divide-[var(--border-subtle)] border-y border-[var(--border-subtle)]">
            {page.faq.map((item) => (
              <details key={item.q} className="group py-4">
                <summary className="flex cursor-pointer items-start justify-between gap-3 text-sm font-bold text-[var(--text-primary)]">
                  {item.q}
                  <span className="material-symbols shrink-0 text-[var(--text-tertiary)] transition-transform duration-300 group-open:rotate-180" aria-hidden>
                    expand_more
                  </span>
                </summary>
                <p className="mt-2 max-w-3xl text-[13px] leading-8 text-[var(--text-secondary)]">{item.a}</p>
              </details>
            ))}
          </div>
        </section>
      )}

      {/* CTA */}
      <Reveal as="section" className="rounded-lg bg-[var(--text-primary)] px-6 py-10 text-center sm:px-10">
        <h2 className="display mx-auto max-w-2xl text-balance text-xl text-[var(--bg-base)] sm:text-2xl">{page.ctaLabel}</h2>
        <p className="mx-auto mt-3 max-w-xl text-balance text-sm leading-8 text-[var(--bg-base)] opacity-80">
          در جلسه‌ی اول، نیاز و محدوده را بررسی می‌کنیم و مسیر و برآورد را شفاف می‌گوییم — بدون تعهد و بدون عدد اغراق‌شده.
        </p>
        <Link
          href={`/consultation?service=${encodeURIComponent(page.id)}`}
          className="btn mt-6 !border-[var(--bg-base)] !bg-[var(--bg-base)] !px-8 !py-3 text-base !text-[var(--text-primary)] hover:!border-[var(--brand)] hover:!bg-[var(--brand)] hover:!text-[var(--text-invert)]"
          data-service-cta
        >
          شروع مشاوره
        </Link>
        <p className="mt-4 text-[11px] text-[var(--bg-base)] opacity-50">مشاوره اولیه رایگان است — {siteName}</p>
      </Reveal>

      {/* لینک‌های داخلی */}
      {related.length > 0 && (
        <section className="space-y-4 border-t border-[var(--border-subtle)] pt-6">
          <SectionHead index="۱۱" title="خدمات مرتبط" />
          <div className="grid gap-3 sm:grid-cols-3">
            {related.map((item) => (
              <Link
                key={item.id}
                href={item.path}
                className="group flex items-start justify-between gap-3 rounded-lg border border-[var(--border-subtle)] p-4 transition hover:border-[var(--brand)]"
              >
                <span>
                  <span className="block text-sm font-bold text-[var(--text-primary)]">{item.title}</span>
                  <span className="mt-1 block text-[12px] leading-6 text-[var(--text-tertiary)]">{item.summary}</span>
                </span>
                <span className="material-symbols text-base text-[var(--text-tertiary)] transition-transform group-hover:-translate-x-1" aria-hidden>
                  arrow_back
                </span>
              </Link>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
