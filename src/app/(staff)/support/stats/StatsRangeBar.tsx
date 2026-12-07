"use client";

import Link from "next/link";

/**
 * سوییچر بازه‌ی بخش آمار پشتیبانی — همه‌چیز با query string (server-rendered)
 * هم‌الگوی AnalyticsRangeBar مرکز آمار ادمین. بازه‌های سه‌گانه + سوییچ
 * «مقایسه با دوره‌ی قبل» که درصد تغییّن هر KPI را روی کارت‌ها ظاهر می‌کند.
 */
const OPTIONS: { key: string; label: string }[] = [
  { key: "7d", label: "۷ روز" },
  { key: "30d", label: "۳۰ روز" },
  { key: "90d", label: "۹۰ روز" },
];

export default function StatsRangeBar({
  current,
  compareOn,
}: {
  current: string;
  compareOn: boolean;
}) {
  const buildHref = (range: string) =>
    `/support/stats?range=${range}${compareOn ? "&compare=1" : ""}`;

  return (
    <div className="flex flex-wrap items-center gap-2">
      <div className="flex flex-wrap gap-1.5">
        {OPTIONS.map((o) => (
          <Link
            key={o.key}
            href={buildHref(o.key)}
            className={`rounded-lg px-3 py-1.5 text-xs font-bold transition ${
              o.key === current
                ? "bg-[var(--brand)] text-[var(--text-invert)]"
                : "border border-[var(--border-subtle)] bg-[var(--bg-raised)] text-[var(--text-primary)] hover:bg-[var(--surface-2)]"
            }`}
          >
            {o.label}
          </Link>
        ))}
      </div>
      <Link
        href={`/support/stats?range=${current}${compareOn ? "" : "&compare=1"}`}
        className={`rounded-lg border px-3 py-1.5 text-xs font-bold transition ${
          compareOn
            ? "border-indigo-300 bg-indigo-50 text-indigo-700 dark:border-indigo-500/40 dark:bg-indigo-500/10 dark:text-indigo-300"
            : "border-[var(--border-subtle)] bg-[var(--bg-raised)] text-[var(--text-secondary)] hover:bg-[var(--surface-2)]"
        }`}
        title="درصد تغییّن هر شاخص نسبت به دوره‌ی قبلِ هم‌طول"
      >
        مقایسه با دوره‌ی قبل: {compareOn ? "روشن" : "خاموش"}
      </Link>
    </div>
  );
}
