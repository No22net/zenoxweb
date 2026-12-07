"use client";

import { useMemo } from "react";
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
import { SERVICE_KIND_LABELS } from "@/lib/service-kinds";
import { num, toFa } from "@/lib/format";
import { useTheme } from "@/lib/use-theme";
import type { SupportStats } from "@/lib/support-stats";

/**
 * نمودارهای «آمار و گزارش‌های پشتیبانی» — نسخه ۱.۰.
 *
 * همه‌ی داده‌ها سمت سرور جمع شده‌اند (src/lib/support-stats.ts) و اینجا فقط
 * رندر می‌شوند — هم‌الگوی مرکز آمار ادمین. تقویم/فرمت فارسی، تم دارک-لایت
 * از هوک useTheme، و اعداد همیشه فارسی (قاعده‌ی سراسری پروژه).
 */

export type KpiCardData = {
  label: string;
  value: string;
  /** درصد تغیّن نسبت به دوره‌ی قبل — null یعنی مقایسه خاموش/بدون مبنا. */
  delta: number | null;
  /** برای شاخص‌هایی که کاهششان خوب است (مثل زمان پاسخ). */
  lowerIsBetter?: boolean;
  hint?: string;
  spark?: number[];
};

const BRAND = ["#6366f1", "#06b6d4", "#f59e0b", "#ec4899", "#10b981", "#8b5cf6", "#f43f5e", "#0ea5e9"];

const NEUTRALS = {
  light: { grid: "#e2e8f0", axisLabel: "#64748b" },
  dark: { grid: "#334155", axisLabel: "#94a3b8" },
} as const;

const TICKET_STATUS_LABELS: Record<string, string> = {
  OPEN: "باز (در انتظار ما)",
  ANSWERED: "پاسخ داده شده",
  CLOSED: "بسته شده",
};

const PRIORITY_LABELS: Record<string, string> = {
  LOW: "کم",
  NORMAL: "عادی",
  HIGH: "بالا",
  URGENT: "فوری",
};

// نسخه ۴.۰.۰ — برچسب‌ها از `lib/service-kinds.ts` می‌آیند تا «سئو» و
// «پشتیبانی» که به فرم مشاوره اضافه شدند، در گزارش‌ها هم نام درست داشته باشند.
const CONSULT_KIND_LABELS: Record<string, string> = SERVICE_KIND_LABELS;

const ROLE_LABELS: Record<string, string> = {
  OWNER: "مالک",
  ADMIN: "مدیر",
  SUPPORT: "کارشناس",
};

/** ثانیه → متن فارسی خوانا — از format.ts مشترک (سرور هم لازمش دارد). */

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

function KpiCard({ card }: { card: KpiCardData }) {
  // رنگ delta: برای شاخص‌های «کاهش خوب»، رشد منفی سبز می‌شود.
  const positive = card.delta !== null && (card.lowerIsBetter ? card.delta <= 0 : card.delta >= 0);
  return (
    <div className="glass card p-4">
      <p className="text-xs text-[var(--text-tertiary)]">{card.label}</p>
      <div className="mt-1 flex items-baseline gap-2">
        <p className="text-lg font-black text-[var(--text-primary)]">{card.value}</p>
        {card.delta !== null && (
          <span
            className={`rounded-md px-1.5 py-0.5 text-[10px] font-black ${
              positive
                ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-400"
                : "bg-rose-100 text-rose-700 dark:bg-rose-500/10 dark:text-rose-400"
            }`}
          >
            {card.delta >= 0 ? "▲" : "▼"} {toFa(Math.abs(card.delta))}٪
          </span>
        )}
      </div>
      {card.hint && <p className="mt-0.5 text-[10px] leading-4 text-[var(--text-tertiary)]">{card.hint}</p>}
      {card.spark && card.spark.length >= 2 && (
        <div className="mt-2">
          <Sparkline values={card.spark} color="#6366f1" />
        </div>
      )}
    </div>
  );
}

function ChartCard({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="glass card p-5">
      <h2 className="text-sm font-black text-[var(--text-primary)]">{title}</h2>
      {subtitle && <p className="mt-0.5 text-[11px] text-[var(--text-tertiary)]">{subtitle}</p>}
      <div className="mt-4">{children}</div>
    </div>
  );
}

function ChartTooltip({ active, payload, label }: { active?: boolean; payload?: { name: string; value: number | string; color: string }[]; label?: string }) {
  if (!active || !payload || payload.length === 0) return null;
  return (
    <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-raised)] px-3 py-2 text-xs shadow-lg">
      <p className="mb-1 font-bold text-[var(--text-primary)]">{label}</p>
      {payload.map((p) => (
        <p key={p.name} style={{ color: p.color }} className="font-bold">
          {p.name}: {typeof p.value === "number" ? num(p.value) : p.value}
        </p>
      ))}
    </div>
  );
}

const Empty = ({ text }: { text: string }) => (
  <p className="py-10 text-center text-xs text-[var(--text-tertiary)]">{text}</p>
);

/**
 * تکه‌ی حیاتی رندر نمودارها در صفحه‌ی RTL:
 * سوییچ‌های recharts (tick) وقتی ارث‌بر direction:rtl می‌کنند، لنگر «end» برعکس
 * عمل می‌کند و متن محور به «داخل» ناحیه رسم کشیده می‌شود — آنجا که recharts
 * میله‌ها را AFTER محور رسم می‌کند (روی برچسب‌ها)، یعنی برچسب‌ها زیر میله‌ها
 * پنهان می‌شدند. با direction:ltr روی خود متن، لنگر به درستی بیرون می‌کشد.
 */

export default function SupportStatsCharts({
  stats,
  cards,
  compareOn,
}: {
  stats: SupportStats;
  cards: KpiCardData[];
  compareOn: boolean;
}) {
  const theme = useTheme();
  const neutrals = theme === "dark" ? NEUTRALS.dark : NEUTRALS.light;

  const volumeData = useMemo(
    () =>
      stats.days.map((d) => ({
        date: dayLabel(d.date),
        "تیکت جدید": d.newTickets,
        "چت جدید": d.newChats,
        "مشاوره جدید": d.newConsults,
        "تیکت بسته‌شده": d.closedTickets,
      })),
    [stats.days],
  );

  const replyTimeData = useMemo(
    () =>
      stats.days.map((d) => ({
        date: dayLabel(d.date),
        تیکت: d.firstReplySec !== null ? Math.round((d.firstReplySec / 60) * 10) / 10 : null,
        چت: d.chatFirstReplySec !== null ? Math.round((d.chatFirstReplySec / 60) * 10) / 10 : null,
      })),
    [stats.days],
  );

  const taskData = useMemo(
    () =>
      stats.days.map((d) => ({
        date: dayLabel(d.date),
        "ساخته‌شده": d.newTasks,
        "انجام‌شده": d.tasksDone,
      })),
    [stats.days],
  );

  const statusData = useMemo(
    () =>
      stats.ticketStatus.map((s) => ({
        name: TICKET_STATUS_LABELS[s.value] ?? s.value,
        value: s.count,
      })),
    [stats.ticketStatus],
  );

  const priorityData = useMemo(
    () =>
      [...stats.ticketPriority]
        .map((p) => ({ name: PRIORITY_LABELS[p.value] ?? p.value, تیکت: p.count }))
        .sort((a, b) => b.تیکت - a.تیکت),
    [stats.ticketPriority],
  );

  const slaData = useMemo(() => {
    const { sla } = stats;
    return [
      { name: "زیر ۱ ساعت", count: sla.within1h },
      { name: "۱ تا ۴ ساعت", count: sla.within4h },
      { name: "۴ تا ۲۴ ساعت", count: sla.within24h },
      { name: "بیش از ۲۴ ساعت", count: sla.over24h },
      { name: "بدون پاسخ", count: sla.unanswered },
    ];
  }, [stats]);

  const consultKindData = useMemo(
    () =>
      stats.consultKind.map((c) => ({
        name: CONSULT_KIND_LABELS[c.value] ?? c.value,
        درخواست: c.count,
      })),
    [stats.consultKind],
  );

  const agentData = useMemo(
    () =>
      stats.agents.slice(0, 8).map((a) => ({
        name: a.name,
        "پاسخ تیکت": a.replies,
        "تسک انجام‌شده": a.tasksDone,
      })),
    [stats.agents],
  );

  const slaTotal = stats.sla.within1h + stats.sla.within4h + stats.sla.within24h + stats.sla.over24h + stats.sla.unanswered;
  const slaFastPct = slaTotal > 0 ? Math.round((stats.sla.within1h / slaTotal) * 100) : 0;
  const statusTotal = statusData.reduce((a, s) => a + s.value, 0);

  const hasVolume = volumeData.some((d) => d["تیکت جدید"] || d["چت جدید"] || d["مشاوره جدید"] || d["تیکت بسته‌شده"]);
  const hasReplyTime = replyTimeData.some((d) => d.تیکت !== null || d.چت !== null);

  return (
    <div className="space-y-4">
      {/* KPIها */}
      <div className="grid grid-cols-2 gap-3 @3xl:grid-cols-3 @4xl:grid-cols-6">
        {cards.map((c) => (
          <KpiCard key={c.label} card={c} />
        ))}
      </div>
      {compareOn && (
        <p className="text-[11px] text-[var(--text-tertiary)]">
          درصد روی کارت‌ها = تغیّن نسبت به {toFa(stats.range.days)} روز قبل‌تر (دوره‌ی قبلِ هم‌طول). رنگ سبز یعنی بهبود.
        </p>
      )}

      {/* ردیف اول: حجم کار + زمان پاسخ */}
      <div className="grid gap-4 @4xl:grid-cols-2">
        <ChartCard
          title="حجم روزانه‌ی کار"
          subtitle="چیزهایی که وارد کار پشتیبانی شده‌اند (پشته) در برابر تیکت‌های بسته‌شده (خط)"
        >
          {hasVolume ? (
            <ResponsiveContainer width="100%" height={280}>
              <AreaChart data={volumeData} margin={{ top: 5, right: 10, left: -18, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke={neutrals.grid} vertical={false} />
                <XAxis dataKey="date" tick={{ fontSize: 10, fill: neutrals.axisLabel, style: { direction: "ltr" } }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 10, fill: neutrals.axisLabel, style: { direction: "ltr" } }} axisLine={false} tickLine={false} width={40} allowDecimals={false} />
                <Tooltip content={<ChartTooltip />} cursor={{ stroke: neutrals.grid }} />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Area type="monotone" dataKey="تیکت جدید" stackId="1" stroke={BRAND[0]} fill={BRAND[0]} fillOpacity={0.25} strokeWidth={2} />
                <Area type="monotone" dataKey="چت جدید" stackId="1" stroke={BRAND[1]} fill={BRAND[1]} fillOpacity={0.25} strokeWidth={2} />
                <Area type="monotone" dataKey="مشاوره جدید" stackId="1" stroke={BRAND[3]} fill={BRAND[3]} fillOpacity={0.25} strokeWidth={2} />
                <Line type="monotone" dataKey="تیکت بسته‌شده" stroke={BRAND[4]} strokeWidth={2} dot={false} />
              </AreaChart>
            </ResponsiveContainer>
          ) : (
            <Empty text="در این بازه کاری ثبت نشده است." />
          )}
        </ChartCard>

        <ChartCard
          title="زمان اولین پاسخ (دقیقه)"
          subtitle="میانه‌ی فاصله‌ی تا اولین پاسخ تیم — کمتر = بهتر"
        >
          {hasReplyTime ? (
            <ResponsiveContainer width="100%" height={280}>
              <LineChart data={replyTimeData} margin={{ top: 5, right: 10, left: -18, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke={neutrals.grid} vertical={false} />
                <XAxis dataKey="date" tick={{ fontSize: 10, fill: neutrals.axisLabel, style: { direction: "ltr" } }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 10, fill: neutrals.axisLabel, style: { direction: "ltr" } }} axisLine={false} tickLine={false} width={40} allowDecimals={false} />
                <Tooltip content={<ChartTooltip />} />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Line type="monotone" dataKey="تیکت" stroke={BRAND[0]} strokeWidth={2} dot={{ r: 2 }} connectNulls />
                <Line type="monotone" dataKey="چت" stroke={BRAND[1]} strokeWidth={2} dot={{ r: 2 }} connectNulls />
              </LineChart>
            </ResponsiveContainer>
          ) : (
            <Empty text="در این بازه پاسخی ثبت نشده است." />
          )}
        </ChartCard>
      </div>

      {/* ردیف دوم: وضعیت تیکت‌ها + اولویت + SLA */}
      <div className="grid gap-4 @4xl:grid-cols-3">
        <ChartCard title="وضعیت فعلی تیکت‌ها" subtitle="تمام تیکت‌ها، در لحظه‌ی الان">
          {statusTotal === 0 ? (
            <Empty text="هنوز تیکتی ثبت نشده است." />
          ) : (
            <div className="flex items-center gap-3">
              <ResponsiveContainer width="55%" height={200}>
                <PieChart>
                  <Pie data={statusData} dataKey="value" nameKey="name" innerRadius={48} outerRadius={80} paddingAngle={2}>
                    {statusData.map((_, i) => (
                      <Cell key={i} fill={BRAND[i % BRAND.length]} />
                    ))}
                  </Pie>
                  <Tooltip content={<ChartTooltip />} />
                </PieChart>
              </ResponsiveContainer>
              <div className="min-w-0 flex-1 space-y-2">
                {statusData.map((s, i) => (
                  <div key={s.name} className="flex items-center gap-2 text-xs">
                    <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: BRAND[i % BRAND.length] }} />
                    <span className="min-w-0 truncate text-[var(--text-secondary)]">{s.name}</span>
                    <span className="ms-auto font-black text-[var(--text-primary)]">{num(s.value)}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </ChartCard>

        <ChartCard title="اولویت تیکت‌های جدید" subtitle="تیکت‌های ساخته‌شده در این بازه">
          {priorityData.length === 0 ? (
            <Empty text="تیکت جدیدی در این بازه نیست." />
          ) : (
            <ResponsiveContainer width="100%" height={200}>
              <BarChart data={priorityData} margin={{ top: 5, right: 10, left: -22, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke={neutrals.grid} vertical={false} />
                <XAxis dataKey="name" tick={{ fontSize: 10, fill: neutrals.axisLabel, style: { direction: "ltr" } }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 10, fill: neutrals.axisLabel, style: { direction: "ltr" } }} axisLine={false} tickLine={false} width={40} allowDecimals={false} />
                <Tooltip content={<ChartTooltip />} cursor={{ fill: "var(--surface-hover)" }} />
                <Bar dataKey="تیکت" radius={[6, 6, 0, 0]}>
                  {priorityData.map((_, i) => (
                    <Cell key={i} fill={BRAND[(i + 2) % BRAND.length]} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          )}
        </ChartCard>

        <ChartCard
          title="سرعت پاسخ‌گویی (SLA)"
          subtitle={`از ${num(slaTotal)} تیکت این بازه — ${toFa(slaFastPct)}٪ زیر ۱ ساعت`}
        >
          {slaTotal === 0 ? (
            <Empty text="تیکتی در این بازه ثبت نشده است." />
          ) : (
            <ResponsiveContainer width="100%" height={200}>
              <BarChart data={slaData} layout="vertical" margin={{ top: 5, right: 16, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke={neutrals.grid} horizontal={false} />
                <XAxis type="number" tick={{ fontSize: 10, fill: neutrals.axisLabel, style: { direction: "ltr" } }} axisLine={false} tickLine={false} allowDecimals={false} />
                <YAxis type="category" dataKey="name" tick={{ fontSize: 10, fill: neutrals.axisLabel, style: { direction: "ltr" } }} axisLine={false} tickLine={false} width={96} />
                <Tooltip content={<ChartTooltip />} cursor={{ fill: "var(--surface-hover)" }} />
                <Bar dataKey="count" name="تیکت" radius={[0, 6, 6, 0]}>
                  {slaData.map((_, i) => (
                    <Cell key={i} fill={i === 4 ? "#f43f5e" : BRAND[0]} fillOpacity={i === 4 ? 0.8 : 1 - i * 0.18} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          )}
        </ChartCard>
      </div>

      {/* ردیف سوم: مشاوره‌ها + تسک‌ها */}
      <div className="grid gap-4 @4xl:grid-cols-2">
        <ChartCard title="درخواست‌های مشاوره بر اساس نوع خدمت" subtitle="تیکت‌ها و چت‌ها را بخش‌های دیگر پوشش می‌دهند">
          {consultKindData.length === 0 ? (
            <Empty text="در این بازه درخواست مشاوره‌ای ثبت نشده است." />
          ) : (
            <ResponsiveContainer width="100%" height={240}>
              <BarChart data={consultKindData} layout="vertical" margin={{ top: 5, right: 16, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke={neutrals.grid} horizontal={false} />
                <XAxis type="number" tick={{ fontSize: 10, fill: neutrals.axisLabel, style: { direction: "ltr" } }} axisLine={false} tickLine={false} allowDecimals={false} />
                <YAxis type="category" dataKey="name" tick={{ fontSize: 10, fill: neutrals.axisLabel, style: { direction: "ltr" } }} axisLine={false} tickLine={false} width={104} />
                <Tooltip content={<ChartTooltip />} cursor={{ fill: "var(--surface-hover)" }} />
                <Bar dataKey="درخواست" radius={[0, 6, 6, 0]}>
                  {consultKindData.map((_, i) => (
                    <Cell key={i} fill={BRAND[(i + 1) % BRAND.length]} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          )}
        </ChartCard>

        <ChartCard
          title="جریان تسک‌ها"
          subtitle="تعداد تسک‌های ساخته‌شده در برابر انجام‌شده، به تفکیک روز"
        >
          <ResponsiveContainer width="100%" height={240}>
            <BarChart data={taskData} margin={{ top: 5, right: 10, left: -22, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke={neutrals.grid} vertical={false} />
              <XAxis dataKey="date" tick={{ fontSize: 10, fill: neutrals.axisLabel, style: { direction: "ltr" } }} axisLine={false} tickLine={false} />
              <YAxis tick={{ fontSize: 10, fill: neutrals.axisLabel, style: { direction: "ltr" } }} axisLine={false} tickLine={false} width={40} allowDecimals={false} />
              <Tooltip content={<ChartTooltip />} cursor={{ fill: "var(--surface-hover)" }} />
              <Legend wrapperStyle={{ fontSize: 11 }} />
              <Bar dataKey="ساخته‌شده" fill={BRAND[2]} radius={[4, 4, 0, 0]} />
              <Bar dataKey="انجام‌شده" fill={BRAND[4]} radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>
      </div>

      {/* ردیف چهارم: عملکرد تیم */}
      <ChartCard
        title="عملکرد اعضای تیم در این بازه"
        subtitle="پاسخ به تیکت‌ها و تسک‌های انجام‌شده — جدول کامل زیر همین نمودار است"
      >
        {agentData.length === 0 ? (
          <Empty text="در این بازه فعالیتی ثبت نشده است." />
        ) : (
          <ResponsiveContainer width="100%" height={Math.max(220, agentData.length * 44)}>
            <BarChart data={agentData} layout="vertical" margin={{ top: 5, right: 16, left: 0, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke={neutrals.grid} horizontal={false} />
              <XAxis type="number" tick={{ fontSize: 10, fill: neutrals.axisLabel, style: { direction: "ltr" } }} axisLine={false} tickLine={false} allowDecimals={false} />
              <YAxis type="category" dataKey="name" tick={{ fontSize: 11, fill: neutrals.axisLabel, style: { direction: "ltr" } }} axisLine={false} tickLine={false} width={110} />
              <Tooltip content={<ChartTooltip />} cursor={{ fill: "var(--surface-hover)" }} />
              <Legend wrapperStyle={{ fontSize: 11 }} />
              <Bar dataKey="پاسخ تیکت" fill={BRAND[0]} radius={[0, 6, 6, 0]} />
              <Bar dataKey="تسک انجام‌شده" fill={BRAND[4]} radius={[0, 6, 6, 0]} />
            </BarChart>
          </ResponsiveContainer>
        )}
      </ChartCard>

      {/* جدول کامل عملکرد */}
      <div className="glass card overflow-x-auto p-5">
        <h2 className="mb-3 text-sm font-black text-[var(--text-primary)]">جدول عملکرد تیم</h2>
        {stats.agents.length === 0 ? (
          <Empty text="در این بازه فعالیتی ثبت نشده است." />
        ) : (
          <table className="data w-full min-w-[560px] table-cards">
            <thead>
              <tr>
                <th>عضو تیم</th>
                <th>نقش</th>
                <th>پاسخ تیکت</th>
                <th>تیکت پاسخ‌گرفته</th>
                <th>تسک انجام‌شده</th>
                <th>امتیاز دوره</th>
              </tr>
            </thead>
            <tbody>
              {stats.agents.map((a) => (
                <tr key={a.userId}>
                  <td className="font-bold text-[var(--text-primary)]" data-label="عضو تیم">{a.name}</td>
                  <td className="text-xs text-[var(--text-tertiary)]" data-label="نقش">{ROLE_LABELS[a.role] ?? a.role}</td>
                  <td data-label="پاسخ تیکت">{num(a.replies)}</td>
                  <td data-label="تیکت پاسخ‌گرفته">{num(a.ticketsHandled)}</td>
                  <td data-label="تسک انجام‌شده">{num(a.tasksDone)}</td>
                  <td className={a.points < 0 ? "text-rose-600" : "text-[var(--brand)]"} data-label="امتیاز دوره">
                    {a.points > 0 ? "+" : ""}
                    {num(a.points)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
