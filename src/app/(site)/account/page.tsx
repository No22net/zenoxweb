import Link from "next/link";
import { and, desc, eq, inArray, ne } from "drizzle-orm";
import { redirect } from "next/navigation";
import { db } from "@/db";
import { orders, supportTickets, telegramBots, templates, transactions } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { ORDER_STATUS_LABELS, faDateTime, statusColor, toman } from "@/lib/format";
import StatCard from "@/components/StatCard";
import LogoutButton from "@/components/LogoutButton";
import MarketingPreferenceCard from "@/components/account/MarketingPreferenceCard";
import LivePoller from "@/components/LivePoller";

export const dynamic = "force-dynamic";

const TX_STATUS_LABELS: Record<string, string> = {
  PENDING: "در انتظار",
  SUCCESS: "موفق",
  FAILED: "ناموفق",
};

const TX_STATUS_COLORS: Record<string, string> = {
  PENDING: "bg-amber-100 dark:bg-amber-500/15 text-amber-700 dark:text-amber-300",
  SUCCESS: "bg-emerald-100 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300",
  FAILED: "bg-rose-100 dark:bg-rose-500/15 text-rose-700 dark:text-rose-300",
};

export default async function AccountPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const [rows, openTicketsCount] = await Promise.all([
    db
      .select({
        order: orders,
        templateTitle: templates.title,
        botTitle: telegramBots.title,
      })
      .from(orders)
      .leftJoin(templates, eq(orders.templateId, templates.id))
      .leftJoin(telegramBots, eq(orders.telegramBotId, telegramBots.id))
      .where(eq(orders.customerId, user.id))
      .orderBy(desc(orders.createdAt)),
    db
      .select({ id: supportTickets.id })
      .from(supportTickets)
      .where(and(eq(supportTickets.customerId, user.id), ne(supportTickets.status, "CLOSED")))
      .then((r) => r.length),
  ]);

  const orderIds = rows.map((r) => r.order.id);
  const txRows =
    orderIds.length > 0
      ? await db
          .select()
          .from(transactions)
          .where(inArray(transactions.orderId, orderIds))
          .orderBy(desc(transactions.createdAt))
          .limit(5)
      : [];

  const activeOrdersCount = rows.filter((r) => !["DELIVERED", "CANCELLED"].includes(r.order.status)).length;
  const deliveredCount = rows.filter((r) => r.order.status === "DELIVERED").length;

  const productLabel = (order: (typeof rows)[number]) => {
    if (order.order.productType === "DEPLOYMENT_ONLY") return "سرویس دیپلوی";
    if (order.order.productType === "TELEGRAM_BOT") return order.botTitle ?? "—";
    return order.templateTitle ?? "—";
  };

  return (
    <div className="space-y-6">
      {/* هر ۱۵ ثانیه وضعیت سفارش‌ها و پرداخت‌ها را بدون رفرش دستی به‌روز می‌کند */}
      <LivePoller intervalMs={15_000} />

      <header className="glass card flex flex-wrap items-center justify-between gap-4 p-6">
        <div>
          <h1 className="text-xl font-black text-[var(--text-primary)]">سلام {user.name}</h1>
          <p className="mt-1 text-xs text-[var(--text-secondary)]">
            {user.email} — {user.phone}
          </p>
          <div className="mt-2 flex gap-2 text-[11px]">
            <span
              className={`rounded-full px-2 py-1 ${user.phoneVerified ? "bg-emerald-100 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300" : "bg-amber-100 dark:bg-amber-500/15 text-amber-700 dark:text-amber-300"}`}
            >
              موبایل {user.phoneVerified ? "تایید شده" : "تایید نشده"}
            </span>
            <span
              className={`rounded-full px-2 py-1 ${user.emailVerified ? "bg-emerald-100 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300" : "bg-amber-100 dark:bg-amber-500/15 text-amber-700 dark:text-amber-300"}`}
            >
              ایمیل {user.emailVerified ? "تایید شده" : "تایید نشده"}
            </span>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {!user.phoneVerified && (
            <Link href="/verify" className="btn btn-primary">
              تایید شماره موبایل
            </Link>
          )}
          <Link href="/account/control" className="btn btn-primary">
            پنل پایش سایت
          </Link>
          <Link href="/services" className="btn btn-ghost">
            سفارش دیپلوی
          </Link>
          <Link href="/ideas" className="btn btn-ghost">
            سفارش جدید
          </Link>
          <LogoutButton />
        </div>
      </header>

      <MarketingPreferenceCard optOut={user.smsMarketingOptOut} />

      {/* نمای کلی عددی — با ورود قابلیت‌های فاز‌های بعدی (لایسنس، سئو، کیف
          پول)، کارت‌های متناظر همین‌جا اضافه می‌شوند */}
      <div className="grid grid-cols-2 gap-3 @2xl:grid-cols-4">
        <StatCard label="سفارش‌های فعال" value={activeOrdersCount} icon="pending_actions" tone="brand" />
        <StatCard label="سفارش‌های تحویل‌شده" value={deliveredCount} icon="task_alt" tone="success" />
        <StatCard label="کل سفارش‌ها" value={rows.length} icon="receipt_long" tone="neutral" />
        <StatCard
          label="تیکت‌های باز"
          value={openTicketsCount}
          icon="support_agent"
          tone={openTicketsCount > 0 ? "warning" : "neutral"}
        />
      </div>

      <section className="glass card overflow-x-auto p-6">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-sm font-bold text-[var(--text-primary)]">آخرین سفارش‌ها</h2>
          <Link href="/account/orders" className="text-xs font-bold text-[var(--brand)]">
            مشاهده همه
          </Link>
        </div>
        {rows.length === 0 ? (
          <p className="text-xs text-[var(--text-secondary)]">هنوز سفارشی ثبت نکرده‌اید.</p>
        ) : (
          <table className="data w-full min-w-[640px] table-cards">
            <thead>
              <tr>
                <th>محصول</th>
                <th>میزبانی</th>
                <th>تاریخ</th>
                <th>وضعیت</th>
                <th>مبلغ کل</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {rows.slice(0, 5).map((r) => (
                <tr key={r.order.id}>
                  <td className="font-bold text-[var(--text-primary)]" data-label="محصول">{productLabel(r)}</td>
                  <td data-label="میزبانی">{r.order.hostingPlanName || "—"}</td>
                  <td data-label="تاریخ">{faDateTime(r.order.createdAt)}</td>
                  <td data-label="وضعیت">
                    <span className={`rounded-full border px-2 py-1 text-[11px] ${statusColor(r.order.status)}`}>
                      {ORDER_STATUS_LABELS[r.order.status]}
                    </span>
                  </td>
                  <td data-label="مبلغ کل">{r.order.totalPrice ? toman(r.order.totalPrice) : "—"}</td>
                  <td>
                    <Link href={`/account/orders/${r.order.id}`} className="text-xs font-bold text-[var(--brand)]">
                      جزئیات
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      <section className="glass card overflow-x-auto p-6">
        <h2 className="mb-4 text-sm font-bold text-[var(--text-primary)]">آخرین پرداخت‌ها</h2>
        {txRows.length === 0 ? (
          <p className="text-xs text-[var(--text-secondary)]">هنوز پرداختی ثبت نشده است.</p>
        ) : (
          <table className="data w-full min-w-[560px] table-cards">
            <thead>
              <tr>
                <th>کد سفارش</th>
                <th>درگاه</th>
                <th>مبلغ</th>
                <th>وضعیت</th>
                <th>کد رهگیری</th>
                <th>تاریخ</th>
              </tr>
            </thead>
            <tbody>
              {txRows.map((tx) => (
                <tr key={tx.id}>
                  <td data-label="کد سفارش">
                    <Link
                      href={tx.orderId ? `/account/orders/${tx.orderId}` : "/account/contracts"}
                      className="font-bold text-[var(--brand)]"
                    >
                      {tx.orderId ? tx.orderId.slice(0, 8) : "پرداخت قرارداد"}
                    </Link>
                  </td>
                  <td data-label="درگاه">{tx.gateway}</td>
                  <td className="font-bold text-[var(--text-primary)]" data-label="مبلغ">{toman(tx.amount)}</td>
                  <td data-label="وضعیت">
                    <span
                      className={`rounded-full px-2 py-1 text-[11px] ${TX_STATUS_COLORS[tx.status] ?? "bg-[var(--surface-2)] text-[var(--text-secondary)]"}`}
                    >
                      {TX_STATUS_LABELS[tx.status] ?? tx.status}
                    </span>
                  </td>
                  <td className="text-[11px] text-[var(--text-tertiary)]" data-label="کد رهگیری">{tx.refId ?? "—"}</td>
                  <td className="text-[11px] text-[var(--text-tertiary)]" data-label="تاریخ">{faDateTime(tx.createdAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </div>
  );
}
