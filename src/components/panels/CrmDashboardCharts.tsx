"use client";

import { useMemo } from "react";
import {
  ResponsiveContainer,
  BarChart,
  ComposedChart,
  Bar,
  Line,
  Cell,
  CartesianGrid,
  XAxis,
  YAxis,
  Tooltip,
  Legend,
} from "recharts";
import { num, toman } from "@/lib/format";
import { useTheme } from "@/lib/use-theme";

/**
 * نمودارهای داشبورد CRM — نسخه ۱.۰ (ارتقای کاربردی):
 * داشبورد CRM قبلاً کاملاً متنی بود؛ حالا دو نمودار دارد:
 *  - روند ۳۰ روز: سرنخ جدید / معامله جدید / معامله‌ی تبدیل‌شده به سفارش
 *  - ارزش معاملات به تفکیک مرحله‌ی پایپ‌لاین
 * داده سمت سرور آماده می‌شود (CrmDashboardView) و اینجا فقط رندر است.
 * توجه RTL: لنگر متن محورها با direction:ltr قفل شده تا برچسب‌ها زیر
 * میله‌ها پنهان نشوند (همان باگ رندری که در SupportStatsCharts رفع شد).
 */

const BRAND = ["#6366f1", "#06b6d4", "#f59e0b", "#10b981", "#8b5cf6", "#ec4899"];

const NEUTRALS = {
  light: { grid: "#e2e8f0", axisLabel: "#64748b" },
  dark: { grid: "#334155", axisLabel: "#94a3b8" },
} as const;

function dayLabel(key: string): string {
  return key.length === 10 ? key.slice(5) : key;
}

function ChartTooltip({
  active,
  payload,
  label,
  money,
}: {
  active?: boolean;
  payload?: { name: string; value: number | string; color: string }[];
  label?: string;
  money?: boolean;
}) {
  if (!active || !payload || payload.length === 0) return null;
  return (
    <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-raised)] px-3 py-2 text-xs shadow-lg">
      <p className="mb-1 font-bold text-[var(--text-primary)]">{label}</p>
      {payload.map((p) => (
        <p key={p.name} style={{ color: p.color }} className="font-bold">
          {p.name}: {money ? toman(Number(p.value)) : num(Number(p.value))}
        </p>
      ))}
    </div>
  );
}

export type CrmTrendDay = { date: string; leads: number; deals: number; won: number };
export type CrmStageValue = { title: string; count: number; totalAmount: number };

export default function CrmDashboardCharts({
  trend,
  stageValues,
}: {
  trend: CrmTrendDay[];
  stageValues: CrmStageValue[];
}) {
  const theme = useTheme();
  const neutrals = theme === "dark" ? NEUTRALS.dark : NEUTRALS.light;

  const trendData = useMemo(
    () =>
      trend.map((d) => ({
        date: dayLabel(d.date),
        "سرنخ جدید": d.leads,
        "معامله جدید": d.deals,
        "تبدیل‌شده": d.won,
      })),
    [trend],
  );

  const stageData = useMemo(
    () => stageValues.map((s) => ({ name: s.title, ارزش: s.totalAmount, تعداد: s.count })),
    [stageValues],
  );

  const hasTrend = trendData.some((d) => d["سرنخ جدید"] || d["معامله جدید"] || d["تبدیل‌شده"]);
  const hasStages = stageData.length > 0 && stageData.some((s) => s.ارزش > 0);

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <div className="glass card p-5">
        <h2 className="text-sm font-black text-[var(--text-primary)]">روند ۳۰ روز اخیر</h2>
        <p className="mt-0.5 text-[11px] text-[var(--text-tertiary)]">
          سرنخ‌ها و معامله‌های ساخته‌شده به تفکیک روز — «تبدیل‌شده» یعنی به سفارش واقعی رسیده
        </p>
        <div className="mt-4">
          {hasTrend ? (
            <ResponsiveContainer width="100%" height={260}>
              <ComposedChart data={trendData} margin={{ top: 5, right: 10, left: -18, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke={neutrals.grid} vertical={false} />
                <XAxis
                  dataKey="date"
                  tick={{ fontSize: 10, fill: neutrals.axisLabel, style: { direction: "ltr" } }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  tick={{ fontSize: 10, fill: neutrals.axisLabel, style: { direction: "ltr" } }}
                  axisLine={false}
                  tickLine={false}
                  width={40}
                  allowDecimals={false}
                />
                <Tooltip content={<ChartTooltip />} cursor={{ fill: "var(--surface-hover)" }} />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Bar dataKey="سرنخ جدید" fill={BRAND[0]} radius={[4, 4, 0, 0]} />
                <Bar dataKey="معامله جدید" fill={BRAND[2]} radius={[4, 4, 0, 0]} />
                <Line type="monotone" dataKey="تبدیل‌شده" stroke={BRAND[3]} strokeWidth={2} dot={{ r: 2 }} />
              </ComposedChart>
            </ResponsiveContainer>
          ) : (
            <p className="py-10 text-center text-xs text-[var(--text-tertiary)]">
              در ۳۰ روز اخیر سرنخ یا معامله‌ای ثبت نشده است.
            </p>
          )}
        </div>
      </div>

      <div className="glass card p-5">
        <h2 className="text-sm font-black text-[var(--text-primary)]">ارزش معاملات به تفکیک مرحله</h2>
        <p className="mt-0.5 text-[11px] text-[var(--text-tertiary)]">جمع کل پیش‌فاکتور معامله‌های هر مرحله</p>
        <div className="mt-4">
          {hasStages ? (
            <ResponsiveContainer width="100%" height={Math.max(240, stageData.length * 38)}>
              <BarChart data={stageData} layout="vertical" margin={{ top: 5, right: 16, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke={neutrals.grid} horizontal={false} />
                <XAxis
                  type="number"
                  tick={{ fontSize: 10, fill: neutrals.axisLabel, style: { direction: "ltr" } }}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={(v) => num(v)}
                />
                <YAxis
                  type="category"
                  dataKey="name"
                  tick={{ fontSize: 10, fill: neutrals.axisLabel, style: { direction: "ltr" } }}
                  axisLine={false}
                  tickLine={false}
                  width={104}
                />
                <Tooltip content={<ChartTooltip money />} cursor={{ fill: "var(--surface-hover)" }} />
                <Bar dataKey="ارزش" radius={[0, 6, 6, 0]}>
                  {stageData.map((_, i) => (
                    <Cell key={i} fill={BRAND[i % BRAND.length]} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          ) : (
            <p className="py-10 text-center text-xs text-[var(--text-tertiary)]">
              هنوز معامله‌ای با مبلغ ثبت نشده است — از پایپ‌لاین شروع کنید.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
