"use client";

import { useTransition } from "react";
import { moveOrderStepAction } from "@/app/actions/admin";
import { ORDER_STATUS_FLOW, ORDER_STATUS_LABELS } from "@/lib/format";

/**
 * به‌جای منوی کشویی برای انتخاب وضعیت سفارش، مرحله‌ی کنونی را در یک نوار
 * مرحله‌ای نشان می‌دهد و با دو دکمه‌ی «مرحله قبل» / «مرحله بعد» می‌شود
 * مرحله‌به‌مرحله جلو یا عقب رفت — پرش مستقیم به یک مرحله‌ی دلخواه (که ممکن
 * است مراحل میانی را نادیده بگیرد) دیگر امکان‌پذیر نیست.
 */
export default function OrderStatusStepper({ orderId, status }: { orderId: string; status: string }) {
  const [pending, startTransition] = useTransition();
  const currentIndex = ORDER_STATUS_FLOW.indexOf(status);
  const isCancelled = currentIndex === -1;

  const move = (direction: "prev" | "next") => {
    const formData = new FormData();
    formData.set("id", orderId);
    formData.set("direction", direction);
    startTransition(() => {
      moveOrderStepAction(formData);
    });
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        {ORDER_STATUS_FLOW.map((s, i) => {
          const isCurrent = !isCancelled && i === currentIndex;
          const isDone = !isCancelled && i < currentIndex;
          return (
            <span key={s} className="relative rounded-full px-3 py-1 text-[11px]">
              {isCurrent && <span className="brand-gradient absolute inset-0 rounded-full" />}
              <span
                className={`relative transition-colors ${
                  isCurrent ? "text-[var(--text-invert)]" : isDone ? "text-emerald-700 dark:text-emerald-300" : "text-[var(--text-tertiary)]"
                }`}
              >
                {ORDER_STATUS_LABELS[s]}
              </span>
              {!isCurrent && (
                <span
                  className={`absolute inset-0 -z-10 rounded-full ${isDone ? "bg-emerald-100 dark:bg-emerald-500/15" : "bg-[var(--glass-soft-bg)]"}`}
                />
              )}
            </span>
          );
        })}
      </div>

      {isCancelled ? (
        <p className="text-[11px] text-[var(--text-tertiary)]">این سفارش لغو شده و از مسیر مرحله‌ای خارج است.</p>
      ) : (
        <div className="flex gap-2">
          <button
            type="button"
            disabled={pending || currentIndex <= 0}
            onClick={() => move("prev")}
            className="btn btn-ghost flex-1 disabled:cursor-not-allowed disabled:opacity-40"
          >
            ← مرحله قبل
          </button>
          <button
            type="button"
            disabled={pending || currentIndex >= ORDER_STATUS_FLOW.length - 1}
            onClick={() => move("next")}
            className="btn btn-primary flex-1 disabled:cursor-not-allowed disabled:opacity-40"
          >
            مرحله بعد →
          </button>
        </div>
      )}
    </div>
  );
}
