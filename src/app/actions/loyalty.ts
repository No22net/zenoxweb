"use server";

import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { db } from "@/db";
import { discountCodes, loyaltyPoints, loyaltyRedemptions, loyaltyRewards, orders } from "@/db/schema";
import { getCurrentUser, newId } from "@/lib/auth";
import { generateDiscountCode } from "@/lib/loyalty";

export type LoyaltyActionState = { ok: boolean; message: string };

/**
 * بازخرید یک جایزه از کاتالوگ باشگاه مشتریان. تمام عملیات (چک موجودی، کسر
 * امتیاز، ثبت بازخرید، صدور کد تخفیف) در یک تراکنش دیتابیسی انجام می‌شود
 * تا اگر دو درخواست هم‌زمان (مثلاً دو تب باز) برسند، امتیاز هرگز بیش از
 * موجودی واقعی مصرف نشود.
 */
export async function redeemLoyaltyRewardAction(
  _prev: LoyaltyActionState,
  formData: FormData,
): Promise<LoyaltyActionState> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, message: "ابتدا وارد حساب کاربری خود شوید." };

  const rewardId = String(formData.get("rewardId") ?? "");
  const reward = (await db.select().from(loyaltyRewards).where(eq(loyaltyRewards.id, rewardId)).limit(1))[0];
  if (!reward || !reward.isActive) return { ok: false, message: "این جایزه دیگر در دسترس نیست." };

  try {
    const result = await db.transaction(async (tx) => {
      // موجودی امتیاز را دوباره داخل خودِ تراکنش محاسبه می‌کنیم (نه از
      // مقداری که قبل از تراکنش خوانده شده) تا race condition واقعی رخ ندهد.
      const pointRows = await tx.select({ points: loyaltyPoints.points }).from(loyaltyPoints).where(eq(loyaltyPoints.userId, user.id));
      const balance = pointRows.reduce((sum, r) => sum + r.points, 0);
      if (balance < reward.pointsCost) {
        throw new Error("INSUFFICIENT_POINTS");
      }

      await tx.insert(loyaltyPoints).values({
        id: newId(),
        userId: user.id,
        points: -reward.pointsCost,
        reason: "REDEEMED_REWARD",
      });

      const redemptionId = newId();
      await tx.insert(loyaltyRedemptions).values({
        id: redemptionId,
        userId: user.id,
        rewardId: reward.id,
        rewardTitleSnapshot: reward.title,
        pointsCostSnapshot: reward.pointsCost,
        // FREE_SERVICE نیاز به اقدام دستی پشتیبانی دارد؛ بقیه بلافاصله تکمیل‌شده تلقی می‌شوند
        status: reward.rewardType === "FREE_SERVICE" ? "PENDING" : "FULFILLED",
      });

      // برای انواع تخفیفی، بلافاصله یک کد تخفیف یک‌بارمصرف صادر می‌شود
      if (reward.rewardType === "PERCENT_DISCOUNT" || reward.rewardType === "FIXED_DISCOUNT") {
        let code = generateDiscountCode();
        // برخورد کد (احتمال بسیار کم) را با چند تلاش مجدد پوشش می‌دهیم
        for (let attempt = 0; attempt < 5; attempt++) {
          const exists = await tx.select({ id: discountCodes.id }).from(discountCodes).where(eq(discountCodes.code, code)).limit(1);
          if (exists.length === 0) break;
          code = generateDiscountCode();
        }
        await tx.insert(discountCodes).values({
          id: newId(),
          code,
          userId: user.id,
          discountType: reward.rewardType === "PERCENT_DISCOUNT" ? "PERCENT" : "FIXED",
          percentValue: reward.percentValue,
          amountValue: reward.amountValue,
          sourceType: "LOYALTY_REDEMPTION",
          sourceRedemptionId: redemptionId,
        });
        return { code };
      }
      return { code: null };
    });

    revalidatePath("/account/loyalty");
    return {
      ok: true,
      message: result.code
        ? `جایزه بازخرید شد! کد تخفیف شما: ${result.code} — در پرداخت سفارش بعدی وارد کنید.`
        : "درخواست شما ثبت شد. پشتیبانی به‌زودی برای فعال‌سازی این خدمت با شما هماهنگ می‌کند.",
    };
  } catch (error) {
    if (error instanceof Error && error.message === "INSUFFICIENT_POINTS") {
      return { ok: false, message: "امتیاز شما برای این جایزه کافی نیست." };
    }
    console.error("redeemLoyaltyRewardAction failed", error);
    return { ok: false, message: "خطایی رخ داد، دوباره تلاش کنید." };
  }
}

/**
 * اعمال کد تخفیف روی یک سفارش — فقط قبل از پرداخت (وضعیت
 * APPROVED_BY_CUSTOMER) قابل استفاده است، دقیقاً هم‌زمان با تاییدنهایی
 * قیمت توسط مشتری، تا discountAmount در لحظه‌ی محاسبه‌ی مبلغ نهایی پرداختی
 * لحاظ شود.
 */
export async function applyDiscountCodeAction(
  _prev: LoyaltyActionState,
  formData: FormData,
): Promise<LoyaltyActionState> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, message: "ابتدا وارد حساب کاربری خود شوید." };

  const orderId = String(formData.get("orderId") ?? "");
  const codeInput = String(formData.get("code") ?? "").trim().toUpperCase();
  if (!orderId || !codeInput) return { ok: false, message: "کد تخفیف را وارد کنید." };

  const order = (await db.select().from(orders).where(and(eq(orders.id, orderId), eq(orders.customerId, user.id))).limit(1))[0];
  if (!order) return { ok: false, message: "سفارش یافت نشد." };
  if (!["APPROVED_BY_CUSTOMER", "QUOTED"].includes(order.status)) {
    return { ok: false, message: "کد تخفیف فقط قبل از پرداخت قابل استفاده است." };
  }
  if (order.appliedDiscountCodeId) return { ok: false, message: "قبلاً یک کد تخفیف روی این سفارش اعمال شده است." };
  if (!order.totalPrice) return { ok: false, message: "ابتدا باید پیش‌فاکتور سفارش صادر شده باشد." };

  const code = (
    await db.select().from(discountCodes).where(and(eq(discountCodes.code, codeInput), eq(discountCodes.userId, user.id))).limit(1)
  )[0];
  if (!code) return { ok: false, message: "کد تخفیف نامعتبر است." };
  if (code.isUsed) return { ok: false, message: "این کد تخفیف قبلاً استفاده شده است." };

  const discountAmount =
    code.discountType === "PERCENT"
      ? Math.round((order.totalPrice * (code.percentValue ?? 0)) / 100)
      : Math.min(code.amountValue ?? 0, order.totalPrice); // تخفیف هرگز نباید مبلغ سفارش را منفی کند

  await db.transaction(async (tx) => {
    await tx
      .update(discountCodes)
      .set({ isUsed: true, usedOnOrderId: order.id, usedAt: new Date() })
      .where(eq(discountCodes.id, code.id));
    await tx
      .update(orders)
      .set({
        discountAmount,
        appliedDiscountCodeId: code.id,
        totalPrice: order.totalPrice! - discountAmount,
        updatedAt: new Date(),
      })
      .where(eq(orders.id, order.id));
  });

  revalidatePath(`/account/orders/${orderId}`);
  return { ok: true, message: `کد تخفیف اعمال شد — ${discountAmount.toLocaleString("fa-IR")} تومان از مبلغ سفارش کم شد.` };
}
