"use client";

import Link from "next/link";

/**
 * نوار فیلتر سراسری آنالیتیکس — بازه‌های شمسی + سوییچ «مقایسه با دوره‌ی قبل».
 * همه‌چیز با query string کار می‌کند (server-rendered) تا سبک و اشتراکی باشد.
 */
const OPTIONS: { key: string; label: string }[] = [
  { key: "today", label: "امروز" },
  { key: "yesterday", label: "دیروز" },
  { key: "7d", label: "۷ روز" },
  { key: "30d", label: "۳۰ روز" },
  { key: "90d", label: "۹۰ روز" },
  { key: "month", label: "ماه جاری" },
  { key: "year", label: "سال جاری" },
];

export default function AnalyticsRangeBar({ current, compareOn }: { current: string; compareOn: boolean }) {
  const buildHref = (range: string) => `/admin/analytics?range=${range}${compareOn ? "&compare=1" : ""}`;
  return (
    <div className="flex flex-wrap items-center gap-2">
      <div className="flex flex-wrap gap-1.5">
        {OPTIONS.map((o) => (
          <Link
            key={o.key}
            href={buildHref(o.key)}
            className={`rounded-lg px-3 py-1.5 text-xs font-bold transition ${
              o.key === current
                ? "brand-gradient text-white"
                : "bg-[var(--bg-raised)] text-[var(--text-primary)] hover:bg-[var(--surface-2)]"
            }`}
          >
            {o.label}
          </Link>
        ))}
      </div>
      <Link
        href={`/admin/analytics?range=${current}${compareOn ? "" : "&compare=1"}`}
        className={`rounded-lg px-3 py-1.5 text-xs font-bold transition border ${
          compareOn
            ? "border-indigo-300 bg-indigo-50 text-indigo-700 dark:border-indigo-500/40 dark:bg-indigo-500/10 dark:text-indigo-300"
            : "border-[var(--border-subtle)] bg-[var(--bg-raised)] text-[var(--text-secondary)]  bg-[var(--glass-soft-bg)] "
        }`}
      >
        مقایسه با دوره‌ی قبل: {compareOn ? "روشن" : "خاموش"}
      </Link>
    </div>
  );
}
