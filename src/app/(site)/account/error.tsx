"use client";

import { useEffect } from "react";
import ErrorState from "@/components/ErrorState";

/**
 * مرز خطای بخش حساب کاربری — نسخه ۲.۸.
 *
 * چرا لازم است: بدون این فایل، خطای رندر در صفحات این بخش تا
 * `src/app/error.tsx` بالا می‌رود و کاربر پوسته‌ی بخش را از دست می‌دهد.
 * با این مرز، ناوبری و چیدمان حساب کاربری سالم می‌ماند و فقط محتوای همان
 * صفحه با صفحه‌ی خطای هم‌سبک سایت جایگزین می‌شود.
 *
 * ظاهر و تم (روشن/تاریک) از ErrorState می‌آید و چون این کامپوننت داخل layout
 * رندر می‌شود، به globals.css و متغیرهای تم دسترسی دارد.
 */
export default function AccountRouteError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error("ACCOUNT route error:", error);
    // گزارش سمت کلاینت؛ سمت سرور یوزر/IP/دستگاه را از هدرها کامل می‌کند
    // و در error_logs ثبت می‌شود (و به تلگرام مالک می‌رسد).
    void fetch("/api/errors/report", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        message: error.message,
        stack: error.stack?.slice(0, 3000),
        digest: error.digest ?? "",
        path: typeof window !== "undefined" ? window.location.pathname : "",
        source: "ACCOUNT",
        severity: "ERROR",
      }),
    }).catch(() => {});
  }, [error]);

  return (
    <ErrorState
      title="بخش حساب کاربری بارگذاری نشد"
      description="در نمایش این صفحه خطایی رخ داد. اطلاعاتش برای ما ثبت شده است."
      digest={error.digest}
      onRetry={reset}
      actions={[
        { href: "/account", label: "بازگشت به حساب" },
        { href: "/account/orders", label: "سفارش‌های من" },
        { href: "/", label: "صفحه اصلی سایت" }
      ]}
      note="اگر تکرار شد، کد پیگیری بالا را همراه پیامتان به پشتیبانی بفرستید."
    />
  );
}
