import type { ReactNode } from "react";
import Link from "next/link";
import Icon from "@/components/Icon";

/**
 * ErrorState — صفحه‌ی خطای مشترکِ بخش‌های پنل (نسخه ۲.۸).
 *
 * چرا یک کامپوننت مشترک: قبلاً هر بخش (ادمین/پشتیبانی/حساب) مرز خطای خودش را
 * نداشت و خطاها تا ریشه بالا می‌رفتند و پوسته‌ی بخش از دست می‌رفت. حالا هر سه
 * از همین قطعه استفاده می‌کنند تا ظاهر و رفتارشان یکی بماند.
 *
 * طراحی عمداً هم‌زبان با بقیه‌ی سایت است: کاغذی/جوهری، خط مویی، شماره‌ی فارسی،
 * اکسنت نیلی — و چون داخل layout رندر می‌شود، همه‌چیز با متغیرهای تم
 * (`var(--bg-raised)` و ...) نوشته شده؛ یعنی تم روشن/تاریک خودکار درست کار
 * می‌کند و نیازی به شاخه‌ی جداگانه برای dark ندارد.
 */
export type ErrorAction = { href: string; label: string; primary?: boolean };

export default function ErrorState({
  code = "۵۰۰",
  title,
  description,
  digest,
  actions = [],
  note,
  onRetry,
}: {
  /** کد خطا به‌صورت فارسی؛ پیش‌فرض «۵۰۰» */
  code?: string;
  title: string;
  description: string;
  /** کد پیگیری Next.js برای پیگیری لاگ خطا */
  digest?: string;
  actions?: ErrorAction[];
  /** یادداشت پایین صفحه (مثلاً راهنمای تماس با پشتیبانی) */
  note?: ReactNode;
  /** دکمه‌ی «تلاش دوباره» — از reset مرز خطای Next.js می‌آید */
  onRetry?: () => void;
}) {
  return (
    <div className="mx-auto flex min-h-[62vh] w-full max-w-xl flex-col items-center justify-center py-6 text-center">
      {/* عدد خطا — با همان حس «stat-number» صفحه‌ی اصلی */}
      <p className="stat-number mb-2 text-6xl leading-none text-[var(--brand)] opacity-90" dir="ltr">
        {code}
      </p>

      <div className="rv rv-in mx-auto mb-6 w-full max-w-md" data-rv>
        {/* خط مویی بالای عنوان — امضای بصری سایت */}
        <div className="mx-auto mb-6 flex w-24 items-center gap-2" aria-hidden>
          <span className="h-px flex-1 bg-[var(--border-strong)]" />
          <span className="material-symbols text-lg text-[var(--brand)]">error</span>
          <span className="h-px flex-1 bg-[var(--border-strong)]" />
        </div>

        <h1 className="display text-xl text-[var(--text-primary)] sm:text-2xl">{title}</h1>

        <p className="mx-auto mt-3 max-w-md text-sm leading-8 text-[var(--text-secondary)]">
          {description}
        </p>

        {digest && (
          <div className="mx-auto mt-5 inline-flex items-center gap-2 rounded border border-[var(--border-subtle)] bg-[var(--bg-sunken)] px-3 py-1.5">
            <span className="text-[11px] text-[var(--text-tertiary)]">کد پیگیری</span>
            <span className="font-mono text-[11px] font-bold text-[var(--text-primary)]" dir="ltr">
              {digest}
            </span>
          </div>
        )}

        <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
          {onRetry && (
            <button type="button" onClick={onRetry} className="btn btn-primary">
              <Icon src="refresh" size={15} />
              تلاش دوباره
            </button>
          )}
          {actions.map((a) => (
            <Link key={a.href} href={a.href} className="btn btn-ghost">
              <Icon src="arrow_forward" size={15} />
              {a.label}
            </Link>
          ))}
        </div>

        {note && (
          <p className="mt-8 text-[11px] leading-6 text-[var(--text-tertiary)]">{note}</p>
        )}
      </div>
    </div>
  );
}
