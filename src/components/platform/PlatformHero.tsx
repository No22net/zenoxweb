import Link from "next/link";
import type { ReactNode } from "react";
import PlatformBanner from "@/components/platform/PlatformBanner";
import { safeCopyHref } from "@/lib/site-copy";
import type { PlatformContent } from "@/lib/platform-content";

/**
 * هیروی صفحه‌ی زنوکس اکوسیستم — نسخه ۳.۳.
 *
 * چیدمان دوستونیِ لندینگ‌های استارتاپی: یک ستون روایت (بج، تیتر درشت، توضیح،
 * دو اقدام) و یک ستون بنر. در موبایل بنر زیر متن می‌آید.
 *
 * چرا `Reveal` روی هیرو نیست؟ تیتر هیرو همان LCP صفحه است؛ پنهان‌کردنش تا
 * اجرای JS، دقیقاً همان چیزی است که نسخه‌های قبل برای فوتر و نوار بالا حل
 * کردند. محتوای اولیه‌ی صفحه هرگز پشت انیمیشن نمی‌ماند.
 */
export default function PlatformHero({
  copy,
  content,
  siteName,
  banner,
}: {
  copy: { eyebrow: string; title: string; description: string; linkLabel: string; linkHref: string };
  content: PlatformContent;
  siteName: string;
  banner: {
    desktop: string;
    mobile: string;
    alt: string;
    href: string;
  };
}) {
  const helperHref = safeCopyHref(copy.linkHref);
  const primaryHref = safeCopyHref(content.heroPrimaryHref) ?? "/consultation";
  const secondaryHref = safeCopyHref(content.heroSecondaryHref) ?? "#tools";

  const description: ReactNode = (
    <>
      {copy.description}
      {copy.linkLabel && helperHref && (
        <>
          {" "}
          <Link href={helperHref} className="u-link font-bold text-[var(--brand)]">
            {copy.linkLabel}
          </Link>
        </>
      )}
    </>
  );

  return (
    <section className="grid items-center gap-8 pt-1 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)] lg:gap-12">
      <div className="min-w-0 space-y-5">
        <p className="eyebrow">{copy.eyebrow}</p>

        {content.heroBadge.trim() && (
          <p className="inline-flex items-center gap-2 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-raised)] px-3 py-1 text-[11px] font-bold leading-6 text-[var(--text-secondary)] sm:text-xs">
            <span className="pulse-dot" aria-hidden />
            {content.heroBadge}
          </p>
        )}

        {/* اندازه‌های تایپوگرافی: موبایل ۳۳px، تبلت ۳۶px، دسکتاپ ۴۸px — با
            text-balance تا در فارسی خط‌های کوتاهِ تنها («تا») پیش نیاید. */}
        <h1 className="display text-balance text-[2.1rem] leading-[1.4] text-[var(--text-primary)] sm:text-4xl sm:leading-[1.35] md:text-5xl md:leading-[1.3]">
          {copy.title}
        </h1>

        <p className="max-w-xl text-[15px] leading-8 text-[var(--text-secondary)] md:text-[17px] md:leading-9">
          {description}
        </p>

        <div className="flex flex-wrap items-center gap-3">
          <Link href={primaryHref} className="btn btn-primary px-6 py-2.5 text-sm">
            {content.heroPrimaryLabel}
            <span className="material-symbols text-base" aria-hidden>
              arrow_back
            </span>
          </Link>
          {/* دکمه‌ی دوم می‌تواند لینک خارجی (زنوکس کنترل) باشد — در آن حالت
              با rel=noreferrer و تب تازه رندر می‌شود. */}
          {/^https?:\/\//i.test(secondaryHref) ? (
            <a
              href={secondaryHref}
              target="_blank"
              rel="noreferrer"
              className="btn btn-ghost px-5 py-2.5 text-sm"
            >
              {content.heroSecondaryLabel}
              <span className="material-symbols text-base" aria-hidden>
                open_in_new
              </span>
            </a>
          ) : (
            <Link href={secondaryHref} className="btn btn-ghost px-5 py-2.5 text-sm">
              {content.heroSecondaryLabel}
            </Link>
          )}
        </div>
      </div>

      <div className="min-w-0">
        <PlatformBanner
          desktop={banner.desktop}
          mobile={banner.mobile}
          alt={banner.alt}
          href={banner.href}
          badge={content.bannerBadge}
          caption={content.bannerCaption}
          siteName={siteName}
        />
      </div>
    </section>
  );
}
