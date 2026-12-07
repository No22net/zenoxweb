import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { loyaltyPoints, orders, referrals, siteSettings } from "@/db/schema";
import { newId } from "@/lib/auth";
import { SETTINGS_ID } from "@/lib/settings";

/**
 * امتیازدهی خودکار پرداخت سفارش + پورسانت معرفی — از callback پرداخت
 * (src/app/api/payment/callback/route.ts) دقیقاً همان لحظه‌ای صدا زده
 * می‌شود که وضعیت سفارش برای اولین‌بار به PAID تغییر می‌کند (شرط
 * ne(status, "PAID") در خود کال‌بک تضمین می‌کند این یک‌بار بیشتر اجرا
 * نمی‌شود، پس این‌جا نیازی به چک تکراری نیست).
 *
 * نرخ تبدیل (loyaltyPointsPerToman) و امتیاز پاداش معرفی
 * (loyaltyReferralBonusPoints) از تنظیمات سایت خوانده می‌شوند — قابل‌تنظیم
 * از پنل ادمین، نه عدد ثابت در کد (طبق تصمیم قبلی پروژه).
 */
export async function awardLoyaltyForPaidOrder(orderId: string): Promise<void> {
  try {
    const order = (await db.select().from(orders).where(eq(orders.id, orderId)).limit(1))[0];
    if (!order || !order.totalPrice || order.totalPrice <= 0) return;

    const settings = (await db.select().from(siteSettings).where(eq(siteSettings.id, SETTINGS_ID)).limit(1))[0];
    const pointsPerToman = settings?.loyaltyPointsPerToman || 10000;
    const referralBonus = settings?.loyaltyReferralBonusPoints ?? 50;

    // ۱) امتیاز خرید برای خود مشتری
    const earnedPoints = Math.floor(order.totalPrice / pointsPerToman);
    if (earnedPoints > 0) {
      await db.insert(loyaltyPoints).values({
        id: newId(),
        userId: order.customerId,
        points: earnedPoints,
        reason: "EARNED_ORDER",
        orderId: order.id,
      });
    }

    // ۲) پورسانت معرفی — فقط برای اولین سفارش پرداخت‌شده‌ی همین مشتری (تا
    // معرف به‌ازای هر خرید بعدی زیرمجموعه‌اش دوباره پاداش نگیرد؛ طبق تصمیم
    // پروژه، معرفی یک پاداش «اولین خرید موفق» است، نه سهم مستمر).
    const referral = (
      await db.select().from(referrals).where(eq(referrals.referredUserId, order.customerId)).limit(1)
    )[0];
    if (referral && referralBonus > 0) {
      const priorPaidOrders = await db
        .select({ id: orders.id })
        .from(orders)
        .where(and(eq(orders.customerId, order.customerId), eq(orders.status, "PAID")));
      // در لحظه‌ی اجرای این تابع، خودِ همین سفارش هم‌اکنون PAID شده، پس اگر
      // این تنها سفارش PAID این مشتری باشد یعنی این اولین خرید موفق اوست.
      const isFirstPaidOrder = priorPaidOrders.length === 1 && priorPaidOrders[0]!.id === order.id;
      if (isFirstPaidOrder) {
        await db.insert(loyaltyPoints).values({
          id: newId(),
          userId: referral.referrerId,
          points: referralBonus,
          reason: "EARNED_REFERRAL",
          orderId: order.id,
        });
      }
    }
  } catch (error) {
    // امتیازدهی هرگز نباید جریان اصلی پرداخت را مختل کند
    console.error("awardLoyaltyForPaidOrder failed", orderId, error);
  }
}

/** تولید کد تخفیف خوانا (مثلا ZNX-7F3K9A2) — یکتایی توسط UNIQUE در دیتابیس تضمین می‌شود. */
export function generateDiscountCode(): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // بدون حروف/ارقام مشابه (0/O، 1/I) برای خوانایی
  let suffix = "";
  for (let i = 0; i < 7; i++) suffix += chars[Math.floor(Math.random() * chars.length)];
  return `ZNX-${suffix}`;
}
