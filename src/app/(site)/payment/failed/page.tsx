import type { Metadata } from "next";
import Link from "next/link";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { contractInstallments, contracts, invoices, orders } from "@/db/schema";
import { toman } from "@/lib/format";
import { Reveal } from "@/components/motion/primitives";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "پرداخت ناموفق",
  robots: { index: false },
};

type SearchParams = Promise<{
  order?: string;
  invoice?: string;
  reason?: string;
}>;

/** پیام‌های فنی درگاه را به متن قابل‌فهم برای مشتری ترجمه می‌کنیم. */
function humanize(reason: string | undefined): string {
  const raw = (reason ?? "").trim();
  if (!raw) return "پرداخت تکمیل نشد.";
  const map: Record<string, string> = {
    invoice_not_found: "فاکتور موردنظر یافت نشد یا منقضی شده است.",
    order_not_found: "سفارش موردنظر یافت نشد.",
    missing_target: "درخواست پرداخت ناقص بود؛ لطفاً از لینک اصلی دوباره وارد شوید.",
    settle_failed: "پرداخت انجام شد اما ثبت آن با خطا مواجه شد؛ با پشتیبانی تماس بگیرید.",
    State: "پرداخت توسط شما لغو شد.",
  };
  if (map[raw]) return map[raw];
  // پیام‌های خود درگاه (مثلا «پرداخت توسط کاربر لغو شد یا ناموفق بود.»)
  if (/لغو|ناموفق|رد شد|مغایرت|منقضی|باطل/i.test(raw)) return raw;
  return `پرداخت انجام نشد — ${raw}`;
}

async function loadContext(searchParams: Awaited<SearchParams>) {
  const { order, invoice } = searchParams;
  if (invoice) {
    const rows = await db
      .select({ invoice: invoices, contract: contracts, installment: contractInstallments })
      .from(invoices)
      .leftJoin(contracts, eq(invoices.contractId, contracts.id))
      .leftJoin(contractInstallments, eq(invoices.installmentId, contractInstallments.id))
      .where(eq(invoices.id, invoice))
      .limit(1);
    const row = rows[0];
    if (!row) return null;
    return {
      title: row.installment?.title || row.invoice.title,
      subtitle: row.contract ? `قرارداد ${row.contract.contractNo || row.contract.title}` : "",
      amount: Number(row.installment?.amount ?? row.invoice.amount),
      payToken: row.invoice.token,
      settled: row.invoice.status === "PAID",
    };
  }
  if (order) {
    const rows = await db.select().from(orders).where(eq(orders.id, order)).limit(1);
    const o = rows[0];
    if (!o) return null;
    return {
      title: "پرداخت سفارش",
      subtitle: `سفارش ${o.id.slice(0, 8)}`,
      amount: Number(o.totalPrice ?? 0),
      payToken: null as string | null,
      settled: o.status === "PAID",
    };
  }
  return null;
}

export default async function PaymentFailedPage({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const ctx = await loadContext(params);
  const alreadyPaid = ctx?.settled;

  return (
    <Reveal as="div" className="mx-auto max-w-2xl space-y-6 pt-6">
      <div className="space-y-2 text-center">
        <p className="eyebrow justify-center">نتیجه پرداخت</p>
        <h1 className="display text-2xl text-[var(--text-primary)] md:text-3xl">
          {alreadyPaid ? "این پرداخت قبلاً ثبت شده است" : "پرداخت انجام نشد ❌"}
        </h1>
        <p className="text-xs leading-6 text-[var(--text-tertiary)]">
          {alreadyPaid
            ? "مبلغ موردنظر پیش‌تر با موفقیت دریافت شده و نیازی به پرداخت دوباره نیست."
            : "هیچ مبلغی از حساب شما کسر نشده است. می‌توانید دوباره تلاش کنید."}
        </p>
      </div>

      {!alreadyPaid && (
        <div className="card space-y-3 rounded-lg border border-rose-300 bg-rose-50 p-6 dark:border-rose-500/30 dark:bg-rose-500/10">
          <p className="text-xs leading-7 text-rose-800 dark:text-rose-200">{humanize(params.reason)}</p>
          {ctx && (
            <dl className="space-y-2 border-t border-rose-200/70 pt-3 text-sm dark:border-rose-500/20">
              <div className="flex items-center justify-between gap-3">
                <dt className="text-rose-800 dark:text-rose-300">موضوع پرداخت</dt>
                <dd className="font-black text-rose-900 dark:text-rose-200">{ctx.title}</dd>
              </div>
              {ctx.subtitle && (
                <div className="flex items-center justify-between gap-3">
                  <dt className="text-rose-800 dark:text-rose-300">مرجع</dt>
                  <dd className="text-rose-900 dark:text-rose-200">{ctx.subtitle}</dd>
                </div>
              )}
              <div className="flex items-center justify-between gap-3">
                <dt className="text-rose-800 dark:text-rose-300">مبلغ</dt>
                <dd className="stat-number text-rose-900 dark:text-rose-200">{toman(ctx.amount)}</dd>
              </div>
            </dl>
          )}
        </div>
      )}

      <div className="grid gap-3 sm:grid-cols-2">
        {!alreadyPaid && ctx?.payToken && (
          <Link href={`/pay/${ctx.payToken}`} className="btn btn-primary w-full">
            تلاش دوباره برای پرداخت
          </Link>
        )}
        <Link href="/account/contracts" className="btn btn-ghost w-full">
          قراردادها و اقساط من
        </Link>
        <Link href="/support" className="btn btn-ghost w-full">
          تماس با پشتیبانی
        </Link>
        <Link href="/" className="btn btn-ghost w-full">
          بازگشت به صفحه اصلی
        </Link>
      </div>

      <p className="text-center text-[11px] leading-6 text-[var(--text-tertiary)]">
        اگر مبلغی از حساب شما کسر شده باشد، طبق قوانین بانک ظرف ۷۲ ساعت به‌صورت خودکار بازگردانده می‌شود. در
        صورت تکرار مشکل، کد رهگیری درگاه را به پشتیبانی اعلام کنید.
      </p>
    </Reveal>
  );
}
