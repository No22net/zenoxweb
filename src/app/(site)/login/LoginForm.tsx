"use client";

import Link from "next/link";
import { useActionState, useEffect, useState } from "react";
import { loginAction, type ActionState } from "@/app/actions/auth";
import {
  requestLoginOtpAction,
  verifyLoginOtpAction,
  type LoginOtpState,
} from "@/app/actions/register-flow";
import GoogleButton from "@/components/auth/GoogleButton";
import { PasswordField } from "../register/RegisterForm";

const initial: ActionState = { ok: false, message: "" };
const otpInitial: LoginOtpState = { ok: false, message: "" };

/**
 * صفحه ورود — دو روش:
 *  ۱) رمز عبور (با دکمه چشم برای دیدن رمز هنگام تایپ)
 *  ۲) کد یک‌بارمصرف پیامکی — فقط وقتی مالک از پنل تنظیمات فعالش کرده باشد
 *     (پیش‌فرض خاموش). تبش در آن حالت نمایش داده می‌شود.
 */
export default function LoginPage({
  smsLoginEnabled,
  googleEnabled = false,
  googleError = "",
  next,
}: {
  smsLoginEnabled: boolean;
  /** دکمه‌ی گوگل فقط وقتی AUTH_GOOGLE_ID/SECRET تنظیم شده باشند رندر می‌شود. */
  googleEnabled?: boolean;
  /** پیام خطای برگشتی از callback گوگل (فارسی، از صفحه‌ی سرور). */
  googleError?: string;
  /** مقصد امن بعد از ورود — برای برگشت به /id/authorize در SSO. */
  next?: string;
}) {
  const [tab, setTab] = useState<"PASSWORD" | "SMS">("PASSWORD");
  const [pwState, pwAction, pwPending] = useActionState(loginAction, initial);
  const [reqState, reqAction, reqPending] = useActionState(requestLoginOtpAction, otpInitial);
  const [verState, verAction, verPending] = useActionState(verifyLoginOtpAction, otpInitial);

  // مرحله‌ی «وارد کردن کد» وضعیت محلی است تا دکمه‌ی «تغییر شماره» واقعاً
  // برگردد؛ قبلاً این دکمه فقط tab را دوباره SMS می‌کرد و چون در همان مرحله
  // بودیم هیچ اتفاقی نمی‌افتاد (بازخورد مالک).
  const [showCode, setShowCode] = useState(false);
  const inSmsCode = showCode && Boolean(reqState.phone) && reqState.step === "CODE";

  // وابستگی عمداً خودِ شیء state است، نه فیلدهایش: هر پاسخ تازه (حتی با همان
  // شماره) شیء جدید می‌سازد و مرحله‌ی کد را باز می‌کند؛ ولی کلیک «تغییر شماره»
  // تا پاسخ بعدی، فرم شماره را نگه می‌دارد.
  useEffect(() => {
    if (reqState.ok && reqState.step === "CODE") setShowCode(true);
  }, [reqState]);

  // فاز ۲.۰.۱ — رفع باگ «حلقه‌ی لاگین»: سرور به‌جای redirect، مقصد را در
  // redirectTo برمی‌گرداند؛ این‌جا با هارد ناوبری (window.location.assign)
  // می‌رویم تا مطمئن شویم کوکی سشن Set-Cookie شده‌ی همین پاسخ قبل از
  // درخواستِ صفحه‌ی مقصد ذخیره شده و همراهش ارسال می‌شود (router.push و
  // حتی redirect سرور در برخی محیط‌ها کوکی را جا می‌گذاشت).
  useEffect(() => {
    if (pwState.ok && pwState.redirectTo) window.location.assign(pwState.redirectTo);
  }, [pwState.ok, pwState.redirectTo]);
  useEffect(() => {
    if (verState.ok && verState.redirectTo) window.location.assign(verState.redirectTo);
  }, [verState.ok, verState.redirectTo]);

  return (
    <div className="mx-auto max-w-md pt-8">
      <div className="card space-y-4 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-raised)] p-6 sm:p-8">
        <div className="space-y-2">
          <p className="eyebrow">ورود</p>
          <h1 className="display text-2xl text-[var(--text-primary)]">حساب کاربری</h1>
          <p className="text-xs leading-6 text-[var(--text-secondary)]">
            برای پیگیری پروژه‌ها و گفتگوی مستقیم با تیم وارد شوید.
          </p>
        </div>
        <hr className="hairline" />

        {googleError && (
          <p className="rounded border border-rose-300 bg-rose-50 px-3 py-2 text-xs leading-6 text-rose-700">
            {googleError}
          </p>
        )}

        {/* تب‌ها */}
        {smsLoginEnabled && (
          <div className="grid grid-cols-2 gap-1 rounded border border-[var(--border-subtle)] bg-[var(--bg-sunken)] p-1 text-xs font-bold">
            <button
              type="button"
              onClick={() => setTab("PASSWORD")}
              className={`rounded-sm px-3 py-2 transition ${
                tab === "PASSWORD"
                  ? "bg-[var(--bg-raised)] text-[var(--text-primary)] shadow-sm"
                  : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              }`}
            >
              رمز عبور
            </button>
            <button
              type="button"
              onClick={() => setTab("SMS")}
              className={`rounded-sm px-3 py-2 transition ${
                tab === "SMS"
                  ? "bg-[var(--bg-raised)] text-[var(--text-primary)] shadow-sm"
                  : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              }`}
            >
              کد پیامکی
            </button>
          </div>
        )}

        {tab === "PASSWORD" && (
          <form action={pwAction} className="space-y-3">
            {next ? <input type="hidden" name="next" value={next} /> : null}
            <div>
              <label className="label">ایمیل یا شماره موبایل</label>
              <input name="identifier" className="input" dir="ltr" placeholder="09121234567 یا you@example.com" required />
            </div>
            <PasswordField name="password" label="رمز عبور" autoComplete="current-password" />

            {pwState.redirectTo ? (
              <p className="rounded border border-emerald-300 bg-emerald-50 px-3 py-2 text-xs font-bold text-emerald-700">{pwState.message}</p>
            ) : (
              pwState.message && (
                <p className="rounded border border-rose-300 bg-rose-50 px-3 py-2 text-xs text-rose-700">{pwState.message}</p>
              )
            )}

            <button type="submit" disabled={pwPending} className="btn btn-primary w-full">
              {pwPending ? "در حال ورود..." : "ورود"}
            </button>

            <div className="flex items-center justify-between text-xs">
              <Link href="/forgot-password" className="u-link font-bold text-[var(--brand)]">
                رمز را فراموش کرده‌اید؟
              </Link>
              <Link href="/register" className="text-[var(--text-secondary)]">
                ثبت‌نام کنید
              </Link>
            </div>
          </form>
        )}

        {tab === "SMS" && !inSmsCode && (
          <form action={reqAction} className="space-y-3">
            {next ? <input type="hidden" name="next" value={next} /> : null}
            <div>
              <label className="label">شماره موبایل</label>
              <input name="phone" className="input" dir="ltr" placeholder="09121234567" inputMode="numeric" required />
            </div>

            {reqState.message && (
              <p
                className={`rounded border px-3 py-2 text-xs ${
                  reqState.ok ? "border-emerald-300 bg-emerald-50 text-emerald-700" : "border-rose-300 bg-rose-50 text-rose-700"
                }`}
              >
                {reqState.message}
              </p>
            )}

            <button type="submit" disabled={reqPending} className="btn btn-primary w-full">
              {reqPending ? "در حال ارسال..." : "ارسال کد ورود"}
            </button>
            <p className="text-center text-xs text-[var(--text-secondary)]">
              حساب ندارید؟{" "}
              <Link href="/register" className="u-link font-bold text-[var(--brand)]">
                ثبت‌نام کنید
              </Link>
            </p>
          </form>
        )}

        {tab === "SMS" && inSmsCode && (
          <form action={verAction} className="space-y-3">
            <input type="hidden" name="phone" value={reqState.phone ?? ""} />
            {next ? <input type="hidden" name="next" value={next} /> : null}
            <div>
              <label className="label">کد ورود ۶ رقمی</label>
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

            {verState.redirectTo ? (
              <p className="rounded border border-emerald-300 bg-emerald-50 px-3 py-2 text-xs font-bold text-emerald-700">{verState.message}</p>
            ) : (
              verState.message && (
                <p className="rounded border border-rose-300 bg-rose-50 px-3 py-2 text-xs text-rose-700">{verState.message}</p>
              )
            )}

            <button type="submit" disabled={verPending} className="btn btn-primary w-full">
              {verPending ? "در حال بررسی..." : "ورود"}
            </button>
            <button
              type="button"
              onClick={() => setShowCode(false)}
              className="btn btn-ghost w-full text-xs"
              formNoValidate
            >
              تغییر شماره / ارسال مجدد
            </button>
          </form>
        )}

        {/* دکمه‌ی گوگل عمداً پایین همه‌ی فرم‌هاست (بازخورد مالک): کاربر اول
            مسیر اصلی «ورود با رمز/کد» را می‌بیند و گوگل گزینه‌ی جایگزین است،
            نه اولین چیزی که چشم می‌گیرد. */}
        {googleEnabled && (
          <div className="space-y-3 pt-1">
            <div className="flex items-center gap-3 text-[11px] text-[var(--text-tertiary)]">
              <span className="h-px flex-1 bg-[var(--border-subtle)]" />
              یا
              <span className="h-px flex-1 bg-[var(--border-subtle)]" />
            </div>
            <GoogleButton label="ورود با گوگل" redirectTo={next ?? "/auth/continue"} />
          </div>
        )}
      </div>
    </div>
  );
}
