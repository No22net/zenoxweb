import Link from "next/link";
import { Reveal } from "@/components/motion/primitives";
import { SectionHead } from "@/components/editorial";
import { safeCopyHref } from "@/lib/site-copy";
import { CONTROL_HOST, SITE_HOST } from "@/lib/ecosystem-urls";
import type { PlatformContent } from "@/lib/platform-content";

/**
 * «ورود یکپارچه‌ی زنوکس» (Zenox ID)
 *
 * این سکشن دقیقاً همان چیزی را توضیح می‌دهد که در کد پیاده شده است:
 *  • سایت اصلی مرجع هویت است و کوکی/رمز بین دامنه‌ها جابه‌جا نمی‌شود.
 *  • فقط کنترل با یک کد یک‌بارمصرف کوتاه‌عمر + PKCE وارد می‌شود.
 *  • نقش مشتری و کارکنان جدا کنترل می‌شود.
 * زنوکس بکلینک حساب مستقل خودش را دارد (ورود با کد پیامکی) و عمداً در این
 * فهرست نیست؛ هیچ ادعای SSO برای محصولی که پیاده‌اش نکرده نوشته نمی‌شود.
 */
export default function PlatformUnifiedLogin({
  content,
  index,
}: {
  content: PlatformContent;
  index: string;
}) {
  const ctaHref = safeCopyHref(content.loginCtaHref) ?? "/login";
  const products = [
    { icon: "language", title: "سایت اصلی", host: SITE_HOST, note: "مرجع هویت" },
    { icon: "monitor_heart", title: "زنوکس کنترل", host: CONTROL_HOST, note: "پایش و دیپلوی" },
  ];

  return (
    <section data-rail="ورود یکپارچه" className="space-y-6">
      <Reveal>
        <SectionHead index={index} title={content.loginTitle} subtitle={content.loginSubtitle} />
      </Reveal>

      <Reveal className="overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-raised)]">
        <div className="grid gap-0 lg:grid-cols-[1.1fr_1fr]">
          <div className="space-y-4 p-5 sm:p-7">
            {content.loginBadge.trim() && (
              <p className="inline-flex items-center gap-2 rounded-full border border-[var(--brand)] bg-[var(--brand-soft)] px-3 py-1 text-xs font-bold text-[var(--brand-ink)]">
                <span className="material-symbols text-sm" aria-hidden>
                  fingerprint
                </span>
                <span>{content.loginBadge}</span>
              </p>
            )}
            <p className="text-[14px] leading-8 text-[var(--text-secondary)] sm:text-[15px] sm:leading-9">
              {content.loginText}
            </p>
            <ul className="space-y-2">
              {content.loginPoints.map((point, i) => (
                <li key={`${point}-${i}`} className="flex items-start gap-2">
                  <span className="material-symbols mt-0.5 text-base text-[var(--brand)]" aria-hidden>
                    check
                  </span>
                  <span className="text-[13px] leading-7 text-[var(--text-secondary)]">{point}</span>
                </li>
              ))}
            </ul>
            <div className="pt-1">
              <Link href={ctaHref} className="btn btn-primary px-6 py-2.5 text-sm">
                {content.loginCtaLabel}
              </Link>
            </div>
          </div>

          <div className="border-t border-[var(--border-subtle)] bg-[var(--surface-2)]/50 p-5 sm:p-7 lg:border-s lg:border-t-0">
            <p className="mb-4 text-[11px] font-bold text-[var(--text-tertiary)]">یک هویت، دو محصول</p>
            <div className="space-y-2.5">
              {products.map((product) => (
                <div
                  key={product.host}
                  className="flex items-center gap-3 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-raised)] px-3 py-2.5"
                >
                  <span className="material-symbols grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-[var(--brand)]/10 text-base text-[var(--brand)]" aria-hidden>
                    {product.icon}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-bold text-[var(--text-primary)]">{product.title}</p>
                    <p dir="ltr" className="truncate text-[10px] text-[var(--text-tertiary)]">
                      {product.host}
                    </p>
                  </div>
                  <span className="shrink-0 rounded-full bg-[var(--glass-soft-bg)] px-2 py-0.5 text-[10px] text-[var(--text-secondary)]">
                    {product.note}
                  </span>
                </div>
              ))}
            </div>
            <div className="mt-4 rounded-lg border border-dashed border-[var(--border-subtle)] p-3 text-[10px] leading-5 text-[var(--text-tertiary)]">
              ورود به کنترل با کد یک‌بارمصرف و اعتبارسنجی PKCE انجام می‌شود؛ رمز عبور شما هرگز از
              دامنه‌ی اصلی خارج نمی‌شود. زنوکس بکلینک حساب مستقل خودش را دارد و با کد یک‌بارمصرف
              پیامکی وارد می‌شود.
            </div>
          </div>
        </div>
      </Reveal>
    </section>
  );
}
