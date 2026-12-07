"use client";

import { useEffect } from "react";
import ErrorState from "@/components/ErrorState";

/**
 * مرز خطای بخش پنل مدیریت — نسخه ۲.۸.
 *
 * چرا لازم است: بدون این فایل، خطای رندر در صفحات این بخش تا
 * `src/app/error.tsx` بالا می‌رود و کاربر پوسته‌ی بخش را از دست می‌دهد.
 * با این مرز، ناوبری و چیدمان پنل مدیریت سالم می‌ماند و فقط محتوای همان
 * صفحه با صفحه‌ی خطای هم‌سبک سایت جایگزین می‌شود.
 *
 * ظاهر و تم (روشن/تاریک) از ErrorState می‌آید و چون این کامپوننت داخل layout
 * رندر می‌شود، به globals.css و متغیرهای تم دسترسی دارد.
 */
export default function AdminRouteError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error("ADMIN route error:", error);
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
        source: "ADMIN",
        severity: "ERROR",
      }),
    }).catch(() => {});
  }, [error]);

  return (
    <ErrorState
      title="پنل مدیریت بارگذاری نشد"
      description="در نمایش این صفحه از پنل خطایی رخ داد. اطلاعاتش برای ما ثبت شده و اگر تکرار شود بررسی می‌کنیم."
      digest={error.digest}
      onRetry={reset}
      actions={[
        { href: "/admin", label: "بازگشت به داشبورد" },
        { href: "/admin/error-logs", label: "لاگ خطاها" },
        { href: "/", label: "صفحه اصلی سایت" }
      ]}
      note="اگر تکرار شد، کد پیگیری بالا را همراه درخواستت به پشتیبانی بفرست."
    />
  );
}
