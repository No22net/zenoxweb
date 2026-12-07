"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { acceptContractAction, payOrderAction } from "@/app/actions/orders";
import { toman } from "@/lib/format";
import FeedbackForm from "@/components/admin/FeedbackForm";

/**
 * قبل از پرداخت، مشتری باید متن قرارداد سفارش را ببیند و صراحتاً تیک تایید
 * را بزند. تا وقتی تایید نشده، دکمه‌ی پرداخت اصلاً رندر نمی‌شود — فقط دکمه‌ی
 * «مشاهده و تایید قرارداد» که یک مودال با متن کامل قرارداد باز می‌کند.
 *
 * دفاع واقعی سمت سرور در payOrderAction است (چک contractAcceptedAt)؛ این
 * کامپوننت فقط تجربه‌ی کاربری آن قانون را پیاده می‌کند.
 */
export default function ContractGate({
  orderId,
  totalPrice,
  contractText,
  accepted,
  paymentError,
}: {
  orderId: string;
  totalPrice: number;
  contractText: string;
  accepted: boolean;
  paymentError?: string;
}) {
  const [open, setOpen] = useState(false);
  const [read, setRead] = useState(false);
  /**
   * نسخه ۳.۳ — مودال با portal مستقیم روی body رندر می‌شود.
   * ستون محتوای پنل‌ها `@container` است و `container-type` یک containing block
   * برای فرزندان `position: fixed` می‌سازد؛ بدون portal، این مودال به ستون
   * محتوا محدود می‌شد و در وسط صفحه باز نمی‌شد.
   */
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  if (accepted) {
    return (
      <div className="space-y-2">
        {paymentError && (
          <p className="rounded-xl bg-rose-50 dark:bg-rose-500/10 px-3 py-2 text-xs leading-6 text-rose-700 dark:text-rose-300">{paymentError}</p>
        )}
        <p className="flex items-center gap-1.5 text-[11px] font-bold text-emerald-700 dark:text-emerald-300">قرارداد سفارش تایید شده است.</p>
        <FeedbackForm action={payOrderAction} label="پرداخت سفارش">
          <input type="hidden" name="orderId" value={orderId} />
          <button type="submit" className="btn btn-primary w-full">
            پرداخت آنلاین {toman(totalPrice)}
          </button>
        </FeedbackForm>
      </div>
    );
  }

  return (
    <div className="space-y-2">
      {paymentError && (
        <p className="rounded-xl bg-rose-50 dark:bg-rose-500/10 px-3 py-2 text-xs leading-6 text-rose-700 dark:text-rose-300">{paymentError}</p>
      )}
      <p className="rounded-xl bg-amber-50 dark:bg-amber-500/10 px-3 py-2 text-[11px] leading-6 text-amber-800">
        پیش از پرداخت، لازم است قرارداد سفارش را مطالعه و تایید کنید.
      </p>
      <button type="button" onClick={() => setOpen(true)} className="btn btn-primary w-full">
        مشاهده و تایید قرارداد
      </button>

      {open && mounted &&
        createPortal(
        <div
          className="fixed inset-0 z-[100] flex items-end justify-center bg-black/50 p-0 sm:items-center sm:p-4"
          onClick={() => setOpen(false)}
        >
          <div
            className="glass max-h-[85vh] w-full max-w-lg overflow-hidden rounded-t-3xl sm:rounded-3xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-white/40 /30 p-4">
              <h3 className="text-sm font-black text-[var(--text-primary)]">قرارداد سفارش</h3>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="rounded-lg px-2 py-1 text-xs text-[var(--text-tertiary)] hover:bg-[var(--bg-raised)] "
                aria-label="بستن"
              >
                بستن
              </button>
            </div>
            <div
              className="max-h-[55vh] overflow-y-auto whitespace-pre-line p-4 text-xs leading-7 text-[var(--text-primary)]"
              onScroll={(e) => {
                const el = e.currentTarget;
                if (!read && el.scrollTop + el.clientHeight >= el.scrollHeight - 24) setRead(true);
              }}
            >
              {contractText || "متن قراردادی هنوز از پنل مدیریت ثبت نشده است."}
            </div>
            <div className="space-y-3 border-t border-white/40 /30 p-4">
              <label className="flex items-start gap-2 text-[11px] leading-6 text-[var(--text-primary)]">
                <input
                  type="checkbox"
                  checked={read}
                  onChange={(e) => setRead(e.target.checked)}
                  className="mt-0.5 h-4 w-4 shrink-0 rounded border-[var(--input-border)]  accent-indigo-600"
                />
                متن قرارداد سفارش را مطالعه کردم و مفاد آن را می‌پذیرم.
              </label>
              <FeedbackForm action={acceptContractAction} label="تایید قرارداد">
                <input type="hidden" name="orderId" value={orderId} />
                <button type="submit" disabled={!read} className="btn btn-primary w-full disabled:opacity-40">
                  تایید قرارداد و ادامه به پرداخت
                </button>
              </FeedbackForm>
            </div>
          </div>
        </div>,
        document.body,
      )}
    </div>
  );
}
