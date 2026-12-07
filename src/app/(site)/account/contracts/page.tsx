import Link from "next/link";
import { asc, eq, inArray } from "drizzle-orm";
import { redirect } from "next/navigation";
import { db } from "@/db";
import { contractInstallments, contracts, invoices, transactions } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { faDate, faDateTime, toman } from "@/lib/format";
import { payInvoiceAction } from "@/app/actions/pay";
import LivePoller from "@/components/LivePoller";
import StatCard from "@/components/StatCard";

export const dynamic = "force-dynamic";

export const metadata = { title: "قراردادها و اقساط من" };

const CONTRACT_STATUS: Record<string, { label: string; cls: string }> = {
  DRAFT: { label: "پیش‌نویس", cls: "bg-slate-100 text-slate-700 dark:bg-slate-500/15 dark:text-slate-300" },
  PENDING: { label: "در انتظار تایید شما", cls: "bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300" },
  APPROVED: { label: "تایید شده — در انتظار پرداخت", cls: "bg-sky-100 text-sky-700 dark:bg-sky-500/15 dark:text-sky-300" },
  PARTIALLY_PAID: { label: "در حال پرداخت اقساط", cls: "bg-indigo-100 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300" },
  PAID: { label: "تسویه شده", cls: "bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300" },
  IN_PROGRESS: { label: "در حال اجرا", cls: "bg-violet-100 text-violet-700 dark:bg-violet-500/15 dark:text-violet-300" },
  DELIVERED: { label: "تحویل شده", cls: "bg-green-100 text-green-700 dark:bg-green-500/15 dark:text-green-300" },
  CANCELED: { label: "لغو شده", cls: "bg-rose-100 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300" },
};

export default async function AccountContractsPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const contractRows = await db
    .select()
    .from(contracts)
    .where(eq(contracts.userId, user.id))
    .orderBy(asc(contracts.createdAt));

  const contractIds = contractRows.map((c) => c.id);
  const [instRows, invRows] =
    contractIds.length > 0
      ? await Promise.all([
          db
            .select()
            .from(contractInstallments)
            .where(inArray(contractInstallments.contractId, contractIds))
            .orderBy(asc(contractInstallments.seq)),
          db
            .select({ id: invoices.id, token: invoices.token, status: invoices.status, installmentId: invoices.installmentId, contractId: invoices.contractId, amount: invoices.amount })
            .from(invoices)
            .where(inArray(invoices.contractId, contractIds)),
        ])
      : [[], []];

  const invoiceIds = invRows.map((i) => i.id);
  const txRows =
    invoiceIds.length > 0
      ? await db
          .select()
          .from(transactions)
          .where(inArray(transactions.invoiceId, invoiceIds))
          .orderBy(asc(transactions.createdAt))
      : [];

  const totalValue = contractRows.reduce((t, c) => t + Number(c.amount), 0);
  const totalPaid = contractRows.reduce((t, c) => t + Number(c.paidAmount), 0);
  const totalRemaining = Math.max(0, totalValue - totalPaid);
  const openCount = contractRows.filter((c) => !["CANCELED", "DELIVERED"].includes(c.status)).length;

  return (
    <div className="space-y-6">
      <LivePoller intervalMs={20_000} />

      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-black text-[var(--text-primary)]">قراردادها و اقساط من</h1>
          <p className="mt-1 text-xs text-[var(--text-secondary)]">
            وضعیت قراردادها، اقساط باقی‌مانده و رسید پرداخت‌های شما در یک جا.
          </p>
        </div>
        <Link href="/consultation" className="btn btn-primary">
          درخواست مشاوره جدید
        </Link>
      </header>

      <div className="grid grid-cols-2 gap-3 @2xl:grid-cols-4">
        <StatCard label="قراردادهای فعال" value={openCount} icon="handshake" tone="brand" />
        <StatCard label="مبلغ کل قراردادها" value={toman(totalValue)} icon="payments" tone="neutral" />
        <StatCard label="پرداخت‌شده" value={toman(totalPaid)} icon="task_alt" tone="success" />
        <StatCard
          label="باقی‌مانده"
          value={toman(totalRemaining)}
          icon="account_balance_wallet"
          tone={totalRemaining > 0 ? "warning" : "success"}
        />
      </div>

      {contractRows.length === 0 ? (
        <section className="glass card space-y-3 p-8 text-center">
          <p className="text-sm font-black text-[var(--text-primary)]">هنوز قراردادی برای شما ثبت نشده است</p>
          <p className="text-xs leading-6 text-[var(--text-secondary)]">
            بعد از مشاوره و توافق، قرارداد شما به همراه فایل PDF و جدول اقساط در همین بخش ثبت و به‌صورت پیامکی
            به‌اطلاع شما می‌رسد.
          </p>
          <Link href="/consultation" className="btn btn-primary mx-auto">
            شروع مشاوره
          </Link>
        </section>
      ) : (
        contractRows.map((contract) => {
          const insts = instRows.filter((i) => i.contractId === contract.id);
          const st = CONTRACT_STATUS[contract.status] ?? CONTRACT_STATUS.DRAFT;
          const remaining = Math.max(0, contract.amount - contract.paidAmount);
          const pct =
            contract.amount > 0
              ? Math.min(100, Math.round((contract.paidAmount / contract.amount) * 100))
              : 0;

          return (
            <section key={contract.id} className="glass card space-y-4 p-6">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-[11px] text-[var(--text-tertiary)]">
                    {contract.contractNo || "قرارداد"} — {faDate(contract.createdAt)}
                  </p>
                  <h2 className="mt-1 text-base font-black text-[var(--text-primary)]">{contract.title}</h2>
                  {contract.summary && (
                    <p className="mt-1 line-clamp-2 text-xs leading-6 text-[var(--text-secondary)]">
                      {contract.summary}
                    </p>
                  )}
                </div>
                <span className={`rounded-full px-2.5 py-1 text-[11px] font-bold ${st.cls}`}>{st.label}</span>
              </div>

              <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-sunken)] p-4">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="text-[var(--text-secondary)]">
                    پرداخت‌شده <b className="text-[var(--text-primary)]">{toman(contract.paidAmount)}</b> از{" "}
                    <b className="text-[var(--text-primary)]">{toman(contract.amount)}</b>
                  </span>
                  <span className={remaining > 0 ? "font-bold text-amber-600" : "font-bold text-emerald-600"}>
                    {remaining > 0 ? `باقی‌مانده: ${toman(remaining)}` : "تسویه کامل ✅"}
                  </span>
                </div>
                <div className="mt-2 h-2 overflow-hidden rounded-full bg-[var(--border-subtle)]">
                  <div
                    className={`h-full rounded-full ${pct >= 100 ? "bg-emerald-500" : "bg-[var(--brand)]"}`}
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </div>

              {/* تایید قرارداد توسط مشتری */}
              {contract.status === "PENDING" && (
                <div className="rounded-lg border border-amber-300 bg-amber-50 p-4 text-xs leading-6 text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
                  برای شروع پروژه ابتدا قرارداد را مطالعه و تایید کنید.
                  <div className="mt-3 flex flex-wrap gap-2">
                    <Link href={`/contract/${contract.token}`} className="btn btn-primary">
                      مشاهده و تایید قرارداد
                    </Link>
                    {contract.pdfPath && (
                      <a href={contract.pdfPath} target="_blank" rel="noreferrer" className="btn btn-ghost">
                        دانلود PDF
                      </a>
                    )}
                  </div>
                </div>
              )}

              {/* اقساط */}
              <div className="space-y-2">
                <p className="text-xs font-black text-[var(--text-primary)]">اقساط ({insts.length})</p>
                {insts.length === 0 ? (
                  <p className="text-xs text-[var(--text-tertiary)]">قسطی ثبت نشده است.</p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="data w-full min-w-[560px] table-cards">
                      <thead>
                        <tr>
                          <th>شرح</th>
                          <th>سررسید</th>
                          <th>مبلغ</th>
                          <th>پرداخت‌شده</th>
                          <th>وضعیت</th>
                          <th>عملیات</th>
                        </tr>
                      </thead>
                      <tbody>
                        {insts.map((inst) => {
                          const inv = invRows.find((i) => i.installmentId === inst.id);
                          const isPaid = inst.status === "PAID";
                          const isWaived = inst.status === "WAIVED";
                          const due = inst.dueDate ? new Date(inst.dueDate) : null;
                          const overdue = !isPaid && !isWaived && due ? due.getTime() < Date.now() : false;
                          const txs = txRows.filter((t) => t.invoiceId === inv?.id);

                          return (
                            <tr key={inst.id}>
                              <td className="text-xs font-bold text-[var(--text-primary)]" data-label="شرح">
                                {inst.title || `قسط ${inst.seq}`}
                              </td>
                              <td className={`text-[11px] ${overdue ? "font-bold text-rose-600" : "text-[var(--text-tertiary)]"}`} data-label="سررسید">
                                {due ? faDate(due) : "شناور"}
                              </td>
                              <td className="text-xs text-[var(--text-secondary)]" data-label="مبلغ">{toman(inst.amount)}</td>
                              <td className="text-xs text-[var(--text-secondary)]" data-label="پرداخت‌شده">{toman(inst.paidAmount)}</td>
                              <td data-label="وضعیت">
                                <span
                                  className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                                    isPaid
                                      ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300"
                                      : isWaived
                                        ? "bg-slate-100 text-slate-600 dark:bg-slate-500/15 dark:text-slate-300"
                                        : overdue
                                          ? "bg-rose-100 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300"
                                          : "bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300"
                                  }`}
                                >
                                  {isPaid ? "پرداخت‌شده" : isWaived ? "بخشوده" : overdue ? "عقب‌افتاده" : "در انتظار"}
                                </span>
                              </td>
                              <td data-label="عملیات">
                                {isPaid || isWaived ? (
                                  <span className="text-[11px] text-[var(--text-tertiary)]">
                                    {inst.payRef ? `رهگیری: ${inst.payRef}` : "—"}
                                    {txs.length > 0 ? ` · ${faDateTime(txs[txs.length - 1].createdAt)}` : ""}
                                  </span>
                                ) : inv && inv.status === "UNPAID" ? (
                                  <form action={payInvoiceAction}>
                                    <input type="hidden" name="invoiceId" value={inv.id} />
                                    <button type="submit" className="btn btn-primary !px-3 !py-1.5 text-[11px]">
                                      پرداخت {toman(inst.amount)}
                                    </button>
                                  </form>
                                ) : (
                                  <span className="text-[11px] text-[var(--text-tertiary)]">—</span>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              {/* لینک‌ها */}
              <div className="flex flex-wrap gap-2 border-t border-[var(--border-subtle)] pt-3">
                <Link href={`/contract/${contract.token}`} className="btn btn-ghost !px-3 !py-1.5 text-[11px]">
                  مشاهده قرارداد
                </Link>
                {contract.pdfPath && (
                  <a href={contract.pdfPath} target="_blank" rel="noreferrer" className="btn btn-ghost !px-3 !py-1.5 text-[11px]">
                    دانلود PDF
                  </a>
                )}
                {contract.orderId && (
                  <Link href={`/account/orders/${contract.orderId}`} className="btn btn-ghost !px-3 !py-1.5 text-[11px]">
                    پروژه و مراحل اجرا
                  </Link>
                )}
              </div>
            </section>
          );
        })
      )}
    </div>
  );
}
