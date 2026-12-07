"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  checkSmsDeliveryAction,
  sendTestSmsAction,
  type SmsTestActionState,
} from "@/app/actions/connections";
import type { DeliveryStatus, DeliveryTone } from "@/lib/notifications/delivery";

const fieldCls =
  "w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-raised)] px-3 py-2 text-sm text-[var(--text-primary)] outline-none transition focus:border-[var(--text-primary)]";
const labelCls = "mb-1.5 block text-xs font-bold text-[var(--text-secondary)]";
const btnCls =
  "mt-3 inline-flex items-center justify-center gap-1.5 rounded-lg bg-[var(--brand)] px-4 py-2 text-xs font-bold text-white transition hover:opacity-90 disabled:opacity-60 dark:text-[var(--text-invert)]";

const POLL_INTERVAL_MS = 4_000;
const MAX_POLLS = 20;

const TONE: Record<DeliveryTone, { box: string; title: string }> = {
  success: {
    box: "border-emerald-300 bg-emerald-50 dark:bg-emerald-500/10",
    title: "text-emerald-700 dark:text-emerald-300",
  },
  warning: {
    box: "border-amber-300 bg-amber-50 dark:bg-amber-500/10",
    title: "text-amber-700 dark:text-amber-300",
  },
  danger: {
    box: "border-rose-300 bg-rose-50 dark:bg-rose-500/10",
    title: "text-rose-700 dark:text-rose-300",
  },
  muted: {
    box: "border-[var(--border-subtle)] bg-[var(--surface-2)]",
    title: "text-[var(--text-secondary)]",
  },
};

/**
 * ارسال پیامک آزمایشی + وضعیت تحویل.
 *
 * بعد از ارسال، اگر Provider شناسه‌ی پیام برگرداند (SMS.ir و کاوه‌نگار)، هر
 * ۴ ثانیه وضعیت از سرور استعلام می‌شود تا وضعیت نهایی (رسیده/نرسیده/خطا)
 * مشخص شود. نتایج در لاگ اطلاع‌رسانی هم ذخیره می‌شوند تا بعداً قابل پیگیری
 * باشند. حداکثر ۲۰ استعلام (۸۰ ثانیه) تا صفحه بی‌نهایت در حال بررسی نماند.
 */
export default function SmsTestPanel() {
  const [sending, setSending] = useState(false);
  const [result, setResult] = useState<SmsTestActionState | null>(null);
  const [delivery, setDelivery] = useState<DeliveryStatus | null>(null);
  const [checking, setChecking] = useState(false);
  const [checkError, setCheckError] = useState("");
  const [polls, setPolls] = useState(0);

  const timerRef = useRef<number | null>(null);
  const pollsRef = useRef(0);
  const aliveRef = useRef(true);

  useEffect(() => {
    aliveRef.current = true;
    return () => {
      aliveRef.current = false;
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    };
  }, []);

  function stopPolling() {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }

  async function poll(logId: string) {
    const res = await checkSmsDeliveryAction(logId);
    if (!aliveRef.current) return;
    setChecking(false);

    if (res.ok && res.delivery) {
      setDelivery(res.delivery);
      setCheckError("");
      if (res.delivery.final) return;
    } else {
      setCheckError(res.message);
      // خطاهای قطعی (لاگ/شناسه/Provider) را تکرار نکن.
      if (
        res.message.includes("پیدا نشد") ||
        res.message.includes("ارائه نمی‌دهد") ||
        res.message.includes("شناسه")
      ) {
        return;
      }
    }

    pollsRef.current += 1;
    setPolls(pollsRef.current);
    if (pollsRef.current >= MAX_POLLS) {
      setCheckError("گزارش تحویل در ۸۰ ثانیه نرسید؛ چند دقیقه بعد از لاگ اطلاع‌رسانی دوباره بررسی کنید.");
      return;
    }
    timerRef.current = window.setTimeout(() => {
      void poll(logId);
    }, POLL_INTERVAL_MS);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;

    stopPolling();
    pollsRef.current = 0;
    setPolls(0);
    setSending(true);
    setResult(null);
    setDelivery(null);
    setCheckError("");

    const res = await sendTestSmsAction(new FormData(form));
    setSending(false);
    setResult(res);

    if (res.ok && res.canCheckDelivery && res.logId) {
      setChecking(true);
      void poll(res.logId);
    }
  }

  return (
    <div className="mt-5 border-t border-[var(--border-subtle)] pt-5">
      <p className="text-xs font-bold text-[var(--text-primary)]">ارسال پیامک آزمایشی و وضعیت تحویل</p>
      <p className="mt-1 text-[11px] leading-5 text-[var(--text-secondary)]">
        یک پیامک واقعی از همان مسیر هدف انتخاب‌شده ارسال می‌شود. برای SMS.ir و کاوه‌نگار، وضعیت
        تحویل (deliveryState) به‌صورت خودکار بررسی می‌شود تا معلوم شود پیامک رسیده یا نه.
      </p>

      <form onSubmit={submit} className="mt-3 space-y-3">
        <div className="grid gap-3 @2xl:grid-cols-3">
          <div>
            <label className={labelCls}>شماره گیرنده</label>
            <input name="phone" className={fieldCls} dir="ltr" placeholder="09121234567" required />
          </div>
          <div>
            <label className={labelCls}>مسیر ارسال</label>
            <select name="purpose" className={fieldCls} defaultValue="ORDER">
              <option value="ORDER">اطلاع‌رسانی سفارش</option>
              <option value="MARKETING">تبلیغاتی</option>
              <option value="OTP">کد تایید (OTP)</option>
            </select>
          </div>
          <div>
            <label className={labelCls}>متن (اختیاری)</label>
            <input
              name="text"
              className={fieldCls}
              placeholder="پیامک آزمایشی ZeNOxWeb"
              maxLength={400}
            />
          </div>
        </div>

        <button type="submit" disabled={sending} className={btnCls}>
          {sending ? "در حال ارسال..." : "ارسال آزمایشی"}
        </button>
      </form>

      {result && !result.ok && (
        <p className="mt-3 rounded-xl bg-rose-50 px-3 py-2 text-xs leading-6 text-rose-700 dark:bg-rose-500/10 dark:text-rose-300">
          {result.message}
        </p>
      )}

      {result?.ok && (
        <div className="mt-3 space-y-2 rounded-xl bg-[var(--surface-2)] p-3 text-[11px] leading-6">
          <p className="font-bold text-emerald-700 dark:text-emerald-300">{result.message}</p>
          <p className="text-[var(--text-tertiary)]">
            Provider: {result.providerLabel ?? result.provider}
            {result.messageId ? (
              <>
                {" "}
                — شناسه پیام:{" "}
                <code dir="ltr" className="font-mono">
                  {result.messageId}
                </code>
              </>
            ) : null}
          </p>
        </div>
      )}

      {result?.ok && result.canCheckDelivery && (
        <div
          className={`mt-2 rounded-xl border p-3 ${
            delivery ? TONE[delivery.tone].box : "border-[var(--border-subtle)] bg-[var(--surface-2)]"
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className={`text-xs font-bold ${delivery ? TONE[delivery.tone].title : "text-[var(--text-secondary)]"}`}>
              {delivery
                ? delivery.label
                : checking
                  ? "در حال استعلام وضعیت تحویل..."
                  : "در انتظار استعلام وضعیت"}
            </p>
            <span className="text-[10px] text-[var(--text-tertiary)]">
              {polls > 0 ? `${polls} استعلام` : ""}
            </span>
          </div>

          {delivery?.code !== null && delivery?.code !== undefined && (
            <p className="mt-1 font-mono text-[11px] text-[var(--text-secondary)]" dir="ltr">
              deliveryState: {delivery.code}
            </p>
          )}
          {delivery?.providerText && (
            <p className="mt-1 text-[10px] text-[var(--text-tertiary)]">
              پاسخ Provider: {delivery.providerText}
            </p>
          )}
          <p className="mt-1 text-[10px] text-[var(--text-tertiary)]">
            {delivery?.final
              ? "این وضعیت نهایی است و در لاگ اطلاع‌رسانی ذخیره شد."
              : "بررسی خودکار هر ۴ ثانیه تا رسیدن وضعیت نهایی (حداکثر ۸۰ ثانیه)."}
          </p>
        </div>
      )}

      {checkError && (
        <p className="mt-2 rounded-xl bg-amber-50 px-3 py-2 text-[11px] leading-6 text-amber-700 dark:bg-amber-500/10 dark:text-amber-300">
          {checkError}
        </p>
      )}
    </div>
  );
}
