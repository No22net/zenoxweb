import { NextResponse } from "next/server";
import { and, eq, ne } from "drizzle-orm";
import { db } from "@/db";
import { invoices, orders } from "@/db/schema";
import { verifyPayment } from "@/lib/payment";
import { settleInvoicePayment } from "@/lib/billing";
import { notifyOrderEvent } from "@/lib/notifications";
import { logOrderEvent } from "@/lib/order-events";
import { awardLoyaltyForPaidOrder } from "@/lib/loyalty";

/**
 * بازگشت از درگاه پرداخت (زرین‌پال، سامان سپ یا هر درگاه واقعی دیگر) و تایید
 * تراکنش از طریق لایه‌ی Provider Pattern.
 *
 * نسخه ۲.۹ — دو نوع هدف:
 *  - `?order=<id>`   پرداخت سفارش (جریان قدیمی، دست‌نخورده)
 *  - `?invoice=<id>` پرداخت فاکتور/قسط قرارداد → settleInvoicePayment
 *
 * نکته‌ی مهم: providerKey از پارامتر «provider» در همان URL کال‌بک خوانده
 * می‌شود (چیزی که هر Provider هنگام ساخت callback_url خودش اضافه می‌کند —
 * مثلا zarinpal.ts). پیش‌تر این مقدار همیشه هاردکد "ZARINPAL" بود؛ یعنی اگر
 * فردا یک درگاه واقعی دیگر (غیر از زرین‌پال) به registry اضافه می‌شد، تاییدش
 * از همین مسیر همیشه با provider اشتباه (زرین‌پال) شکست می‌خورد. با خواندن
 * پویا، افزودن هر درگاه جدید به registry.ts بدون نیاز به تغییر این فایل کار
 * می‌کند.
 *
 * دو متد: زرین‌پال کاربر را با GET برمی‌گرداند؛ سامان سپ با POST (فیلدهای
 * State/RefNum/Token در body). هر دو به یک منطق verify مشترک می‌رسند.
 *
 * مقصد نهایی: صفحه‌ی عمومی نتیجه‌ی پرداخت (/payment/success یا
 * /payment/failed) — چون پرداخت قرارداد ممکن است بدون لاگین و از طریق لینک
 * توکن‌دار انجام شود و مشتری نباید به صفحه‌ای فرستاده شود که احراز هویت
 * می‌خواهد.
 */

async function redirectResult(
  origin: string,
  kind: "success" | "failed",
  params: Record<string, string>,
): Promise<NextResponse> {
  const url = new URL(`/payment/${kind}`, origin);
  for (const [k, v] of Object.entries(params)) {
    if (v) url.searchParams.set(k, v);
  }
  return NextResponse.redirect(url);
}

/**
 * مبدأ ریدایرکت هرگز از هدر Host درخواست ساخته نمی‌شود.
 *
 * نسخه ۳.۲.۲ — قبلاً `url.origin` هر درخواست مستقیم به redirectResult می‌رفت؛
 * اگر پراکسی جلوی سرور هدر Host را اعتبارسنجی نکند، مهاجم با ارسال کال‌بک با
 * Host جعلی می‌توانست پاسخ را به دامنه‌ی خودش بفرستد (Host header injection /
 * open redirect). حالا آدرس سایت از env خوانده می‌شود و Origin درخواست فقط
 * fallback توسعه است.
 */
function callbackOrigin(request: Request): string {
  const configured = (process.env.NEXT_PUBLIC_SITE_URL ?? "").trim();
  if (configured) {
    try {
      return new URL(configured).origin;
    } catch {
      /* مقدار نامعتبر → fallback */
    }
  }
  return new URL(request.url).origin;
}

async function handleInvoiceCallback(
  invoiceId: string,
  providerKey: string,
  query: Record<string, string | string[] | undefined>,
  origin: string,
): Promise<NextResponse> {
  const invoiceRows = await db.select().from(invoices).where(eq(invoices.id, invoiceId)).limit(1);
  const invoice = invoiceRows[0];
  if (!invoice) return redirectResult(origin, "failed", { reason: "invoice_not_found" });

  // کال‌بک تکراری (دکمه‌ی بازگشت مرورگر یا فراخوانی دوباره‌ی درگاه) نباید
  // اطلاع‌رسانی تکراری بفرستد.
  if (invoice.status === "PAID") {
    return redirectResult(origin, "success", { invoice: invoice.id, dup: "1" });
  }

  const result = await verifyPayment({
    invoiceId,
    providerKey,
    amount: invoice.amount,
    query,
  });

  if (result.success) {
    const settle = await settleInvoicePayment({
      invoiceId,
      refId: result.refId,
      amount: invoice.amount,
    });
    if (!settle.ok) {
      return redirectResult(origin, "failed", { invoice: invoice.id, reason: "settle_failed" });
    }
    return redirectResult(origin, "success", {
      invoice: invoice.id,
      ref: result.refId,
      amount: String(invoice.amount),
      ...(settle.fullyPaid ? { full: "1" } : {}),
      ...(settle.orderStarted ? { started: "1" } : {}),
    });
  }

  logOrderEventSafe(invoice.orderId, `تایید پرداخت فاکتور ناموفق بود: ${result.message}`);
  return redirectResult(origin, "failed", { invoice: invoice.id, reason: result.message });
}

async function handleOrderCallback(
  orderId: string,
  providerKey: string,
  query: Record<string, string | string[] | undefined>,
  origin: string,
): Promise<NextResponse> {
  const orderRows = await db.select().from(orders).where(eq(orders.id, orderId)).limit(1);
  const order = orderRows[0];
  if (!order || !order.totalPrice) {
    return redirectResult(origin, "failed", { order: orderId, reason: "order_not_found" });
  }

  // اگر این سفارش قبلا با موفقیت پرداخت شده (مثلا کاربر روی دکمه‌ی بازگشت مرورگر
  // زده یا کال‌بک زرین‌پال دوباره فراخوانی شده)، دوباره verify/notify انجام
  // نمی‌دهیم تا پیامک/ایمیل «پرداخت تایید شد» تکراری ارسال نشود.
  if (order.status === "PAID") {
    return redirectResult(origin, "success", { order: orderId, dup: "1" });
  }

  const result = await verifyPayment({
    orderId,
    providerKey,
    amount: order.totalPrice,
    query,
  });

  if (result.success) {
    // به‌روزرسانی وضعیت را شرط به status فعلی می‌کنیم تا اگر دو درخواست هم‌زمان
    // به این کال‌بک برسند، فقط یکی از notifyOrderEvent را اجرا کند.
    const updated = await db
      .update(orders)
      .set({ status: "PAID", paidAt: new Date(), paymentRefId: result.refId, updatedAt: new Date() })
      .where(and(eq(orders.id, orderId), ne(orders.status, "PAID")))
      .returning({ id: orders.id });
    if (updated.length > 0) {
      notifyOrderEvent("PAYMENT_CONFIRMED", orderId);
      logOrderEvent({
        orderId,
        eventType: "PAID",
        description: `پرداخت با موفقیت انجام شد — کد رهگیری: ${result.refId ?? "—"}.`,
        actor: null,
      });
      await awardLoyaltyForPaidOrder(orderId);
      // CRM (فاز ۲): به‌روزرسانی ارزش واقعی مشتری (مجموع پرداخت‌ها) + تایید
      // وجود پروفایل CRM خودکار. شکست این بخش هرگز جریان پرداخت را خراب نمی‌کند.
      try {
        const { refreshCustomerValueForUser } = await import("@/lib/crm");
        await refreshCustomerValueForUser(order.customerId);
      } catch (error) {
        console.error("payment-callback: crm value refresh failed", error);
      }
    }
    return redirectResult(origin, "success", {
      order: orderId,
      ref: result.refId,
      amount: String(order.totalPrice),
    });
  }

  console.error(`payment verify failed (${providerKey}):`, result.message);
  logOrderEvent({
    orderId,
    eventType: "PAYMENT_FAILED",
    description: "تلاش برای پرداخت ناموفق بود.",
    actor: null,
  });
  return redirectResult(origin, "failed", { order: orderId, reason: result.message });
}

function logOrderEventSafe(orderId: string | null | undefined, description: string): void {
  if (!orderId) return;
  try {
    logOrderEvent({ orderId, eventType: "PAYMENT_FAILED", description, actor: null });
  } catch (error) {
    console.error("payment-callback: log failed", error);
  }
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const origin = callbackOrigin(request);
  const orderId = url.searchParams.get("order") ?? "";
  const invoiceId = url.searchParams.get("invoice") ?? "";
  const providerKey = url.searchParams.get("provider") || "ZARINPAL";
  const query = Object.fromEntries(url.searchParams.entries());

  if (invoiceId) return handleInvoiceCallback(invoiceId, providerKey, query, origin);
  if (!orderId) return redirectResult(origin, "failed", { reason: "missing_target" });
  return handleOrderCallback(orderId, providerKey, query, origin);
}

/**
 * سامان سپ کاربر را با POST برمی‌گرداند (فیلدهای State/RefNum/Token در body
 * به‌صورت application/x-www-form-urlencoded). منطق verify یکسان است.
 */
export async function POST(request: Request) {
  const url = new URL(request.url);
  const origin = callbackOrigin(request);
  const orderId = url.searchParams.get("order") ?? "";
  const invoiceId = url.searchParams.get("invoice") ?? "";
  const providerKey = url.searchParams.get("provider") || "SAMAN_SEP";
  const form = await request.formData().catch(() => new FormData());
  const query: Record<string, string | string[] | undefined> = {};
  for (const [k, v] of form.entries()) {
    if (typeof v === "string") query[k] = v;
  }

  if (invoiceId) return handleInvoiceCallback(invoiceId, providerKey, query, origin);
  if (!orderId) return redirectResult(origin, "failed", { reason: "missing_target" });
  return handleOrderCallback(orderId, providerKey, query, origin);
}
