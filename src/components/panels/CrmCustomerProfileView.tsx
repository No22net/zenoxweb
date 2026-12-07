import Link from "next/link";
import { getCustomerProfile, getCustomerTimeline } from "@/lib/crm";
import { listTasksForCrm } from "@/lib/tasks";
import { listContractsForCustomer } from "@/lib/billing";
import { toman, faDateTime, faDate, ORDER_STATUS_LABELS, statusColor, toFa } from "@/lib/format";
import { INTERACTION_TYPE_LABELS } from "@/lib/crm-shared";
import LinkAccountForm from "@/components/panels/crm/LinkAccountForm";
import AddInteractionForm from "@/components/panels/crm/AddInteractionForm";
import NewCrmTaskForm from "@/components/panels/crm/NewCrmTaskForm";

export const dynamic = "force-dynamic";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

const TABS = [
  { key: "info", label: "اطلاعات" },
  { key: "orders", label: "سفارش‌ها و فاکتورها" },
  { key: "contracts", label: "قراردادها" },
  { key: "payments", label: "پرداخت‌ها" },
  { key: "tickets", label: "تیکت‌های پشتیبانی" },
  { key: "services", label: "سرویس‌های فعال" },
  { key: "tasks", label: "تسک‌های مرتبط" },
  { key: "notes", label: "یادداشت‌ها" },
  { key: "timeline", label: "تایم‌لاین" },
] as const;

type TabKey = (typeof TABS)[number]["key"];

const KIND_STYLES: Record<string, string> = {
  interaction: "bg-indigo-500",
  order_created: "bg-sky-500",
  order_status: "bg-[var(--text-tertiary)]",
  payment: "bg-emerald-500",
  ticket: "bg-amber-500",
  deal_stage: "bg-teal-500",
};

/** پروفایل ۳۶۰ درجه مشتری — نمای مشترک پنل ادمین و پنل پشتیبانی (نسخه ۲.۰.۳). */
export default async function CrmCustomerProfileView({
  id,
  searchParams,
  base,
}: {
  id: string;
  searchParams: SearchParams;
  base: "/admin/crm" | "/support/crm";
}) {
  const sp = await searchParams;
  const tabRaw = Array.isArray(sp.tab) ? (sp.tab[0] ?? "info") : (sp.tab ?? "info");
  const tab: TabKey = (TABS.find((t) => t.key === tabRaw)?.key ?? "info") as TabKey;

  const profile = await getCustomerProfile(id);
  const { customer, deals, interactions, orders, tickets, payments } = profile;
  const tasks = await listTasksForCrm({ customerRef: id });
  const timeline = tab === "timeline" ? await getCustomerTimeline(id) : [];
  // تب «قراردادها» — پیوند CRM با فضای کاری قرارداد (/support/contracts یا /admin/contracts)
  const customerContracts =
    tab === "contracts"
      ? await listContractsForCustomer({ userId: customer.linkedUserId, phone: customer.phone })
      : [];
  const contractsBase = base === "/support/crm" ? "/support/contracts" : "/admin/contracts";

  const activeServices = orders.filter((o) => ["PAID", "IN_PROGRESS", "DEPLOYED", "DELIVERED"].includes(o.status));
  const paidTotal = payments.filter((p) => p.status === "SUCCESS").reduce((s, p) => s + p.amount, 0);

  function tabHref(key: TabKey): string {
    return `${base}/customers/${id}?tab=${key}`;
  }

  return (
    <div className="space-y-4">
      {/* هدر پروفایل */}
      <div className="glass card p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-xl font-black text-[var(--text-primary)]">{customer.name}</h1>
              {customer.valueEstimate > 0 && (
                <span className="rounded-full bg-emerald-100 px-2.5 py-1 text-[11px] font-black text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300">
                  ارزش: {toman(customer.valueEstimate)}
                </span>
              )}
            </div>
            <p className="mt-1 text-xs text-[var(--text-tertiary)]">
              {customer.phone || "بدون تلفن"} {customer.email ? `— ${customer.email}` : ""}
              {customer.telegramId ? ` — @${customer.telegramId}` : ""}
            </p>
            {customer.tags.length > 0 && (
              <div className="mt-2 flex flex-wrap gap-1">
                {customer.tags.map((t) => (
                  <span key={t} className="rounded bg-[var(--surface-2)] px-1.5 py-0.5 text-[10px] text-[var(--text-secondary)]">{t}</span>
                ))}
              </div>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Link href={`${base}/customers`} className="btn btn-ghost px-3 py-1.5 text-xs">بازگشت به لیست</Link>
            {customer.linkedUserId ? (
              <span className="rounded-full bg-emerald-100 px-3 py-1 text-[11px] font-bold text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300">
                متصل به حساب کاربری
              </span>
            ) : (
              <LinkAccountForm customerId={customer.id} />
            )}
          </div>
        </div>
        {/* خلاصه‌ی آماری */}
        <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
          <div className="rounded-xl bg-[var(--bg-sunken)] p-3 text-center bg-[var(--bg-raised)]/50">
            <p className="text-lg font-black text-[var(--text-primary)]">{toFa(orders.length)}</p>
            <p className="text-[10px] text-[var(--text-tertiary)]">سفارش</p>
          </div>
          <div className="rounded-xl bg-[var(--bg-sunken)] p-3 text-center bg-[var(--bg-raised)]/50">
            <p className="text-lg font-black text-emerald-600 dark:text-emerald-400">{toman(paidTotal)}</p>
            <p className="text-[10px] text-[var(--text-tertiary)]">مجموع پرداخت موفق</p>
          </div>
          <div className="rounded-xl bg-[var(--bg-sunken)] p-3 text-center bg-[var(--bg-raised)]/50">
            <p className="text-lg font-black text-[var(--text-primary)]">{toFa(tickets.length)}</p>
            <p className="text-[10px] text-[var(--text-tertiary)]">تیکت</p>
          </div>
          <div className="rounded-xl bg-[var(--bg-sunken)] p-3 text-center bg-[var(--bg-raised)]/50">
            <p className="text-lg font-black text-[var(--text-primary)]">{toFa(activeServices.length)}</p>
            <p className="text-[10px] text-[var(--text-tertiary)]">سرویس فعال</p>
          </div>
        </div>
      </div>

      {/* تب‌ها — قابل اسکرول افقی در موبایل */}
      <div className="glass card flex gap-1 overflow-x-auto p-1.5">
        {TABS.map((t) => (
          <Link
            key={t.key}
            href={tabHref(t.key)}
            className={`whitespace-nowrap rounded-xl px-3.5 py-2 text-xs font-bold transition ${
              tab === t.key
                ? "bg-[var(--brand)] text-white"
                : "text-[var(--text-secondary)] hover:bg-[var(--bg-raised)]"
            }`}
          >
            {t.label}
          </Link>
        ))}
      </div>

      {/* محتوای تب */}
      {tab === "info" && (
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="glass card p-5">
            <h2 className="text-sm font-black text-[var(--text-primary)]">معامله‌ها</h2>
            <div className="mt-3 space-y-2">
              {deals.map((d) => (
                <div key={d.id} className="flex items-center justify-between rounded-lg border border-[var(--border-subtle-soft)] px-3 py-2 text-xs">
                  <span className="font-bold text-[var(--text-primary)]">{d.title}</span>
                  <span className="font-bold text-emerald-700 dark:text-emerald-400">{toman(d.totalAmount)}</span>
                </div>
              ))}
              {deals.length === 0 && <p className="text-xs text-[var(--text-tertiary)]">معامله‌ای ثبت نشده.</p>}
            </div>
          </div>
          <div className="glass card p-5">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-black text-[var(--text-primary)]">تعاملات اخیر</h2>
              <AddInteractionForm customerId={customer.id} />
            </div>
            <div className="mt-3 space-y-2">
              {interactions.slice(0, 6).map((i) => (
                <div key={i.id} className="rounded-lg border border-[var(--border-subtle-soft)] px-3 py-2 text-xs">
                  <p className="font-bold text-[var(--text-primary)]">
                    {INTERACTION_TYPE_LABELS[i.type as keyof typeof INTERACTION_TYPE_LABELS] ?? i.type} — {i.createdByName}
                  </p>
                  <p className="text-[var(--text-secondary)]">{i.summary}</p>
                  <p className="text-[10px] text-[var(--text-tertiary)]">{faDateTime(i.occurredAt)}</p>
                </div>
              ))}
              {interactions.length === 0 && <p className="text-xs text-[var(--text-tertiary)]">تعاملی ثبت نشده.</p>}
            </div>
          </div>
        </div>
      )}

      {tab === "orders" && (
        <div className="glass card p-5">
          <h2 className="text-sm font-black text-[var(--text-primary)]">سفارش‌های واقعی</h2>
          <div className="mt-3 space-y-2">
            {orders.map((o) => (
              <Link
                key={o.id}
                href={`/admin/orders/${o.id}`}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--border-subtle-soft)] px-3 py-2 text-xs hover:bg-[var(--bg-sunken)]"
              >
                <span className="font-bold text-[var(--text-primary)]">{o.domain || o.id.slice(0, 8)}</span>
                <span className="text-[var(--text-tertiary)]">{o.totalPrice ? toman(o.totalPrice) : "—"}</span>
                <span className="text-[var(--text-tertiary)]">{faDate(o.createdAt)}</span>
                <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${statusColor(o.status)}`}>
                  {ORDER_STATUS_LABELS[o.status] ?? o.status}
                </span>
              </Link>
            ))}
            {orders.length === 0 && (
              <p className="text-xs text-[var(--text-tertiary)]">
                {customer.linkedUserId ? "هنوز سفارشی ثبت نشده." : "برای دیدن سفارش‌های واقعی، ابتدا مشتری را به یک حساب کاربری متصل کنید."}
              </p>
            )}
          </div>
        </div>
      )}

      {tab === "contracts" && (
        <div className="glass card p-5">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-black text-[var(--text-primary)]">قراردادها و اقساط</h2>
            <Link
              href={contractsBase}
              className="text-[11px] font-bold text-[var(--brand)] hover:underline dark:text-indigo-400"
            >
              مدیریت کامل قراردادها
            </Link>
          </div>
          <div className="mt-3 space-y-2">
            {customerContracts.map((c) => (
              <Link
                key={c.id}
                href={`${contractsBase}/${c.id}`}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--border-subtle-soft)] px-3 py-2 text-xs hover:bg-[var(--bg-sunken)]"
              >
                <span className="font-bold text-[var(--text-primary)]">{c.title}</span>
                <span className="text-[var(--text-tertiary)]">{toman(c.amount)}</span>
                <span className={Number(c.paidAmount) >= Number(c.amount) ? "font-bold text-emerald-600 dark:text-emerald-400" : "text-amber-600 dark:text-amber-400"}>
                  پرداخت‌شده: {toman(c.paidAmount)}
                </span>
                <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                  c.status === "PAID"
                    ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300"
                    : c.status === "CANCELED"
                      ? "bg-rose-100 text-rose-700 dark:bg-rose-500/10 dark:text-rose-300"
                      : "bg-amber-100 text-amber-700 dark:bg-amber-500/10 dark:text-amber-300"
                }`}>
                  {c.status === "PAID" ? "تسویه شده" : c.status === "CANCELED" ? "لغو شده" : c.status === "IN_PROGRESS" ? "در حال اجرا" : c.status === "DELIVERED" ? "تحویل شده" : c.status === "APPROVED" ? "تایید شده" : c.status === "PENDING" ? "در انتظار تایید" : "پیش‌نویس"}
                </span>
                <span className="text-[var(--text-tertiary)]">{faDate(c.createdAt)}</span>
              </Link>
            ))}
            {customerContracts.length === 0 && (
              <p className="text-xs text-[var(--text-tertiary)]">
                {customer.linkedUserId || customer.phone
                  ? "هنوز قراردادی برای این مشتری ثبت نشده."
                  : "برای دیدن قراردادها، مشتری را به حساب کاربری وصل کنید یا شماره موبایل داشته باشید."}
              </p>
            )}
          </div>
        </div>
      )}

      {tab === "payments" && (
        <div className="glass card p-5">
          <h2 className="text-sm font-black text-[var(--text-primary)]">پرداخت‌ها</h2>
          <div className="mt-3 space-y-2">
            {payments.map((p) => (
              <div key={p.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--border-subtle-soft)] px-3 py-2 text-xs">
                <span className="font-bold text-emerald-700 dark:text-emerald-400">{toman(p.amount)}</span>
                <span className="text-[var(--text-tertiary)]">{p.gateway}</span>
                <span className="text-[var(--text-tertiary)]">{p.refId ? `کد: ${p.refId}` : "—"}</span>
                <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${p.status === "SUCCESS" ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300" : p.status === "PENDING" ? "bg-amber-100 text-amber-700 dark:bg-amber-500/10 dark:text-amber-300" : "bg-rose-100 text-rose-700 dark:bg-rose-500/10 dark:text-rose-300"}`}>
                  {p.status === "SUCCESS" ? "موفق" : p.status === "PENDING" ? "در انتظار" : "ناموفق"}
                </span>
                <span className="text-[var(--text-tertiary)]">{faDateTime(p.createdAt)}</span>
                <Link href={`/admin/orders/${p.orderId}`} className="text-[11px] font-bold text-[var(--brand)] hover:underline dark:text-indigo-400">سفارش</Link>
              </div>
            ))}
            {payments.length === 0 && <p className="text-xs text-[var(--text-tertiary)]">پرداختی ثبت نشده.</p>}
          </div>
        </div>
      )}

      {tab === "tickets" && (
        <div className="glass card p-5">
          <h2 className="text-sm font-black text-[var(--text-primary)]">تیکت‌های پشتیبانی</h2>
          <div className="mt-3 space-y-2">
            {tickets.map((t) => (
              <Link
                key={t.id}
                href={`/support/tickets/${t.id}`}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--border-subtle-soft)] px-3 py-2 text-xs hover:bg-[var(--bg-sunken)]"
              >
                <span className="font-bold text-[var(--text-primary)]">{t.subject}</span>
                <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${t.status === "OPEN" ? "bg-amber-100 text-amber-700 dark:bg-amber-500/10 dark:text-amber-300" : t.status === "ANSWERED" ? "bg-sky-100 text-sky-700 dark:bg-sky-500/10 dark:text-sky-300" : "bg-[var(--surface-2)] text-[var(--text-secondary)]"}`}>
                  {t.status === "OPEN" ? "باز" : t.status === "ANSWERED" ? "پاسخ داده شده" : "بسته"}
                </span>
                <span className="text-[var(--text-tertiary)]">{faDateTime(t.createdAt)}</span>
              </Link>
            ))}
            {tickets.length === 0 && <p className="text-xs text-[var(--text-tertiary)]">تیکتی ثبت نشده.</p>}
          </div>
        </div>
      )}

      {tab === "services" && (
        <div className="glass card p-5">
          <h2 className="text-sm font-black text-[var(--text-primary)]">سرویس‌های فعال</h2>
          <div className="mt-3 space-y-2">
            {activeServices.map((o) => (
              <Link
                key={o.id}
                href={`/admin/orders/${o.id}`}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--border-subtle-soft)] px-3 py-2 text-xs hover:bg-[var(--bg-sunken)]"
              >
                <span className="font-bold text-[var(--text-primary)]">{o.domain || o.id.slice(0, 8)}</span>
                <span className="text-[var(--text-tertiary)]">{o.hostingPrice > 0 ? "هاستینگ فعال" : "سرویس سفارشی"}</span>
                <span className="text-[var(--text-tertiary)]">{o.expiresAt ? `انقضا: ${faDate(o.expiresAt)}` : "بدون انقضا"}</span>
                <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${statusColor(o.status)}`}>
                  {ORDER_STATUS_LABELS[o.status] ?? o.status}
                </span>
              </Link>
            ))}
            {activeServices.length === 0 && <p className="text-xs text-[var(--text-tertiary)]">سرویس فعالی وجود ندارد.</p>}
          </div>
        </div>
      )}

      {tab === "tasks" && (
        <div className="glass card p-5">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-black text-[var(--text-primary)]">تسک‌های مرتبط</h2>
            <NewCrmTaskForm customerRef={customer.id} />
          </div>
          <div className="mt-3 space-y-2">
            {tasks.map((t) => (
              <div key={t.id} className="rounded-lg border border-[var(--border-subtle-soft)] px-3 py-2 text-xs">
                <p className="font-bold text-[var(--text-primary)]">{t.title}</p>
                <p className="text-[10px] text-[var(--text-tertiary)]">{t.dueAt ? `سررسید: ${faDateTime(t.dueAt)}` : "بدون سررسید"}</p>
              </div>
            ))}
            {tasks.length === 0 && <p className="text-xs text-[var(--text-tertiary)]">تسکی ثبت نشده.</p>}
          </div>
        </div>
      )}

      {tab === "notes" && (
        <div className="glass card p-5">
          <h2 className="text-sm font-black text-[var(--text-primary)]">یادداشت‌ها</h2>
          {customer.notes ? (
            <p className="mt-3 whitespace-pre-wrap rounded-lg bg-[var(--bg-sunken)] p-3 text-xs text-[var(--text-secondary)] bg-[var(--bg-raised)]/50">{customer.notes}</p>
          ) : (
            <p className="mt-3 text-xs text-[var(--text-tertiary)]">یادداشتی ثبت نشده — یادداشت‌ها از لیست مشتریان یا هنگام ثبت تعامل اضافه می‌شوند.</p>
          )}
        </div>
      )}

      {tab === "timeline" && (
        <div className="glass card p-5">
          <h2 className="text-sm font-black text-[var(--text-primary)]">تایم‌لاین کامل (خودکار از داده‌های واقعی)</h2>
          <div className="mt-4 space-y-4 border-r-2 border-[var(--border-subtle)] pr-4">
            {timeline.map((e, idx) => (
              <div key={`${e.kind}-${e.at.getTime()}-${idx}`} className="relative">
                <span className={`absolute -right-[22px] top-1.5 h-2.5 w-2.5 rounded-full ${KIND_STYLES[e.kind] ?? "bg-[var(--text-tertiary)]"}`} />
                <Link href={e.link} className="block rounded-lg px-2 py-1 transition hover:bg-[var(--bg-sunken)]">
                  <p className="text-xs font-bold text-[var(--text-primary)]">{e.title}</p>
                  {e.detail && <p className="text-[11px] text-[var(--text-tertiary)]">{e.detail}</p>}
                  <p className="text-[10px] text-[var(--text-tertiary)]">{faDateTime(e.at)}</p>
                </Link>
              </div>
            ))}
            {timeline.length === 0 && <p className="text-xs text-[var(--text-tertiary)]">هنوز رویدادی ثبت نشده — با اولین سفارش/تیکت/تعامل، تایم‌لاین خودکار پر می‌شود.</p>}
          </div>
        </div>
      )}
    </div>
  );
}
