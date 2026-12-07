"use client";

/**
 * باس سبک نوتیفیکیشن اکشن‌ها (بدون کتابخانه‌ی جدید — تصمیم معماری پروژه).
 *
 * جریان بازخورد:
 *  1) «در حال انجام...» → emitPending از wrapper کلاینت (src/lib/action-feedback.ts)
 *  2) موفقیت/خطا → از دو راه:
 *     - اکشن‌های قرارداددار ({ ok, error }): wrapper نتیجه را تفسیر می‌کند
 *     - اکشن‌های void: سرور ToastSignal (src/lib/action-signals.ts) پرتاب
 *       می‌کند و Next.js پیام آن را به کلاینت می‌برد؛ ActionToaster از متن
 *       خطا سیگنال را می‌خواند و به toast سبز/سرخ تبدیل می‌کند.
 *
 * ActionToaster (مونت‌شده در layout ادمین) این رویدادها را نمایش می‌دهد:
 * سبز = موفق، کهربایی = در حال انجام، سرخ = انجام نشد.
 */

export type FeedbackKind = "success" | "error" | "pending";

export type FeedbackItem = {
  id: number;
  kind: FeedbackKind;
  message: string;
};

type Listener = (item: FeedbackItem) => void;

let seq = 0;
const listeners = new Set<Listener>();

function emit(kind: FeedbackKind, message: string) {
  const item: FeedbackItem = { id: ++seq, kind, message };
  listeners.forEach((l) => l(item));
}

/** toast موفقیت */
export function emitSuccess(message: string) {
  emit("success", message);
}

/** toast خطا */
export function emitError(message: string) {
  emit("error", message);
}

/** toast «در حال انجام...» — قبل از فراخوانی اکشن */
export function emitPending(message: string) {
  emit("pending", message);
}

export function subscribeFeedback(listener: Listener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
