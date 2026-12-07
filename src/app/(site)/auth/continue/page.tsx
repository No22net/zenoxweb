import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { privatePageMetadata } from "@/lib/seo";

/**
 * مقصد بعد از callback گوگل — نسخه ۳.۶
 *
 * این صفحه هیچ محتوایی ندارد؛ فقط تصمیم می‌گیرد کاربر به کجا برود:
 *   • بدون شماره موبایل → /complete-phone (تکمیل یک‌باره)
 *   • موبایل تاییدنشده → /verify
 *   • بر اساس نقش → پنل مدیریت / پشتیبانی / حساب من
 *
 * وجود این مرحله باعث می‌شود `redirect` در callback گوگل همیشه یک مسیر ثابت
 * و امن باشد (بدون پارامتر callbackUrl قابل‌دستکاری).
 */
export const dynamic = "force-dynamic";

export const metadata: Metadata = privatePageMetadata("ورود با گوگل");

export default async function AuthContinuePage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  if (!user.phone) redirect("/complete-phone");
  if (!user.phoneVerified) redirect("/verify");

  if (user.role === "OWNER" || user.role === "ADMIN") redirect("/admin");
  if (user.role === "SUPPORT") redirect("/support");
  redirect("/account");
}
