import type { CSSProperties } from "react";

/**
 * اسکلت لودینگ مشترک (نسخه ۲.۸ — «خط مویی + کشیدگی کارت»).
 *
 * نسخه‌ی قبلی یک shimmer خاکستریِ بی‌ربط به هویت سایت بود. این نسخه با زبان
 * بصری همان موونِ ورودِ صفحه‌ی اصلی هم‌راستا شده:
 *  ۱) یک خط مویی نیلی بالای صفحه مثل قلم طراحی کشیده می‌شود (ld-line)؛
 *  ۲) بلوک‌های اسکلت با همان ریتم stagger صفحه‌ی اصلی سر جایشان می‌نشینند
 *     (ld-block) — یعنی لودینگ و محتوای نهایی با یک زبان حرکت می‌کنند.
 *
 * چرا CSS خالص و نه کتابخانه/JS؟ این فایل حین ناوبری در فلش رندر می‌شود؛
 * هر باندلی که اینجا لود شود مستقیم مسیر رندر را کند می‌کند. همه‌چیز
 * `@keyframes` است و در `prefers-reduced-motion` کاملاً ثابت می‌ماند.
 *
 * استفاده: (site)/loading.tsx، (staff)/support/loading.tsx و admin/loading.tsx
 */
export default function PageSkeleton() {
  return (
    <div role="status" aria-live="polite" aria-busy="true" className="py-2">
      {/* خط موییِ در حال کشیده‌شدن — همان زبان «قلم طراحی» صفحه‌ی اصلی */}
      <div className="ld-line" aria-hidden />

      {/* هدر صفحه */}
      <div className="ld-block" style={{ ["--ld-i" as string]: 1 } as CSSProperties}>
        <div className="skeleton h-3.5 w-28 rounded" />
      </div>
      <div className="ld-block mt-4" style={{ ["--ld-i" as string]: 2 } as CSSProperties}>
        <div className="skeleton h-9 w-3/4 max-w-xl rounded" />
      </div>
      <div className="ld-block mt-3" style={{ ["--ld-i" as string]: 3 } as CSSProperties}>
        <div className="skeleton h-9 w-2/5 max-w-sm rounded" />
      </div>
      <div className="ld-block mt-5" style={{ ["--ld-i" as string]: 4 } as CSSProperties}>
        <div className="skeleton h-3.5 w-full max-w-lg rounded" />
      </div>

      {/* ردیف کارت‌ها — همان کارت‌هایی که بعداً با داده پر می‌شوند */}
      <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {[5, 6, 7].map((i) => (
          <div
            key={i}
            className="ld-block rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-raised)] p-5"
            style={{ ["--ld-i" as string]: i } as CSSProperties}
          >
            <div className="flex items-center justify-between">
              <div className="skeleton h-7 w-7 rounded" />
              <div className="skeleton h-3 w-6 rounded" />
            </div>
            <div className="skeleton mt-4 h-3.5 w-24 rounded" />
            <div className="skeleton mt-2 h-3 w-full rounded" />
            <div className="skeleton mt-1.5 h-3 w-4/5 rounded" />
          </div>
        ))}
      </div>

      {/* سکشن متن */}
      <div className="mt-10 max-w-2xl space-y-2.5">
        {[8, 9, 10, 11].map((i) => (
          <div key={i} className="ld-block" style={{ ["--ld-i" as string]: i } as CSSProperties}>
            <div className="skeleton h-3 w-full rounded" />
          </div>
        ))}
      </div>

      {/* برای اسکرین‌ریدرها — متن واقعی وضعیت */}
      <span className="sr-only">در حال بارگذاری صفحه…</span>
    </div>
  );
}