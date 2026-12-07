"use client";

import { useActionState } from "react";
import {
  connectGoogleAction,
  disconnectGoogleAction,
  setPasswordForOAuthAction,
  type OAuthActionState,
} from "@/app/actions/oauth";
import { sendChangePasswordOtpAction, type ActionState } from "@/app/actions/auth";

const initialOAuth: OAuthActionState = { ok: false, message: "" };
const initialAction: ActionState = { ok: false, message: "" };

type Link = {
  provider: string;
  email: string;
  lastLoginLabel: string;
};

/**
 * بخش «ورود با گوگل» در امنیت حساب — نسخه ۳.۶
 *
 * سه حالت:
 *  ۱) گوگل وصل است → ایمیل و آخرین ورود + دکمه‌ی قطع اتصال
 *  ۲) گوگل وصل نیست → دکمه‌ی اتصال (با کوکی intent امضاشده)
 *  ۳) حساب رمز ندارد (فقط گوگل) → فرم «تعیین رمز» تا کاربر برای همیشه به
 *     گوگل وابسته نماند و بتواند بعداً اتصال را قطع کند.
 */
export default function GoogleAccountSection({
  links,
  hasPassword,
  phoneVerified,
  returnTo = "/account/security?google=linked",
  justLinked = false,
}: {
  links: Link[];
  hasPassword: boolean;
  phoneVerified: boolean;
  /** مسیر داخلی برگشت بعد از اتصال — برای پروفایل ادمین/پشتیبانی هم استفاده می‌شود. */
  returnTo?: string;
  /** بعد از بازگشت موفق از گوگل، پیام تایید نشان داده شود. */
  justLinked?: boolean;
}) {
  const google = links.find((l) => l.provider === "GOOGLE");
  const [disconnectState, disconnectFormAction, disconnecting] = useActionState(
    disconnectGoogleAction,
    initialOAuth,
  );
  const [passwordState, passwordAction, savingPassword] = useActionState(
    setPasswordForOAuthAction,
    initialOAuth,
  );
  const [otpState, otpAction, sendingOtp] = useActionState(sendChangePasswordOtpAction, initialAction);

  return (
    <section className="glass card space-y-4 p-6">
      <div>
        <h2 className="text-sm font-bold text-[var(--text-primary)]">ورود با گوگل</h2>
        <p className="mt-1 text-xs leading-6 text-[var(--text-secondary)]">
          با اتصال گوگل، دفعه‌ی بعد با یک کلیک و بدون رمز وارد می‌شوید. اتصال فقط وقتی انجام می‌شود که
          ایمیل حساب گوگل با ایمیل همین حساب یکی باشد — پس برای ادمین‌ها و کارکنان هم امن است.
        </p>
      </div>

      {justLinked && (
        <p className="rounded border border-emerald-300 bg-emerald-50 px-3 py-2 text-[11px] font-bold text-emerald-700">
          ✓ حساب گوگل با موفقیت به این حساب متصل شد.
        </p>
      )}

      {google ? (
        <div className="space-y-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-raised)] p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="text-xs font-bold text-[var(--text-primary)]" dir="ltr">
                {google.email}
              </p>
              <p className="mt-0.5 text-[10px] text-[var(--text-tertiary)]">
                آخرین ورود با گوگل: {google.lastLoginLabel}
              </p>
            </div>
            <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
              متصل
            </span>
          </div>

          {!hasPassword && (
            <p className="rounded border border-amber-300 bg-amber-50 px-3 py-2 text-[11px] leading-6 text-amber-800">
              این حساب رمزی ندارد و تنها راه ورودش گوگل است. برای اینکه بتوانید اتصال را قطع کنید (یا از
              دستگاه دیگری با رمز وارد شوید)، اول یک رمز عبور تعیین کنید.
            </p>
          )}

          <form action={disconnectFormAction}>
            <button
              type="submit"
              disabled={disconnecting || !hasPassword}
              className="btn btn-ghost w-full text-xs"
              title={!hasPassword ? "اول رمز عبور تعیین کنید" : undefined}
            >
              {disconnecting ? "در حال قطع اتصال..." : "قطع اتصال گوگل"}
            </button>
          </form>
          {disconnectState.message && (
            <p
              className={`rounded border px-3 py-2 text-[11px] leading-6 ${
                disconnectState.ok
                  ? "border-emerald-300 bg-emerald-50 text-emerald-700"
                  : "border-rose-300 bg-rose-50 text-rose-700"
              }`}
            >
              {disconnectState.message}
            </p>
          )}
        </div>
      ) : (
        <form action={connectGoogleAction}>
          <input type="hidden" name="returnTo" value={returnTo} />
          <button type="submit" className="btn btn-primary w-full">
            اتصال حساب گوگل
          </button>
        </form>
      )}

      {/* تعیین رمز برای حساب بدون رمز — فقط بعد از تایید شماره */}
      {!hasPassword && (
        <div className="space-y-3 border-t border-[var(--border-subtle)] pt-4">
          <h3 className="text-xs font-bold text-[var(--text-primary)]">تعیین رمز عبور</h3>
          {!phoneVerified ? (
            <p className="text-[11px] leading-6 text-[var(--text-tertiary)]">
              اول شماره موبایل خود را در{" "}
              <a href="/complete-phone" className="u-link font-bold text-[var(--brand)]">
                این صفحه
              </a>{" "}
              تایید کنید.
            </p>
          ) : (
            <>
              {/* فرم جدا برای ارسال کد — دو اکشن در یک فرم با formAction
                  قابل‌اتکا نیست، پس هر کدام فرم خودش را دارد. */}
              <form action={otpAction} className="rounded-xl border border-[var(--border-subtle)] p-3">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-[11px] text-[var(--text-secondary)]">کد تایید پیامکی</p>
                  <button type="submit" disabled={sendingOtp} className="btn btn-ghost !px-2 !py-1 text-[11px]">
                    {sendingOtp ? "در حال ارسال..." : otpState.ok ? "ارسال مجدد" : "ارسال کد"}
                  </button>
                </div>
                {otpState.message && (
                  <p
                    className={`mt-2 text-[11px] leading-5 ${
                      otpState.ok ? "text-emerald-700" : "text-rose-700"
                    }`}
                  >
                    {otpState.message}
                  </p>
                )}
              </form>

              <form action={passwordAction} className="space-y-3">
                <div>
                  <label className="label">کد تایید</label>
                  <input name="otpCode" className="input" inputMode="numeric" maxLength={6} required />
                </div>
                <div>
                  <label className="label">رمز عبور جدید</label>
                  <input
                    name="newPassword"
                    type="password"
                    className="input"
                    minLength={8}
                    autoComplete="new-password"
                    required
                  />
                </div>
                <div>
                  <label className="label">تکرار رمز عبور</label>
                  <input
                    name="confirmPassword"
                    type="password"
                    className="input"
                    minLength={8}
                    autoComplete="new-password"
                    required
                  />
                </div>
                {passwordState.message && (
                  <p
                    className={`rounded border px-3 py-2 text-[11px] leading-6 ${
                      passwordState.ok
                        ? "border-emerald-300 bg-emerald-50 text-emerald-700"
                        : "border-rose-300 bg-rose-50 text-rose-700"
                    }`}
                  >
                    {passwordState.message}
                  </p>
                )}
                <button type="submit" disabled={savingPassword} className="btn btn-primary w-full">
                  {savingPassword ? "در حال ذخیره..." : "تعیین رمز عبور"}
                </button>
              </form>
            </>
          )}
        </div>
      )}
    </section>
  );
}
