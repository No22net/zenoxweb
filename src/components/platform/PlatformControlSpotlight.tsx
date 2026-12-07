import Link from "next/link";
import { Reveal } from "@/components/motion/primitives";
import { SectionHead } from "@/components/editorial";
import { safeCopyHref } from "@/lib/site-copy";
import { CONTROL_HOST, CONTROL_URL } from "@/lib/ecosystem-urls";
import type { PlatformContent } from "@/lib/platform-content";

/**
 * «زنوکس کنترل» — قلب اکوسیستم (zenoxctl.ir) — نسخه ۳.۳.
 *
 * چرا یک سکشن اختصاصی؟ خواسته‌ی مالک این بود که صفحه روی «زنوکس کنترل»
 * مانور بدهد؛ پس محصول مرکزی اکوسیستم نه در یک کارت کوچک، بلکه در یک
 * معرفی کامل با نمای پنل و دو اقدام مستقل می‌آید.
 *
 * نکته‌ی صداقت محتوایی: نمای پنل عمداً **انتزاعی** است — بدون عدد، بدون
 * نام مشتری و بدون ادعای آماری. فقط ساختار پنل (نوار وضعیت، نمودار، لاگ)
 * نشان داده می‌شود تا هیچ داده‌ی نمایشی/غیرواقعی روی سایت نرود. همه‌ی این
 * نما `aria-hidden` است و برای صفحه‌خوان نادیده گرفته می‌شود.
 *
 * چیدمان: در دسکتاپ نمای پنل سمت راست و متن سمت چپ می‌آید تا آهنگ صفحه با
 * هیرو (که متنش راست است) تکراری نباشد؛ در موبایل متن اول و پنل زیرش.
 */
export default function PlatformControlSpotlight({
  content,
  index,
}: {
  content: PlatformContent;
  index: string;
}) {
  const primaryHref = safeCopyHref(content.controlCtaHref) ?? CONTROL_URL;
  const secondaryHref = safeCopyHref(content.controlSecondaryHref) ?? "/consultation";
  const isExternal = /^https?:\/\//i.test(primaryHref);

  return (
    <section id="control" data-rail="زنوکس کنترل" className="scroll-mt-24 space-y-6">
      <Reveal>
        <SectionHead index={index} title={content.controlTitle} subtitle={content.controlSubtitle} />
      </Reveal>

      <div className="grid items-center gap-6 lg:grid-cols-2 lg:gap-10">
        {/* متن و اقدام‌ها — در موبایل اول می‌آید */}
        <Reveal className="order-1 min-w-0 space-y-4 lg:order-2">
          {content.controlBadge.trim() && (
            <p className="inline-flex items-center gap-2 rounded-full border border-[var(--brand)] bg-[var(--brand-soft)] px-3 py-1 text-xs font-bold text-[var(--brand-ink)]">
              <span className="pulse-dot" aria-hidden />
              <span>{content.controlBadge}</span>
            </p>
          )}

          <p className="text-[15px] leading-9 text-[var(--text-secondary)] md:text-base md:leading-10">
            {content.controlText}
          </p>

          <ul className="grid gap-2.5 sm:grid-cols-2">
            {content.controlPoints.map((point, i) => (
              <li key={`${point}-${i}`} className="flex items-start gap-2">
                <span className="material-symbols mt-0.5 text-base text-[var(--brand)]" aria-hidden>
                  check
                </span>
                <span className="text-[13px] leading-7 text-[var(--text-secondary)]">{point}</span>
              </li>
            ))}
          </ul>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            {isExternal ? (
              <a
                href={primaryHref}
                target="_blank"
                rel="noreferrer"
                className="btn btn-primary px-6 py-2.5 text-sm"
              >
                {content.controlCtaLabel}
                <span className="material-symbols text-base" aria-hidden>
                  open_in_new
                </span>
              </a>
            ) : (
              <Link href={primaryHref} className="btn btn-primary px-6 py-2.5 text-sm">
                {content.controlCtaLabel}
              </Link>
            )}
            {secondaryHref.startsWith("#") ? (
              <a href={secondaryHref} className="btn btn-ghost px-5 py-2.5 text-sm">
                {content.controlSecondaryLabel}
              </a>
            ) : (
              <Link href={secondaryHref} className="btn btn-ghost px-5 py-2.5 text-sm">
                {content.controlSecondaryLabel}
              </Link>
            )}
            {/* نام دامنه فقط در دسکتاپ: در موبایل همین عبارت دو بار نزدیک به هم
                تکرار می‌شود (بج بالا + این چیپ) و دکمه‌ها هم زیرش می‌افتند. */}
            <span dir="ltr" className="hidden font-mono text-[11px] text-[var(--text-tertiary)] lg:inline">
              {CONTROL_HOST}
            </span>
          </div>
        </Reveal>

        {/* نمای انتزاعی پنل — CSS-only، بدون تصویر و بدون داده‌ی نمایشی */}
        <Reveal delay={0.08} className="order-2 min-w-0 lg:order-1">
          <ControlPanelMock />
        </Reveal>
      </div>
    </section>
  );
}

/**
 * نمای انتزاعی «زنوکس کنترل».
 * همه‌چیز با توکن‌های رنگ سایت ساخته شده تا در تم روشن و تاریک درست بماند؛
 * خطوط نمودار هم ثابت و تزئینی‌اند (نه داده‌ی واقعی).
 */
function ControlPanelMock() {
  return (
    <div
      aria-hidden
      className="relative overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-raised)]"
    >
      {/* نوار بالای پنل */}
      <div className="flex items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-[var(--surface-2)] px-3 py-2">
        <div className="flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full bg-[var(--text-tertiary)] opacity-40" />
          <span className="h-2 w-2 rounded-full bg-[var(--text-tertiary)] opacity-40" />
          <span className="h-2 w-2 rounded-full bg-[var(--brand)]" />
        </div>
        <span dir="ltr" className="font-mono text-[10px] tracking-wide text-[var(--text-tertiary)] sm:text-[11px]">
          {CONTROL_HOST}
        </span>
        <span className="inline-flex items-center gap-1 rounded-full border border-[var(--border-subtle)] px-2 py-0.5 text-[10px] font-bold text-[var(--text-tertiary)]">
          <span className="pulse-dot" />
          live
        </span>
      </div>

      <div className="flex">
        {/* ستون کنار (آیکون‌ها) */}
        <div className="flex w-11 shrink-0 flex-col items-center gap-3 border-l border-[var(--border-subtle)] bg-[var(--surface-2)] py-4">
          {["dashboard", "monitor_heart", "rocket_launch", "receipt_long", "settings"].map((icon, i) => (
            <span
              key={icon}
              className={`grid h-7 w-7 place-items-center rounded-md ${
                i === 1
                  ? "bg-[var(--brand-soft)] text-[var(--brand)]"
                  : "text-[var(--text-tertiary)] opacity-60"
              }`}
            >
              <span className="material-symbols text-[15px]">{icon}</span>
            </span>
          ))}
        </div>

        <div className="min-w-0 flex-1 space-y-3 p-3">
          {/* سه کارت وضعیت */}
          <div className="grid grid-cols-3 gap-2">
            {[
              { icon: "dns", label: "سرور" },
              { icon: "database", label: "دیتابیس" },
              { icon: "rocket_launch", label: "دیپلوی" },
            ].map((item) => (
              <div
                key={item.label}
                className="rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-2)] px-2 py-2"
              >
                <div className="flex items-center justify-between">
                  <span className="material-symbols text-[13px] text-[var(--text-tertiary)]">
                    {item.icon}
                  </span>
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                </div>
                <p className="mt-1.5 text-[11px] font-bold leading-5 text-[var(--text-tertiary)]">{item.label}</p>
                <div className="mt-1 h-1 w-full overflow-hidden rounded-full bg-[var(--border-subtle)]">
                  <div className="h-full w-2/3 rounded-full bg-[var(--brand)] opacity-70" />
                </div>
              </div>
            ))}
          </div>

          {/* نمودار انتزاعی */}
          <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-2)] p-2">
            <div className="flex items-center justify-between">
              <span className="h-1.5 w-14 rounded-full bg-[var(--border-strong)] opacity-50" />
              <span className="h-1.5 w-6 rounded-full bg-[var(--brand)] opacity-60" />
            </div>
            <svg viewBox="0 0 240 54" className="mt-2 h-14 w-full" fill="none" preserveAspectRatio="none">
              <path
                d="M0 42 L24 36 L48 38 L72 28 L96 31 L120 20 L144 24 L168 14 L192 18 L216 9 L240 12"
                stroke="var(--brand)"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <path
                d="M0 42 L24 36 L48 38 L72 28 L96 31 L120 20 L144 24 L168 14 L192 18 L216 9 L240 12 L240 54 L0 54 Z"
                fill="var(--brand)"
                opacity="0.08"
              />
            </svg>
          </div>

          {/* ردیف‌های لاگ (بدون متن — فقط ساختار) */}
          <div className="space-y-1.5">
            {[
              "w-2/3",
              "w-1/2",
              "w-3/5",
            ].map((width, i) => (
              <div
                key={i}
                className="flex items-center gap-2 rounded-md border border-[var(--border-subtle)] px-2 py-1.5"
              >
                <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-500/80" />
                <span className={`h-1.5 ${width} rounded-full bg-[var(--border-strong)] opacity-40`} />
                <span className="ms-auto h-1.5 w-6 shrink-0 rounded-full bg-[var(--text-tertiary)] opacity-20" />
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
