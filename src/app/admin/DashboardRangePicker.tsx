"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { DASHBOARD_RANGES, DASHBOARD_RANGE_LABELS, type DashboardRange } from "@/lib/dashboard-range";

/**
 * انتخاب بازه‌ی زمانی داشبورد از طریق query param (?range=...) — یعنی با
 * رفرش صفحه یا اشتراک‌گذاری لینک هم بازه‌ی انتخابی حفظ می‌شود، و کل صفحه
 * (سرور کامپوننت) با داده‌ی بازه‌ی جدید دوباره رندر می‌شود.
 */
export default function DashboardRangePicker({ current }: { current: DashboardRange }) {
  const router = useRouter();
  const searchParams = useSearchParams();

  function setRange(range: DashboardRange) {
    const params = new URLSearchParams(searchParams.toString());
    params.set("range", range);
    router.push(`/admin?${params.toString()}`);
  }

  return (
    <div className="flex flex-wrap gap-1.5">
      {DASHBOARD_RANGES.map((r) => (
        <button
          key={r}
          type="button"
          onClick={() => setRange(r)}
          className={`rounded-lg px-3 py-1.5 text-xs font-bold transition ${
            current === r ? "brand-gradient text-[var(--text-invert)]" : "bg-[var(--glass-soft-bg)] text-[var(--text-secondary)] hover:bg-[var(--surface-hover)]"
          }`}
        >
          {DASHBOARD_RANGE_LABELS[r]}
        </button>
      ))}
    </div>
  );
}
