
import { getCurrentUser } from "@/lib/auth";
import { hasAdminPermission } from "@/lib/permissions";
import { getAnalyticsData, ensureFreshStats, computeAlerts } from "@/lib/analytics";
import { num, toman, faDate, toFa } from "@/lib/format";
import LivePoller from "@/components/LivePoller";
import AnalyticsCharts from "./AnalyticsCharts";
import AnalyticsRangeBar from "./AnalyticsRangeBar";

export const dynamic = "force-dynamic";

/**
 * مرکز آمار و آنالیتیکس (فاز ۴).
 * نمودارها از جدول خلاصه‌ی daily_stats می‌خوانند (نه داده‌ی خام) تا بازه‌ی
 * ۹۰ روزه زیر ۲ ثانیه لود شود؛ فقط breakdownهای جزئی روی site_visits زده
 * می‌شوند. تازگی خلاصه‌ی روز جاری fire-and-forget تضمین می‌شود.
 */

type SearchParams = Promise<{ range?: string; compare?: string }>;

const RANGES: Record<string, { days: number; label: string }> = {
  today: { days: 1, label: "امروز" },
  yesterday: { days: 1, label: "دیروز" },
  "7d": { days: 7, label: "۷ روز" },
  "30d": { days: 30, label: "۳۰ روز" },
  "90d": { days: 90, label: "۹۰ روز" },
  month: { days: 0, label: "ماه جاری" },
  year: { days: 0, label: "سال جاری" },
};

/** بازه‌ی شمسی «ماه جاری» / «سال جاری» به بازه‌ی UTC میلادی */
function jalaliCurrentPeriod(kind: "month" | "year"): { start: Date; end: Date; days: number } {
  const now = new Date();
  const parts = new Intl.DateTimeFormat("en-u-ca-persian", { year: "numeric", month: "numeric", day: "numeric" }).formatToParts(now);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  const jy = Number(get("year").replace(/[^0-9]/g, ""));
  const jm = Number(get("month"));
  const jd = Number(get("day"));
  if (kind === "year") {
    // اول فروردین jy ≈ 21 مارس سال میلادی (jy + 621)؛ سال کبیسه ممکن است 20 باشد — تقریب کافی برای آمار
    const start = new Date(Date.UTC(jy + 621, 2, 21, 0, 0, 0));
    return { start, end: new Date(now.getTime() + 60_000), days: Math.max(1, Math.ceil((now.getTime() - start.getTime()) / 86_400_000)) };
  }
  // اول ماه شمسی: از اول فروردین به اندازه‌ی (jm-1)*30 روز جلو می‌رویم
  // (دقت تقویمی برای آمار روزانه کافی است؛ جدول دقیق ماه‌ها اضافه‌بار است)
  const nowruz = new Date(Date.UTC(jy + 621, 2, 21, 0, 0, 0));
  const start = new Date(nowruz.getTime() + (jm - 1) * 30 * 86_400_000);
  return { start, end: new Date(now.getTime() + 60_000), days: Math.max(1, jd) };
}

export default async function AnalyticsPage({ searchParams }: { searchParams: SearchParams }) {
  const me = await getCurrentUser();
  // دسترسی مستقل: OWNER همیشه، ادمین فقط با permission اختصاصی «analytics»
  // (قابل‌واگذاری از پنل کاربران و ادمین‌ها). آمار مالی داخل آن است، پس به‌صورت
  // پیش‌فرض به هیچ ادمینی داده نمی‌شود و مالک باید صریحاً فعالش کند.
  if (!me || (me.role !== "OWNER" && !hasAdminPermission(me, "analytics"))) {
    return (
      <div className="glass card p-6">
        <h1 className="text-lg font-black">دسترسی ندارید</h1>
        <p className="mt-2 text-sm text-[var(--text-secondary)]">این بخش فقط برای مالک و ادمین‌های دارای دسترسی سفارش‌ها است.</p>
      </div>
    );
  }

  const { range: rawRange, compare } = await searchParams;
  const rangeKey = rawRange && RANGES[rawRange] ? rawRange : "30d";
  const compareOn = compare === "1";

  const now = new Date();
  let start: Date;
  let days: number;
  if (rangeKey === "month" || rangeKey === "year") {
    const p = jalaliCurrentPeriod(rangeKey);
    start = p.start;
    days = p.days;
  } else if (rangeKey === "today") {
    start = new Date(now);
    start.setUTCHours(0, 0, 0, 0);
    days = 1;
  } else if (rangeKey === "yesterday") {
    start = new Date(now);
    start.setUTCHours(0, 0, 0, 0);
    start = new Date(start.getTime() - 86_400_000);
    days = 1;
  } else {
    days = RANGES[rangeKey].days;
    start = new Date(now.getTime() - (days - 1) * 86_400_000);
    start.setUTCHours(0, 0, 0, 0);
  }
  const end = new Date(now.getTime() + 60_000);

  void ensureFreshStats();

  const data = await getAnalyticsData(start, end, days);

  // مقایسه با دوره‌ی قبل هم‌طول — فقط وقتی سوییچ فعال است
  let prev: Awaited<ReturnType<typeof getAnalyticsData>> | null = null;
  if (compareOn) {
    const prevEnd = new Date(start.getTime() - 1);
    const prevStart = new Date(start.getTime() - days * 86_400_000);
    prev = await getAnalyticsData(prevStart, prevEnd, days);
  }

  const kpi = (label: string, value: string, prevValue?: number, currValue?: number, spark?: number[]) => ({
    label,
    value,
    delta: prev && currValue !== undefined && prevValue !== undefined && prevValue > 0
      ? Math.round(((currValue - prevValue) / prevValue) * 100)
      : null,
    spark,
  });

  const cards = [
    kpi("درآمد کل", toman(data.totals.revenue), prev?.totals.revenue, data.totals.revenue, data.days.map((d) => d.revenue)),
    kpi("تعداد سفارش", num(data.totals.orders), prev?.totals.orders, data.totals.orders, data.days.map((d) => d.ordersCount)),
    kpi("سفارش پرداخت‌شده", num(data.totals.paidOrders), prev?.totals.paidOrders, data.totals.paidOrders, data.days.map((d) => d.paidOrdersCount)),
    kpi("میانگین ارزش سفارش", toman(data.totals.aov), prev?.totals.aov, data.totals.aov),
    kpi("کاربر جدید", num(data.totals.newCustomers), prev?.totals.newCustomers, data.totals.newCustomers, data.days.map((d) => d.newCustomers)),
    kpi("بازدید", num(data.totals.visits), prev?.totals.visits, data.totals.visits, data.days.map((d) => d.visits)),
    kpi("بازدیدکننده یکتا", num(data.totals.uniqueVisitors), prev?.totals.uniqueVisitors, data.totals.uniqueVisitors),
    kpi("تیکت جدید", num(data.totals.newTickets), prev?.totals.newTickets, data.totals.newTickets),
  ];

  return (
    <div className="space-y-4">
      <LivePoller intervalMs={45_000} />
      <div className="glass card p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-black text-[var(--text-primary)]">مرکز آمار و آنالیتیکس</h1>
            <p className="mt-1 text-xs text-[var(--text-secondary)]">
              بازه: {RANGES[rangeKey].label} — از {faDate(start)} تا {faDate(now)}
              {data.liveVisitors > 0 ? ` — ${toFa(data.liveVisitors)} بازدیدکننده‌ی زنده` : ""}
            </p>
          </div>
          <AnalyticsRangeBar current={rangeKey} compareOn={compareOn} />
        </div>
      </div>

      <AnalyticsCharts
        data={data}
        cards={cards}
        alerts={computeAlerts(data.days)}
        expiringServices={data.expiringServices}
      />
    </div>
  );
}
