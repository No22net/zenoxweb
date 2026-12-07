"use client";

import { useActionState } from "react";
import { applyDiscountCodeAction, type LoyaltyActionState } from "@/app/actions/loyalty";

const initial: LoyaltyActionState = { ok: false, message: "" };

/**
 * فرم اعمال کد تخفیف روی سفارش — فقط در وضعیت QUOTED/APPROVED_BY_CUSTOMER
 * نمایش داده می‌شود (شرط نمایش در خود صفحه‌ی جزئیات سفارش چک می‌شود).
 * بعد از اعمال موفق، صفحه با revalidatePath در خودِ Action رفرش می‌شود و
 * مبلغ جدید (order.totalPrice به‌روزشده) نمایش داده خواهد شد.
 */
export default function ApplyDiscountCodeForm({ orderId, alreadyApplied }: { orderId: string; alreadyApplied: boolean }) {
  const [state, action, pending] = useActionState(applyDiscountCodeAction, initial);

  if (alreadyApplied) return null;

  return (
    <form action={action} className="flex flex-wrap items-start gap-2">
      <input type="hidden" name="orderId" value={orderId} />
      <input
        name="code"
        dir="ltr"
        placeholder="کد تخفیف (اختیاری)"
        className="input flex-1 text-center"
        style={{ minWidth: 160 }}
      />
      <button type="submit" disabled={pending} className="btn btn-ghost">
        {pending ? "..." : "اعمال کد"}
      </button>
      {state.message && (
        <p className={`w-full text-[11px] leading-6 ${state.ok ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400"}`}>
          {state.message}
        </p>
      )}
    </form>
  );
}
