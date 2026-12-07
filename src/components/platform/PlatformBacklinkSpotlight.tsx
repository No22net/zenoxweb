import Link from "next/link";
import { Reveal } from "@/components/motion/primitives";
import { SectionHead } from "@/components/editorial";
import { safeCopyHref } from "@/lib/site-copy";
import { BACKLINK_HOST, BACKLINK_URL } from "@/lib/ecosystem-urls";
import type { PlatformContent } from "@/lib/platform-content";

/**
 * «زنوکس بکلینک» — سکشن اختصاصی اکوسیستم (zbacklink.ir).
 *
 * جانشین سکشن قبلی CRM: پلتفرم عضویت و انتشار محتوا؛ کاربر پروفایل عمومی
 * می‌سازد، مقاله در وبلاگ تیم زنوکس منتشر می‌کند و لینک سایتش پس از تأیید
 * مالکیت (متاتگ یا DNS) dofollow می‌شود. نمای کنار متن عمداً بدون عدد، دامنه‌ی
 * واقعی و نام مشتری است تا هیچ داده‌ی نمایشی روی سایت عمومی نرود؛ کل نما
 * `aria-hidden` است و خواننده‌ی صفحه فقط متن واقعی را می‌شنود.
 */

/**
 * آدرس پیش‌فرض محتوا روی دامنه‌ی محصول است؛ ولی اگر مالک `ZENOX_BACKLINK_URL`
 * را به میزبان دیگری (نسخه‌ی محلی یا دامنه‌ی تازه) اشاره بدهد، همان لینک‌ها به
 * میزبان جدید منتقل می‌شوند تا CTA هرگز به دامنه‌ای که بالا نیامده نرود.
 * لینک‌های دستی و دامنه‌های ثالث دست‌نخورده می‌مانند.
 */
/**
 * دامنه‌های محصول بکلینک — دامنه‌ی رسمی و دامنه‌ی قدیمی.
 *
 * `zenoxbacklink.ir` هیچ رکورد DNS ندارد و کل CTAهای صفحه‌ی زنده را شکسته بود؛
 * اما مقدارهای ذخیره‌شده در پنل ممکن است هنوز همان دامنه‌ی قدیمی باشند. این
 * فهرست باعث می‌شود لینک‌های قدیمیِ ذخیره‌شده هم هنگام رندر به دامنه‌ی زنده
 * (`ZENOX_BACKLINK_URL` یا پیش‌فرض `zbacklink.ir`) منتقل شوند.
 */
const BACKLINK_PRODUCT_HOSTS = ["zbacklink.ir", "zenoxbacklink.ir"] as const;

function withBacklinkOrigin(raw: string): string {
  const safe = safeCopyHref(raw) ?? BACKLINK_URL;
  if (!/^https?:\/\//i.test(safe)) return safe;
  try {
    const target = new URL(safe);
    const base = new URL(BACKLINK_URL);
    const isProductDomain = BACKLINK_PRODUCT_HOSTS.some(
      (host) => target.hostname === host || target.hostname.endsWith(`.${host}`),
    );
    if (isProductDomain && target.origin !== base.origin) {
      return new URL(`${target.pathname}${target.search}${target.hash}`, base.origin).toString();
    }
  } catch {
    /* آدرس نامعتبر: همان مقدار امن برمی‌گردد */
  }
  return safe;
}

export default function PlatformBacklinkSpotlight({
  content,
  index,
}: {
  content: PlatformContent;
  index: string;
}) {
  const primaryHref = withBacklinkOrigin(content.backlinkCtaHref);
  const secondaryHref = withBacklinkOrigin(content.backlinkSecondaryHref);
  const isExternal = /^https?:\/\//i.test(primaryHref);

  return (
    <section id="backlink" data-rail="زنوکس بکلینک" className="scroll-mt-24 space-y-6">
      <Reveal>
        <SectionHead index={index} title={content.backlinkTitle} subtitle={content.backlinkSubtitle} />
      </Reveal>

      <div className="grid items-center gap-6 lg:grid-cols-2 lg:gap-10">
        <Reveal className="order-2 min-w-0 lg:order-1">
          <ProfileArticleMock />
        </Reveal>

        <Reveal delay={0.08} className="order-1 min-w-0 space-y-4 lg:order-2">
          {content.backlinkBadge.trim() && (
            <p className="inline-flex items-center gap-2 rounded-full border border-[var(--brand)] bg-[var(--brand-soft)] px-3 py-1 text-xs font-bold text-[var(--brand-ink)]">
              <span className="material-symbols text-sm" aria-hidden>
                edit_note
              </span>
              <span>{content.backlinkBadge}</span>
            </p>
          )}

          <p className="text-[15px] leading-9 text-[var(--text-secondary)] md:text-base md:leading-10">
            {content.backlinkText}
          </p>

          <ul className="grid gap-2.5 sm:grid-cols-2">
            {content.backlinkPoints.map((point, i) => (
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
              <a href={primaryHref} target="_blank" rel="noreferrer" className="btn btn-primary px-6 py-2.5 text-sm">
                {content.backlinkCtaLabel}
                <span className="material-symbols text-base" aria-hidden>
                  open_in_new
                </span>
              </a>
            ) : (
              <Link href={primaryHref} className="btn btn-primary px-6 py-2.5 text-sm">
                {content.backlinkCtaLabel}
              </Link>
            )}
            {secondaryHref.startsWith("#") ? (
              <a href={secondaryHref} className="btn btn-ghost px-5 py-2.5 text-sm">
                {content.backlinkSecondaryLabel}
              </a>
            ) : /^https?:\/\//i.test(secondaryHref) ? (
              <a href={secondaryHref} target="_blank" rel="noreferrer" className="btn btn-ghost px-5 py-2.5 text-sm">
                {content.backlinkSecondaryLabel}
              </a>
            ) : (
              <Link href={secondaryHref} className="btn btn-ghost px-5 py-2.5 text-sm">
                {content.backlinkSecondaryLabel}
              </Link>
            )}
            <span dir="ltr" className="hidden font-mono text-[11px] text-[var(--text-tertiary)] lg:inline">
              {BACKLINK_HOST}
            </span>
          </div>
        </Reveal>
      </div>
    </section>
  );
}

/**
 * نمای انتزاعی «پروفایل → مقاله → لینک تأییدشده».
 *
 * دقیقاً همان سه لایه‌ای که محصول واقعی دارد؛ بدون عدد، بدون آمار نمایشی و
 * بدون نام واقعی — تا هیچ ادعای عددی روی سایت عمومی نرود.
 */
function ProfileArticleMock() {
  return (
    <div aria-hidden className="overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-raised)]">
      <div className="flex items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-[var(--surface-2)] px-3 py-2">
        <div className="flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full bg-[var(--text-tertiary)] opacity-40" />
          <span className="h-2 w-2 rounded-full bg-[var(--text-tertiary)] opacity-40" />
          <span className="h-2 w-2 rounded-full bg-[var(--brand)]" />
        </div>
        <span dir="ltr" className="truncate font-mono text-[10px] tracking-wide text-[var(--text-tertiary)] sm:text-[11px]">
          {BACKLINK_HOST}/people/username
        </span>
        <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-[var(--border-subtle)] px-2 py-0.5 text-[10px] font-bold text-[var(--text-tertiary)]">
          <span className="material-symbols text-[11px]" aria-hidden>
            public
          </span>
          عمومی
        </span>
      </div>

      <div className="flex items-center gap-3 border-b border-[var(--border-subtle)] px-3 py-3 sm:px-4">
        <span className="material-symbols grid h-10 w-10 shrink-0 place-items-center rounded-full bg-[var(--brand)]/12 text-lg text-[var(--brand)]" aria-hidden>
          person
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-[11px] font-bold text-[var(--text-primary)]">صفحه‌ی عمومی شما</p>
          <p dir="ltr" className="truncate font-mono text-[10px] text-[var(--text-tertiary)]">
            /username
          </p>
        </div>
        <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[var(--glass-soft-bg)] px-2 py-0.5 text-[10px] font-bold text-[var(--text-secondary)]">
          <span className="material-symbols text-[11px] text-[var(--brand)]" aria-hidden>
            verified
          </span>
          تأییدشده
        </span>
      </div>

      <div className="space-y-2 px-3 py-3 sm:px-4">
        <span className="inline-flex items-center gap-1 rounded-full border border-[var(--border-subtle)] px-2 py-0.5 text-[9px] font-bold text-[var(--text-tertiary)]">
          سئو و بکلینک
        </span>
        <p className="text-[11px] font-bold leading-6 text-[var(--text-primary)]">
          عنوان مقاله‌ی شما در وبلاگ تیم زنوکس
        </p>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[9px] text-[var(--text-tertiary)]">
          <span className="inline-flex items-center gap-1">
            <span className="material-symbols text-[11px]" aria-hidden>
              favorite
            </span>
            بازخورد و لایک خواننده
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="material-symbols text-[11px]" aria-hidden>
              schedule
            </span>
            پس از بازبینی منتشر شد
          </span>
        </div>
      </div>

      <div className="flex items-center gap-2 border-t border-[var(--border-subtle)] px-3 py-2.5 sm:px-4">
        <span className="material-symbols text-base text-[var(--brand)]" aria-hidden>
          link
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-[10px] font-bold text-[var(--text-primary)]">سایت شما</p>
          <p className="text-[9px] text-[var(--text-tertiary)]">تأیید مالکیت با متاتگ یا DNS</p>
        </div>
        <span dir="ltr" className="shrink-0 rounded-full bg-emerald-500/10 px-2 py-0.5 text-[9px] font-bold text-emerald-600 dark:text-emerald-400">
          dofollow
        </span>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-subtle)] bg-[var(--surface-2)]/50 px-3 py-2 text-[9px] text-[var(--text-tertiary)] sm:text-[10px]">
        <span>پروفایل ← مقاله ← لینک قابل پایش</span>
        <span className="inline-flex items-center gap-1 font-bold text-emerald-600 dark:text-emerald-400">
          <span className="material-symbols text-xs" aria-hidden>
            lock_open
          </span>
          بدون رمز عبور
        </span>
      </div>
    </div>
  );
}
