"use client";

import { useMemo, useState } from "react";
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  LineChart,
  Line,
  BarChart,
  Bar,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from "recharts";
import { num, toman, toFa, faDate } from "@/lib/format";
import { useTheme } from "@/lib/use-theme";
import type { AnalyticsData } from "@/lib/analytics";

/**
 * رابط کاربری مرکز آنالیتیکس (فاز ۴) — تب‌های: نمای کلی / درآمد / فروش و
 * سفارش‌ها / مشتریان / ترافیک سایت / پشتیبانی. نمودارها از داده‌ی آماده‌ی
 * سمت سرور رندر می‌شوند (بدون محاسبه‌ی سنگین سمت کلاینت).
 */

type Card = { label: string; value: string; delta: number | null; spark?: number[] };

const BRAND = ["#6366f1", "#06b6d4", "#f59e0b", "#ec4899", "#10b981", "#8b5cf6", "#f43f5e", "#0ea5e9"];

const NEUTRALS = {
  light: { grid: "#e2e8f0", axisLabel: "#64748b" },
  dark: { grid: "#334155", axisLabel: "#94a3b8" },
} as const;

const TABS = [
  { key: "overview", label: "نمای کلی" },
  { key: "revenue", label: "درآمد" },
  { key: "orders", label: "فروش و سفارش‌ها" },
  { key: "customers", label: "مشتریان" },
  { key: "traffic", label: "ترافیک سایت" },
  { key: "support", label: "پشتیبانی" },
] as const;

type TabKey = (typeof TABS)[number]["key"];

function dayLabel(key: string): string {
  return key.length === 10 ? key.slice(5) : key; // YYYY-MM-DD -> MM-DD
}

function Sparkline({ values, color }: { values: number[]; color: string }) {
  if (!values || values.length < 2) return null;
  const max = Math.max(...values, 1);
  const pts = values
    .map((v, i) => `${(i / (values.length - 1)) * 100},${28 - (v / max) * 24}`)
    .join(" ");
  return (
    <svg viewBox="0 0 100 30" className="h-8 w-full" preserveAspectRatio="none">
      <polyline points={pts} fill="none" stroke={color} strokeWidth="2" />
    </svg>
  );
}

function KpiCard({ card }: { card: Card }) {
  return (
    <div className="glass card p-4">
      <p className="text-xs text-[var(--text-tertiary)]">{card.label}</p>
      <div className="mt-1 flex items-baseline gap-2">
        <p className="text-lg font-black text-[var(--text-primary)]">{card.value}</p>
        {card.delta !== null && (
          <span
            className={`rounded-md px-1.5 py-0.5 text-[10px] font-black ${
              card.delta >= 0 ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-400" : "bg-rose-100 text-rose-700 dark:bg-rose-500/10 dark:text-rose-400"
            }`}
          >
            {card.delta >= 0 ? "▲" : "▼"} {toFa(Math.abs(card.delta))}٪
          </span>
        )}
      </div>
      {card.spark && card.spark.length >= 2 && (
        <div className="mt-2">
          <Sparkline values={card.spark} color={card.delta !== null && card.delta < 0 ? "#f43f5e" : "#6366f1"} />
        </div>
      )}
    </div>
  );
}

export default function AnalyticsCharts({
  data,
  cards,
  alerts,
  expiringServices,
}: {
  data: AnalyticsData;
  cards: Card[];
  alerts: { level: "danger" | "info"; title: string; body: string }[];
  expiringServices: AnalyticsData["expiringServices"];
}) {
  const [tab, setTab] = useState<TabKey>("overview");
  const theme = useTheme();
  const neutrals = theme === "dark" ? NEUTRALS.dark : NEUTRALS.light;

  const trendData = useMemo(
    () =>
      data.days.map((d) => ({
        date: dayLabel(d.statDate),
        درآمد: d.revenue,
        سفارش: d.ordersCount,
        پرداخت‌شده: d.paidOrdersCount,
        بازدید: d.visits,
        یکتا: d.uniqueVisitors,
        "کاربر جدید": d.newCustomers,
        "تیکت جدید": d.newTickets,
      })),
    [data.days],
  );

  const cumRevenue = useMemo(() => {
    // تجمعی بدون متغیر قابل‌reassign داخل render (سازگار با React Compiler lint)
    return data.days.map((d, i) => ({
      date: dayLabel(d.statDate),
      "درآمد تجمعی": data.days
        .slice(0, i + 1)
        .reduce((sum, x) => sum + x.revenue, 0),
    }));
  }, [data.days]);

  function exportCsv() {
    const header = ["تاریخ", "سفارش", "پرداخت‌شده", "درآمد", "کاربر جدید", "بازدید", "یکتا", "تیکت جدید", "تیکت بسته", "میانه اولین پاسخ (ثانیه)", "میانه حل (ثانیه)"];
    const rows = data.days.map((d) => [
      d.statDate,
      d.ordersCount,
      d.paidOrdersCount,
      d.revenue,
      d.newCustomers,
      d.visits,
      d.uniqueVisitors,
      d.newTickets,
      d.closedTickets,
      d.firstReplySecondsMedian,
      d.resolveSecondsMedian,
    ]);
    const csv = "\uFEFF" + [header, ...rows].map((r) => r.join(",")).join("\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `analytics-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-4">
      {/* کارت‌های KPI */}
      <div className="grid grid-cols-2 gap-3 @3xl:grid-cols-4">
        {cards.map((c) => (
          <KpiCard key={c.label} card={c} />
        ))}
      </div>

      {/* هشدارهای هوشمند */}
      {alerts.length > 0 && (
        <div className="grid gap-2 @3xl:grid-cols-2">
          {alerts.map((a) => (
            <div
              key={a.title}
              className={`glass card flex items-start gap-3 p-4 ${
                a.level === "danger" ? "border-r-4 border-rose-500" : "border-r-4 border-amber-500"
              }`}
            >
              <span className={`mt-0.5 text-lg ${a.level === "danger" ? "text-rose-500" : "text-amber-500"}`}>⚠</span>
              <div>
                <p className="text-sm font-black text-[var(--text-primary)]">{a.title}</p>
                <p className="mt-0.5 text-xs text-[var(--text-secondary)]">{a.body}</p>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* سرویس‌های در حال انقضا (۷ روز آینده) */}
      {expiringServices.length > 0 && (
        <div className="glass card p-4">
          <p className="mb-2 text-sm font-black text-[var(--text-primary)]">⏳ سرویس‌های در حال انقضا (۷ روز آینده)</p>
          <div className="overflow-x-auto">
            <table className="w-full text-right text-xs table-cards">
              <thead className="text-[var(--text-tertiary)]">
                <tr>
                  <th className="p-2">مشتری</th>
                  <th className="p-2">موبایل</th>
                  <th className="p-2">انقضا</th>
                  <th className="p-2">مبلغ</th>
                </tr>
              </thead>
              <tbody>
                {expiringServices.map((s) => (
                  <tr key={s.id} className="border-t border-white/60 /40">
                    <td className="p-2 font-bold text-[var(--text-primary)]" data-label="مشتری">{s.customerName}</td>
                    <td className="p-2" data-label="موبایل">{toFa(s.phone || "—")}</td>
                    <td className="p-2" data-label="انقضا">{faDate(s.expiresAt)}</td>
                    <td className="p-2" data-label="مبلغ">{toman(s.totalPrice)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* تب‌ها */}
      <div className="flex flex-wrap items-center gap-2">
        {TABS.map((t) => (
          <button
            key={t.key}
            type="button"
            onClick={() => setTab(t.key)}
            className={`rounded-lg px-3 py-1.5 text-xs font-bold transition ${
              tab === t.key
                ? "brand-gradient text-white"
                : "bg-[var(--bg-raised)] text-[var(--text-primary)] hover:bg-[var(--surface-2)]"
            }`}
          >
            {t.label}
          </button>
        ))}
        <button type="button" onClick={exportCsv} className="ms-auto rounded-lg bg-[var(--bg-raised)] px-3 py-1.5 text-xs font-bold text-[var(--text-primary)] hover:bg-[var(--surface-2)]">
          ⬇ خروجی CSV
        </button>
        <button type="button" onClick={() => window.print()} className="rounded-lg bg-[var(--bg-raised)] px-3 py-1.5 text-xs font-bold text-[var(--text-primary)] hover:bg-[var(--surface-2)]">
          🖨 چاپ
        </button>
      </div>

      {/* ---- نمای کلی ---- */}
      {tab === "overview" && (
        <div className="space-y-4">
          <div className="glass card p-4">
            <p className="mb-3 text-sm font-black text-[var(--text-primary)]">روند روزانه</p>
            <ResponsiveContainer width="100%" height={260}>
              <AreaChart data={trendData}>
                <defs>
                  <linearGradient id="gRev" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#6366f1" stopOpacity={0.35} />
                    <stop offset="100%" stopColor="#6366f1" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid stroke={neutrals.grid} strokeDasharray="3 3" />
                <XAxis dataKey="date" tick={{ fontSize: 10, fill: neutrals.axisLabel }} interval="preserveStartEnd" />
                <YAxis tick={{ fontSize: 10, fill: neutrals.axisLabel }} width={44} />
                <Tooltip formatter={(v) => num(Number(v ?? 0))} />
                <Area type="monotone" dataKey="بازدید" stroke="#06b6d4" fill="url(#gRev)" strokeWidth={2} />
                <Area type="monotone" dataKey="سفارش" stroke="#6366f1" fill="url(#gRev)" strokeWidth={2} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
          <div className="grid gap-4 @3xl:grid-cols-2">
            <div className="glass card p-4">
              <p className="mb-3 text-sm font-black text-[var(--text-primary)]">قیف فروش</p>
              <FunnelView funnel={data.funnel} />
            </div>
            <div className="glass card p-4">
              <p className="mb-3 text-sm font-black text-[var(--text-primary)]">جدید در برابر بازگشتی</p>
              <ResponsiveContainer width="100%" height={220}>
                <PieChart>
                  <Pie data={[{ name: "بازگشتی", value: data.newVsReturning.returning }, { name: "جدید", value: data.newVsReturning.new }]} dataKey="value" outerRadius={80} label={(e: { name?: string }) => e.name ?? ""}>
                    <Cell fill={BRAND[0]} />
                    <Cell fill={BRAND[1]} />
                  </Pie>
                  <Legend />
                  <Tooltip formatter={(v) => num(Number(v ?? 0))} />
                </PieChart>
              </ResponsiveContainer>
            </div>
          </div>
          <HeatmapCard heat={data.heatmap} neutrals={neutrals} />
        </div>
      )}

      {/* ---- درآمد ---- */}
      {tab === "revenue" && (
        <div className="space-y-4">
          <div className="glass card p-4">
            <p className="mb-3 text-sm font-black text-[var(--text-primary)]">درآمد روزانه</p>
            <ResponsiveContainer width="100%" height={280}>
              <AreaChart data={trendData}>
                <defs>
                  <linearGradient id="gRev2" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#10b981" stopOpacity={0.35} />
                    <stop offset="100%" stopColor="#10b981" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid stroke={neutrals.grid} strokeDasharray="3 3" />
                <XAxis dataKey="date" tick={{ fontSize: 10, fill: neutrals.axisLabel }} interval="preserveStartEnd" />
                <YAxis tick={{ fontSize: 10, fill: neutrals.axisLabel }} width={70} tickFormatter={(v: number) => num(v)} />
                <Tooltip formatter={(v) => toman(Number(v ?? 0))} />
                <Area type="monotone" dataKey="درآمد" stroke="#10b981" fill="url(#gRev2)" strokeWidth={2} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
          <div className="grid gap-4 @3xl:grid-cols-2">
            <div className="glass card p-4">
              <p className="mb-3 text-sm font-black text-[var(--text-primary)]">درآمد تجمعی</p>
              <ResponsiveContainer width="100%" height={240}>
                <LineChart data={cumRevenue}>
                  <CartesianGrid stroke={neutrals.grid} strokeDasharray="3 3" />
                  <XAxis dataKey="date" tick={{ fontSize: 10, fill: neutrals.axisLabel }} interval="preserveStartEnd" />
                  <YAxis tick={{ fontSize: 10, fill: neutrals.axisLabel }} width={70} tickFormatter={(v: number) => num(v)} />
                  <Tooltip formatter={(v) => toman(Number(v ?? 0))} />
                  <Line type="monotone" dataKey="درآمد تجمعی" stroke="#6366f1" strokeWidth={2} dot={false} />
                </LineChart>
              </ResponsiveContainer>
            </div>
            <div className="glass card p-4">
              <p className="mb-3 text-sm font-black text-[var(--text-primary)]">سهم هر محصول از درآمد</p>
              <ResponsiveContainer width="100%" height={240}>
                <PieChart>
                  <Pie data={data.revenueByProduct} dataKey="value" nameKey="label" outerRadius={80}>
                    {data.revenueByProduct.map((_, i) => (
                      <Cell key={i} fill={BRAND[i % BRAND.length]} />
                    ))}
                  </Pie>
                  <Legend />
                  <Tooltip formatter={(v) => toman(Number(v ?? 0))} />
                </PieChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      )}

      {/* ---- فروش و سفارش‌ها ---- */}
      {tab === "orders" && (
        <div className="space-y-4">
          <div className="glass card p-4">
            <p className="mb-3 text-sm font-black text-[var(--text-primary)]">سفارش‌ها و پرداخت‌های روزانه</p>
            <ResponsiveContainer width="100%" height={260}>
              <BarChart data={trendData}>
                <CartesianGrid stroke={neutrals.grid} strokeDasharray="3 3" />
                <XAxis dataKey="date" tick={{ fontSize: 10, fill: neutrals.axisLabel }} interval="preserveStartEnd" />
                <YAxis tick={{ fontSize: 10, fill: neutrals.axisLabel }} width={44} />
                <Tooltip />
                <Legend />
                <Bar dataKey="سفارش" fill="#6366f1" radius={[4, 4, 0, 0]} />
                <Bar dataKey="پرداخت‌شده" fill="#10b981" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
          <div className="glass card p-4">
            <p className="mb-3 text-sm font-black text-[var(--text-primary)]">قیف تبدیل</p>
            <FunnelView funnel={data.funnel} />
          </div>
        </div>
      )}

      {/* ---- مشتریان ---- */}
      {tab === "customers" && (
        <div className="space-y-4">
          <div className="glass card p-4">
            <p className="mb-3 text-sm font-black text-[var(--text-primary)]">رشد تجمعی کاربران</p>
            <ResponsiveContainer width="100%" height={260}>
              <AreaChart data={data.userGrowth.map((g) => ({ date: dayLabel(g.date), "کل کاربران": g.total }))}>
                <defs>
                  <linearGradient id="gUsers" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#8b5cf6" stopOpacity={0.35} />
                    <stop offset="100%" stopColor="#8b5cf6" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid stroke={neutrals.grid} strokeDasharray="3 3" />
                <XAxis dataKey="date" tick={{ fontSize: 10, fill: neutrals.axisLabel }} interval="preserveStartEnd" />
                <YAxis tick={{ fontSize: 10, fill: neutrals.axisLabel }} width={44} />
                <Tooltip formatter={(v) => num(Number(v ?? 0))} />
                <Area type="monotone" dataKey="کل کاربران" stroke="#8b5cf6" fill="url(#gUsers)" strokeWidth={2} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
          <div className="glass card p-4">
            <p className="mb-3 text-sm font-black text-[var(--text-primary)]">کاربران جدید روزانه</p>
            <ResponsiveContainer width="100%" height={220}>
              <BarChart data={trendData}>
                <CartesianGrid stroke={neutrals.grid} strokeDasharray="3 3" />
                <XAxis dataKey="date" tick={{ fontSize: 10, fill: neutrals.axisLabel }} interval="preserveStartEnd" />
                <YAxis tick={{ fontSize: 10, fill: neutrals.axisLabel }} width={44} />
                <Tooltip formatter={(v) => num(Number(v ?? 0))} />
                <Bar dataKey="کاربر جدید" fill="#06b6d4" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      {/* ---- ترافیک سایت ---- */}
      {tab === "traffic" && (
        <div className="space-y-4">
          <div className="glass card p-4">
            <p className="mb-3 text-sm font-black text-[var(--text-primary)]">بازدید و بازدیدکننده‌ی یکتا</p>
            <ResponsiveContainer width="100%" height={260}>
              <AreaChart data={trendData}>
                <CartesianGrid stroke={neutrals.grid} strokeDasharray="3 3" />
                <XAxis dataKey="date" tick={{ fontSize: 10, fill: neutrals.axisLabel }} interval="preserveStartEnd" />
                <YAxis tick={{ fontSize: 10, fill: neutrals.axisLabel }} width={44} />
                <Tooltip formatter={(v) => num(Number(v ?? 0))} />
                <Legend />
                <Area type="monotone" dataKey="بازدید" stroke="#06b6d4" fill="#06b6d4" fillOpacity={0.08} strokeWidth={2} />
                <Area type="monotone" dataKey="یکتا" stroke="#6366f1" fill="#6366f1" fillOpacity={0.08} strokeWidth={2} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
          <div className="grid gap-4 @3xl:grid-cols-3">
            <BreakdownList title="منابع ورودی" items={data.sources} />
            <BreakdownList title="پربین‌ترین صفحات" items={data.topPages} />
            <BreakdownList title="ارجاع‌دهنده‌ها" items={data.topReferrers} />
          </div>
          <div className="grid gap-4 @3xl:grid-cols-3">
            <BreakdownList title="دستگاه" items={data.devices} />
            <BreakdownList title="کشور" items={data.countries} />
            <BreakdownList title="مرورگر/OS" items={[]} />
          </div>
        </div>
      )}

      {/* ---- پشتیبانی ---- */}
      {tab === "support" && (
        <div className="space-y-4">
          <div className="glass card p-4">
            <p className="mb-3 text-sm font-black text-[var(--text-primary)]">تیکت‌های جدید و بسته‌شده</p>
            <ResponsiveContainer width="100%" height={240}>
              <BarChart data={trendData}>
                <CartesianGrid stroke={neutrals.grid} strokeDasharray="3 3" />
                <XAxis dataKey="date" tick={{ fontSize: 10, fill: neutrals.axisLabel }} interval="preserveStartEnd" />
                <YAxis tick={{ fontSize: 10, fill: neutrals.axisLabel }} width={44} />
                <Tooltip formatter={(v) => num(Number(v ?? 0))} />
                <Legend />
                <Bar dataKey="تیکت جدید" fill="#f59e0b" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
          <div className="grid gap-4 @3xl:grid-cols-2">
            <div className="glass card p-4">
              <p className="text-xs text-[var(--text-tertiary)]">میانه‌ی زمان اولین پاسخ</p>
              <p className="mt-1 text-lg font-black text-[var(--text-primary)]">
                {medianOf(data.days.map((d) => d.firstReplySecondsMedian)) === null
                  ? "—"
                  : `${toFa(Math.round(medianOf(data.days.map((d) => d.firstReplySecondsMedian))! / 60))} دقیقه`}
              </p>
              <p className="mt-3 text-xs text-[var(--text-tertiary)]">میانه‌ی زمان حل</p>
              <p className="mt-1 text-lg font-black text-[var(--text-primary)]">
                {medianOf(data.days.map((d) => d.resolveSecondsMedian)) === null
                  ? "—"
                  : `${toFa(Math.round(medianOf(data.days.map((d) => d.resolveSecondsMedian))! / 3600 * 10) / 10)} ساعت`}
              </p>
            </div>
            <div className="glass card p-4">
              <p className="mb-3 text-sm font-black text-[var(--text-primary)]">توزیع وضعیت تیکت‌ها</p>
              <ResponsiveContainer width="100%" height={200}>
                <PieChart>
                  <Pie
                    data={[
                      { name: "بسته‌شده", value: data.days.reduce((a, d) => a + d.closedTickets, 0) },
                      { name: "باز/در جریان", value: data.days.reduce((a, d) => a + d.newTickets, 0) - data.days.reduce((a, d) => a + d.closedTickets, 0) },
                    ]}
                    dataKey="value"
                    outerRadius={70}
                    label={(e: { name?: string }) => e.name ?? ""}
                  >
                    <Cell fill={BRAND[4]} />
                    <Cell fill={BRAND[2]} />
                  </Pie>
                  <Legend />
                  <Tooltip formatter={(v) => num(Number(v ?? 0))} />
                </PieChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function FunnelView({ funnel }: { funnel: AnalyticsData["funnel"] }) {
  const max = Math.max(...funnel.map((f) => f.value), 1);
  return (
    <div className="space-y-2">
      {funnel.map((f, i) => (
        <div key={f.key}>
          <div className="flex items-center justify-between text-xs">
            <span className="font-bold text-[var(--text-primary)]">{f.label}</span>
            <span className="text-[var(--text-tertiary)]">
              {num(f.value)}
              {i > 0 ? ` — ${toFa(f.convFromPrev)}٪ از مرحله قبل` : ""}
            </span>
          </div>
          <div className="mt-1 h-3 overflow-hidden rounded-full bg-[var(--surface-2)]/60">
            <div
              className="h-full brand-gradient rounded-full transition-all"
              style={{ width: `${Math.max(4, (f.value / max) * 100)}%` }}
            />
          </div>
        </div>
      ))}
    </div>
  );
}

function HeatmapCard({
  heat,
  neutrals,
}: {
  heat: AnalyticsData["heatmap"];
  neutrals: { grid: string; axisLabel: string };
}) {
  const DOW = ["دو", "سه", "چهار", "پنج", "جمعه", "شنبه", "یک"];
  const max = Math.max(...heat.map((c) => c.orders + c.visits), 1);
  const cell = (dow: number, hour: number) => {
    const found = heat.find((c) => c.dow === dow && c.hour === hour);
    const v = (found?.orders ?? 0) + (found?.visits ?? 0);
    const intensity = v / max;
    return `rgba(99,102,241,${0.08 + intensity * 0.85})`;
  };
  return (
    <div className="glass card overflow-x-auto p-4">
      <p className="mb-3 text-sm font-black text-[var(--text-primary)]">هیت‌مپ فعالیت (ساعت × روز هفته — به وقت ایران)</p>
      <table className="min-w-[640px] border-separate" style={{ borderSpacing: 2 }}>
        <thead>
          <tr>
            <th></th>
            {Array.from({ length: 24 }, (_, h) => (
              <th key={h} className="text-[8px] font-bold" style={{ color: neutrals.axisLabel }}>
                {h % 3 === 0 ? toFa(h) : ""}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {DOW.map((dLabel, i) => (
            <tr key={i}>
              <td className="pe-1 text-[10px] font-bold" style={{ color: neutrals.axisLabel }}>{dLabel}</td>
              {Array.from({ length: 24 }, (_, h) => (
                <td key={h}>
                  <div className="h-4 w-4 rounded" style={{ background: cell(i + 1, h) }} title={`${dLabel} ${toFa(h)}:00`} />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function BreakdownList({ title, items }: { title: string; items: { label: string; value: number }[] }) {
  const max = Math.max(...items.map((i) => i.value), 1);
  return (
    <div className="glass card p-4">
      <p className="mb-3 text-sm font-black text-[var(--text-primary)]">{title}</p>
      {items.length === 0 ? (
        <p className="text-xs text-[var(--text-tertiary)]">هنوز داده‌ای ثبت نشده است.</p>
      ) : (
        <div className="space-y-2">
          {items.map((i) => (
            <div key={i.label}>
              <div className="flex justify-between text-xs text-[var(--text-secondary)]">
                <span className="truncate">{i.label}</span>
                <span className="font-bold">{num(i.value)}</span>
              </div>
              <div className="mt-0.5 h-1.5 overflow-hidden rounded-full bg-[var(--surface-2)]/60">
                <div className="h-full rounded-full bg-indigo-500" style={{ width: `${(i.value / max) * 100}%` }} />
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function medianOf(values: number[]): number | null {
  const valid = values.filter((v) => v >= 0);
  if (valid.length === 0) return null;
  const sorted = [...valid].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
}
