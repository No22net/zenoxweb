import type { Metadata } from "next";
import { isSmsLoginEnabled } from "@/app/actions/register-flow";
import { isGoogleLoginAvailable } from "@/lib/google-oauth";
import { privatePageMetadata } from "@/lib/seo";
import { safeInternalNext } from "@/lib/safe-redirect";
import LoginForm from "./LoginForm";

// نسخه ۲.۶ — ایستا: isSmsLoginEnabled از تنظیمات کش ISR ساعتی می‌آید؛
// تغییر ادمین با revalidatePath("/") درخت layout را تازه می‌کند.

// نسخه ۳.۵ — صفحه‌ی ورود noindex است و canonical ندارد؛ قبلاً canonical صفحه‌ی
// اصلی را از روت ارث می‌برد و در Search Console «صفحه‌ی جایگزین با canonical»
// ثبت می‌شد.
export const metadata: Metadata = privatePageMetadata(
  "ورود به حساب کاربری",
  "ورود امن به حساب کاربری ZeNOxWeb با رمز عبور یا کد یک‌بارمصرف پیامکی.",
);

// دکمه‌ی گوگل به کلیدهای ذخیره‌شده در پنل ادمین وابسته است؛ رندر هر درخواست
// تضمین می‌کند پس از ذخیره/حذف کلید در پنل، همین صفحه فوراً به‌روز شود
// (نسخه‌ی ایستای قبلی تا اولین revalidate دکمه‌ی قدیمی را نشان می‌داد).
export const dynamic = "force-dynamic";

/** پیام فارسی هر دلیل خطای برگشتی از callback گوگل (کدها در src/auth.ts). */
const GOOGLE_ERROR_MESSAGES: Record<string, string> = {
  google_link_required:
    "این ایمیل قبلاً با رمز عبور در سایت ثبت شده است. برای امنیت، اول با رمز وارد شوید و بعد از بخش «امنیت حساب»، گوگل را وصل کنید.",
  google_email_mismatch: "ایمیل حساب گوگل با ایمیل حساب کاربری شما یکسان نیست؛ برای اتصال باید یکی باشند.",
  google_already_linked: "این حساب گوگل قبلاً به حساب دیگری وصل شده است.",
  google_inactive: "این حساب غیرفعال است. برای پیگیری با پشتیبانی تماس بگیرید.",
  google_email_unverified: "ایمیل حساب گوگل تایید نشده است؛ با یک حساب گوگل دیگر تلاش کنید.",
  google_no_email: "گوگل ایمیلی برای این حساب برنگرداند. با حساب دیگری تلاش کنید.",
  google_session_expired: "نشست شما منقضی شده بود؛ دوباره وارد شوید و اتصال گوگل را تکرار کنید.",
  google_failed: "ورود با گوگل انجام نشد. دوباره تلاش کنید.",
  google_disabled: "ورود با گوگل در حال حاضر غیرفعال است؛ با رمز عبور یا کد پیامکی وارد شوید.",
};

type LoginSearchParams = Promise<{ error?: string; reason?: string; next?: string }>;

export default async function LoginPage({ searchParams }: { searchParams: LoginSearchParams }) {
  // فعال‌بودن ورود پیامکی از تنظیمات خوانده می‌شود (پیش‌فرض خاموش) —
  // مالک از پنل تنظیمات می‌تواند این روش را فعال/غیرفعال کند.
  const [smsEnabled, params, googleEnabled] = await Promise.all([
    isSmsLoginEnabled(),
    searchParams,
    isGoogleLoginAvailable(),
  ]);
  const googleError = params.error
    ? (GOOGLE_ERROR_MESSAGES[params.reason ?? ""] ??
      "ورود با گوگل لغو شد یا انجام نشد. می‌توانید با رمز عبور وارد شوید.")
    : "";
  return (
    <LoginForm
      smsLoginEnabled={smsEnabled}
      googleEnabled={googleEnabled}
      googleError={googleError}
      next={safeInternalNext(params.next) ?? undefined}
    />
  );
}
