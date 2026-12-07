"use client";

import { useEffect, useState } from "react";

import { subscribeFeedback, type FeedbackItem } from "@/lib/ui-feedback";

/**
 * Toast بازخورد اکشن‌های ادمین — مونت‌شده در src/app/admin/layout.tsx.
 *
 * سه نوع اعلان با رنگ/آیکون متمایز (هم‌زبان طراحی ادمین):
 *  - سبز: اکشن با موفقیت انجام شد
 *  - کهربایی: اکشن در حال انجام است (پیش از رسیدن پاسخ سرور)
 *  - سرخ: اکشن ناموفق بود (خطای اعتبارسنجی، دسترسی، دیتابیس و ...)
 *
 * toastهای در-حال-انجام هنگام رسیدن نتیجه (موفق/خطا) خودکار جایگزین می‌شوند تا
 * برای هر اکشن دقیقاً یک اعلان نهایی روی صفحه بماند. toastهای «انجام نشد» تا
 * زمان بیشتری نمایش داده می‌شوند تا ادمین فرصت خواندن پیام خطا را داشته باشد.
 */

const PENDING_MS = 15_000;
const SUCCESS_MS = 4_500;
const ERROR_MS = 9_000;

const KIND_STYLE: Record<FeedbackItem["kind"], { border: string; bg: string; fg: string; icon: string; spin?: boolean }> = {
  success: {
    border: "border-emerald-400",
    bg: "bg-emerald-100 text-emerald-700 dark:bg-emerald-900/50 dark:text-emerald-300",
    fg: "",
    icon: "✓",
  },
  error: {
    border: "border-rose-400",
    bg: "bg-rose-100 text-rose-700 dark:bg-rose-900/50 dark:text-rose-300",
    fg: "",
    icon: "✕",
  },
  pending: {
    border: "border-amber-400",
    bg: "bg-amber-100 text-amber-700 dark:bg-amber-900/50 dark:text-amber-300",
    fg: "",
    icon: "◌",
    spin: true,
  },
};

export default function ActionToaster() {
  const [items, setItems] = useState<FeedbackItem[]>([]);

  useEffect(() => {
    const timers: ReturnType<typeof setTimeout>[] = [];

    const unsubscribe = subscribeFeedback((item) => {
      const ttl = item.kind === "pending" ? PENDING_MS : item.kind === "error" ? ERROR_MS : SUCCESS_MS;
      setItems((prev) => {
        // جایگزینی toast در-حال-انجام قبلی با نتیجه‌ی همان اکشن
        const filtered = item.kind === "pending" ? prev : prev.filter((p) => p.kind !== "pending");
        return [...filtered.slice(-3), item];
      });
      timers.push(
        setTimeout(() => {
          setItems((prev) => prev.filter((p) => p.id !== item.id));
        }, ttl),
      );
    });

    return () => {
      unsubscribe();
      timers.forEach(clearTimeout);
    };
  }, []);

  if (items.length === 0) return null;

  return (
    <div className="pointer-events-none fixed bottom-4 right-4 z-[110] flex w-[min(92vw,360px)] flex-col gap-2">
      {items.map((t) => {
        const style = KIND_STYLE[t.kind];
        return (
          <div
            key={t.id}
            className={`glass card pointer-events-auto block border-r-4 ${style.border} p-3 shadow-lg transition hover:shadow-xl`}
            role="status"
          >
            <div className="flex items-start gap-2">
              <span className={`mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-full ${style.bg} text-sm font-black`}>
                <span className={style.spin ? "inline-block animate-spin" : undefined}>{style.icon}</span>
              </span>
              <p className="min-w-0 flex-1 pt-1 text-xs font-bold leading-6 text-[var(--text-primary)]">{t.message}</p>
              <button
                type="button"
                aria-label="بستن"
                className="shrink-0 pb-1 text-[var(--text-tertiary)] hover:text-[var(--text-secondary)] "
                onClick={() => setItems((prev) => prev.filter((p) => p.id !== t.id))}
              >
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                  <path d="M18 6L6 18M6 6l12 12" />
                </svg>
              </button>
            </div>
          </div>
        );
      })}
    </div>
  );
}
