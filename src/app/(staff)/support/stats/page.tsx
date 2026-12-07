import Link from "next/link";
import { requireSupportAgent } from "@/lib/auth";
import {
  getSupportStats,
  getSupportTotals,
  previousRange,
  resolveSupportRange,
  type SupportStats,
} from "@/lib/support-stats";
import { faDate, fmtDuration, num, toFa } from "@/lib/format";
import LivePoller from "@/components/LivePoller";
import StatsRangeBar from "./StatsRangeBar";
import SupportStatsCharts, { type KpiCardData } from "./SupportStatsCharts";

export const dynamic = "force-dynamic";

export const metadata = { title: "آمار و گزارش‌ها | پنل پشتیبانی" };

type SearchParams = Promise<{ range?: string; compare?: string }>;

/**
 * «آمار و گزارش‌های پشتیبانی» — نسخه ۱.۰ (تصمیم مالک):
 *  - صفحه‌ی جدا در ناوبری پنل پشتیبانی، برای همه‌ی اعضای تیم.
 *  - بازه‌ی ۷/۳۰/۹۰ روز + سوییچ «مقایسه با دوره‌ی قبل» (درصد تغییّن KPIها).
 *  - بدون داده‌ی مالی (آمار برای همه‌ی تیم شفاف است؛ درآمد در /admin/analytics).
 *  - همه‌ی محاسبات در src/lib/support-stats.ts انجام می‌شود؛ اینجا فقط ترکیب UI.
 */

/** درصد تغیّن نسبت به دوره‌ی قبل — وقتی مبنا صفر باشد null (بج نمایش داده نمی‌شود). */
function deltaOf(cur: number | null, prev: number | null): number | null {
  if (cur === null || prev === null || prev === 0) return null;
  return Math.round(((cur - prev) / prev) * 100);
}

function buildCards(stats: SupportStats, prev: SupportStats["totals"] | null): KpiCardData[] {
  const t = stats.totals;
  return [
    {
      label: "تیکت جدید",
      value: num(t.ticketsNew),
      delta: prev ? deltaOf(t.ticketsNew, prev.ticketsNew) : null,
      spark: stats.days.map((d) => d.newTickets),
    },
    {
      label: "تیکت بسته‌شده",
      value: num(t.ticketsClosed),
      delta: prev ? deltaOf(t.ticketsClosed, prev.ticketsClosed) : null,
      hint: "پایان‌داده‌شده در همین بازه",
      spark: stats.days.map((d) => d.closedTickets),
    },
    {
      label: "میانه‌ی اولین پاسخ",
      value: fmtDuration(t.firstReplyMedianSec),
      delta: prev ? deltaOf(t.firstReplyMedianSec, prev.firstReplyMedianSec) : null,
      lowerIsBetter: true,
      hint: `میانگین: ${fmtDuration(t.firstReplyAvgSec)}`,
      spark: stats.days.map((d) => d.firstReplySec ?? 0),
    },
    {
      label: "گفتگوی چت",
      value: num(t.chatsNew),
      delta: prev ? deltaOf(t.chatsNew, prev.chatsNew) : null,
      spark: stats.days.map((d) => d.newChats),
    },
    {
      label: "مشاوره جدید",
      value: num(t.consultsNew),
      delta: prev ? deltaOf(t.consultsNew, prev.consultsNew) : null,
      hint: `${num(t.consultsDone)} پیگیری‌شده`,
      spark: stats.days.map((d) => d.newConsults),
    },
    {
      label: "تسک انجام‌شده",
      value: num(t.tasksDone),
      delta: prev ? deltaOf(t.tasksDone, prev.tasksDone) : null,
      hint: `${num(t.tasksCreated)} تسک ساخته شد`,
      spark: stats.days.map((d) => d.tasksDone),
    },
  ];
}

/** کارت‌های وضعیت لحظه‌ای — هر کدام لینک مستقیم به صفحه‌ی مدیریت خودش. */
function snapshotTiles(stats: SupportStats) {
  const s = stats.snapshot;
  return [
    { label: "تیکت بدون پاسخ", value: s.openTickets, href: "/support/tickets?status=OPEN", tone: s.openTickets > 0 ? "warn" : "ok" },
    { label: "پاسخ داده‌شده", value: s.answeredTickets, href: "/support/tickets?status=ANSWERED", tone: "neutral" },
    { label: "چت در صف", value: s.openChats, href: "/support/chat?status=OPEN", tone: s.openChats > 0 ? "warn" : "ok" },
    { label: "مشاوره جدید", value: s.openConsults, href: "/support/consultations", tone: "neutral" },
    { label: "تسک باز", value: s.openTasks, href: "/support/tasks", tone: "neutral" },
    { label: "تسک عقب‌افتاده", value: s.overdueTasks, href: "/support/tasks", tone: s.overdueTasks > 0 ? "danger" : "ok" },
  ];
}

export default async function SupportStatsPage({ searchParams }: { searchParams: SearchParams }) {
  await requireSupportAgent();
  const { range: rawRange, compare } = await searchParams;

  const range = resolveSupportRange(rawRange);
  const compareOn = compare === "1";
  const prev = previousRange(range);

  const [stats, prevTotals] = await Promise.all([
    getSupportStats(range),
    compareOn ? getSupportTotals(prev.start, prev.end) : Promise.resolve(null),
  ]);

  const cards = buildCards(stats, prevTotals);
  const tiles = snapshotTiles(stats);

  return (
    <div className="space-y-4">
      {/* آمار پویا — رفرش ملایم هر دقیقه بدون از‌دست‌رفتن اسکرول/فیلتر */}
      <LivePoller intervalMs={60_000} />

      <div className="glass card p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="eyebrow">پشتیبانی</p>
            <h1 className="display mt-1 text-2xl text-[var(--text-primary)]">آمار و گزارش‌ها</h1>
            <p className="mt-1 text-xs leading-6 text-[var(--text-secondary)]">
              بازه: {range.label} — از {faDate(range.start)} تا {faDate(new Date())}
              {compareOn ? " · با مقایسه با دوره‌ی قبل" : ""}
            </p>
          </div>
          <StatsRangeBar current={range.key} compareOn={compareOn} />
        </div>
      </div>

      {/* وضعیت لحظه‌ای — با کلیک روی هر کارت به صفحه‌ی مدیریتش می‌روید */}
      <div className="grid grid-cols-2 gap-3 @2xl:grid-cols-3 @4xl:grid-cols-6">
        {tiles.map((t) => (
          <Link
            key={t.label}
            href={t.href}
            className="card rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-raised)] p-4 transition hover-lift"
          >
            <p
              className={`text-2xl font-black ${
                t.tone === "danger"
                  ? "text-rose-600 dark:text-rose-400"
                  : t.tone === "warn"
                    ? "text-amber-600 dark:text-amber-400"
                    : "text-[var(--text-primary)]"
              }`}
            >
              {toFa(t.value)}
            </p>
            <p className="mt-0.5 text-[11px] text-[var(--text-secondary)]">{t.label}</p>
          </Link>
        ))}
      </div>

      <SupportStatsCharts stats={stats} cards={cards} compareOn={compareOn} />
    </div>
  );
}
