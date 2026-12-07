"use client";

import { useActionState, useEffect } from "react";
import {
  completePhoneAction,
  requestPhoneCompletionAction,
  type PhoneCompleteState,
} from "@/app/actions/oauth";

const initial: PhoneCompleteState = { ok: false, message: "" };

/**
 * تکمیل شماره موبایل پس از ورود با گوگل — نسخه ۳.۶
 *
 * گوگل شماره‌ی موبایل نمی‌دهد؛ چون ثبت سفارش/قرارداد در سایت به شماره‌ی
 * تاییدشده نیاز دارد، این مرحله یک‌بار (و فقط یک‌بار) اجرا می‌شود:
 *   ۱) شماره را وارد می‌کند → کد پیامکی ارسال می‌شود
 *   ۲) کد را وارد می‌کند → شماره روی حساب ثبت و phoneVerified می‌شود
 * اعتبار مرحله‌ی دوم با یک توکن امضاشده‌ی ۱۵ دقیقه‌ای و متصل به همان کاربر
 * است؛ کاربر نمی‌تواند کد را برای حساب دیگری مصرف کند.
 */
export default function CompletePhoneForm() {
  const [requestState, requestAction, requesting] = useActionState(requestPhoneCompletionAction, initial);
  const [completeState, completeAction, completing] = useActionState(completePhoneAction, initial);

  useEffect(() => {
    if (completeState.ok && completeState.redirectTo) window.location.assign(completeState.redirectTo);
  }, [completeState.ok, completeState.redirectTo]);

  const inCodeStep = requestState.step === "CODE" && Boolean(requestState.token);
  const message = completeState.message || requestState.message;
  const messageOk = completeState.ok || (requestState.ok && !completeState.message);

  return (
    <div className="mx-auto max-w-md pt-8">
      <div className="card space-y-4 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-raised)] p-5 sm:p-8">
        <div className="space-y-2">
          <p className="eyebrow">یک قدم تا تکمیل حساب</p>
          <h1 className="display text-2xl text-[var(--text-primary)]">شماره موبایل را تایید کنید</h1>
          <p className="text-xs leading-6 text-[var(--text-secondary)]">
            حساب شما با گوگل ساخته شد. برای ثبت سفارش و دریافت اطلاع‌رسانی، یک‌بار شماره‌ی موبایل را
            تایید کنید. این کار فقط همین یک‌بار لازم است.
          </p>
        </div>
        <hr className="hairline" />

        {!inCodeStep ? (
          <form action={requestAction} className="space-y-3">
            <div>
              <label className="label">شماره موبایل</label>
              <input
                name="phone"
                className="input"
                placeholder="09121234567"
                dir="ltr"
                inputMode="numeric"
                autoComplete="tel"
                required
              />
            </div>
            {message && (
              <p className="rounded border border-rose-300 bg-rose-50 px-3 py-2 text-xs text-rose-700">{message}</p>
            )}
            <button type="submit" disabled={requesting} className="btn btn-primary w-full">
              {requesting ? "در حال ارسال کد..." : "ارسال کد تایید"}
            </button>
          </form>
        ) : (
          <form action={completeAction} className="space-y-3">
            <input type="hidden" name="token" value={requestState.token ?? ""} />
            <p className="rounded border border-[var(--border-subtle)] bg-[var(--bg-sunken)] px-3 py-2 text-[11px] leading-6 text-[var(--text-secondary)]">
              کد ۶ رقمی به شماره <span dir="ltr" className="font-bold text-[var(--text-primary)]">{requestState.phone}</span> پیامک شد.
            </p>
            <div>
              <label className="label">کد تایید</label>
              <input
                name="code"
                className="input text-center text-lg tracking-[0.35em]"
                placeholder="------"
                inputMode="numeric"
                maxLength={6}
                autoFocus
                required
              />
            </div>
            {completeState.message && (
              <p className="rounded border border-rose-300 bg-rose-50 px-3 py-2 text-xs text-rose-700">
                {completeState.message}
              </p>
            )}
            <button type="submit" disabled={completing} className="btn btn-primary w-full">
              {completing ? "در حال تایید..." : "تایید شماره"}
            </button>
          </form>
        )}

        {requestState.step === "CODE" && messageOk && !completeState.message && (
          <p className="rounded border border-emerald-300 bg-emerald-50 px-3 py-2 text-xs text-emerald-700">{message}</p>
        )}
      </div>
    </div>
  );
}
