import Link from "next/link";
import { eq, gte } from "drizzle-orm";
import { db } from "@/db";
import { crmDeals, crmLeads, orders } from "@/db/schema";
import { getFunnelReport, getRevenueByProduct, listDueFollowUps, listUnresponsiveLeads, listCustomers } from "@/lib/crm";
import { listMyDueCrmTasks } from "@/lib/tasks";
import { getSettings } from "@/lib/settings";
import { toman, faDateTime, toFa, helperNow } from "@/lib/format";
import Icon from "@/components/Icon";
import type { SessionUser } from "@/lib/auth";
import CrmTabs from "@/components/panels/CrmTabs";
import CrmDashboardCharts from "@/components/panels/CrmDashboardCharts";
import NewLeadForm from "@/components/panels/crm/NewLeadForm";

/**
 * داشبورد CRM — نمای مشترک پنل ادمین و پنل پشتیبانی (نسخه ۲.۱ — ارتقای کاربردی).
 * base معلوم می‌کند لینک‌های داخلی به کدام ریشه بروند (/admin/crm یا /support/crm).
 *
 * تغییرات نسخه ۲.۱:
 *  - تب‌های ناوبری CrmTabs در همه‌ی زیرصفحات CRM (قبلاً از سرنخ‌ها راهی به مشتریان نبود)؛
 *  - نمودار واقعی ۳۰ روز (سرنخ/معامله/تبدیل) + ارزش معاملات به تفکیک مرحله
 *    به‌جای قیف متنی ساده (CrmDashboardCharts)؛
 *  - KPIها کلیک‌پذیر شدند و خانه‌ی خالی راهنمای اقدام (CTA) دارد؛
 *  - دکمه‌ی «سرنخ جدید» مستقیم توی سربرگ برای ثبت سریع.
 * تنظیمات CRM فقط برای ADMIN/OWNER لینک می‌شود (نقش SUPPORT لینکش را نمی‌بیند).
 */
export default async function CrmDashboardView({ me, base }: { me: SessionUser; base: "/admin/crm" | "/support/crm" }) {
  const settings = await getSettings();
  const since = new Date(helperNow() - 30 * 86_400_000);
  const [
    funnel,
    revenue,
    unresponsive,
    customers,
    myTasks,
    dueFollowUps,
    leadRows,
    dealRows,
    convRows,
  ] = await Promise.all([
    getFunnelReport(),
    getRevenueByProduct(),
    listUnresponsiveLeads(settings.crmUnresponsiveLeadDays),
    listCustomers(),
    listMyDueCrmTasks(me.id),
    listDueFollowUps(),
    // --- داده‌ی نمودار روند ۳۰ روز (تایم‌استمپ خام؛ گروه‌بندی روز به وقت تهران) ---
    db.select({ createdAt: crmLeads.createdAt }).from(crmLeads).where(gte(crmLeads.createdAt, since)),
    db.select({ createdAt: crmDeals.createdAt }).from(crmDeals).where(gte(crmDeals.createdAt, since)),
    db
      .select({ createdAt: orders.createdAt })
      .from(orders)
      .innerJoin(crmDeals, eq(crmDeals.convertedOrderId, orders.id))
      .where(gte(orders.createdAt, since)),
  ]);

  const dueCount = dueFollowUps.leads.length + dueFollowUps.deals.length;
  const isAdminLevel = me.role === "ADMIN" || me.role === "OWNER";

  const totalDeals = funnel.reduce((sum, f) => sum + f.count, 0);
  const totalPipelineValue = funnel.reduce((sum, f) => sum + f.totalAmount, 0);

  const trend = buildTrend(
    leadRows.map((r) => r.createdAt),
    dealRows.map((r) => r.createdAt),
    convRows.map((r) => r.createdAt),
  );
  const stageValues = funnel.map((f) => ({ title: f.stage.title, count: f.count, totalAmount: f.totalAmount }));

  const tasksHref = base === "/admin/crm" ? "/admin/tasks" : "/support/tasks";

  return (
    <div className="space-y-4">
      <CrmTabs base={base} active="dashboard" />

      <div className="glass card p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-black text-[var(--text-primary)]">مدیریت مشتریان (CRM)</h1>
            <p className="mt-1 text-xs text-[var(--text-tertiary)]">
              چرخه‌ی کامل مشتری از سرنخ تا پس از فروش، در یک نگاه.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <NewLeadForm />
            {isAdminLevel && (
              <Link href="/support/settings" className="btn btn-ghost text-xs">
                تنظیمات
              </Link>
            )}
          </div>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <KpiCard
          icon="groups"
          label="مشتریان"
          value={toFa(customers.length)}
          href={`${base}/customers`}
          cta={customers.length === 0 ? "ثبت اولین مشتری ←" : undefined}
        />
        <KpiCard
          icon="handshake"
          label="معامله‌های فعال"
          value={toFa(totalDeals)}
          href={`${base}/pipeline`}
          cta={totalDeals === 0 ? "اولین معامله را بسازید ←" : undefined}
        />
        <KpiCard icon="payments" label="ارزش پایپ‌لاین" value={toman(totalPipelineValue)} href={`${base}/pipeline`} />
        <KpiCard
          icon="warning"
          label="سرنخ‌های بی‌پاسخ"
          value={toFa(unresponsive.length)}
          tone={unresponsive.length > 0 ? "warn" : "default"}
          href={`${base}/leads`}
          cta={unresponsive.length > 0 ? "پیگیری کنید ←" : undefined}
        />
      </div>

      {/* نمودارهای CRM — روند ۳۰ روز + ارزش معاملات به تفکیک مرحله (جایگزین قیف متنی) */}
      <CrmDashboardCharts trend={trend} stageValues={stageValues} />

      {/* ویجت «پیگیری‌های امروز» — سرنخ/معامله‌هایی که follow_up_at سرسیدشان رسیده */}
      {dueCount > 0 && (
        <div className="glass card border-r-4 border-rose-400 p-5">
          <h2 className="text-sm font-black text-[var(--text-primary)]">⏰ پیگیری‌های امروز ({toFa(dueCount)})</h2>
          <div className="mt-3 grid gap-2 sm:grid-cols-2">
            {dueFollowUps.leads.slice(0, 5).map((l) => (
              <Link key={l.id} href={`${base}/leads`} className="flex items-center justify-between rounded-lg border border-rose-100 bg-rose-50/50 px-3 py-2 text-xs hover:bg-rose-50 dark:border-rose-500/20 dark:bg-rose-500/5">
                <span className="font-bold text-[var(--text-primary)]">سرنخ: {l.name}</span>
                <span className="text-[10px] text-[var(--text-tertiary)]">{l.phone || l.email}</span>
              </Link>
            ))}
            {dueFollowUps.deals.slice(0, 5).map((d) => (
              <Link key={d.id} href={`${base}/pipeline`} className="flex items-center justify-between rounded-lg border border-rose-100 bg-rose-50/50 px-3 py-2 text-xs hover:bg-rose-50 dark:border-rose-500/20 dark:bg-rose-500/5">
                <span className="font-bold text-[var(--text-primary)]">معامله: {d.title}</span>
                <span className="text-[10px] text-[var(--text-tertiary)]">{toman(d.totalAmount)}</span>
              </Link>
            ))}
          </div>
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="glass card p-5">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-black text-[var(--text-primary)]">تسک‌های امروز من</h2>
            <Link href={tasksHref} className="text-[11px] font-bold text-[var(--brand)] hover:underline">
              همه‌ی تسک‌ها
            </Link>
          </div>
          <div className="mt-3 space-y-2">
            {myTasks.length === 0 && (
              <div className="rounded-lg border border-dashed border-[var(--border-default)] p-4 text-center">
                <p className="text-xs text-[var(--text-tertiary)]">تسکی برای امروز ندارید.</p>
                <Link href={tasksHref} className="mt-2 inline-block text-[11px] font-bold text-[var(--brand)] hover:underline">
                  رفتن به فضای کاری تسک‌ها ←
                </Link>
              </div>
            )}
            {myTasks.map((t) => (
              <div key={t.id} className="flex items-center justify-between rounded-lg border border-[var(--border-subtle-soft)] px-3 py-2">
                <span className="text-xs font-bold text-[var(--text-primary)]">{t.title}</span>
                <span className="text-[10px] text-[var(--text-tertiary)]">{t.dueAt ? faDateTime(t.dueAt) : "بدون سررسید"}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="glass card p-5">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-black text-[var(--text-primary)]">درآمد به تفکیک محصول</h2>
            <span className="text-[10px] text-[var(--text-tertiary)]">معامله‌های تبدیل‌شده به سفارش</span>
          </div>
          <div className="mt-3 grid gap-4 sm:grid-cols-2">
            <div>
              <h3 className="text-xs font-bold text-[var(--text-tertiary)]">قالب‌های سایت</h3>
              <ul className="mt-2 space-y-1.5">
                {revenue.byTemplate.map((r) => (
                  <li key={r.id} className="flex items-center justify-between text-xs">
                    <span className="text-[var(--text-primary)]">{r.title}</span>
                    <span className="font-bold text-emerald-700 dark:text-emerald-400">{toman(r.revenue)}</span>
                  </li>
                ))}
                {revenue.byTemplate.length === 0 && <li className="text-xs text-[var(--text-tertiary)]">داده‌ای وجود ندارد.</li>}
              </ul>
            </div>
            <div>
              <h3 className="text-xs font-bold text-[var(--text-tertiary)]">ربات‌های تلگرامی</h3>
              <ul className="mt-2 space-y-1.5">
                {revenue.byTelegramBot.map((r) => (
                  <li key={r.id} className="flex items-center justify-between text-xs">
                    <span className="text-[var(--text-primary)]">{r.title}</span>
                    <span className="font-bold text-emerald-700 dark:text-emerald-400">{toman(r.revenue)}</span>
                  </li>
                ))}
                {revenue.byTelegramBot.length === 0 && (
                  <li className="text-xs text-[var(--text-tertiary)]">
                    {totalDeals === 0 ? (
                      <>
                        معامله‌ای هنوز به سفارش تبدیل نشده —{" "}
                        <Link href={`${base}/pipeline`} className="font-bold text-[var(--brand)] hover:underline">
                          از پایپ‌لاین شروع کنید ←
                        </Link>
                      </>
                    ) : (
                      "داده‌ای وجود ندارد."
                    )}
                  </li>
                )}
              </ul>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

/**
 * سری ۳۰ روز اخیر برای نمودار روند — روزها به وقت تهران (en-CA ⇒ YYYY-MM-DD)
 * گروه‌بندی می‌شوند تا با بازه‌ی KPIها و تقویم فارسی هم‌خوان باشد.
 */
function buildTrend(leadDates: Date[], dealDates: Date[], wonDates: Date[]) {
  const cells = new Map<string, { leads: number; deals: number; won: number }>();
  for (let i = 29; i >= 0; i--) {
    cells.set(tehranKey(new Date(helperNow() - i * 86_400_000)), { leads: 0, deals: 0, won: 0 });
  }
  const bump = (dates: Date[], key: "leads" | "deals" | "won") => {
    for (const d of dates) {
      const cell = cells.get(tehranKey(d));
      if (cell) cell[key] += 1;
    }
  };
  bump(leadDates, "leads");
  bump(dealDates, "deals");
  bump(wonDates, "won");
  return Array.from(cells, ([date, counts]) => ({ date, ...counts }));
}

function tehranKey(d: Date): string {
  return new Date(d).toLocaleDateString("en-CA", { timeZone: "Asia/Tehran" });
}

function KpiCard({
  icon,
  label,
  value,
  tone = "default",
  href,
  cta,
}: {
  icon: string;
  label: string;
  value: string;
  tone?: "default" | "warn";
  href?: string;
  /** متن راهنمای اقدام که فقط وقتی خانه خالی/هشدار است نمایش داده می‌شود */
  cta?: string;
}) {
  const card = (
    <div className="glass card flex h-full items-center gap-3 p-4">
      <div
        className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
          tone === "warn" ? "bg-amber-100 text-amber-700 dark:bg-amber-500/10 dark:text-amber-300" : "bg-indigo-100 text-indigo-700 dark:bg-indigo-500/10 dark:text-indigo-300"
        }`}
      >
        <Icon src={icon} size={20} />
      </div>
      <div className="min-w-0">
        <p className="text-[11px] text-[var(--text-tertiary)]">{label}</p>
        <p className="text-sm font-black text-[var(--text-primary)]">{value}</p>
        {cta && <p className="mt-0.5 truncate text-[10px] font-bold text-[var(--brand)]">{cta}</p>}
      </div>
    </div>
  );
  if (!href) return card;
  return (
    <Link href={href} className="block transition hover:-translate-y-0.5">
      {card}
    </Link>
  );
}
