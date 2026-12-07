import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { privatePageMetadata } from "@/lib/seo";
import CompletePhoneForm from "./CompletePhoneForm";

/**
 * تکمیل شماره موبایل برای حساب‌های ساخته‌شده با گوگل — نسخه ۳.۶
 * صفحه خصوصی است: noindex و بدون canonical.
 */
export const dynamic = "force-dynamic";

export const metadata: Metadata = privatePageMetadata(
  "تکمیل شماره موبایل",
  "ثبت یک‌باره‌ی شماره موبایل پس از ورود با گوگل.",
);

export default async function CompletePhonePage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  // شماره دارد → این صفحه معنا ندارد.
  if (user.phone) redirect(user.phoneVerified ? "/account" : "/verify");

  return <CompletePhoneForm />;
}
