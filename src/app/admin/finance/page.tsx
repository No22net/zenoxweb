import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { asc, desc, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { contractInstallments, contracts, invoices, users } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { faDate, faDateTime, num, toman, helperNow } from "@/lib/format";
import LivePoller from "@/components/LivePoller";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "داشبورد مالی | پنل ادمین" };

/** کلید ماه فارسی برای تجمیع درآمد ماهانه — بدون وابستگی جدید. */
function monthKey(value: Date | string): string {
  try {
    return new Intl.DateTimeFormat("fa-IR-u-ca-persian", { year: "numeric", month: "long" }).format(new Date(value));
  } catch {
    return new Date(value).toISOString().slice(0, 7);
  }
}

export default async function AdminFinancePage() {
  const me = await getCurrentUser();
  if (!me || me.role !== "OWNER") redirect("/admin");

  const contractRows = await db
    .select({ contract: contracts, customer: users })
    .from(contracts)
    .leftJoin(users, eq(contracts.userId, users.id))
    .orderBy(desc(contracts.createdAt));

  const ids = contractRows.map((r) => r.contract.id);
  const instRows =
    ids.length > 0
      ? await db
          .select({ inst: contractInstallments, contractNo: contracts.contractNo, title: contracts.title, customer: contracts.customerName, userId: contracts.userId })
          .from(contractInstallments)
          .innerJoin(contracts, eq(contractInstallments.contractId, contracts.id))
          .where(inArray(contractInstallments.contractId, ids))
          .orderBy(asc(contractInstallments.seq))
      : [];

  const now = helperNow();
  const active = contractRows.filter((r) => r.contract.status !== "CANCELED");
  const totalValue = active.reduce((t, r) => t + Number(r.contract.amount), 0);
  const totalPaid = active.reduce((t, r) => t + Number(r.contract.paidAmount), 0);
  const outstanding = Math.max(0, totalValue - totalPaid);

  const overdue = instRows.filter(
    (r) => r.inst.status === "PENDING" && r.inst.dueDate && new Date(r.inst.dueDate).getTime() < now,
  );
  const overdueAmount = overdue.reduce((t, r) => t + Math.max(0, Number(r.inst.amount) - Number(r.inst.paidAmount)), 0);

  const paidInst = instRows.filter((r) => r.inst.status === "PAID" && r.inst.paidAt);
  const paidSorted = paidInst.slice().sort((a, b) => new Date(b.inst.paidAt!).getTime() - new Date(a.inst.paidAt!).getTime());

  // درآمد ۳۰ روز اخیر
  const monthAgo = now - 30 * 24 * 60 * 60 * 1000;
  const last30 = paidInst
    .filter((r) => new Date(r.inst.paidAt!).getTime() >= monthAgo)
    .reduce((t, r) => t + Number(r.inst.paidAmount), 0);

  // درآمد ماهانه (۶ ماه اخیر)
  const byMonth = new Map<string, number>();
  for (const r of paidInst) {
    const key = monthKey(r.inst.paidAt!);
    byMonth.set(key, (byMonth.get(key) ?? 0) + Number(r.inst.paidAmount));
  }
  const months = Array.from(byMonth.entries()).slice(-6);
  const maxMonth = Math.max(1, ...months.map(([, v]) => v));

  // در انتظار پرداخت (فاکتورهای باز)
  const openInvoices = await db
    .select({ invoice: invoices, contract: contracts })
    .from(invoices)
    .leftJoin(contracts, eq(invoices.contractId, contracts.id))
    .where(eq(invoices.status, "UNPAID"))
    .orderBy(desc(invoices.createdAt))
    .limit(30);

  return (
    <div className="space-y-4">
      <LivePoller intervalMs={30_000} />

      <div className="glass card flex flex-wrap items-center justify-between gap-3 p-6">
        <div>
          <h1 className="text-xl font-black text-[var(--text-primary)]">داشبورد مالی</h1>
          <p className="mt-1 text-xs leading-6 text-[var(--text-secondary)]">
            درآمد قراردادها، بدهی باقی‌مانده، اقساط عقب‌افتاده و تسویه‌ها — فقط برای مالک سایت.
          </p>
        </div>
        <div className="flex gap-2">
          <Link href="/admin/contracts" className="btn btn-ghost">
            مدیریت قراردادها
          </Link>
          <Link href="/admin/payments" className="btn btn-ghost">
            تراکنش‌ها و درگاه
          </Link>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 @4xl:grid-cols-4">
        <div className="glass card p-4">
          <p className="text-[11px] text-[var(--text-tertiary)]">ارزش کل قراردادهای فعال</p>
          <p className="stat-number mt-1 text-lg text-[var(--text-primary)]">{toman(totalValue)}</p>
          <p className="mt-0.5 text-[10px] text-[var(--text-tertiary)]">{num(active.length)} قرارداد</p>
        </div>
        <div className="glass card p-4">
          <p className="text-[11px] text-[var(--text-tertiary)]">کل وصول‌شده</p>
          <p className="stat-number mt-1 text-lg text-emerald-600">{toman(totalPaid)}</p>
          <p className="mt-0.5 text-[10px] text-[var(--text-tertiary)]">
            {totalValue > 0 ? `${Math.round((totalPaid / totalValue) * 100)}٪` : "—"} وصول
          </p>
        </div>
        <div className="glass card p-4">
          <p className="text-[11px] text-[var(--text-tertiary)]">طلب باقی‌مانده</p>
          <p className="stat-number mt-1 text-lg text-amber-600">{toman(outstanding)}</p>
          <p className="mt-0.5 text-[10px] text-[var(--text-tertiary)]">۳۰ روز اخیر: {toman(last30)}</p>
        </div>
        <div className="glass card p-4">
          <p className="text-[11px] text-[var(--text-tertiary)]">اقساط عقب‌افتاده</p>
          <p className={`stat-number mt-1 text-lg ${overdue.length > 0 ? "text-rose-600" : "text-emerald-600"}`}>
            {num(overdue.length)}
          </p>
          <p className="mt-0.5 text-[10px] text-[var(--text-tertiary)]">{toman(overdueAmount)}</p>
        </div>
      </div>

      <div className="grid gap-4 @4xl:grid-cols-2">
        {/* درآمد ماهانه */}
        <section className="glass card space-y-3 p-6">
          <h2 className="text-sm font-black text-[var(--text-primary)]">درآمد ماهانه (اقساط تسویه‌شده)</h2>
          {months.length === 0 ? (
            <p className="text-xs text-[var(--text-tertiary)]">هنوز پرداختی ثبت نشده است.</p>
          ) : (
            <ul className="space-y-3">
              {months.map(([label, value]) => (
                <li key={label}>
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="text-[var(--text-secondary)]">{label}</span>
                    <span className="font-bold text-[var(--text-primary)]">{toman(value)}</span>
                  </div>
                  <div className="mt-1 h-2 overflow-hidden rounded-full bg-[var(--border-subtle)]">
                    <div
                      className="h-full rounded-full bg-[var(--brand)]"
                      style={{ width: `${Math.max(4, Math.round((value / maxMonth) * 100))}%` }}
                    />
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* اقساط عقب‌افتاده */}
        <section className="glass card space-y-3 p-6">
          <h2 className="text-sm font-black text-[var(--text-primary)]">اقساط عقب‌افتاده</h2>
          {overdue.length === 0 ? (
            <p className="text-xs text-emerald-600">هیچ قسط عقب‌افتاده‌ای ندارید ✅</p>
          ) : (
            <div className="space-y-2">
              {overdue.slice(0, 10).map((r) => (
                <div key={r.inst.id} className="flex flex-wrap items-center justify-between gap-2 rounded border border-rose-200 bg-rose-50 px-3 py-2 dark:border-rose-500/30 dark:bg-rose-500/10">
                  <div className="min-w-0">
                    <p className="truncate text-[11px] font-bold text-rose-800 dark:text-rose-200">
                      {r.customer} — {r.inst.title || `قسط ${r.inst.seq}`}
                    </p>
                    <p className="text-[10px] text-rose-700/80 dark:text-rose-300/80">
                      {r.contractNo} · سررسید {faDate(r.inst.dueDate)}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] font-black text-rose-800 dark:text-rose-200">
                      {toman(Number(r.inst.amount) - Number(r.inst.paidAmount))}
                    </span>
                    <Link href={`/admin/contracts/${r.inst.contractId}`} className="btn btn-ghost !px-2 !py-1 text-[10px]">
                      پیگیری
                    </Link>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* آخرین تسویه‌ها */}
      <section className="glass card overflow-x-auto p-6">
        <h2 className="mb-3 text-sm font-black text-[var(--text-primary)]">آخرین پرداخت‌های ثبت‌شده</h2>
        {paidSorted.length === 0 ? (
          <p className="text-xs text-[var(--text-tertiary)]">هنوز پرداختی ثبت نشده است.</p>
        ) : (
          <table className="data w-full min-w-[720px] table-cards">
            <thead>
              <tr>
                <th>تاریخ</th>
                <th>مشتری</th>
                <th>قرارداد</th>
                <th>قسط</th>
                <th>مبلغ</th>
                <th>مرجع</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {paidSorted.slice(0, 25).map((r) => (
                <tr key={r.inst.id}>
                  <td className="text-[11px] text-[var(--text-tertiary)]" data-label="تاریخ">{faDateTime(r.inst.paidAt!)}</td>
                  <td className="text-xs text-[var(--text-primary)]" data-label="مشتری">{r.customer}</td>
                  <td className="font-mono text-[10px] text-[var(--text-tertiary)]" dir="ltr" data-label="قرارداد">
                    {r.contractNo || "—"}
                  </td>
                  <td className="text-xs text-[var(--text-secondary)]" data-label="قسط">{r.inst.title}</td>
                  <td className="text-xs font-bold text-emerald-600" data-label="مبلغ">{toman(r.inst.paidAmount)}</td>
                  <td className="text-[10px] text-[var(--text-tertiary)]" data-label="مرجع">{r.inst.payRef ?? "—"}</td>
                  <td>
                    <Link href={`/admin/contracts/${r.inst.contractId}`} className="btn btn-ghost !px-2 !py-1 text-[10px]">
                      قرارداد
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      {/* فاکتورهای باز */}
      <section className="glass card overflow-x-auto p-6">
        <h2 className="mb-3 text-sm font-black text-[var(--text-primary)]">لینک‌های پرداخت باز</h2>
        {openInvoices.length === 0 ? (
          <p className="text-xs text-[var(--text-tertiary)]">فاکتور بازی وجود ندارد.</p>
        ) : (
          <table className="data w-full min-w-[720px] table-cards">
            <thead>
              <tr>
                <th>تاریخ</th>
                <th>مشتری</th>
                <th>شرح</th>
                <th>مبلغ</th>
                <th>قرارداد</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {openInvoices.map(({ invoice, contract }) => (
                <tr key={invoice.id}>
                  <td className="text-[11px] text-[var(--text-tertiary)]" data-label="تاریخ">{faDate(invoice.createdAt)}</td>
                  <td className="text-xs text-[var(--text-primary)]" data-label="مشتری">{invoice.customerName}</td>
                  <td className="max-w-[240px] truncate text-xs text-[var(--text-secondary)]" data-label="شرح">{invoice.title}</td>
                  <td className="text-xs font-bold text-[var(--text-primary)]" data-label="مبلغ">{toman(invoice.amount)}</td>
                  <td className="font-mono text-[10px] text-[var(--text-tertiary)]" dir="ltr" data-label="قرارداد">
                    {contract?.contractNo ?? "—"}
                  </td>
                  <td>
                    {contract && (
                      <Link href={`/admin/contracts/${contract.id}`} className="btn btn-ghost !px-2 !py-1 text-[10px]">
                        مدیریت
                      </Link>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </div>
  );
}
