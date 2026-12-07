import Link from "next/link";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { orders, transactions } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { SEP_PAYMENT_URL } from "@/lib/payment/providers/saman-sep";
import { PAYMENT_SUBMIT_SCRIPT } from "@/lib/inline-scripts";

export const dynamic = "force-dynamic";

/**
 * صفحه‌ی واسط پرداخت سامان سپ — فاز بعد از v2.
 *
 * سپ برخلاف زرین‌پال با ریدایرکت 302 ساده کار نمی‌کند؛ باید یک فرم HTML با
 * متد POST و فیلد Token به https://sep.shaparak.ir/OnlinePG/OnlinePG سابمیت
 * شود. این صفحه آن فرم خودکار را رندر می‌کند (بدون نیاز به جاوااسکریپت، با
 * fallback دکمه در صورت بلاک‌بودن اسکریپت). token در URL صفحه‌ی واسط لو می‌رود
 * اما این اشکالی ندارد: token کوتاه‌مدت است و فقط با همین پرداخت قابل
 * استفاده؛ چیزی که هرگز نباید لو برود (TerminalId) در سرور می‌ماند.
 *
 * امنیت (نسخه ۲.۹ — دو نوع هدف):
 *  - `?kind=order`   فقط صاحب سفارش (یا مالک سایت) مجاز است — همان قاعده‌ی قبلی.
 *  - `?kind=invoice` پرداخت قسط/فاکتور از لینک توکن‌دار عمومی (`/pay/[token]`)
 *    بدون لاگین انجام می‌شود؛ صحت اینجا از روی خودِ تراکنش سنجیده می‌شود: فقط
 *    اگر تراکنشی با authority همین token و متعلق به همین فاکتور وجود داشته
 *    باشد فرم رندر می‌شود. چنین تراکنشی فقط وقتی ساخته شده که سرور ما پرداخت
 *    را شروع کرده باشد، پس بدون رمز هیچ‌کس به فرم درگاه نمی‌رسد.
 */

type Params = Promise<{ orderId: string }>;
type SearchParams = Promise<{ token?: string; kind?: string }>;

export default async function SepRedirectPage({
  params,
  searchParams,
}: {
  params: Params;
  searchParams: SearchParams;
}) {
  const { orderId } = await params;
  const { token, kind } = await searchParams;
  const isInvoice = kind === "invoice";

  let isAllowed = false;
  if (token) {
    if (isInvoice) {
      // پرداخت قسط از لینک عمومی — مجوز از تراکنش PENDING ساخته‌شده توسط سرور
      const txRows = await db
        .select({ id: transactions.id, invoiceId: transactions.invoiceId })
        .from(transactions)
        .where(eq(transactions.authority, token))
        .limit(1);
      isAllowed = Boolean(txRows[0] && txRows[0].invoiceId === orderId);
    } else {
      // فقط صاحب سفارش (یا مالک سایت) مجاز به دیدن صفحه‌ی انتقال به درگاه است
      const me = await getCurrentUser();
      const orderRows = await db
        .select({ id: orders.id, customerId: orders.customerId })
        .from(orders)
        .where(eq(orders.id, orderId))
        .limit(1);
      const order = orderRows[0];
      isAllowed = Boolean(order && me && (me.role === "OWNER" || me.id === order.customerId));
    }
  }

  if (!isAllowed || !token) {
    return (
      <div className="glass card mx-auto mt-10 max-w-md p-6 text-center">
        <h1 className="text-lg font-black text-[var(--text-primary)]">لینک پرداخت نامعتبر است</h1>
        <p className="mt-2 text-sm text-[var(--text-secondary)]">این صفحه پرداخت منقضی یا نامعتبر است. از صفحه‌ی سفارش دوباره تلاش کنید.</p>
        <Link href={isInvoice ? "/account/contracts" : "/account/orders"} className="btn btn-primary mt-4">
          {isInvoice ? "قراردادها و اقساط من" : "بازگشت به سفارش‌ها"}
        </Link>
      </div>
    );
  }

  return (
    <div className="mx-auto mt-16 max-w-md px-4 text-center">
      <div className="glass card p-8">
        <div className="mx-auto mb-4 h-10 w-10 animate-spin rounded-full border-4 border-indigo-200 border-t-indigo-600" />
        <h1 className="text-lg font-black text-[var(--text-primary)]">در حال انتقال به درگاه پرداخت سامان سپ…</h1>
        <p className="mt-2 text-sm text-[var(--text-secondary)]">
          اگر به‌صورت خودکار منتقل نشدید، دکمه‌ی زیر را بزنید.
        </p>
        <form id="sep-gateway-form" action={SEP_PAYMENT_URL} method="POST" className="mt-5">
          <input type="hidden" name="Token" value={token} />
          <input type="hidden" name="GetMethod" value="false" />
          <button type="submit" className="btn btn-primary w-full">
            ادامه‌ی پرداخت
          </button>
        </form>
        {/* سابمیت خودکار فرم درگاه — اسکریپت خام با suppressHydrationWarning؛
            در SSR داخل body همان‌جا رندر و بلافاصله پس از پارس اجرا می‌شود.
            d.getElementById به‌جای forms[0] تا اگر روزی فرم دیگری بالاتر رندر
            شد، فرم اشتباهی سابمیت نشود. */}
        <script
          suppressHydrationWarning
          dangerouslySetInnerHTML={{ __html: PAYMENT_SUBMIT_SCRIPT }}
        />
      </div>
    </div>
  );
}
