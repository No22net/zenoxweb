"use client";

import { useActionState, useState } from "react";
import {
  changePasswordAction,
  sendChangePasswordOtpAction,
  type ActionState,
} from "@/app/actions/auth";

const initial: ActionState = { ok: false, message: "" };
const otpInitial: ActionState = { ok: false, message: "" };

/**
 * تغییر رمز عبور با دو لایه‌ی تایید: رمز فعلی + کد تایید پیامکی/ایمیلی
 * یک‌بارمصرف. جریان: کاربر کانال (موبایل/ایمیل) را انتخاب می‌کند، دکمه‌ی
 * «ارسال کد» را می‌زند، بعد فیلد کد + رمز فعلی + رمز جدید را با هم در یک
 * فرم ثبت می‌کند. هر دو Action روی همان مسیر changePasswordAction/
 * sendChangePasswordOtpAction در src/app/actions/auth.ts سوارند.
 */
export default function ChangePasswordForm() {
  const [otpChannel, setOtpChannel] = useState<"PHONE" | "EMAIL">("PHONE");
  const [codeSent, setCodeSent] = useState(false);

  const [otpState, otpAction, sendingOtp] = useActionState(
    async (prev: ActionState, formData: FormData) => {
      const result = await sendChangePasswordOtpAction(prev, formData);
      if (result.ok) setCodeSent(true);
      return result;
    },
    otpInitial,
  );

  const [state, action, pending] = useActionState(changePasswordAction, initial);

  return (
    <form action={action} className="glass card space-y-4 p-5 sm:p-8">
      <h2 className="text-sm font-bold text-[var(--text-primary)]">تغییر رمز عبور</h2>
      <p className="text-xs leading-6 text-[var(--text-secondary)]">
        برای امنیت حساب، هر چند وقت یک‌بار رمز عبور خود را تغییر دهید. برای تایید هویت، هم رمز فعلی
        و هم یک کد تایید یک‌بارمصرف لازم است.
      </p>

      <div>
        <label className="label">رمز عبور فعلی</label>
        <input name="currentPassword" type="password" className="input" required autoComplete="current-password" />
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

      <div className="rounded-xl border border-[var(--border-subtle)] p-3">
        <label className="label">کد تایید یک‌بارمصرف</label>
        <div className="mb-2 flex gap-2 text-xs">
          <button
            type="button"
            onClick={() => setOtpChannel("PHONE")}
            className={`rounded-lg px-3 py-1 font-bold ${
              otpChannel === "PHONE" ? "bg-[var(--brand)] text-[var(--text-invert)]" : "bg-[var(--surface-2)] text-[var(--text-secondary)]"
            }`}
          >
            پیامک
          </button>
          <button
            type="button"
            onClick={() => setOtpChannel("EMAIL")}
            className={`rounded-lg px-3 py-1 font-bold ${
              otpChannel === "EMAIL" ? "bg-[var(--brand)] text-[var(--text-invert)]" : "bg-[var(--surface-2)] text-[var(--text-secondary)]"
            }`}
          >
            ایمیل
          </button>
        </div>

        <div className="flex gap-2">
          <input
            name="otpCode"
            className="input flex-1"
            placeholder="کد ۶ رقمی"
            inputMode="numeric"
            required
          />
          <button
            type="button"
            disabled={sendingOtp}
            onClick={() => {
              const fd = new FormData();
              fd.set("otpChannel", otpChannel);
              otpAction(fd);
            }}
            className="btn btn-ghost whitespace-nowrap !px-3 text-xs"
          >
            {sendingOtp ? "در حال ارسال..." : codeSent ? "ارسال مجدد کد" : "ارسال کد"}
          </button>
        </div>
        <input type="hidden" name="otpChannel" value={otpChannel} />

        {otpState.message && (
          <p className={`mt-2 text-[11px] ${otpState.ok ? "text-emerald-700 dark:text-emerald-300" : "text-rose-600"}`}>
            {otpState.message}
          </p>
        )}
      </div>

      {state.message && (
        <p
          className={`rounded-xl px-3 py-2 text-xs ${
            state.ok ? "bg-emerald-50 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-300" : "bg-rose-50 dark:bg-rose-500/10 text-rose-700 dark:text-rose-300"
          }`}
        >
          {state.message}
        </p>
      )}

      <button type="submit" disabled={pending} className="btn btn-primary w-full">
        {pending ? "در حال ذخیره..." : "تغییر رمز عبور"}
      </button>
    </form>
  );
}
