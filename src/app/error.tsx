"use client";

import { useEffect } from "react";
import Icon from "@/components/Icon";

/**
 * error.tsx (بر خلاف global-error.tsx) خطاهایی را می‌گیرد که *داخل* درخت
 * صفحات رخ می‌دهند، نه در خودِ RootLayout — یعنی Navbar/Footer و ساختار کلی
 * سایت سالم است و فقط محتوای یک صفحه‌ی خاص (مثلا به‌خاطر یک کوئری ناموفق
 * دیتابیس، یا مثلاً به‌خاطر تاخیر کوتاه بالا آمدن دیتابیس در همان چند ثانیه‌ی
 * اول بعد از ری‌استارت کانتینر) خطا داده. قبل از این فایل، چنین خطایی هم به
 * صفحه‌ی خام پیش‌فرض Next.js می‌رسد.
 *
 * نسخه ۲.۴ — هر خطا قبل از نمایش این صفحه به گزارشگر مرکزی (error-reporter)
 * فرستاده می‌شود تا در error_logs ثبت و به تلگرام مالک اعلام شود.
 */
export default function ErrorBoundary({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error("route error:", error);
    // گزارش سمت کلاینت: به endpoint سبک API می‌فرستیم (گزارشگر سمت سرور
    // یوزر/IP/دستگاه را از هدرها کامل می‌کند).
    void fetch("/api/errors/report", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        message: error.message,
        stack: error.stack?.slice(0, 3000),
        digest: error.digest ?? "",
        source: "PAGE_ERROR",
      }),
    }).catch(() => undefined);
  }, [error]);

  return (
    <div className="mx-auto flex min-h-[60vh] max-w-lg flex-col items-center justify-center px-4 text-center">
      <div className="glass flex w-full flex-col items-center rounded-3xl p-8 shadow-lg">
        <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-[var(--brand)] text-[var(--text-invert)]">
          <Icon src="refresh" size={28} />
        </div>
        <h1 className="mb-2 text-lg font-extrabold text-[var(--text-primary)]">مشکلی پیش آمد</h1>
        <p className="mb-6 text-sm leading-8 text-[var(--text-secondary)]">
          بارگذاری این بخش با خطا مواجه شد. معمولاً یک تلاش مجدد مشکل را حل می‌کند.
          {error.digest && (
            <span className="mt-2 block text-[11px] text-[var(--text-tertiary)]">کد پیگیری: {error.digest}</span>
          )}
        </p>
        <button onClick={() => reset()} className="btn btn-primary">
          تلاش مجدد
        </button>
      </div>
    </div>
  );
}
