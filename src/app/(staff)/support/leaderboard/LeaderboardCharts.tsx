"use client";

import {
  ResponsiveContainer,
  BarChart,
  Bar,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  LineChart,
  Line,
  Legend,
} from "recharts";
import { num } from "@/lib/format";
import { useTheme } from "@/lib/use-theme";

/**
 * نمودارهای لیدربورد تیم (نسخه ۲.۵):
 *  - StaffPointsBar: امتیاز ماه جاری هر عضو — هر عضو رنگ اختصاصی پایدار
 *  - MonthlyTrendLine: روند امتیاز ۶ ماه اخیر (هر عضو یک خط)
 *
 * باگ قبلی: داخل <Bar> از <rect> خام استفاده شده بود — الگوی خراب recharts
 * که fill روی آن اعمال نمی‌شود. راه درست <Cell> رسمی برای هر datum است.
 */

/** پالت رنگ‌های نمودار — بین دارک و لایت خوانا */
const BRAND_COLORS = ["#6366f1", "#06b6d4", "#f59e0b", "#ec4899", "#10b981", "#8b5cf6", "#f97316", "#14b8a6", "#eab308", "#3b82f6"];

/**
 * رنگ پایدار برای هر عضو: بر اساس هش ساده‌ی نام، تا رنگ هر فرد مستقل از
 * ترتیب/رتبه‌اش در داده ثابت بماند (رنگ نمودار دیگری هر فرد = زیبایی خواسته‌شده).
 */
export function memberColor(name: string, index: number): string {
  if (name) {
    let h = 0;
    for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) >>> 0;
    return BRAND_COLORS[h % BRAND_COLORS.length];
  }
  return BRAND_COLORS[index % BRAND_COLORS.length];
}

const CHART_NEUTRALS = {
  light: { grid: "#e2e8f0", axisLabel: "#64748b" },
  dark: { grid: "#334155", axisLabel: "#94a3b8" },
} as const;

function TooltipBox({ active, payload, label }: { active?: boolean; payload?: { name: string; value: number; color: string }[]; label?: string }) {
  if (!active || !payload || payload.length === 0) return null;
  return (
    <div className="glass rounded-xl border border-white/60 px-3 py-2 text-xs shadow-lg">
      <p className="mb-1 font-bold text-[var(--text-primary)]">{label}</p>
      {payload.map((p) => (
        <p key={p.name} style={{ color: p.color }} className="font-bold">
          {p.name}: {num(p.value)} امتیاز
        </p>
      ))}
    </div>
  );
}

export function StaffPointsBar({ data }: { data: { name: string; points: number }[] }) {
  const theme = useTheme();
  const neutrals = CHART_NEUTRALS[theme];
  if (data.length === 0 || data.every((d) => d.points === 0)) {
    return <p className="py-10 text-center text-xs text-[var(--text-tertiary)]">در این ماه هنوز امتیازی ثبت نشده است.</p>;
  }
  return (
    <ResponsiveContainer width="100%" height={260}>
      <BarChart data={data} margin={{ top: 5, right: 10, left: -10, bottom: 0 }}>
        <CartesianGrid strokeDasharray="3 3" stroke={neutrals.grid} vertical={false} />
        <XAxis dataKey="name" tick={{ fontSize: 11, fill: neutrals.axisLabel }} axisLine={false} tickLine={false} />
        <YAxis tick={{ fontSize: 10, fill: neutrals.axisLabel }} axisLine={false} tickLine={false} width={40} tickFormatter={(v) => num(v)} allowDecimals={false} />
        <Tooltip content={<TooltipBox />} cursor={{ fill: "var(--surface-hover)" }} />
        <Bar dataKey="points" name="امتیاز ماه" radius={[6, 6, 0, 0]}>
          {/* الگوی رسمی recharts: Cell برای هر میله — نه rect خام */}
          {data.map((d, i) => (
            <Cell key={`${d.name}-${i}`} fill={memberColor(String(d.name ?? ""), i)} />
          ))}
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}

export function MonthlyTrendLine({
  data,
  members,
}: {
  data: Record<string, string | number>[];
  members: { id: string; name: string }[];
}) {
  const theme = useTheme();
  const neutrals = CHART_NEUTRALS[theme];
  return (
    <ResponsiveContainer width="100%" height={280}>
      <LineChart data={data} margin={{ top: 5, right: 10, left: -10, bottom: 0 }}>
        <CartesianGrid strokeDasharray="3 3" stroke={neutrals.grid} vertical={false} />
        <XAxis dataKey="label" tick={{ fontSize: 10, fill: neutrals.axisLabel }} axisLine={false} tickLine={false} />
        <YAxis tick={{ fontSize: 10, fill: neutrals.axisLabel }} axisLine={false} tickLine={false} width={40} tickFormatter={(v) => num(v)} allowDecimals={false} />
        <Tooltip content={<TooltipBox />} />
        <Legend wrapperStyle={{ fontSize: 11 }} />
        {members.map((m, i) => (
          <Line
            key={m.id}
            type="monotone"
            dataKey={m.id}
            name={m.name}
            // رنگ پایدارِ همان عضو — با نمودار میله‌ای یکسان می‌ماند
            stroke={memberColor(m.name, i)}
            strokeWidth={2}
            dot={{ r: 3 }}
          />
        ))}
      </LineChart>
    </ResponsiveContainer>
  );
}
