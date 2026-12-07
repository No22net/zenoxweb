"use client";

import { useEffect } from "react";
import ErrorState from "@/components/ErrorState";

/**
 * مرز خطای بخش پشتیبانی — نسخه ۲.۸.
 *
 * چرا لازم است: بدون این فایل، خطای رندر در صفحات این بخش تا
 * `src/app/error.tsx` بالا می‌رود و کاربر پوسته‌ی بخش را از دست می‌دهد.
 * با این مرز، ناوبری و چیدمان پشتیبانی سالم می‌ماند و فقط محتوای همان
 * صفحه با صفحه‌ی خطای هم‌سبک سایت جایگزین می‌شود.
 *
 * ظاهر و تم (روشن/تاریک) از ErrorState می‌آید و چون این کامپوننت داخل layout
 * رندر می‌شود، به globals.css و متغیرهای تم دسترسی دارد.
 */
export default function SupportRouteError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error("SUPPORT route error:", error);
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
        source: "SUPPORT",
        severity: "ERROR",
      }),
    }).catch(() => {});
  }, [error]);

  return (
    <ErrorState
      title="میز کار پشتیبانی بارگذاری نشد"
      description="در نمایش این صفحه خطایی رخ داد. اطلاعاتش برای ما ثبت شده است."
      digest={error.digest}
      onRetry={reset}
      actions={[
        { href: "/support", label: "بازگشت به میز کار" },
        { href: "/support/tickets", label: "تیکت‌ها" },
        { href: "/admin/error-logs", label: "لاگ خطاها" }
      ]}
      note="اگر تکرار شد، کد پیگیری بالا را برای پیگیری فنی ثبت کن."
    />
  );
}
