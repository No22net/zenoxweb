import type { Metadata } from "next";
import { isGoogleLoginAvailable } from "@/lib/google-oauth";
import { privatePageMetadata } from "@/lib/seo";
import RegisterForm from "./RegisterForm";

// نسخه ۳.۵ — این صفحه قبلاً هیچ متایی نداشت؛ یعنی عنوان و توضیحِ صفحه‌ی اصلی
// را ارث می‌برد و قابل ایندکس بود (یکی از دلایل «Crawled – currently not
// indexed» و محتوای تکراری).
export const metadata: Metadata = privatePageMetadata(
  "ساخت حساب کاربری",
  "ثبت‌نام در ZeNOxWeb با شماره موبایل؛ پیگیری سفارش، قرارداد و تیکت‌های پشتیبانی در یک پنل.",
);

// مثل /login: فعال‌بودن دکمه‌ی گوگل از تنظیمات پنل می‌آید و باید هر درخواست
// تازه خوانده شود (افزودن/حذف کلید بدون ری‌استارت اثر کند).
export const dynamic = "force-dynamic";

type SearchParams = Promise<{ ref?: string }>;

export default async function RegisterPage({ searchParams }: { searchParams: SearchParams }) {
  const { ref } = await searchParams;
  // ثبت‌نام یک‌کلیکی با گوگل فقط وقتی کلیدهای OAuth تنظیم شده باشند.
  return <RegisterForm referralCode={ref ?? ""} googleEnabled={await isGoogleLoginAvailable()} />;
}
