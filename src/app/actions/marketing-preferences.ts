"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { db } from "@/db";
import { users } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";

/**
 * تنظیم شخصی پیامک تبلیغاتی — فقط روی کمپین‌های تبلیغاتی اثر دارد.
 * پیامک تراکنشی (کد ورود، وضعیت سفارش) از این پرچم مستقل است و ارسال می‌شود.
 */
export async function saveSmsMarketingPreferenceAction(formData: FormData) {
  const user = await getCurrentUser();
  if (!user) return { ok: false, message: "ابتدا وارد حساب شوید." };

  const optOut = formData.get("smsMarketingOptOut") === "on";
  await db
    .update(users)
    .set({ smsMarketingOptOut: optOut })
    .where(eq(users.id, user.id));

  revalidatePath("/account");
  return {
    ok: true,
    message: optOut
      ? "دریافت پیامک تبلیغاتی برای شما غیرفعال شد."
      : "دریافت پیامک تبلیغاتی برای شما فعال شد.",
  };
}
