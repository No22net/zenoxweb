import Link from "next/link";
import { desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { orders, telegramBots, templates } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { hasAdminPermission } from "@/lib/permissions";
import { listMyDueTasks } from "@/lib/tasks";
import { ORDER_STATUS_LABELS, faDate, num, statusColor, toman, toFa } from "@/lib/format";
import { getDashboardData, sanitizeRange, DASHBOARD_RANGE_LABELS } from "@/lib/dashboard";
import { getLatestInsight } from "@/lib/ai-insights";
import Icon from "@/components/Icon";
import LivePoller from "@/components/LivePoller";
import { Reveal, StaggerGroup, StaggerItem } from "@/components/motion/primitives";
import { AnimatedCounter } from "@/components/motion/animated-counter";
import DashboardRangePicker from "./DashboardRangePicker";
import { RevenueTrendChart, UserGrowthChart, OrderTrendChart, RevenueBySourceChart } from "./DashboardCharts";

export const dynamic = "force-dynamic";

type SearchParams = Promise<{ range?: string }>;

export default async function AdminDashboard({ searchParams }: { searchParams: SearchParams }) {
  const me = await getCurrentUser();
  // آمار فروش/درآمد اطلاعات حساس تجاری است؛ ادمینی که فقط دسترسی محدود
  // (مثلا فقط وبلاگ) دارد نباید همین ابتدای ورود به پنل این ارقام را ببیند.
  // چنین ادمینی فقط یک پیام خوش‌آمد ساده می‌بیند و از منوی سمت راست مستقیم
  // به بخش مجاز خودش می‌رود.
  const canSeeDashboard = me?.role === "OWNER" || hasAdminPermission(me, "orders");
  if (!canSeeDashboard) {
    return (
      <div className="glass card p-6">
        <h1 className="text-xl font-black text-[var(--text-primary)]">خوش آمدید{me ? `، ${me.name}` : ""}</h1>
        <p className="mt-2 text-sm text-[var(--text-secondary)]">
          از منوی کنار صفحه، به بخشی که به آن دسترسی دارید بروید.
        </p>
      </div>
    );
  }

  if (!me) return null; // TS: layout ادمین درخواست‌های ناشناس را قبلاً رد کرده است
  const { range: rawRange } = await searchParams;
  const range = sanitizeRange(rawRange);
  // علامت «عقب‌افتاده» با یک مرز زمانی ثابت در طول رندر محاسبه می‌شود، نه
  // فراخوانی مجدد Date.now() در هر ردیف. Server Component است؛ قانون purity
  // React Compiler روی body توابع async سروری اعمال نمی‌شود — disable
  // موضعیِ مستند.
  // eslint-disable-next-line react-hooks/purity
  const nowMs = Date.now();

  const [data, latest, myDueTasks, latestInsight] = await Promise.all([
    getDashboardData(range),
    db
      .select({ order: orders, template: templates.title, bot: telegramBots.title })
      .from(orders)
      .leftJoin(templates, eq(orders.templateId, templates.id))
      .leftJoin(telegramBots, eq(orders.telegramBotId, telegramBots.id))
      .orderBy(desc(orders.createdAt))
      .limit(6),
    listMyDueTasks(me.id),
    getLatestInsight(),
  ]);

  const { totals } = data;

  const cards = [
    { label: "بازدید سایت", value: num(totals.visits), icon: "visibility" },
    { label: "درخواست‌های ثبت‌شده", value: num(totals.totalOrders), icon: "receipt_long" },
    { label: "پرداخت موفق", value: num(totals.paidOrders), icon: "task_alt" },
    { label: "نرخ تبدیل", value: `${totals.conversionRate}%`, icon: "trending_up" },
    { label: "درآمد کل", value: toman(totals.revenue), icon: "payments" },
    { label: "مشتریان جدید", value: num(totals.customers), icon: "group" },
  ];

  return (
    <div className="space-y-4">
      {/* داشبورد چند کوئری موازی دارد؛ برای این‌که فشار زیادی به دیتابیس وارد
          نشود، فاصله‌ی رفرش کمی بیشتر از صفحات ساده‌تر (۲۰ ثانیه) است. */}
      <LivePoller intervalMs={20_000} />
      <div className="glass card flex flex-wrap items-center justify-between gap-3 p-6">
        <div>
          <h1 className="text-xl font-black text-[var(--text-primary)]">داشبورد هوشمند مدیریت</h1>
          <p className="mt-1 text-xs text-[var(--text-secondary)]">آمار زنده‌ی مالی، کاربران و عملکرد ZeNOxWeb</p>
        </div>
        <DashboardRangePicker current={range} />
      </div>

      <StaggerGroup className="grid gap-3 @2xl:grid-cols-2 @4xl:grid-cols-3" staggerDelay={0.05}>
        {cards.map((c) => (
          <StaggerItem key={c.label} className="glass card p-5">
            <div className="flex items-center justify-between">
              <span className="text-xs text-[var(--text-tertiary)]">{c.label}</span>
              <Icon src={c.icon} size={20} />
            </div>
            <div className="mt-2 text-lg font-black text-[var(--text-primary)]">
              <AnimatedCounter text={c.value} />
            </div>
          </StaggerItem>
        ))}
      </StaggerGroup>

      {/* نسخه ۲.۱ — دستیار هوشمند z.ai: آخرین چک ۴ ساعته */}
      {latestInsight && latestInsight.status === "SUCCESS" && (
        <div className="glass card p-5">
          <div className="flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-sm font-black text-[var(--text-primary)]">
            <span className="material-symbols text-lg text-[var(--brand)]" aria-hidden>auto_awesome</span>
            آخرین تحلیل هوش مصنوعی
          </h2>
            <Link href="/admin/ai" className="text-[11px] font-bold text-[var(--brand)] hover:underline">همه گزارش‌ها</Link>
          </div>
          <p className="mt-2 text-xs leading-6 text-[var(--text-secondary)]">{latestInsight.summary}</p>
        </div>
      )}

      {/* فاز ۳: ویجت «تسک‌های امروز و عقب‌افتاده» در داشبورد اصلی */}
      {me && myDueTasks.length > 0 && (
        <div className="glass card border-r-4 border-amber-400 p-5">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-black text-[var(--text-primary)]">⚡ تسک‌های امروز و عقب‌افتاده ({toFa(myDueTasks.length)})</h2>
            <Link href="/admin/tasks" className="text-[11px] font-bold text-[var(--brand)] hover:underline dark:text-indigo-400">مشاهده‌ی تخته</Link>
          </div>
          <div className="mt-3 grid gap-2 @2xl:grid-cols-2 @4xl:grid-cols-3">
            {myDueTasks.slice(0, 6).map((t) => (
              <div key={t.id} className="rounded-lg border border-amber-100 bg-amber-50/50 px-3 py-2 dark:border-amber-500/20 dark:bg-amber-500/5">
                <p className="truncate text-xs font-bold text-[var(--text-primary)]">{t.title}</p>
                <p className={`text-[10px] ${t.dueAt && new Date(t.dueAt).getTime() < nowMs ? "text-rose-500" : "text-[var(--text-tertiary)]"}`}>
                  {t.dueAt ? `سررسید: ${faDate(t.dueAt)}` : "بدون سررسید"}
                </p>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="grid gap-4 @4xl:grid-cols-2">
        <Reveal as="section" className="glass card p-6">
          <h2 className="mb-4 text-sm font-bold text-[var(--text-primary)]">
            روند درآمد <span className="font-normal text-[var(--text-tertiary)]">— {DASHBOARD_RANGE_LABELS[range]}</span>
          </h2>
          <RevenueTrendChart data={data.revenueTrend} />
        </Reveal>

        <Reveal as="section" delay={0.06} className="glass card p-6">
          <h2 className="mb-4 text-sm font-bold text-[var(--text-primary)]">درآمد تفکیک‌شده به تفکیک منبع</h2>
          <RevenueBySourceChart data={data.revenueBySource} />
        </Reveal>

        <Reveal as="section" delay={0.1} className="glass card p-6">
          <h2 className="mb-4 text-sm font-bold text-[var(--text-primary)]">رشد کاربران جدید</h2>
          <UserGrowthChart data={data.userTrend} />
        </Reveal>

        <Reveal as="section" delay={0.14} className="glass card p-6">
          <h2 className="mb-4 text-sm font-bold text-[var(--text-primary)]">تعداد سفارش‌ها در طول زمان</h2>
          <OrderTrendChart data={data.orderTrend} />
        </Reveal>
      </div>

      <div className="grid gap-4 @4xl:grid-cols-2">
        <Reveal as="section" delay={0.16} className="glass card p-6">
          <h2 className="mb-4 text-sm font-bold text-[var(--text-primary)]">درآمد بر اساس پلن سرور</h2>
          <div className="space-y-2">
            {data.revenueByPlan.length === 0 && <p className="text-xs text-[var(--text-tertiary)]">هنوز فروشی ثبت نشده.</p>}
            {data.revenueByPlan.map((r) => (
              <div key={r.plan} className="flex items-center justify-between rounded-xl bg-[var(--glass-soft-bg)] px-3 py-2 text-xs">
                <span className="text-[var(--text-primary)]">{r.plan}</span>
                <span className="font-bold text-[var(--text-primary)]">
                  {toman(r.sum)} ({num(r.count)} سفارش)
                </span>
              </div>
            ))}
          </div>
        </Reveal>

        <Reveal as="section" delay={0.2} className="glass card p-6">
          <h2 className="mb-4 text-sm font-bold text-[var(--text-primary)]">پرفروش‌ترین قالب‌ها</h2>
          <div className="space-y-2">
            {data.bestSellers.map((b) => (
              <div key={b.title} className="flex items-center justify-between rounded-xl bg-[var(--glass-soft-bg)] px-3 py-2 text-xs">
                <span className="text-[var(--text-primary)]">{b.title}</span>
                <span className="font-bold text-[var(--text-primary)]">{num(b.count)} سفارش</span>
              </div>
            ))}
            {data.bestSellers.length === 0 && <p className="text-xs text-[var(--text-tertiary)]">داده‌ای موجود نیست.</p>}
          </div>
        </Reveal>
      </div>

      <Reveal as="section" delay={0.24} className="glass card overflow-x-auto p-6">
        <h2 className="mb-4 text-sm font-bold text-[var(--text-primary)]">آخرین سفارش‌ها</h2>
        <table className="data w-full min-w-[620px] table-cards">
          <thead>
            <tr>
              <th>قالب</th>
              <th>تاریخ</th>
              <th>وضعیت</th>
              <th>مبلغ</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {latest.map((l) => (
              <tr key={l.order.id}>
                <td className="font-bold text-[var(--text-primary)]" data-label="قالب">
                  {l.order.productType === "TELEGRAM_BOT"
                    ? l.bot
                    : l.order.productType === "DEPLOYMENT_ONLY"
                      ? "فقط دیپلوی"
                      : l.template}
                </td>
                <td data-label="تاریخ">{faDate(l.order.createdAt)}</td>
                <td data-label="وضعیت">
                  <span className={`rounded-full border px-2 py-1 text-[11px] ${statusColor(l.order.status)}`}>
                    {ORDER_STATUS_LABELS[l.order.status]}
                  </span>
                </td>
                <td data-label="مبلغ">{l.order.totalPrice ? toman(l.order.totalPrice) : "—"}</td>
                <td>
                  <Link href={`/admin/orders/${l.order.id}`} className="text-xs font-bold text-[var(--brand)]">
                    مدیریت
                  </Link>
                </td>
              </tr>
            ))}
            {latest.length === 0 && (
              <tr>
                <td colSpan={5} className="text-xs text-[var(--text-tertiary)]">
                  سفارشی ثبت نشده است.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </Reveal>
    </div>
  );
}
