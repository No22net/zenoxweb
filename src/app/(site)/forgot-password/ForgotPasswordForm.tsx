"use client";

import Link from "next/link";
import { useActionState, useEffect, useState } from "react";
import {
  requestPasswordResetAction,
  resetPasswordAction,
  type ActionState,
  type ResetPasswordState,
} from "@/app/actions/auth";

const requestInitial: ActionState = { ok: false, message: "" };
const resetInitial: ResetPasswordState = { ok: false, message: "" };

/**
 * فرم دومرحله‌ای فراموشی رمز عبور:
 * مرحله ۱) کاربر ایمیل یا موبایل خود را می‌دهد → کد تایید پیامک/ایمیل می‌شود.
 * مرحله ۲) همان فرم به فرم «کد + رمز جدید» تغییر می‌کند؛ با ثبت موفق، خود
 * سرور کاربر را وارد می‌کند و ریدایرکت می‌زند (resetPasswordAction).
 * چون سرور عمداً هیچ‌وقت فاش نمی‌کند که آیا شناسه‌ی وارد‌شده موجود است یا نه
 * (برای جلوگیری از user enumeration)، همیشه بعد از مرحله‌ی اول به مرحله‌ی
 * دوم می‌رویم — حتی اگر چنین حسابی وجود نداشته باشد کاربر فقط با یک پیام
 * «کد نامعتبر» در مرحله‌ی دوم مواجه می‌شود، نه با فاش‌شدن وضعیت حساب.
 */
export default function ForgotPasswordForm() {
  const [step, setStep] = useState<"request" | "reset">("request");
  const [identifier, setIdentifier] = useState("");

  const [requestState, requestAction, requesting] = useActionState(
    async (prev: ActionState, formData: FormData) => {
      const result = await requestPasswordResetAction(prev, formData);
      if (result.ok) {
        setIdentifier(String(formData.get("identifier") ?? "").trim());
        setStep("reset");
      }
      return result;
    },
    requestInitial,
  );

  const [resetState, resetAction, resetting] = useActionState(resetPasswordAction, resetInitial);

  // الگوی ok+redirectTo (رفع باگ حلقه‌ی لاگین) — هارد ناوبری بعد از تعیین رمز موفق
  useEffect(() => {
    if (resetState.ok && resetState.redirectTo) window.location.assign(resetState.redirectTo);
  }, [resetState.ok, resetState.redirectTo]);

  if (step === "request") {
    return (
      <form action={requestAction} className="card space-y-4 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-raised)] p-5 sm:p-8">
        <div className="space-y-2">
          <p className="eyebrow">بازیابی رمز</p>
          <h1 className="display text-2xl text-[var(--text-primary)]">فراموشی رمز عبور</h1>
          <p className="text-xs leading-6 text-[var(--text-secondary)]">
            ایمیل یا شماره موبایل حساب خود را وارد کنید تا کد تایید برایتان ارسال شود.
          </p>
        </div>
        <hr className="hairline" />

        <div>
          <label className="label">ایمیل یا شماره موبایل</label>
          <input name="identifier" className="input" placeholder="09121234567 یا you@example.com" required />
        </div>

        {requestState.message && (
          <p
            className={`rounded border px-3 py-2 text-xs ${
              requestState.ok ? "border-emerald-300 bg-emerald-50 text-emerald-700" : "border-rose-300 bg-rose-50 text-rose-700"
            }`}
          >
            {requestState.message}
          </p>
        )}

        <button type="submit" disabled={requesting} className="btn btn-primary w-full">
          {requesting ? "در حال ارسال..." : "ارسال کد تایید"}
        </button>

        <p className="border-t border-[var(--border-subtle)] pt-3 text-center text-xs text-[var(--text-secondary)]">
          رمز خود را به‌یاد آوردید؟{" "}
          <Link href="/login" className="u-link font-bold text-[var(--brand)]">
            ورود
          </Link>
        </p>
      </form>
    );
  }

  return (
    <form action={resetAction} className="card space-y-4 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-raised)] p-5 sm:p-8">
      <input type="hidden" name="identifier" value={identifier} />

      <div className="space-y-2">
        <p className="eyebrow">بازیابی رمز</p>
        <h1 className="display text-2xl text-[var(--text-primary)]">تعیین رمز عبور جدید</h1>
        <p className="text-xs leading-6 text-[var(--text-secondary)]">
          کد تایید ارسال‌شده به <span dir="ltr" className="font-bold text-[var(--text-primary)]">{identifier}</span> را همراه
          رمز عبور جدید وارد کنید.
        </p>
      </div>
      <hr className="hairline" />

      <div>
        <label className="label">کد تایید</label>
        <input
          name="code"
          className="input"
          placeholder="کد ۶ رقمی"
          inputMode="numeric"
          defaultValue={resetState.code}
          required
        />
      </div>
      <div>
        <label className="label">رمز عبور جدید</label>
        <input
          name="newPassword"
          type="password"
          className="input"
          required
          minLength={8}
          autoComplete="new-password"
        />
      </div>
      <div>
        <label className="label">تکرار رمز عبور جدید</label>
        <input
          name="confirmPassword"
          type="password"
          className="input"
          required
          minLength={8}
          autoComplete="new-password"
        />
      </div>

      {resetState.message && (
        <p
          className={`rounded border px-3 py-2 text-xs ${
            resetState.redirectTo
              ? "border-emerald-300 bg-emerald-50 text-emerald-700"
              : "border-rose-300 bg-rose-50 text-rose-700"
          }`}
        >
          {resetState.message}
        </p>
      )}

      <button type="submit" disabled={resetting} className="btn btn-primary w-full">
        {resetting ? "در حال ثبت..." : "تغییر رمز عبور و ورود"}
      </button>

      <div className="flex items-center justify-between border-t border-[var(--border-subtle)] pt-3 text-xs">
        <button type="button" onClick={() => setStep("request")} className="u-link font-bold text-[var(--brand)]">
          ارسال مجدد کد / اصلاح شناسه
        </button>
        <Link href="/login" className="text-[var(--text-tertiary)]">
          انصراف
        </Link>
      </div>
    </form>
  );
}
