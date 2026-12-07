import type { Metadata } from "next";
import Link from "next/link";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { contractInstallments, contracts, invoices, orders } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { faDateTime, toman } from "@/lib/format";
import { Reveal } from "@/components/motion/primitives";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "پرداخت موفق",
  robots: { index: false },
};

type SearchParams = Promise<{
  order?: string;
  invoice?: string;
  ref?: string;
  amount?: string;
  full?: string;
  started?: string;
  dup?: string;
}>;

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
      kind: "invoice" as const,
      title: row.installment?.title || row.invoice.title,
      subtitle: row.contract
        ? `قرارداد ${row.contract.contractNo || row.contract.title}`
        : row.invoice.customerName,
      amount: Number(row.installment?.amount ?? row.invoice.amount),
      paid: row.invoice.status === "PAID",
      contractToken: row.contract?.token ?? null,
      contractNo: row.contract?.contractNo ?? null,
      contractId: row.contract?.id ?? null,
      orderId: row.contract?.orderId ?? row.invoice.orderId ?? null,
      remaining: row.contract ? Math.max(0, row.contract.amount - row.contract.paidAmount) : 0,
      customerName: row.invoice.customerName || row.contract?.customerName || "",
    };
  }
  if (order) {
    const rows = await db.select().from(orders).where(eq(orders.id, order)).limit(1);
    const o = rows[0];
    if (!o) return null;
    return {
      kind: "order" as const,
      title: "پرداخت سفارش",
      subtitle: `سفارش ${o.id.slice(0, 8)}`,
      amount: Number(o.totalPrice ?? 0),
      paid: o.status === "PAID",
      contractToken: null,
      contractNo: null,
      contractId: null,
      orderId: o.id,
      remaining: 0,
      customerName: "",
    };
  }
  return null;
}

export default async function PaymentSuccessPage({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const ctx = await loadContext(params);
  const user = await getCurrentUser();
  const ref = params.ref ?? "";
  const started = params.started === "1";
  const full = params.full === "1";
  // صداقت رسید (نسخه ۲.۸.۷): عنوان «پرداخت موفق» فقط وقتی نشان داده می‌شود که
  // خودِ سیستم فاکتور/سفارش را پیدا کرده و وضعیتش PAID باشد. قبلاً این صفحه با
  // هر آدرسی (حتی بدون هیچ فاکتوری) موفقیت نشان می‌داد و مبلغ را از کوئری
  // استرینگ می‌خواند — یعنی هم رسید جعلی، هم مبلغ جعلی.
  const paidVerified = Boolean(ctx?.paid);
  const pendingVerify = Boolean(ctx) && !ctx?.paid;

  return (
    <Reveal as="div" className="mx-auto max-w-2xl space-y-6 pt-6">
      <div className="space-y-2 text-center">
        <p className="eyebrow justify-center">نتیجه پرداخت</p>
        <h1 className="display text-2xl text-[var(--text-primary)] md:text-3xl">
          {paidVerified ? "پرداخت با موفقیت انجام شد ✅" : pendingVerify ? "پرداخت شما در حال تایید است" : "نتیجه پرداخت قابل تایید نیست"}
        </h1>
        <p className="text-xs leading-6 text-[var(--text-tertiary)]">
          {paidVerified
            ? params.dup === "1"
              ? "این پرداخت قبلاً ثبت شده بود؛ رسید شما همین است."
              : "مبلغ شما دریافت و به‌صورت خودکار در سیستم ثبت شد."
            : pendingVerify
              ? "فاکتور شما پیدا شد اما هنوز پرداختی روی آن ثبت نشده است. اگر مبلغی کسر شده بود، چند دقیقه بعد دوباره این صفحه را باز کنید یا با پشتیبانی تماس بگیرید."
              : "فاکتور یا سفارشی با این شناسه پیدا نشد. اگر مبلغی پرداخت کرده‌اید، کد رهگیری درگاه را نگه دارید و با پشتیبانی تماس بگیرید."}
        </p>
      </div>

      <div
        className={`card space-y-4 rounded-lg border p-6 ${
          paidVerified
            ? "border-emerald-300 bg-emerald-50 dark:border-emerald-500/30 dark:bg-emerald-500/10"
            : "border-amber-300 bg-amber-50 dark:border-amber-500/30 dark:bg-amber-500/10"
        }`}
      >
        <dl className="space-y-2 text-sm">
          <div className="flex items-center justify-between gap-3">
            <dt className="text-emerald-800 dark:text-emerald-300">موضوع پرداخت</dt>
            <dd className="font-black text-emerald-900 dark:text-emerald-200">{ctx?.title ?? "پرداخت"}</dd>
          </div>
          {ctx?.subtitle && (
            <div className="flex items-center justify-between gap-3">
              <dt className="text-emerald-800 dark:text-emerald-300">مرجع</dt>
              <dd className="text-emerald-900 dark:text-emerald-200">{ctx.subtitle}</dd>
            </div>
          )}
          <div className="flex items-center justify-between gap-3">
            <dt className="text-emerald-800 dark:text-emerald-300">مبلغ</dt>
            <dd className="stat-number text-emerald-900 dark:text-emerald-200">
              {ctx ? toman(ctx.amount) : "—"}
            </dd>
          </div>
          {ref && (
            <div className="flex items-center justify-between gap-3">
              <dt className="text-emerald-800 dark:text-emerald-300">کد رهگیری</dt>
              <dd className="font-mono text-xs text-emerald-900 dark:text-emerald-200" dir="ltr">
                {ref}
              </dd>
            </div>
          )}
          <div className="flex items-center justify-between gap-3">
            <dt className="text-emerald-800 dark:text-emerald-300">زمان</dt>
            <dd className="text-emerald-900 dark:text-emerald-200">{faDateTime(new Date())}</dd>
          </div>
          {ctx && ctx.remaining > 0 && !full && (
            <div className="flex items-center justify-between gap-3">
              <dt className="text-emerald-800 dark:text-emerald-300">باقی‌مانده قرارداد</dt>
              <dd className="font-black text-emerald-900 dark:text-emerald-200">{toman(ctx.remaining)}</dd>
            </div>
          )}
        </dl>

        {full && paidVerified && (
          <p className="rounded border border-emerald-300 bg-white/70 px-3 py-2 text-center text-xs font-bold text-emerald-800 dark:bg-black/20 dark:text-emerald-200">
            🎉 قرارداد شما تسویه کامل شد
          </p>
        )}
        {started && paidVerified && (
          <p className="rounded border border-indigo-300 bg-white/70 px-3 py-2 text-center text-xs font-bold text-indigo-800 dark:bg-black/20 dark:text-indigo-200">
            🚀 پروژه شما وارد مرحله اجرا شد — تیم ما کار را آغاز کرده است.
          </p>
        )}
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        {ctx?.contractId && (
          <Link href="/account/contracts" className="btn btn-primary w-full">
            قراردادها و اقساط من
          </Link>
        )}
        {ctx?.contractToken && (
          <Link href={`/contract/${ctx.contractToken}`} className="btn btn-ghost w-full">
            مشاهده قرارداد
          </Link>
        )}
        {ctx?.orderId && (
          <Link href={`/account/orders/${ctx.orderId}`} className="btn btn-ghost w-full">
            مشاهده سفارش
          </Link>
        )}
        {!user && (
          <Link href="/login" className="btn btn-ghost w-full">
            ورود به حساب کاربری
          </Link>
        )}
        <Link href="/" className="btn btn-ghost w-full">
          بازگشت به صفحه اصلی
        </Link>
      </div>

      <p className="text-center text-[11px] leading-6 text-[var(--text-tertiary)]">
        رسید پرداخت شما در پنل کاربری و در لاگ اطلاع‌رسانی سایت ثبت شده است. در صورت هرگونه مغایرت با پشتیبانی
        تماس بگیرید.
      </p>
    </Reveal>
  );
}
