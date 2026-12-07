import Link from "next/link";
import type { ReactNode } from "react";
import { Reveal } from "@/components/motion/primitives";

/**
 * کامپوننت‌های مشترک چیدمان ادیتوریال — سروری (بدون state) تا در هر صفحه‌ای
 * بدون هزینه‌ی اضافه استفاده شوند.
 */

/** سربرگ صفحه: لیبل ابرو + تیتر درشت استعداد + توضیح — امضای صفحات داخلی */
export function PageHeader({
  eyebrow,
  title,
  description,
}: {
  eyebrow: string;
  title: string;
  description?: ReactNode;
}) {
  return (
    <Reveal as="section" className="space-y-4 pt-4">
      <p className="eyebrow">{eyebrow}</p>
      <h1 className="display text-4xl text-[var(--text-primary)] md:text-5xl md:leading-[1.2]">{title}</h1>
      {description && (
        <p className="max-w-2xl text-sm leading-8 text-[var(--text-secondary)] md:text-base">{description}</p>
      )}
      <hr className="hairline mt-2" />
    </Reveal>
  );
}

/** تیتر سکشن با شماره — مثل فهرست مجله: ۰۱ / عنوان */
export function SectionHead({
  index,
  title,
  subtitle,
}: {
  index?: string;
  title: string;
  subtitle?: string;
}) {
  return (
    <div className="flex flex-col gap-2 md:flex-row md:items-baseline md:gap-5">
      <div className="flex items-baseline gap-3">
        {index && (
          <span className="sec-index stat-number text-sm text-[var(--brand)]">{index}</span>
        )}
        <h2 className="sec-head display text-2xl text-[var(--text-primary)] md:text-3xl">{title}</h2>
      </div>
      {subtitle && (
        <p className="text-sm leading-7 text-[var(--text-secondary)] md:mt-0 md:flex-1 md:border-r md:border-[var(--border-subtle)] md:pr-5">
          {subtitle}
        </p>
      )}
    </div>
  );
}

/** لینک با فلش (میکرو-اینتراکشن حرکت فلش هنگام hover در globals تعریف شده) */
export function ArrowLink({
  href,
  children,
  className = "",
}: {
  href: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <Link href={href} className={`arrow-link text-sm ${className}`}>
      <span>{children}</span>
      <span className="material-symbols" aria-hidden>
        arrow_back
      </span>
    </Link>
  );
}

/** شماره‌ی بزرگ ادیتوریال برای کارت‌ها (۰۱، ۰۲، ...) */
export function IndexNum({ n }: { n: number }) {
  return (
    <span className="stat-number text-xs text-[var(--text-tertiary)]">
      {String(n).padStart(2, "0")}
    </span>
  );
}
