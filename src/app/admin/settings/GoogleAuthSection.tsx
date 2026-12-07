import FeedbackForm from "@/components/admin/FeedbackForm";
import { saveGoogleAuthAction } from "@/app/actions/google-oauth";
import type { GoogleOAuthState } from "@/lib/google-oauth";

/**
 * تب «ورود با گوگل» در تنظیمات — نسخه ۳.۷
 *
 * فقط برای مالک رندر می‌شود (هم در فهرست تب‌ها و هم گارد اکشن). راز گوگل
 * هرگز به این کامپوننت نمی‌آید؛ فقط `hasPanelSecret` می‌آید تا معلوم باشد
 * قبلاً ذخیره شده یا نه. خالی گذاشتن فیلد راز = «همان مقدار قبلی بماند».
 */
export default function GoogleAuthSection({
  state,
  redirectUri,
}: {
  state: GoogleOAuthState;
  redirectUri: string;
}) {
  const status =
    state.source === "none"
      ? { text: "غیرفعال", className: "bg-rose-500/15 text-rose-600" }
      : !state.loginEnabled
        ? { text: "کلید ذخیره شده — نمایش دکمه خاموش", className: "bg-amber-500/15 text-amber-600" }
        : state.source === "panel"
          ? { text: "فعال — کلید ذخیره‌شده در پنل", className: "bg-emerald-500/15 text-emerald-600" }
          : { text: "فعال — از متغیرهای محیطی (ENV)", className: "bg-sky-500/15 text-sky-600" };

  return (
    <div className="space-y-4">
      <div className="glass card p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold text-[var(--text-primary)]">ورود و ثبت‌نام با گوگل</h2>
            <p className="mt-1 text-[11px] leading-5 text-[var(--text-tertiary)]">
              کلیدهای OAuth را اینجا ذخیره کنید تا دکمه‌ی «ورود با گوگل» در صفحه‌های ورود و ثبت‌نام
              فعال شود — بدون SSH، بدون rebuild و بدون ری‌استارت. اگر این دو فیلد خالی بمانند،
              همان <code dir="ltr">AUTH_GOOGLE_ID</code> / <code dir="ltr">AUTH_GOOGLE_SECRET</code>{" "}
              سرور استفاده می‌شود.
            </p>
          </div>
          <span className={`rounded-full px-3 py-1 text-[11px] font-bold ${status.className}`}>
            {status.text}
          </span>
        </div>
      </div>

      <FeedbackForm
        action={saveGoogleAuthAction}
        label="ذخیره کلیدهای گوگل"
        className="glass card grid gap-4 p-6 @3xl:grid-cols-2"
      >
        <div className="@3xl:col-span-2">
          <label className="label" htmlFor="googleClientId">
            Client ID
          </label>
          <input
            id="googleClientId"
            name="googleClientId"
            dir="ltr"
            className="input font-mono text-xs"
            defaultValue={state.panelClientId}
            placeholder="1234567890-xxxxxxxx.apps.googleusercontent.com"
            autoComplete="off"
            spellCheck={false}
          />
        </div>

        <div>
          <label className="label" htmlFor="googleClientSecret">
            Client Secret
          </label>
          <input
            id="googleClientSecret"
            name="googleClientSecret"
            type="password"
            dir="ltr"
            className="input font-mono text-xs"
            placeholder={state.hasPanelSecret ? "ذخیره شده — برای تغییر، مقدار تازه را وارد کنید" : "GOCSPX-…"}
            autoComplete="new-password"
            spellCheck={false}
          />
          <p className="mt-1 text-[11px] text-[var(--text-tertiary)]">
            خالی گذاشتن این فیلد، راز ذخیره‌شده‌ی فعلی را پاک نمی‌کند.
          </p>
        </div>

        <div>
          <label className="label">Redirect URI (در Google Cloud ثبت شود)</label>
          <div className="rounded-lg bg-[var(--bg-raised)] px-3 py-2">
            <code dir="ltr" className="break-all text-[11px] text-[var(--text-secondary)]">
              {redirectUri}
            </code>
          </div>
          <p className="mt-1 text-[11px] text-[var(--text-tertiary)]">
            باید عیناً همین باشد؛ کوچک‌ترین تفاوت (http/https، www، اسلش آخر) باعث
            <span dir="ltr"> redirect_uri_mismatch </span>
            می‌شود.
          </p>
        </div>

        <div className="@3xl:col-span-2 rounded-lg border border-[var(--brand)] bg-[var(--brand-soft)] p-3">
          <label className="flex cursor-pointer items-start gap-2 text-xs font-medium">
            <input
              type="checkbox"
              name="googleLoginEnabled"
              value="1"
              defaultChecked={state.loginEnabled}
              className="mt-0.5 h-4 w-4 accent-[var(--brand)]"
            />
            <span>
              نمایش دکمه‌ی «ورود/ثبت‌نام با گوگل» در صفحه‌های ورود و ثبت‌نام
              <span className="mt-0.5 block text-[11px] font-normal text-[var(--text-secondary)]">
                تیک را بردارید تا دکمه پنهان شود و ورود عادی با گوگل بسته شود؛ کلیدها در پنل می‌مانند
                و ورود با رمز/کد پیامکی دست‌نخورده است. اتصال گوگل از «امنیت حساب» برای کاربران فعلی
                همچنان کار می‌کند.
              </span>
            </span>
          </label>
        </div>

        <div className="@3xl:col-span-2 rounded-lg border border-[var(--border-subtle)] p-3">
          <label className="flex cursor-pointer items-start gap-2 text-xs font-medium">
            <input type="checkbox" name="googleClear" value="1" className="mt-0.5" />
            <span>
              حذف کلیدهای ذخیره‌شده در پنل
              <span className="mt-0.5 block text-[11px] font-normal text-[var(--text-tertiary)]">
                پس از حذف، اگر ENV مقدار داشته باشد ورود با گوگل از همان فعال می‌ماند؛ وگرنه دکمه از
                صفحه‌های ورود/ثبت‌نام برداشته می‌شود.
              </span>
            </span>
          </label>
        </div>

        <div className="@3xl:col-span-2">
          <button type="submit" className="btn btn-primary">
            ذخیره کلیدهای گوگل
          </button>
        </div>
      </FeedbackForm>

      <div className="glass card p-6 text-[11px] leading-6 text-[var(--text-secondary)]">
        <h3 className="mb-2 text-xs font-bold text-[var(--text-primary)]">
          گرفتن Client ID و Client Secret از Google
        </h3>
        <ol className="list-decimal space-y-1 pe-5">
          <li>
            در{" "}
            <a
              href="https://console.cloud.google.com/apis/credentials"
              target="_blank"
              rel="noreferrer"
              className="font-bold text-[var(--brand)] underline"
            >
              Google Cloud Console → APIs &amp; Services → Credentials
            </a>{" "}
            یک پروژه بسازید (یا انتخاب کنید).
          </li>
          <li>
            در بخش <span dir="ltr">OAuth consent screen</span> اطلاعات اپ و دامنه‌ی سایت را تکمیل کنید.
          </li>
          <li>
            <span dir="ltr">Create credentials → OAuth client ID</span> را بزنید و نوع را{" "}
            <span dir="ltr">Web application</span> انتخاب کنید.
          </li>
          <li>
            در <span dir="ltr">Authorized redirect URIs</span> دقیقاً آدرس بالا را اضافه کنید؛ برای
            پیش‌نمایش/لوکال می‌توانید یک URI دوم مثل{" "}
            <code dir="ltr">http://localhost:3000/api/auth/callback/google</code> هم اضافه کنید.
          </li>
          <li>Client ID و Client Secret ساخته‌شده را در همین فرم بگذارید و ذخیره کنید.</li>
        </ol>
        <p className="mt-3 text-[var(--text-tertiary)]">
          کلیدها سمت سرور در دیتابیس ذخیره می‌شوند و هرگز در HTML یا پاسخ API برنمی‌گردند؛ تغییرشان
          هم در «لاگ حسابرسی» ثبت می‌شود (بدون ثبت خود راز).
        </p>
      </div>
    </div>
  );
}
