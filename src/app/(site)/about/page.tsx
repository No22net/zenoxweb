import type { Metadata } from "next";
import Link from "next/link";
import Icon from "@/components/Icon";
import { ArrowLink, IndexNum, SectionHead } from "@/components/editorial";
import { Reveal, StaggerGroup, StaggerItem } from "@/components/motion/primitives";
import { buildPageMetadata, jsonLdHtml } from "@/lib/seo";
import { parseAboutContent } from "@/lib/page-content";
import { parseServicePages } from "@/lib/service-pages";
import { getSettings } from "@/lib/settings";
import { breadcrumbJsonLd } from "@/lib/structured-data";

/**
 * «درباره زنوکس وب» — این دور
 *
 * قاعده‌ی محتوایی: هیچ نام، عکس، سابقه، مدرک یا تعداد نیرویی جعل نمی‌شود.
 * بنابراین این صفحه به‌جای «معرفی افراد»، حوزه‌های تخصصی، روش کار و مرزهای
 * همکاری را توضیح می‌دهد. فهرست خدمات از همان منبع DB صفحات خدمت خوانده
 * می‌شود تا با بقیه‌ی سایت یکی بماند.
 *
 * این دور — متن بدنه از `site_settings.about_content` می‌آید (تب «درباره و
 * تعرفه» در پنل تنظیمات). پیش‌فرض همان متن قبلی است، پس تا مالک چیزی را عوض
 * نکند ظاهر صفحه تغییری نمی‌کند.
 */

export async function generateMetadata(): Promise<Metadata> {
  return buildPageMetadata("about", await getSettings());
}

export default async function AboutPage() {
  const settings = await getSettings();
  const pages = parseServicePages(settings.servicePages);
  const siteName = settings.siteName || "زنوکس وب";
  const content = parseAboutContent(settings.aboutContent);

  return (
    <div className="space-y-12">
      <script
        type="application/ld+json"
        suppressHydrationWarning
        dangerouslySetInnerHTML={{
          __html: jsonLdHtml(
            breadcrumbJsonLd([
              { name: "خانه", path: "/" },
              { name: "درباره زنوکس وب", path: "/about" },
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
          <Link href="/services" className="btn btn-primary px-6 py-2.5 text-sm">
            دیدن خدمات
          </Link>
          <Link href={content.ctaLink} className="btn btn-ghost px-5 py-2.5 text-sm">
            {content.ctaText}
          </Link>
          {/* لینک زمینه‌ای به تعرفه — کشف صفحات مهم از عمق ۱ */}
          <Link href="/pricing" className="btn btn-ghost px-5 py-2.5 text-sm">
            عوامل قیمت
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
            title={content.methodTitle}
            subtitle={content.methodSubtitle}
          />
        </Reveal>
        <StaggerGroup className="grid gap-4 sm:grid-cols-2">
          {content.method.map((step, index) => (
            <StaggerItem key={step.title} className="card rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-raised)] p-5">
              <IndexNum n={index + 1} />
              <p className="mt-2 text-sm font-bold text-[var(--text-primary)]">{step.title}</p>
              <p className="mt-1 text-[13px] leading-7 text-[var(--text-secondary)]">{step.text}</p>
            </StaggerItem>
          ))}
        </StaggerGroup>
      </section>

      <section className="space-y-5">
        <Reveal>
          <SectionHead index="۰۳" title="حوزه‌های تخصصی" subtitle="هر حوزه صفحه‌ی مستقل با محدوده، مراحل و پرسش‌های خودش دارد." />
        </Reveal>
        <StaggerGroup className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {pages.map((page) => (
            <StaggerItem key={page.id}>
              <Link
                href={page.path}
                className="card group block h-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-raised)] p-5 transition hover-lift"
              >
                <span className="grid h-10 w-10 place-items-center rounded-full border border-[var(--border-subtle)] text-[var(--brand)] transition-colors group-hover:border-[var(--brand)]">
                  <Icon src={page.icon} size={20} />
                </span>
                <p className="mt-3 text-sm font-bold text-[var(--text-primary)]">{page.title}</p>
                <p className="mt-1 text-[12px] leading-6 text-[var(--text-secondary)]">{page.summary}</p>
              </Link>
            </StaggerItem>
          ))}
        </StaggerGroup>
      </section>

      <Reveal as="section" className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-raised)] p-6 sm:p-8">
        <SectionHead index="۰۴" title={content.principlesTitle} />
        <ul className="mt-5 grid gap-3 sm:grid-cols-2">
          {content.principles.map((item) => (
            <li key={item} className="flex items-start gap-2 text-[13px] leading-7 text-[var(--text-secondary)]">
              <span className="material-symbols mt-0.5 text-base text-[var(--brand)]" aria-hidden>verified_user</span>
              {item}
            </li>
          ))}
        </ul>
      </Reveal>

      <Reveal className="flex flex-wrap items-center justify-between gap-4 border-t border-[var(--border-subtle)] pt-6">
        <p className="text-sm text-[var(--text-secondary)]">سوالی دارید یا می‌خواهید مسیر پروژه را بررسی کنیم؟</p>
        <ArrowLink href={content.ctaLink}>{content.ctaText}</ArrowLink>
      </Reveal>

      <p className="text-[11px] text-[var(--text-tertiary)]">
        نمونه‌کارهای اجراشده را در{" "}
        <Link href="/ideas" className="font-bold text-[var(--brand)] hover:underline">
          بخش نمونه‌کارها
        </Link>{" "}
        ببینید؛ محدوده و قیمت هر خدمت هم در{" "}
        <Link href="/pricing" className="font-bold text-[var(--brand)] hover:underline">
          صفحه‌ی عوامل قیمت
        </Link>{" "}
        توضیح داده شده است. {siteName}
      </p>
    </div>
  );
}
