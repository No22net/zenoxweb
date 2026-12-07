"use client";

import { useActionState } from "react";
import { redeemLoyaltyRewardAction, type LoyaltyActionState } from "@/app/actions/loyalty";

const initial: LoyaltyActionState = { ok: false, message: "" };

/**
 * دکمه‌ی بازخرید یک جایزه. هر کارت جایزه یک نمونه‌ی جدا از این کامپوننت
 * است (نه یک فرم مشترک با select) چون نتیجه/پیام باید مخصوص همان جایزه
 * نمایش داده شود، نه یک پیام مشترک بالای صفحه که معلوم نباشد مربوط به
 * کدام درخواست بود.
 */
export default function RedeemRewardButton({
  rewardId,
  canAfford,
}: {
  rewardId: string;
  canAfford: boolean;
}) {
  const [state, action, pending] = useActionState(redeemLoyaltyRewardAction, initial);

  return (
    <form action={action} className="space-y-2">
      <input type="hidden" name="rewardId" value={rewardId} />
      <button type="submit" disabled={!canAfford || pending} className="btn btn-primary w-full disabled:cursor-not-allowed disabled:opacity-40">
        {pending ? "در حال ثبت..." : canAfford ? "بازخرید جایزه" : "امتیاز کافی نیست"}
      </button>
      {state.message && (
        <p className={`text-[11px] leading-6 ${state.ok ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400"}`}>
          {state.message}
        </p>
      )}
    </form>
  );
}
