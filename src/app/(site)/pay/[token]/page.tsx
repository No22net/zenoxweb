import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { contractInstallments, contracts } from "@/db/schema";
import { toman } from "@/lib/format";
import { getSettings } from "@/lib/settings";
import { getInvoiceByToken } from "@/lib/queries-v2";
import { payInvoiceByTokenAction } from "@/app/actions/pay";
import { Reveal } from "@/components/motion/primitives";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "پرداخت فاکتور",
  robots: { index: false },
};

type Params = Promise<{ token: string }>;

type InvoiceItem = { title: string; qty: number; price: number };

export default async function PayInvoicePage({ params }: { params: Params }) {
  const { token } = await params;
  const invoice = await getInvoiceByToken(token);
  if (!invoice) notFound();
  const settings = await getSettings();
  const items = (invoice.items as InvoiceItem[]) ?? [];
  const paid = invoice.status === "PAID";
  const canceled = invoice.status === "CANCELED";

  // اگر این فاکتور متعلق به یک قرارداد است، جایگاه آن در کل قرارداد را هم
  // نشان می‌دهیم تا مشتری بداند کدام قسط را دارد پرداخت می‌کند.
  let contract: typeof contracts.$inferSelect | null = null;
  let installment: typeof contractInstallments.$inferSelect | null = null;
  if (invoice.contractId) {
    const cRows = await db.select().from(contracts).where(eq(contracts.id, invoice.contractId)).limit(1);
    contract = cRows[0] ?? null;
    if (invoice.installmentId) {
      const iRows = await db
        .select()
        .from(contractInstallments)
        .where(eq(contractInstallments.id, invoice.installmentId))
        .limit(1);
      installment = iRows[0] ?? null;
    }
  }

  const remaining = contract ? Math.max(0, contract.amount - contract.paidAmount) : 0;

  return (
    <Reveal as="div" className="mx-auto max-w-2xl space-y-6 pt-6">
      <div className="space-y-2 text-center">
        <p className="eyebrow justify-center">{installment ? `قسط ${installment.seq}` : "فاکتور"}</p>
        <h1 className="display text-2xl text-[var(--text-primary)] md:text-3xl">{invoice.title}</h1>
        <p className="text-xs text-[var(--text-tertiary)]">
          صادرشده برای {invoice.customerName} — {invoice.customerPhone}
        </p>
        {contract && (
          <p className="text-[11px] text-[var(--text-tertiary)]">
            قرارداد {contract.contractNo || contract.title} — مجموعاً {toman(contract.amount)} (
            {toman(contract.paidAmount)} پرداخت شده، {toman(remaining)} باقی‌مانده)
          </p>
        )}
      </div>

      <div className="card overflow-hidden rounded-lg border border-[var(--border-strong)] bg-[var(--bg-raised)]">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-[var(--border-subtle)] bg-[var(--bg-sunken)] text-xs text-[var(--text-secondary)]">
              <th className="p-3 text-right font-bold">شرح</th>
              <th className="p-3 text-center font-bold">تعداد</th>
              <th className="p-3 text-left font-bold">مبلغ</th>
            </tr>
          </thead>
          <tbody>
            {items.length > 0 ? (
              items.map((it, i) => (
                <tr key={i} className="border-b border-[var(--border-subtle-soft)] last:border-b-0">
                  <td className="p-3 text-xs text-[var(--text-primary)]">{it.title}</td>
                  <td className="p-3 text-center text-xs text-[var(--text-secondary)]">{it.qty}</td>
                  <td className="p-3 text-left text-xs text-[var(--text-secondary)]">{toman(it.price)}</td>
                </tr>
              ))
            ) : (
              <tr className="border-b border-[var(--border-subtle-soft)]">
                <td className="p-3 text-xs text-[var(--text-primary)]" colSpan={3}>
                  {installment?.title ?? invoice.title}
                  {installment?.dueDate ? ` — سررسید: ${new Date(installment.dueDate).toLocaleDateString("fa-IR")}` : ""}
                </td>
              </tr>
            )}
          </tbody>
          <tfoot>
            <tr className="bg-[var(--bg-sunken)]">
              <td className="p-3 text-xs font-bold text-[var(--text-primary)]" colSpan={2}>
                مبلغ قابل پرداخت
              </td>
              <td className="stat-number p-3 text-left text-base text-[var(--brand)]">{toman(invoice.amount)}</td>
            </tr>
          </tfoot>
        </table>
      </div>

      {invoice.description && (
        <p className="rounded border border-[var(--border-subtle)] bg-[var(--bg-sunken)] px-4 py-3 text-xs leading-7 text-[var(--text-secondary)]">
          {invoice.description}
        </p>
      )}

      {paid ? (
        <div className="space-y-3">
          <div className="rounded-lg border border-emerald-300 bg-emerald-50 p-5 text-center text-sm font-bold text-emerald-700">
            ✅ این فاکتور پرداخت شده است — از اعتماد شما سپاسگزاریم.
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <Link href="/payment/success" className="btn btn-ghost w-full">
              مشاهده رسید پرداخت
            </Link>
            <Link href="/account/contracts" className="btn btn-ghost w-full">
              قراردادها و اقساط من
            </Link>
          </div>
        </div>
      ) : canceled ? (
        <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-sunken)] p-5 text-center text-sm text-[var(--text-secondary)]">
          این فاکتور باطل شده است. در صورت سوال با پشتیبانی تماس بگیرید.
        </div>
      ) : (
        <div className="space-y-3">
          {/* پرداخت آنلاین از درگاه فعلی سایت — قبلاً به /payment/gateway بدون
              پارامتر معتبر وصل می‌شد و 404 می‌داد؛ حالا اکشن شروع پرداخت همین
              فاکتور را اجرا می‌کند و درگاه را باز می‌کند. */}
          <form action={payInvoiceByTokenAction}>
            <input type="hidden" name="token" value={invoice.token} />
            <button type="submit" className="btn btn-primary w-full !py-3 text-base">
              پرداخت آنلاین {toman(invoice.amount)}
            </button>
          </form>
          <p className="text-center text-[11px] leading-6 text-[var(--text-tertiary)]">
            پرداخت امن از طریق درگاه بانکی ({settings.siteName ?? "ZeNOxWeb"}) — پس از پرداخت، وضعیت فاکتور
            به‌صورت خودکار به‌روز می‌شود و رسید برای شما ارسال خواهد شد.
          </p>
          {contract && (
            <Link href={`/contract/${contract.token}`} className="btn btn-ghost w-full">
              مشاهده قرارداد
            </Link>
          )}
        </div>
      )}
    </Reveal>
  );
}
