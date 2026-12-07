import Link from "next/link";
import { redirect } from "next/navigation";
import { asc, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { contractInstallments, contracts, invoices, users } from "@/db/schema";
import { getCurrentUser, canAccessContractWorkspace } from "@/lib/auth";
import { faDate, num, toFa, toman, helperNow } from "@/lib/format";
import LivePoller from "@/components/LivePoller";
import FeedbackForm from "@/components/admin/FeedbackForm";
import {
  archiveContractAction,
  restoreContractAction,
  setContractStatusAction,
} from "@/app/actions/contracts";

export const dynamic = "force-dynamic";

export const metadata = { title: "مدیریت قراردادها | پنل ادمین" };

const STATUS: Record<string, { label: string; cls: string }> = {
  DRAFT: { label: "پیش‌نویس", cls: "bg-slate-100 text-slate-700 dark:bg-slate-500/15 dark:text-slate-300" },
  PENDING: { label: "در انتظار تایید", cls: "bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300" },
  APPROVED: { label: "تایید شده", cls: "bg-sky-100 text-sky-700 dark:bg-sky-500/15 dark:text-sky-300" },
  PARTIALLY_PAID: { label: "در حال پرداخت", cls: "bg-indigo-100 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300" },
  PAID: { label: "تسویه شده", cls: "bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300" },
  IN_PROGRESS: { label: "در حال اجرا", cls: "bg-violet-100 text-violet-700 dark:bg-violet-500/15 dark:text-violet-300" },
  DELIVERED: { label: "تحویل شده", cls: "bg-green-100 text-green-700 dark:bg-green-500/15 dark:text-green-300" },
  CANCELED: { label: "لغو شده", cls: "bg-rose-100 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300" },
};

export default async function AdminContractsPage({
  workspace,
  searchParams,
}: {
  workspace?: "admin" | "support";
  searchParams?: Promise<{ archived?: string }>;
} = {}) {
  const me = await getCurrentUser();
  if (!me || !canAccessContractWorkspace(me)) redirect("/admin");
  // فضای کاری پشتیبانی همین صفحه را از /support/contracts رندر می‌کند؛ لینک‌ها
  // بر اساس فضای رندرشده ساخته می‌شوند (SUPPORT اصلاً به /admin دسترسی ندارد).
  const isSupport = workspace === "support" || me.role === "SUPPORT";
  const base = isSupport ? "/support/contracts" : "/admin/contracts";
  const showArchived = (await searchParams)?.archived === "1";

  const rows = await db
    .select({ contract: contracts, customer: users })
    .from(contracts)
    .leftJoin(users, eq(contracts.userId, users.id))
    .orderBy(asc(contracts.createdAt));

  const contractIds = rows.map((r) => r.contract.id);
  const [instRows, unpaidInvoices] =
    contractIds.length > 0
      ? await Promise.all([
          db.select().from(contractInstallments).where(inArray(contractInstallments.contractId, contractIds)),
          db.select({ contractId: invoices.contractId }).from(invoices).where(eq(invoices.status, "UNPAID")),
        ])
      : [[], []];

  // قسط‌های عقب‌افتاده (سررسید گذشته و پرداخت‌نشده)
  const now = helperNow();
  const overdue = instRows.filter(
    (i) => i.status === "PENDING" && i.dueDate && new Date(i.dueDate).getTime() < now,
  );

  // لیست فروش فقط قراردادهای غیربایگانی‌شده را نشان می‌دهد؛ بایگانی صرفاً یک
  // زمان‌مهر است و هیچ داده یا فاکتوری را حذف نمی‌کند.
  const archivedCount = rows.filter((r) => Boolean(r.contract.archivedAt)).length;
  const visibleRows = rows.filter((r) => (showArchived ? Boolean(r.contract.archivedAt) : !r.contract.archivedAt));

  const active = rows.filter((r) => !["CANCELED"].includes(r.contract.status));
  const totalValue = active.reduce((t, r) => t + Number(r.contract.amount), 0);
  const totalPaid = active.reduce((t, r) => t + Number(r.contract.paidAmount), 0);
  const outstanding = Math.max(0, totalValue - totalPaid);

  return (
    <div className="space-y-4">
      <LivePoller intervalMs={20_000} />

      <div className="glass card flex flex-wrap items-center justify-between gap-3 p-6">
        <div>
          <h1 className="text-xl font-black text-[var(--text-primary)]">مدیریت قراردادها</h1>
          <p className="mt-1 text-xs leading-6 text-[var(--text-secondary)]">
            ثبت قرارداد بعد از مشاوره: مبلغ، فایل PDF، اقساط و لینک پرداخت — روی حساب کاربری مشتری. با اولین
            پرداخت، سفارش اجرا به‌صورت خودکار ساخته می‌شود.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link
            href={showArchived ? base : `${base}?archived=1`}
            className={showArchived ? "btn btn-primary text-xs" : "btn btn-ghost text-xs"}
          >
            {showArchived ? "بازگشت به لیست فروش" : `بایگانی (${toFa(archivedCount)})`}
          </Link>
          {!isSupport && (
            <Link href="/admin/finance" className="btn btn-ghost">
              داشبورد مالی
            </Link>
          )}
          <Link href={`${base}/new`} className="btn btn-primary">
            ثبت قرارداد جدید
          </Link>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 @4xl:grid-cols-4">
        <div className="glass card p-4">
          <p className="text-[11px] text-[var(--text-tertiary)]">ارزش کل قراردادهای فعال</p>
          <p className="stat-number mt-1 text-lg text-[var(--text-primary)]">{toman(totalValue)}</p>
        </div>
        <div className="glass card p-4">
          <p className="text-[11px] text-[var(--text-tertiary)]">وصول‌شده</p>
          <p className="stat-number mt-1 text-lg text-emerald-600">{toman(totalPaid)}</p>
        </div>
        <div className="glass card p-4">
          <p className="text-[11px] text-[var(--text-tertiary)]">باقی‌مانده (طلب)</p>
          <p className="stat-number mt-1 text-lg text-amber-600">{toman(outstanding)}</p>
        </div>
        <div className="glass card p-4">
          <p className="text-[11px] text-[var(--text-tertiary)]">اقساط عقب‌افتاده</p>
          <p className={`stat-number mt-1 text-lg ${overdue.length > 0 ? "text-rose-600" : "text-emerald-600"}`}>
            {num(overdue.length)}
          </p>
        </div>
      </div>

      <section className="glass card overflow-x-auto p-6">
        {visibleRows.length === 0 ? (
          <div className="space-y-3 py-8 text-center">
            <p className="text-sm font-black text-[var(--text-primary)]">
              {showArchived ? "بایگانی خالی است" : "هنوز قراردادی ثبت نشده است"}
            </p>
            <p className="text-xs text-[var(--text-secondary)]">
              {showArchived
                ? "هر قراردادی که از لیست فروش بایگانی کنید، همین‌جا نگه داشته می‌شود."
                : "اولین قرارداد خود را بعد از مشاوره ثبت کنید تا لینک تایید و پرداخت برای مشتری ارسال شود."}
            </p>
            {!showArchived && (
              <Link href={`${base}/new`} className="btn btn-primary mx-auto">
                ثبت قرارداد جدید
              </Link>
            )}
          </div>
        ) : (
          <table className="data w-full min-w-[900px] table-cards">
            <thead>
              <tr>
                <th>شماره</th>
                <th>مشتری</th>
                <th>عنوان</th>
                <th>مبلغ کل</th>
                <th>پرداخت‌شده</th>
                <th>اقساط</th>
                <th>وضعیت</th>
                <th>تاریخ</th>
                <th>اقدام</th>
              </tr>
            </thead>
            <tbody>
              {visibleRows
                .slice()
                .reverse()
                .map(({ contract, customer }) => {
                  const st = STATUS[contract.status] ?? STATUS.DRAFT;
                  const insts = instRows.filter((i) => i.contractId === contract.id);
                  const paidCount = insts.filter((i) => i.status === "PAID").length;
                  const hasOpenInvoice = unpaidInvoices.some((i) => i.contractId === contract.id);
                  const remaining = Math.max(0, contract.amount - contract.paidAmount);

                  return (
                    <tr key={contract.id}>
                      <td className="font-mono text-[11px] text-[var(--text-secondary)]" dir="ltr" data-label="شماره">
                        {contract.contractNo || contract.id.slice(0, 8)}
                      </td>
                      <td data-label="مشتری">
                        <p className="text-xs font-bold text-[var(--text-primary)]">
                          {contract.customerName || customer?.name || "—"}
                        </p>
                        <p className="text-[10px] text-[var(--text-tertiary)]" dir="ltr">
                          {contract.customerPhone || customer?.phone || ""}
                        </p>
                      </td>
                      <td className="max-w-[200px] truncate text-xs text-[var(--text-secondary)]" data-label="عنوان">{contract.title}</td>
                      <td className="text-xs font-bold text-[var(--text-primary)]" data-label="مبلغ کل">{toman(contract.amount)}</td>
                      <td className="text-xs" data-label="پرداخت‌شده">
                        <span className={remaining > 0 ? "text-amber-600" : "text-emerald-600"}>
                          {toman(contract.paidAmount)}
                        </span>
                        {remaining > 0 && <span className="block text-[10px] text-[var(--text-tertiary)]">باقی: {toman(remaining)}</span>}
                      </td>
                      <td className="text-[11px] text-[var(--text-secondary)]" data-label="اقساط">
                        {paidCount}/{insts.length}
                        {hasOpenInvoice && <span className="block text-[10px] text-amber-600">لینک پرداخت باز</span>}
                      </td>
                      <td data-label="وضعیت">
                        <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${st.cls}`}>{st.label}</span>
                      </td>
                      <td className="text-[11px] text-[var(--text-tertiary)]" data-label="تاریخ">{faDate(contract.createdAt)}</td>
                      <td data-label="اقدام">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Link href={`${base}/${contract.id}`} className="btn btn-ghost !px-2.5 !py-1 text-[11px]">
                            مدیریت
                          </Link>

                          {!contract.archivedAt && contract.status !== "DELIVERED" && contract.status !== "CANCELED" && (
                            <FeedbackForm action={setContractStatusAction} label="نهایی‌کردن قرارداد" quiet>
                              <input type="hidden" name="contractId" value={contract.id} />
                              <input type="hidden" name="status" value="DELIVERED" />
                              <button
                                type="submit"
                                className="rounded border border-emerald-300 bg-emerald-50 px-2 py-1 text-[11px] font-bold text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300"
                              >
                                نهایی‌کردن
                              </button>
                            </FeedbackForm>
                          )}

                          {!contract.archivedAt && contract.status === "DELIVERED" && (
                            <FeedbackForm action={setContractStatusAction} label="برگرداندن از نهایی" quiet>
                              <input type="hidden" name="contractId" value={contract.id} />
                              <input type="hidden" name="status" value="IN_PROGRESS" />
                              <button
                                type="submit"
                                className="rounded border border-amber-300 bg-amber-50 px-2 py-1 text-[11px] font-bold text-amber-700 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300"
                              >
                                برگشت از نهایی
                              </button>
                            </FeedbackForm>
                          )}

                          {contract.archivedAt ? (
                            <FeedbackForm action={restoreContractAction} label="بازگرداندن قرارداد" quiet>
                              <input type="hidden" name="contractId" value={contract.id} />
                              <button
                                type="submit"
                                className="rounded border border-[var(--border)] px-2 py-1 text-[11px] font-bold text-[var(--text-primary)]"
                              >
                                بازگرداندن
                              </button>
                            </FeedbackForm>
                          ) : (
                            <FeedbackForm action={archiveContractAction} label="بایگانی قرارداد" quiet>
                              <input type="hidden" name="contractId" value={contract.id} />
                              <button
                                type="submit"
                                className="rounded border border-[var(--border)] px-2 py-1 text-[11px] font-bold text-[var(--text-tertiary)] hover:text-rose-600"
                              >
                                بایگانی
                              </button>
                            </FeedbackForm>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
            </tbody>
          </table>
        )}
      </section>
    </div>
  );
}
