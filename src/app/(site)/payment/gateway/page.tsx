import { and, eq, ne, or } from "drizzle-orm";
import { notFound, redirect } from "next/navigation";
import { db } from "@/db";
import { orders, transactions } from "@/db/schema";
import { toman } from "@/lib/format";
import { verifyPayment } from "@/lib/payment";
import { settleInvoicePayment } from "@/lib/billing";
import { notifyOrderEvent } from "@/lib/notifications";
import { logOrderEvent } from "@/lib/order-events";
import { awardLoyaltyForPaidOrder } from "@/lib/loyalty";
import FeedbackForm from "@/components/admin/FeedbackForm";

export const dynamic = "force-dynamic";

type SearchParams = Promise<{ tx?: string; order?: string; invoice?: string }>;

/**
 * صفحه‌ی شبیه‌ساز درگاه (فقط Provider آزمایشی TEST).
 *
 * نسخه ۲.۹ — علاوه بر سفارش، پرداخت فاکتور/قسط قرارداد را هم پشتیبانی می‌کند
 * تا جریان فروش قراردادی با همان مسیر تست‌پذیر باشد. شناسه‌ی `tx` می‌تواند
 * هم id تراکنش باشد و هم authority (چیزی که provider آزمایشی در URL می‌گذارد)؛
 * قبلاً فقط id جست‌وجو می‌شد و در نتیجه این صفحه عملاً همیشه 404 می‌داد.
 */
async function findTransaction(txId: string) {
  const rows = await db
    .select()
    .from(transactions)
    .where(or(eq(transactions.id, txId), eq(transactions.authority, txId)))
    .limit(1);
  return rows[0] ?? null;
}

async function completePayment(formData: FormData) {
  "use server";
  const txId = String(formData.get("tx") ?? "");
  const orderId = String(formData.get("order") ?? "");
  const invoiceId = String(formData.get("invoice") ?? "");
  const result = String(formData.get("result") ?? "FAILED");

  const tx = await findTransaction(txId);
  // این مسیر فقط برای تراکنش‌های Provider آزمایشی (TEST) مجاز است؛ هرگز نباید
  // بتواند یک تراکنش واقعی (مثلا زرین‌پال/سپ) را به PAID تبدیل کند.
  if (!tx || tx.gateway !== "TEST") redirect("/payment/failed?reason=missing_target");

  /* ---------------------------- پرداخت فاکتور/قسط ---------------------------- */
  if (invoiceId || tx.invoiceId) {
    const targetInvoice = invoiceId || tx.invoiceId!;

    const settleResult = await verifyPayment({
      invoiceId: targetInvoice,
      providerKey: "TEST",
      amount: tx.amount,
      // tx صریح: بدون آن verifyPayment هیچ تراکنشی را حدس نمی‌زند.
      query: { result, tx: tx.id },
    });

    if (settleResult.success) {
      const settle = await settleInvoicePayment({
        invoiceId: targetInvoice,
        refId: settleResult.refId,
        amount: tx.amount,
      });
      if (settle.ok) {
        redirect(
          `/payment/success?invoice=${targetInvoice}&ref=${encodeURIComponent(settleResult.refId)}` +
            `&amount=${tx.amount}` +
            (settle.fullyPaid ? "&full=1" : "") +
            (settle.orderStarted ? "&started=1" : ""),
        );
      }
      redirect(`/payment/failed?invoice=${targetInvoice}&reason=settle_failed`);
    }
    redirect(`/payment/failed?invoice=${targetInvoice}&reason=${encodeURIComponent(settleResult.message)}`);
  }

  /* -------------------------------- پرداخت سفارش -------------------------------- */
  const targetOrder = orderId || tx.orderId;
  if (!targetOrder) redirect("/payment/failed?reason=missing_target");
  const order = (await db.select().from(orders).where(eq(orders.id, targetOrder)).limit(1))[0];
  if (!order || !order.totalPrice) redirect(`/payment/failed?order=${targetOrder}&reason=order_not_found`);
  // اگر سفارش قبلا پرداخت‌شده، دوباره پردازش نمی‌کنیم تا اعلان تکراری ارسال نشود.
  if (order.status === "PAID") redirect(`/payment/success?order=${order.id}&dup=1`);

  const verifyResult = await verifyPayment({
    orderId: targetOrder,
    providerKey: "TEST",
    amount: order.totalPrice as number,
    query: { result, tx: tx.id },
  });

  if (verifyResult.success) {
    const updated = await db
      .update(orders)
      .set({ status: "PAID", paidAt: new Date(), paymentRefId: verifyResult.refId, updatedAt: new Date() })
      .where(and(eq(orders.id, targetOrder), ne(orders.status, "PAID")))
      .returning({ id: orders.id });
    if (updated.length > 0) {
      notifyOrderEvent("PAYMENT_CONFIRMED", targetOrder);
      logOrderEvent({
        orderId: targetOrder,
        eventType: "PAID",
        description: `پرداخت (حالت آزمایشی) با موفقیت انجام شد — کد رهگیری: ${verifyResult.refId ?? "—"}.`,
        actor: null,
      });
      await awardLoyaltyForPaidOrder(targetOrder);
    }
    redirect(`/payment/success?order=${order.id}&ref=${encodeURIComponent(verifyResult.refId)}&amount=${order.totalPrice}`);
  }
  redirect(
    `/payment/failed?order=${order.id}&reason=${encodeURIComponent(verifyResult.message)}`,
  );
}

export default async function GatewayPage({ searchParams }: { searchParams: SearchParams }) {
  const { tx, order, invoice } = await searchParams;
  if (!tx) notFound();

  const transaction = await findTransaction(tx);
  if (!transaction) notFound();
  // دفاع اضافی: حتی اگر کسی مستقیم به این صفحه با tx یک تراکنش واقعی سر بزند،
  // هیچ دکمه‌ای در این صفحه نباید بتواند آن را تکمیل کند.
  if (transaction.gateway !== "TEST") notFound();

  return (
    <div className="mx-auto max-w-md">
      <div className="glass card space-y-5 p-5 text-center sm:p-8">
        <h1 className="text-lg font-black text-[var(--text-primary)]">درگاه پرداخت (حالت آزمایشی)</h1>
        <p className="text-xs leading-6 text-[var(--text-secondary)]">
          این صفحه فقط در حالت آزمایشی (Test Mode) که مدیر سایت از پنل فعال کرده قابل دسترسی است.
          در این حالت می‌توانید فرآیند پرداخت را بدون تراکنش واقعی شبیه‌سازی کنید.
        </p>
        <div className="rounded-2xl bg-[var(--glass-soft-bg)] px-4 py-3 text-sm font-bold text-[var(--text-primary)]">
          مبلغ قابل پرداخت: {toman(transaction.amount)}
        </div>

        <div className="flex gap-2">
          <FeedbackForm action={completePayment} label="ثبت پرداخت آزمایشی" quiet className="flex-1">
            <input type="hidden" name="tx" value={transaction.id} />
            <input type="hidden" name="order" value={order ?? transaction.orderId ?? ""} />
            <input type="hidden" name="invoice" value={invoice ?? transaction.invoiceId ?? ""} />
            <input type="hidden" name="result" value="SUCCESS" />
            <button type="submit" className="btn btn-primary w-full">
              پرداخت موفق
            </button>
          </FeedbackForm>
          <FeedbackForm action={completePayment} label="انصراف از پرداخت" quiet className="flex-1">
            <input type="hidden" name="tx" value={transaction.id} />
            <input type="hidden" name="order" value={order ?? transaction.orderId ?? ""} />
            <input type="hidden" name="invoice" value={invoice ?? transaction.invoiceId ?? ""} />
            <input type="hidden" name="result" value="FAILED" />
            <button type="submit" className="btn btn-ghost w-full">
              انصراف
            </button>
          </FeedbackForm>
        </div>
      </div>
    </div>
  );
}
