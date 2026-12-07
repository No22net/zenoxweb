"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useActionState, useEffect, useState } from "react";
import {
  requestRegistrationOtpAction,
  resendRegistrationOtpAction,
  completeRegistrationAction,
  type RegisterFlowState,
} from "@/app/actions/register-flow";
import GoogleButton from "@/components/auth/GoogleButton";

const initial: RegisterFlowState = { ok: false, message: "" };

/** دکمه چشم برای فیلدهای رمز — «رمز قابل دیدن» در ثبت‌نام و ورود.
 *  نوع input فقط بین password/text سوییچ می‌شود؛ هیچ داده‌ای جابه‌جا
 *  نمی‌شود و autocomplete هم روی new-password می‌ماند. */
export function PasswordField({
  name,
  label,
  autoComplete = "new-password",
  placeholder,
}: {
  name: string;
  label: string;
  autoComplete?: string;
  placeholder?: string;
}) {
  const [show, setShow] = useState(false);
  return (
    <div>
      <label className="label">{label}</label>
      <div className="relative">
        <input
          name={name}
          type={show ? "text" : "password"}
          className="input input-icon-end"
          autoComplete={autoComplete}
          placeholder={placeholder}
          minLength={8}
          required
        />
        <button
          type="button"
          onClick={() => setShow((s) => !s)}
          aria-label={show ? "مخفی‌کردن رمز" : "نمایش رمز"}
          className="absolute left-2 top-1/2 grid h-7 w-7 -translate-y-1/2 place-items-center rounded text-[var(--text-tertiary)] transition-colors hover:text-[var(--text-primary)]"
        >
          <span className="material-symbols text-lg" aria-hidden>
            {show ? "visibility_off" : "visibility"}
          </span>
        </button>
      </div>
    </div>
  );
}

/**
 * ثبت‌نام دومرحله‌ای «اول شماره، بعد حساب»:
 *  ۱) نام + ایمیل + موبایل → دکمه «ارسال کد تایید» (requestRegistrationOtpAction)
 *  ۲) کد پیامکی + رمز عبور (با چشم) → completeRegistrationAction → اکانت
 *     تاییدشده ساخته می‌شود و مستقیم وارد پنل می‌شود.
 * ایمیل فقط برای اطلاع‌رسانی است و هیچ گیت تایید ایمیلی وجود ندارد.
 */
export default function RegisterForm({
  referralCode = "",
  googleEnabled = false,
}: {
  referralCode?: string;
  /** ثبت‌نام یک‌کلیکی با گوگل — فقط وقتی AUTH_GOOGLE_ID/SECRET تنظیم باشند. */
  googleEnabled?: boolean;
}) {
  const router = useRouter();
  const [requestState, requestAction, requesting] = useActionState(requestRegistrationOtpAction, initial);
  const [completeState, completeAction, completing] = useActionState(completeRegistrationAction, initial);
  const [resendState, resendAction, resending] = useActionState(resendRegistrationOtpAction, initial);

  // الگوی ok+redirectTo (رفع باگ حلقه‌ی لاگین) — هارد ناوبری بعد از ساخت حساب
  useEffect(() => {
    if (completeState.ok && completeState.redirectTo) window.location.assign(completeState.redirectTo);
  }, [completeState.ok, completeState.redirectTo]);

  const inVerify = Boolean(requestState.pendingToken || completeState.pendingToken);
  const pendingToken = requestState.pendingToken ?? completeState.pendingToken ?? "";
  const state = completeState.message ? completeState : requestState;

  if (inVerify && pendingToken) {
    return (
      <div className="mx-auto max-w-md pt-8">
        <div className="card space-y-4 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-raised)] p-5 sm:p-8">
          <div className="space-y-2">
            <p className="eyebrow">ثبت‌نام — مرحله ۲ از ۲</p>
            <h1 className="display text-2xl text-[var(--text-primary)]">کد تایید را وارد کنید</h1>
            <p className="text-xs leading-6 text-[var(--text-secondary)]">
              کد ۶ رقمی به شماره <span dir="ltr" className="font-bold text-[var(--text-primary)]">{requestState.maskedPhone ?? ""}</span> پیامک شد.
            </p>
          </div>
          <hr className="hairline" />

          <form action={completeAction} className="space-y-3">
            <input type="hidden" name="pendingToken" value={pendingToken} />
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
            <PasswordField name="password" label="رمز عبور (حداقل ۸ کاراکتر)" />
            <PasswordField name="confirmPassword" label="تکرار رمز عبور" />

            {(state.message || resendState.message) && (
              <p
                className={`rounded border px-3 py-2 text-xs ${
                  (completeState.ok || resendState.ok)
                    ? "border-emerald-300 bg-emerald-50 text-emerald-700"
                    : "border-rose-300 bg-rose-50 text-rose-700"
                }`}
              >
                {completeState.message || resendState.message}
              </p>
            )}

            <button type="submit" disabled={completing} className="btn btn-primary w-full">
              {completing ? "در حال ساخت حساب..." : "تایید و ساخت حساب"}
            </button>
          </form>

          <form action={resendAction}>
            <input type="hidden" name="pendingToken" value={pendingToken} />
            <button type="submit" disabled={resending} className="btn btn-ghost w-full text-xs">
              {resending ? "در حال ارسال..." : "ارسال مجدد کد"}
            </button>
          </form>

          <button
            type="button"
            onClick={() => router.refresh()}
            className="w-full text-center text-xs text-[var(--text-tertiary)] transition-colors hover:text-[var(--text-secondary)]"
          >
            شماره اشتباه بود؟ ویرایش اطلاعات
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-md pt-8">
      <form action={requestAction} className="card space-y-4 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-raised)] p-5 sm:p-8">
        <input type="hidden" name="referralCode" value={referralCode} />
        <div className="space-y-2">
          <p className="eyebrow">ثبت‌نام — مرحله ۱ از ۲</p>
          <h1 className="display text-2xl text-[var(--text-primary)]">ساخت حساب کاربری</h1>
          <p className="text-xs leading-6 text-[var(--text-secondary)]">
            شماره موبایل شما با کد پیامکی تایید می‌شود و بعد حساب‌تان ساخته می‌شود. ایمیل فقط برای
            اطلاع‌رسانی سفارش‌هاست.
          </p>
        </div>
        <hr className="hairline" />

        {googleEnabled && (
          <div className="space-y-3">
            <GoogleButton label="ثبت‌نام با گوگل" />
            <p className="text-[11px] leading-5 text-[var(--text-tertiary)]">
              با گوگل در چند ثانیه حساب می‌سازید؛ بعد از اولین ورود فقط یک‌بار شماره موبایل را
              تایید می‌کنید. ایمیل حساب گوگل، ایمیل حساب شما در سایت می‌شود.
            </p>
            <div className="flex items-center gap-3 text-[11px] text-[var(--text-tertiary)]">
              <span className="h-px flex-1 bg-[var(--border-subtle)]" />
              یا با شماره موبایل
              <span className="h-px flex-1 bg-[var(--border-subtle)]" />
            </div>
          </div>
        )}

        {referralCode && (
          <p className="rounded border border-[var(--brand)] bg-[var(--brand-soft)] px-3 py-2 text-[11px] text-[var(--brand)]">
            با لینک دعوت ثبت‌نام می‌کنید — دوست معرف شما هم پس از همکاری امتیاز دریافت می‌کند.
          </p>
        )}

        <div>
          <label className="label">نام و نام خانوادگی</label>
          <input name="name" className="input" required minLength={3} />
        </div>
        <div>
          <label className="label">شماره موبایل</label>
          <input
            name="phone"
            className="input"
            placeholder="09121234567"
            dir="ltr"
            inputMode="numeric"
            required
          />
        </div>
        <div>
          <label className="label">ایمیل (برای اطلاع‌رسانی — نیاز به تایید ندارد)</label>
          <input name="email" type="email" className="input" dir="ltr" placeholder="you@example.com" required />
        </div>

        {state.message && (
          <p className="rounded border border-rose-300 bg-rose-50 px-3 py-2 text-xs text-rose-700">
            {state.message}
          </p>
        )}

        <button type="submit" disabled={requesting} className="btn btn-primary w-full">
          {requesting ? "در حال ارسال کد..." : "ارسال کد تایید"}
        </button>

        <p className="border-t border-[var(--border-subtle)] pt-3 text-center text-xs text-[var(--text-secondary)]">
          حساب دارید؟{" "}
          <Link href="/login" className="u-link font-bold text-[var(--brand)]">
            وارد شوید
          </Link>
        </p>
      </form>
    </div>
  );
}
