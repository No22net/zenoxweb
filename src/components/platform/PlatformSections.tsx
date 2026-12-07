import Link from "next/link";
import { AnimatedCounter } from "@/components/motion/animated-counter";
import { Reveal, StaggerGroup, StaggerItem } from "@/components/motion/primitives";
import { SectionHead } from "@/components/editorial";
import PortfolioCard from "@/components/PortfolioCard";
import { toFa } from "@/lib/format";
import { applyHomeStatTokens, type HomeStatToken } from "@/lib/home-stats";
import { safeCopyHref } from "@/lib/site-copy";
import type { PlatformContent } from "@/lib/platform-content";

/**
 * سکشن‌های صفحه‌ی زنوکس اکوسیستم — نسخه ۳.۳.
 *
 * همه کامپوننت‌های این فایل سروری‌اند (صفر JS اضافه). انیمیشن‌ها با همان
 * زیرساخت موجود سایت انجام می‌شوند:
 *  - Reveal/StaggerGroup → ورود کنترل‌شده با IntersectionObserver مشترک،
 *    فقط `opacity`/`translateY` کوتاه و خاموش در prefers-reduced-motion.
 *  - خط پیشروی «مسیر اکوسیستم» → انیمیشن اسکرول CSS
 *    (`animation-timeline: view()`) که در globals.css تعریف شده و اگر مرورگر
 *    پشتیبانی نکند، خط به‌صورت کامل و ایستا دیده می‌شود (بدون شکست ظاهری).
 */

// ۰۱ کنترل، ۰۲ بکلینک و ۰۳ ورود یکپارچه سکشن‌های اختصاصی خودشان را دارند؛
// بقیه‌ی سکشن‌ها از ۰۴ ادامه می‌دهند تا شماره‌گذاری صفحه بی‌وقفه بماند.
const SECTION_INDEX = {
  features: "۰۴",
  flow: "۰۵",
  audiences: "۰۶",
  tools: "۰۷",
  faq: "۰۸",
} as const;

/** شماره‌ی دو رقمی فارسی برای شماره‌گذاری ادیتوریال */
function indexNum(n: number): string {
  return toFa(String(n + 1).padStart(2, "0"));
}

/* ------------------------------- نوار اعتماد ------------------------------- */

/**
 * آیا این متریک «صفر» است؟ (فقط رقم صفر با جدای‌کننده یا علامت +)
 *
 * چرا این تابع لازم است: مقادیر نوار اعتماد از توکن‌های واقعی می‌آیند و ممکن
 * است در شروع کار صفر باشند. نمایش «۰ سفارش تکمیل‌شده» هم اعتماد را کم می‌کند
 * و هم دستاوردی نیست؛ در عوض آن سلول حذف می‌شود — نه عدد بزرگ‌تر می‌شود و نه
 * چیزی پنهان می‌شود که باید دیده شود.
 */
function isZeroMetric(text: string): boolean {
  return /^[\s۰0٠]*[۰0٠][\s۰0٠]*\+?$/.test(text);
}

export function PlatformMetrics({
  metrics,
  values,
}: {
  metrics: PlatformContent["metrics"];
  values: Record<HomeStatToken, number>;
}) {
  if (metrics.length === 0) return null;

  const resolved = metrics.map((metric) => ({
    ...metric,
    text: applyHomeStatTokens(metric.value, values),
  }));
  const filtered = resolved.filter((metric) => !isZeroMetric(metric.text));
  // اگر بیشترِ متریک‌ها صفر شوند، همان فهرست کامل نمایش داده می‌شود تا نوار
  // اعتماد به یک سلول تنها تبدیل نشود (چیدمان نباید به داده وابسته باشد).
  const visible = filtered.length >= 2 ? filtered : resolved;
  // تعداد ستون‌ها با تعداد سلول‌ها هم‌خوان می‌شود؛ وگرنه با حذف یک متریک صفر،
  // یک سلول خالی هم‌رنگ خط‌رنگ وسط نوار می‌ماند.
  const lgCols =
    visible.length >= 4 ? "lg:grid-cols-4" : visible.length === 3 ? "lg:grid-cols-3" : "lg:grid-cols-2";

  return (
    <Reveal as="section" className="rounded-xl border border-[var(--border-subtle)] bg-[var(--border-subtle)]">
      {/* gap-px روی پس‌زمینه‌ی خط‌رنگ: سلول‌ها با فاصله‌ی یک‌پیکسلی، خطوط
          مویی داخلی می‌سازند بدون `divide-*` که در RTL و شکستن ردیف خطا می‌دهد. */}
      <dl className={`grid gap-px overflow-hidden rounded-xl bg-transparent sm:grid-cols-2 ${lgCols}`}>
        {visible.map((metric, i) => (
          <div
            key={`${metric.label}-${i}`}
            className="flex items-center gap-3 bg-[var(--bg-raised)] px-5 py-5"
          >
            <span className="material-symbols text-xl text-[var(--brand)]" aria-hidden>
              {metric.icon || "check"}
            </span>
            <div className="min-w-0">
              <dd className="stat-number text-2xl leading-none text-[var(--text-primary)]">
                <AnimatedCounter text={metric.text} />
              </dd>
              <dt className="mt-1.5 text-xs leading-5 text-[var(--text-secondary)]">{metric.label}</dt>
            </div>
          </div>
        ))}
      </dl>
    </Reveal>
  );
}

/* -------------------------------- ویژگی‌ها -------------------------------- */

export function PlatformFeatures({ content }: { content: PlatformContent }) {
  return (
    <section data-rail="اکوسیستم" className="space-y-6">
      <Reveal>
        <SectionHead
          index={SECTION_INDEX.features}
          title={content.featuresTitle}
          subtitle={content.featuresSubtitle}
        />
      </Reveal>
      <StaggerGroup className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {content.features.map((feature, i) => (
          <StaggerItem key={`${feature.title}-${i}`} className="h-full">
            <article className="tool-card card relative h-full overflow-hidden rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-raised)] p-5">
              <div className="flex items-start justify-between gap-2">
                <span className="material-symbols text-2xl text-[var(--brand)]" aria-hidden>
                  {feature.icon || "hub"}
                </span>
                <span className="stat-number text-[11px] text-[var(--text-tertiary)]">
                  {indexNum(i)}
                </span>
              </div>
              <h3 className="mt-3 text-sm font-bold text-[var(--text-primary)]">{feature.title}</h3>
              <p className="mt-2 text-[13px] leading-7 text-[var(--text-secondary)]">{feature.text}</p>
            </article>
          </StaggerItem>
        ))}
      </StaggerGroup>
    </section>
  );
}

/* ---------------------------- مسیر (چهار مرحله) ---------------------------- */

export function PlatformFlow({ content }: { content: PlatformContent }) {
  return (
    <section data-rail="مسیر کار" className="space-y-6">
      <Reveal>
        <SectionHead
          index={SECTION_INDEX.flow}
          title={content.flowTitle}
          subtitle={content.flowSubtitle}
        />
      </Reveal>
      <div className="relative max-w-2xl">
        {/* خط ایستا (همیشه دیده می‌شود) + خط پیشروی اسکرولی روی آن */}
        <div
          aria-hidden
          className="absolute bottom-2 right-[1.15rem] top-2 w-px bg-[var(--border-subtle)]"
        />
        <div aria-hidden className="eco-flow-line absolute bottom-2 right-[1.15rem] top-2 w-px" />
        <StaggerGroup className="space-y-7">
          {content.flow.map((step, i) => (
            <StaggerItem key={`${step.title}-${i}`} className="flex gap-4">
              <span
                className="stat-number relative z-10 mt-0.5 grid h-9 w-9 shrink-0 place-items-center rounded-full border border-[var(--brand)] bg-[var(--bg-base)] text-[11px] font-bold text-[var(--brand)]"
                aria-hidden
              >
                {toFa(i + 1)}
              </span>
              <div className="min-w-0 pt-1">
                <h3 className="text-sm font-bold leading-7 text-[var(--text-primary)]">{step.title}</h3>
                <p className="mt-1 text-[13px] leading-7 text-[var(--text-secondary)]">{step.text}</p>
              </div>
            </StaggerItem>
          ))}
        </StaggerGroup>
      </div>
    </section>
  );
}

/* ------------------------------ دو مخاطب ------------------------------ */

export function PlatformAudiences({ content }: { content: PlatformContent }) {
  return (
    <section data-rail="برای چه کسی" className="space-y-6">
      <Reveal>
        <SectionHead
          index={SECTION_INDEX.audiences}
          title={content.audiencesTitle}
          subtitle={content.audiencesSubtitle}
        />
      </Reveal>
      <StaggerGroup className="grid gap-4 md:grid-cols-2">
        {content.audiences.map((audience, i) => {
          // پنل اول با همان زبان بصری «نوار تیره» سایت (زمینه‌ی text-primary و
          // نوشته‌ی invert) برجسته می‌شود؛ پنل دوم سطح تخت معمولی می‌ماند.
          const featured = i === 0;
          const ctaHref = safeCopyHref(audience.ctaHref) ?? "/consultation";
          // CTA می‌تواند بیرونی باشد (طبق تنظیمات، «بازدید از سایت» به zenoxctl.ir)
          const ctaExternal = /^https?:\/\//i.test(ctaHref);
          const ctaClass = featured
            ? "btn !border-[var(--bg-base)] !bg-[var(--bg-base)] px-5 py-2 text-xs !text-[var(--text-primary)] hover:!border-[var(--brand)] hover:!bg-[var(--brand)] hover:!text-[var(--text-invert)]"
            : "btn btn-ghost px-5 py-2 text-xs";
          return (
            <StaggerItem key={`${audience.title}-${i}`} className="h-full">
              <article
                className={`card flex h-full flex-col gap-4 rounded-xl border p-6 ${
                  featured
                    ? "border-transparent bg-[var(--text-primary)]"
                    : "border-[var(--border-subtle)] bg-[var(--bg-raised)]"
                }`}
              >
                <div className="flex items-center justify-between gap-3">
                  <span
                    className={`material-symbols text-2xl ${
                      featured ? "text-[var(--text-invert)]" : "text-[var(--brand)]"
                    }`}
                    aria-hidden
                  >
                    {audience.icon || "groups"}
                  </span>
                  {audience.kicker.trim() && (
                    <span
                      className={`rounded-full border px-2.5 py-1 text-[11px] font-bold ${
                        featured
                          ? "border-[var(--text-invert)]/25 text-[var(--text-invert)] opacity-80"
                          : "border-[var(--border-subtle)] text-[var(--text-tertiary)]"
                      }`}
                    >
                      {audience.kicker}
                    </span>
                  )}
                </div>

                <div className="space-y-2">
                  <h3
                    className={`display text-xl leading-8 ${
                      featured ? "text-[var(--text-invert)]" : "text-[var(--text-primary)]"
                    }`}
                  >
                    {audience.title}
                  </h3>
                  <p
                    className={`text-[13px] leading-7 ${
                      featured ? "text-[var(--text-invert)] opacity-80" : "text-[var(--text-secondary)]"
                    }`}
                  >
                    {audience.text}
                  </p>
                </div>

                {audience.points.length > 0 && (
                  <ul className="space-y-2">
                    {audience.points.map((point, pi) => (
                      <li key={`${point}-${pi}`} className="flex items-start gap-2">
                        <span
                          className={`material-symbols mt-0.5 text-sm ${
                            featured ? "text-[var(--text-invert)] opacity-70" : "text-[var(--brand)]"
                          }`}
                          aria-hidden
                        >
                          check
                        </span>
                        <span
                          className={`text-[13px] leading-6 ${
                            featured
                              ? "text-[var(--text-invert)] opacity-85"
                              : "text-[var(--text-secondary)]"
                          }`}
                        >
                          {point}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}

                <div className="mt-auto pt-2">
                  {ctaExternal ? (
                    <a href={ctaHref} target="_blank" rel="noreferrer" className={ctaClass}>
                      {audience.ctaLabel}
                      <span className="material-symbols text-sm" aria-hidden>
                        open_in_new
                      </span>
                    </a>
                  ) : (
                    <Link href={ctaHref} className={ctaClass}>
                      {audience.ctaLabel}
                      <span className="material-symbols text-sm" aria-hidden>
                        arrow_back
                      </span>
                    </Link>
                  )}
                </div>
              </article>
            </StaggerItem>
          );
        })}
      </StaggerGroup>
    </section>
  );
}

/* ------------------------------- ویترین ابزارها ------------------------------- */

export function PlatformShowcase({
  content,
  items,
}: {
  content: PlatformContent;
  items: {
    id: string;
    slug: string;
    title: string;
    kind: string;
    summary: string;
    coverImage: string;
    tags: string[];
    isFeatured: boolean;
  }[];
}) {
  return (
    <section id="tools" data-rail="ابزارها" className="scroll-mt-24 space-y-6">
      <Reveal>
        <SectionHead
          index={SECTION_INDEX.tools}
          title={content.toolsTitle}
          subtitle={content.toolsSubtitle}
        />
      </Reveal>
      {items.length > 0 ? (
        <StaggerGroup className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {items.map((item, i) => (
            <StaggerItem key={item.id} className="relative">
              <span className="stat-number absolute -top-5 right-0 text-xs text-[var(--text-tertiary)]">
                {indexNum(i)}
              </span>
              <PortfolioCard item={item} />
            </StaggerItem>
          ))}
        </StaggerGroup>
      ) : (
        <Reveal className="card rounded-lg border border-dashed border-[var(--border-strong)] p-10 text-center text-sm leading-8 text-[var(--text-secondary)]">
          به‌زودی اولین پروژه‌های اکوسیستم زنوکس همین‌جا معرفی می‌شوند — در حال آماده‌سازی
          مستندات هستیم.
        </Reveal>
      )}
    </section>
  );
}

/* ----------------------------- پرسش‌های متداول ----------------------------- */

export function PlatformFaq({ content }: { content: PlatformContent }) {
  if (content.faq.length === 0) return null;
  return (
    <section data-rail="پرسش‌ها" className="space-y-6">
      <Reveal>
        <SectionHead
          index={SECTION_INDEX.faq}
          title={content.faqTitle}
          subtitle={content.faqSubtitle}
        />
      </Reveal>
      <Reveal className="divide-y divide-[var(--border-subtle)] rounded-lg border border-[var(--border-subtle)]">
        {content.faq.map((item, i) => (
          // <details> بومی: بدون جاوااسکریپت، قابل‌دسترس با کیبورد و سازگار با
          // جست‌وجوی درون‌صفحه‌ای مرورگر.
          <details key={`${item.q}-${i}`} className="group px-4 py-3">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-3 text-sm font-bold text-[var(--text-primary)] [&::-webkit-details-marker]:hidden">
              {item.q}
              <span
                className="material-symbols shrink-0 text-base text-[var(--text-tertiary)] transition-transform group-open:rotate-180"
                aria-hidden
              >
                expand_more
              </span>
            </summary>
            <p className="pt-3 text-[13px] leading-8 text-[var(--text-secondary)]">{item.a}</p>
          </details>
        ))}
      </Reveal>
    </section>
  );
}

/* --------------------------------- CTA پایانی --------------------------------- */

export function PlatformCta({ content }: { content: PlatformContent }) {
  const href = safeCopyHref(content.ctaHref) ?? "/consultation";
  return (
    <Reveal as="section" className="rounded-xl bg-[var(--text-primary)] px-6 py-14 text-center sm:px-10">
      <h2 className="display mx-auto max-w-3xl text-balance text-2xl text-[var(--text-invert)] sm:text-3xl md:text-4xl">{content.ctaTitle}</h2>
      <p className="mx-auto mt-4 max-w-xl text-sm leading-8 text-[var(--text-invert)] opacity-80">
        {content.ctaText}
      </p>
      <Link
        href={href}
        className="btn mt-7 !border-[var(--bg-base)] !bg-[var(--bg-base)] !px-8 !py-3 text-base !text-[var(--text-primary)] hover:!border-[var(--brand)] hover:!bg-[var(--brand)] hover:!text-[var(--text-invert)]"
      >
        {content.ctaLabel}
      </Link>
    </Reveal>
  );
}
