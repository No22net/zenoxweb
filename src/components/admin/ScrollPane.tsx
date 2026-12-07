"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { usePathname } from "next/navigation";

/**
 * پنل اسکرول مستقل محتوای پنل‌ها — نسخه ۳.۱
 *
 * درخواست مالک: «قسمت‌های عادی یک اسکرول جدا و قسمت باز‌شده یک اسکرول جدا» —
 * یعنی سایدبار ناوبری و محتوای صفحه دو اسکرول مستقل داشته باشند، نه یک اسکرول
 * مشترک برای کل صفحه.
 *
 * پیاده‌سازی: پوسته‌ی پنل `h-dvh overflow-hidden` است و این کامپوننت تنها
 * ناحیه‌ی اسکرول‌پذیر محتواست (`overflow-y-auto` + `overscroll-contain`).
 * چون دیگر window اسکرول نمی‌شود، Next نمی‌تواند هنگام تغییر مسیر اسکرول را
 * به بالا برگرداند؛ این کامپوننت با هر تغییر pathname خودش `scrollTop` را صفر
 * می‌کند — دقیقاً همان رفتاری که کاربر انتظار دارد (رفتن به صفحه‌ی جدید = از
 * بالای صفحه‌ی جدید).
 *
 * نسخه ۳.۳ — `@container` روی همین ناحیه:
 *
 * ستون‌های صفحات پنل (ادمین و پشتیبانی) با `md:`/`lg:` (عرض viewport) چیده
 * می‌شدند، در حالی که سایدبار ۲۴۰px از عرض کم می‌کند؛ نتیجه در ۱۰۲۴–۱۲۸۰px
 * ستون‌های تنگ و شکسته بود. حالا هر گریدی با `@3xl:`/`@4xl:` به عرض واقعی
 * همین ناحیه پاسخ می‌دهد، نه عرض پنجره.
 *
 * نکته‌ی مهم: `container-type: inline-size` یک containing block برای فرزندان
 * `position: fixed` می‌سازد؛ پس هیچ مودال fixedی نباید داخل این ناحیه رندر شود
 * (مودال‌های پنل — مثل قرارداد حساب کاربری — با portal بیرون از آن می‌آیند).
 */
export default function ScrollPane({
  children,
  className = "",
}: {
  children: ReactNode;
  className?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const pathname = usePathname();

  useEffect(() => {
    // فقط هنگام تغییر مسیر؛ رندرهای عادی نباید آرام‌آرام اسکرول را بپرند.
    ref.current?.scrollTo({ top: 0, left: 0 });
  }, [pathname]);

  return (
    <div
      ref={ref}
      data-scroll-pane
      className={`@container min-h-0 flex-1 overflow-y-auto overscroll-contain pb-2 ${className}`}
    >
      {children}
    </div>
  );
}
