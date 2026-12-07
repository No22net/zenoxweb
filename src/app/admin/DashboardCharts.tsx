"use client";

import { ResponsiveContainer, AreaChart, Area, BarChart, Bar, PieChart, Pie, Cell, XAxis, YAxis, CartesianGrid, Tooltip } from "recharts";
import { num, toman } from "@/lib/format";
import { useTheme } from "@/lib/use-theme";
import type { DashboardData } from "@/lib/dashboard-range";

/** رنگ‌های برند برای نمودارها — هم‌راستا با brand-gradient تعریف‌شده در globals.css (بنفش/ایندیگو تا فیروزه‌ای) */
const BRAND_COLORS = ["#6366f1", "#06b6d4", "#f59e0b", "#ec4899", "#10b981", "#8b5cf6"];

/**
 * رنگ‌های خط‌کشی/محور نمودار که Recharts آن‌ها را به‌صورت prop خام می‌گیرد
 * (نه کلاس CSS)، پس باید صریحاً بر اساس تم فعلی انتخاب شوند. برخلاف
 * BRAND_COLORS که خودِ رنگ برند است و در هر دو تم یکسان می‌ماند، این‌ها
 * رنگ‌های خنثی (خط شبکه، برچسب محور) هستند که باید با پس‌زمینه کنتراست
 * داشته باشند.
 */
const CHART_NEUTRALS = {
  light: { grid: "#e2e8f0", axisLabel: "#64748b" },
  dark: { grid: "#334155", axisLabel: "#94a3b8" },
} as const;

/** برچسب محور X را برای نمودار روزانه (YYYY-MM-DD) به روز/ماه کوتاه، و برای ماهانه (YYYY-MM) به سال/ماه کوتاه تبدیل می‌کند. */
function formatBucketLabel(bucket: string): string {
  if (bucket.length === 7) return bucket.slice(2).replace("-", "/"); // "2026-08" -> "26/08"
  return bucket.slice(5); // "2026-08-22" -> "08-22"
}

function ChartTooltip({
  active,
  payload,
  label,
  formatter,
}: {
  active?: boolean;
  payload?: { name: string; value: number; color: string }[];
  label?: string;
  formatter?: (v: number) => string;
}) {
  if (!active || !payload || payload.length === 0) return null;
  return (
    <div className="glass rounded-xl border border-white/60 /40 px-3 py-2 text-xs shadow-lg">
      <p className="mb-1 font-bold text-[var(--text-primary)]">{label}</p>
      {payload.map((p) => (
        <p key={p.name} style={{ color: p.color }} className="font-bold">
          {p.name}: {formatter ? formatter(p.value) : num(p.value)}
        </p>
      ))}
    </div>
  );
}

export function RevenueTrendChart({ data }: { data: DashboardData["revenueTrend"] }) {
  const theme = useTheme();
  const neutrals = CHART_NEUTRALS[theme];
  if (data.length === 0) {
    return <p className="py-10 text-center text-xs text-[var(--text-tertiary)]">داده‌ای برای این بازه موجود نیست.</p>;
  }
  const chartData = data.map((d) => ({ label: formatBucketLabel(d.bucket), revenue: d.revenue }));
  return (
    <ResponsiveContainer width="100%" height={260}>
      <AreaChart data={chartData} margin={{ top: 5, right: 10, left: -10, bottom: 0 }}>
        <defs>
          <linearGradient id="revenueFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#6366f1" stopOpacity={0.35} />
            <stop offset="100%" stopColor="#6366f1" stopOpacity={0.02} />
          </linearGradient>
        </defs>
        <CartesianGrid strokeDasharray="3 3" stroke={neutrals.grid} vertical={false} />
        <XAxis dataKey="label" tick={{ fontSize: 10, fill: neutrals.axisLabel }} axisLine={false} tickLine={false} />
        <YAxis
          tick={{ fontSize: 10, fill: neutrals.axisLabel }}
          axisLine={false}
          tickLine={false}
          tickFormatter={(v) => num(v)}
          width={50}
        />
        <Tooltip content={<ChartTooltip formatter={(v) => toman(v)} />} />
        <Area
          type="monotone"
          dataKey="revenue"
          name="درآمد"
          stroke="#6366f1"
          strokeWidth={2}
          fill="url(#revenueFill)"
        />
      </AreaChart>
    </ResponsiveContainer>
  );
}

export function UserGrowthChart({ data }: { data: DashboardData["userTrend"] }) {
  const theme = useTheme();
  const neutrals = CHART_NEUTRALS[theme];
  if (data.length === 0) {
    return <p className="py-10 text-center text-xs text-[var(--text-tertiary)]">داده‌ای برای این بازه موجود نیست.</p>;
  }
  const chartData = data.map((d) => ({ label: formatBucketLabel(d.bucket), newUsers: d.newUsers }));
  return (
    <ResponsiveContainer width="100%" height={260}>
      <BarChart data={chartData} margin={{ top: 5, right: 10, left: -10, bottom: 0 }}>
        <CartesianGrid strokeDasharray="3 3" stroke={neutrals.grid} vertical={false} />
        <XAxis dataKey="label" tick={{ fontSize: 10, fill: neutrals.axisLabel }} axisLine={false} tickLine={false} />
        <YAxis tick={{ fontSize: 10, fill: neutrals.axisLabel }} axisLine={false} tickLine={false} width={30} allowDecimals={false} />
        <Tooltip content={<ChartTooltip />} />
        <Bar dataKey="newUsers" name="کاربران جدید" fill="#06b6d4" radius={[6, 6, 0, 0]} />
      </BarChart>
    </ResponsiveContainer>
  );
}

export function OrderTrendChart({ data }: { data: DashboardData["orderTrend"] }) {
  const theme = useTheme();
  const neutrals = CHART_NEUTRALS[theme];
  if (data.length === 0) {
    return <p className="py-10 text-center text-xs text-[var(--text-tertiary)]">داده‌ای برای این بازه موجود نیست.</p>;
  }
  const chartData = data.map((d) => ({ label: formatBucketLabel(d.bucket), count: d.count }));
  return (
    <ResponsiveContainer width="100%" height={220}>
      <BarChart data={chartData} margin={{ top: 5, right: 10, left: -10, bottom: 0 }}>
        <CartesianGrid strokeDasharray="3 3" stroke={neutrals.grid} vertical={false} />
        <XAxis dataKey="label" tick={{ fontSize: 10, fill: neutrals.axisLabel }} axisLine={false} tickLine={false} />
        <YAxis tick={{ fontSize: 10, fill: neutrals.axisLabel }} axisLine={false} tickLine={false} width={30} allowDecimals={false} />
        <Tooltip content={<ChartTooltip />} />
        <Bar dataKey="count" name="سفارش" fill="#f59e0b" radius={[6, 6, 0, 0]} />
      </BarChart>
    </ResponsiveContainer>
  );
}

/**
 * نمودار دایره‌ای درآمد تفکیک‌شده به تفکیک منبع — دیپلوی، طراحی سایت، ربات
 * تلگرامی. هر ردیف revenueBySource یک نوع محصول است؛ اگر آن نوع، درآمد
 * دیپلوی جداگانه هم داشته باشد (سفارش TEMPLATE با هزینه‌ی دیپلوی)، آن به‌عنوان
 * یک برش جدا («درآمد دیپلوی») اضافه می‌شود تا کاملاً تفکیک‌شده دیده شود.
 */
export function RevenueBySourceChart({ data }: { data: DashboardData["revenueBySource"] }) {
  const slices: { name: string; value: number }[] = [];
  let deploymentTotal = 0;

  for (const row of data) {
    if (row.revenue > 0) slices.push({ name: row.label, value: row.revenue });
    if (row.productType === "TEMPLATE" && row.deploymentRevenue > 0) {
      deploymentTotal += row.deploymentRevenue;
    }
  }
  if (deploymentTotal > 0) slices.push({ name: "درآمد دیپلوی", value: deploymentTotal });

  const total = slices.reduce((sum, s) => sum + s.value, 0);

  if (total === 0) {
    return <p className="py-10 text-center text-xs text-[var(--text-tertiary)]">هنوز درآمدی ثبت نشده.</p>;
  }

  return (
    <div className="flex flex-col items-center gap-4 sm:flex-row">
      <ResponsiveContainer width="100%" height={220} className="sm:max-w-[220px]">
        <PieChart>
          <Pie data={slices} dataKey="value" nameKey="name" innerRadius={50} outerRadius={85} paddingAngle={2}>
            {slices.map((s, i) => (
              <Cell key={s.name} fill={BRAND_COLORS[i % BRAND_COLORS.length]} />
            ))}
          </Pie>
          <Tooltip content={<ChartTooltip formatter={(v) => toman(v)} />} />
        </PieChart>
      </ResponsiveContainer>
      <div className="w-full flex-1 space-y-2">
        {slices
          .sort((a, b) => b.value - a.value)
          .map((s) => (
            <div key={s.name} className="flex items-center justify-between rounded-xl bg-[var(--glass-soft-bg)] px-3 py-2 text-xs">
              <span className="flex items-center gap-2 text-[var(--text-primary)]">
                <span
                  className="h-2.5 w-2.5 rounded-full"
                  style={{ background: BRAND_COLORS[slices.indexOf(s) % BRAND_COLORS.length] }}
                />
                {s.name}
              </span>
              <span className="font-bold text-[var(--text-primary)]">
                {toman(s.value)} <span className="text-[var(--text-tertiary)] dark:text-[var(--text-tertiary)]">({((s.value / total) * 100).toFixed(0)}%)</span>
              </span>
            </div>
          ))}
      </div>
    </div>
  );
}
