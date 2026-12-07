"use server";

import { eq, or } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { db } from "@/db";
import { users } from "@/db/schema";
import { hashPassword, newId, requireOwner } from "@/lib/auth";
import { sendCustomerWelcomeInBackground } from "@/lib/customer-welcome";

export type CustomerActionState = { ok: boolean; message: string };

/**
 * نسخه ۲.۳ — ساخت اکانت مشتری از پنل ادمین (فقط OWNER).
 *
 * مالک نام/ایمیل/موبایل و رمز اولیه‌ی مشتری را تعیین می‌کند؛ حساب CUSTOMER
 * ساخته می‌شود و پیام خوش‌آمد خودکار (ایمیل + در صورت پیکربندی پیامک) با
 * اطلاعات ورود در پس‌زمینه برای خود مشتری ارسال می‌شود — شکست ارسال هرگز
 * ساخت حساب را نمی‌شکند و در لاگ اطلاع‌رسانی پنل قابل مشاهده است.
 */
export async function createCustomerAction(
  _prev: CustomerActionState,
  formData: FormData,
): Promise<CustomerActionState> {
  await requireOwner();

  const name = String(formData.get("name") ?? "").trim();
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const phone = String(formData.get("phone") ?? "").trim();
  const password = String(formData.get("password") ?? "");

  // هر مسیر خطا پیام مشخصی برمی‌گرداند تا در فرم نمایش داده شود (هم‌الگوی
  // createStaffAction — «دکمه را زدم و هیچ اتفاقی نیفتاد» دیگر رخ نمی‌دهد).
  if (!name) return { ok: false, message: "نام مشتری را وارد کنید." };
  if (!email) return { ok: false, message: "ایمیل را وارد کنید." };
  if (!phone) return { ok: false, message: "شماره موبایل را وارد کنید." };
  if (password.length < 8) return { ok: false, message: "رمز عبور اولیه باید حداقل ۸ کاراکتر باشد." };

  const existing = await db
    .select({ id: users.id, email: users.email, phone: users.phone })
    .from(users)
    .where(or(eq(users.email, email), eq(users.phone, phone)));

  if (existing.some((u) => u.email === email)) {
    return { ok: false, message: "این ایمیل قبلاً در سیستم ثبت شده است." };
  }
  if (existing.some((u) => u.phone === phone)) {
    return { ok: false, message: "این شماره موبایل قبلاً در سیستم ثبت شده است." };
  }

  await db.insert(users).values({
    id: newId(),
    name,
    email,
    phone,
    role: "CUSTOMER",
    permissions: [],
    passwordHash: hashPassword(password),
    // شماره/ایمیل توسط مالک تعیین شده — از نظر سیستم تاییدشده در نظر گرفته
    // می‌شود تا مشتری برای اولین ورود در تله‌ی تایید OTP گیر نکند.
    phoneVerified: true,
    emailVerified: true,
  });

  revalidatePath("/admin/users");

  // پیام خوش‌آمد با اطلاعات ورود — در پس‌زمینه، بدون بلاک‌کردن پاسخ.
  sendCustomerWelcomeInBackground({ name, email, phone, password });

  return {
    ok: true,
    message: `حساب ${name} ساخته شد و پیام خوش‌آمد برایش ارسال می‌شود.`,
  };
}
