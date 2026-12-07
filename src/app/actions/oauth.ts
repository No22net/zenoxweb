"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/db";
import { users } from "@/db/schema";
import { signIn } from "@/auth";
import {
  getCurrentUser,
  hashPassword,
  MAX_PASSWORD_LENGTH,
  MIN_PASSWORD_LENGTH,
  readToken,
  createToken,
} from "@/lib/auth";
import { ensureCustomerForUser } from "@/lib/crm";
import { isGoogleLoginAvailable } from "@/lib/google-oauth";
import { setOAuthConnectIntent } from "@/lib/oauth-intent";
import { unlinkOAuthAccount, userHasPassword } from "@/lib/oauth-users";
import { consumeOtp, isRateLimited, issueOtp } from "@/lib/otp";

/**
 * اکشن‌های ورود با گوگل و تکمیل حساب — نسخه ۳.۶
 *
 * این‌ها فقط «جریان کاربر» هستند؛ قواعد حساب/پیوند در `lib/oauth-users.ts` و
 * تنظیم Auth.js در `src/auth.ts` است.
 */

const normalizePhone = (p: string) => p.replace(/\s|-/g, "").trim();

function safeInternalPath(value: unknown, fallback: string): string {
  const path = String(value ?? "");
  // فقط مسیر داخلی مطلق. `//host` و بک‌اسلش (که بعضی مرورگرها مثل اسلش
  // نرمال می‌کنند) و کاراکتر کنترلی رد می‌شوند تا open redirect ممکن نباشد.
  const safe =
    path.startsWith("/") &&
    !path.startsWith("//") &&
    !path.includes("\\") &&
    !/[\u0000-\u001f\u007f]/.test(path);
  return safe ? path : fallback;
}

/**
 * شروع ورود/ثبت‌نام با گوگل.
 *
 * `redirectTo` فقط مسیر داخلی است (open redirect مسدود). Auth.js مقصد نهایی
 * بعد از callback را از همین مقدار می‌سازد و خودش state/PKCE را مدیریت می‌کند.
 */
export async function googleSignInAction(formData: FormData): Promise<void> {
  const redirectTo = safeInternalPath(formData.get("redirectTo"), "/auth/continue");
  // گارد مستقل از UI: حتی اگر دکمه پنهان باشد، درخواست دستی هم نباید جریان
  // OAuth را شروع کند وقتی مالک نمایش/ورود با گوگل را خاموش کرده است.
  if (!(await isGoogleLoginAvailable())) {
    redirect("/login?error=google&reason=google_disabled");
  }
  await signIn("google", { redirectTo });
}

/**
 * اتصال گوگل به حسابِ همین حالا واردشده.
 * قبل از رفتن به گوگل، کوکی intent امضاشده گذاشته می‌شود تا callback بداند
 * این یک «اتصال» است، نه ورود به حساب دیگر.
 */
/**
 * اتصال گوگل — نسخه ۳.۲.۲: مقصد برگشت برای کارکنان هم قابل تنظیم شد.
 *
 * قبلاً بعد از اتصال، همه به `/account/security` برمی‌گشتند؛ برای ادمین/پشتیبانی
 * که این کار را از پروفایل پنل شروع می‌کردند، پرش به پنل مشتری گیج‌کننده بود.
 * `returnTo` فقط یک مسیر داخلی امن می‌پذیرد (همان گارد redirectTo).
 */
export async function connectGoogleAction(formData: FormData): Promise<void> {
  const returnTo = safeInternalPath(
    formData.get("returnTo"),
    "/account/security?google=linked",
  );
  const user = await getCurrentUser();
  if (!user) {
    await signIn("google", { redirectTo: "/login" });
    return;
  }
  await setOAuthConnectIntent(user.id);
  await signIn("google", { redirectTo: returnTo });
}

export type OAuthActionState = { ok: boolean; message: string };

/** قطع اتصال گوگل — با محافظت «آخرین راه ورود». */
export async function disconnectGoogleAction(
  _prev: OAuthActionState,
  _formData: FormData,
): Promise<OAuthActionState> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, message: "ابتدا وارد حساب شوید." };

  const result = await unlinkOAuthAccount(user.id, "GOOGLE");
  if (result === "NOT_FOUND") return { ok: false, message: "اتصال گوگلی برای این حساب پیدا نشد." };
  if (result === "LAST_LOGIN_METHOD") {
    return {
      ok: false,
      message: "گوگل تنها راه ورود شماست. اول یک رمز عبور تعیین کنید، بعد اتصال را قطع کنید.",
    };
  }
  revalidatePath("/account/security");
  return { ok: true, message: "اتصال گوگل قطع شد." };
}

/* ───────────────────────── تکمیل شماره موبایل ───────────────────────── */

export type PhoneCompleteState = {
  ok: boolean;
  message: string;
  step?: "PHONE" | "CODE";
  phone?: string;
  token?: string;
  redirectTo?: string;
};

const PHONE_TOKEN_PURPOSE = "phone-complete";

function phoneToken(userId: string, phone: string): string {
  // ۱۵ دقیقه اعتبار — به‌اندازه‌ی کافی برای دریافت پیامک و واردکردن کد.
  return createToken({ sub: userId, phone, purpose: PHONE_TOKEN_PURPOSE }, 15 / 1440);
}

function readPhoneToken(token: string, userId: string): string | null {
  const payload = readToken(token);
  if (!payload || payload.purpose !== PHONE_TOKEN_PURPOSE) return null;
  if (payload.sub !== userId) return null;
  const phone = typeof payload.phone === "string" ? payload.phone : "";
  return /^09\d{9}$/.test(phone) ? phone : null;
}

/** آیا این شماره برای کاربر دیگری ثبت شده است؟ */
async function phoneTakenByOther(phone: string, userId: string): Promise<boolean> {
  const rows = await db.select({ id: users.id }).from(users).where(eq(users.phone, phone)).limit(1);
  return Boolean(rows[0] && rows[0].id !== userId);
}

/** مرحله ۱: دریافت شماره و ارسال کد پیامکی. */
export async function requestPhoneCompletionAction(
  _prev: PhoneCompleteState,
  formData: FormData,
): Promise<PhoneCompleteState> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, message: "ابتدا وارد حساب شوید." };
  if (user.phone) return { ok: false, message: "شماره موبایل شما قبلاً ثبت شده است." };

  const phone = normalizePhone(String(formData.get("phone") ?? ""));
  if (!/^09\d{9}$/.test(phone)) return { ok: false, message: "شماره موبایل معتبر نیست (مثال: 09121234567)." };
  if (await phoneTakenByOther(phone, user.id)) {
    return { ok: false, message: "این شماره قبلاً در حساب دیگری ثبت شده است." };
  }

  const limit = await isRateLimited(phone);
  if (limit.limited) return { ok: false, message: limit.message };

  try {
    await issueOtp(phone, "PHONE");
  } catch {
    return { ok: false, message: "ارسال کد تایید ناموفق بود. چند لحظه دیگر دوباره تلاش کنید." };
  }

  return {
    ok: true,
    step: "CODE",
    phone,
    token: phoneToken(user.id, phone),
    message: `کد تایید به شماره ${phone} پیامک شد.`,
  };
}

/** مرحله ۲: تایید کد و ثبت شماره روی حساب. */
export async function completePhoneAction(
  _prev: PhoneCompleteState,
  formData: FormData,
): Promise<PhoneCompleteState> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, message: "ابتدا وارد حساب شوید." };

  const token = String(formData.get("token") ?? "");
  const phone = readPhoneToken(token, user.id);
  if (!phone) return { ok: false, message: "اعتبار این مرحله تمام شده؛ دوباره شماره را وارد کنید." };

  const code = String(formData.get("code") ?? "").trim();
  if (!/^\d{4,8}$/.test(code)) return { ok: false, message: "کد تایید را کامل وارد کنید." };

  if (await phoneTakenByOther(phone, user.id)) {
    return { ok: false, message: "این شماره همین حالا در حساب دیگری ثبت شد. شماره‌ی دیگری وارد کنید." };
  }

  const valid = await consumeOtp(phone, code);
  if (!valid) return { ok: false, message: "کد وارد شده نامعتبر یا منقضی شده است." };

  try {
    await db.update(users).set({ phone, phoneVerified: true }).where(eq(users.id, user.id));
  } catch {
    // مسابقه‌ی هم‌زمان روی قید UNIQUE (دو حساب/دو تب هم‌زمان همین شماره را
    // تایید کنند): به‌جای ۵۰۰، پیام قابل‌فهم. تضمین نهایی همان قید دیتابیس است.
    return { ok: false, message: "این شماره همین حالا در حساب دیگری ثبت شد. شماره‌ی دیگری وارد کنید." };
  }

  try {
    await ensureCustomerForUser({ userId: user.id, name: user.name, phone, email: user.email });
  } catch (error) {
    console.error("[oauth] crm phone update failed", error);
  }

  revalidatePath("/account");
  const redirectTo =
    user.role === "OWNER" || user.role === "ADMIN"
      ? "/admin"
      : user.role === "SUPPORT"
        ? "/support"
        : "/account";
  return { ok: true, message: "شماره موبایل تایید شد.", redirectTo };
}

/* ─────────────────── تعیین رمز برای حساب‌های بدون رمز ─────────────────── */

/**
 * حساب‌هایی که فقط با گوگل ساخته شده‌اند رمز ندارند؛ بدون این قابلیت هرگز
 * نمی‌توانستند گوگل را قطع کنند یا از دستگاه دیگری با رمز وارد شوند.
 *
 * برای امنیت، شماره‌ی موبایل باید تاییدشده باشد و همان کد یک‌بارمصرفی که
 * برای «تغییر رمز» استفاده می‌شود این‌جا هم لازم است.
 */
export async function setPasswordForOAuthAction(
  _prev: OAuthActionState,
  formData: FormData,
): Promise<OAuthActionState> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, message: "ابتدا وارد حساب شوید." };
  if (await userHasPassword(user.id)) {
    return { ok: false, message: "این حساب رمز دارد؛ از بخش «تغییر رمز عبور» استفاده کنید." };
  }
  if (!user.phone || !user.phoneVerified) {
    return { ok: false, message: "اول شماره موبایل خود را تایید کنید." };
  }

  const newPassword = String(formData.get("newPassword") ?? "");
  const confirmPassword = String(formData.get("confirmPassword") ?? "");
  const code = String(formData.get("otpCode") ?? "").trim();

  if (newPassword.length < MIN_PASSWORD_LENGTH) {
    return { ok: false, message: `رمز عبور باید حداقل ${MIN_PASSWORD_LENGTH} کاراکتر باشد.` };
  }
  if (newPassword.length > MAX_PASSWORD_LENGTH) {
    return { ok: false, message: `رمز عبور نباید بیشتر از ${MAX_PASSWORD_LENGTH} کاراکتر باشد.` };
  }
  if (newPassword !== confirmPassword) return { ok: false, message: "تکرار رمز عبور مطابقت ندارد." };
  if (!code) return { ok: false, message: "کد تایید پیامکی را وارد کنید." };

  const valid = await consumeOtp(user.phone, code);
  if (!valid) return { ok: false, message: "کد تایید نامعتبر یا منقضی شده است." };

  await db.update(users).set({ passwordHash: hashPassword(newPassword) }).where(eq(users.id, user.id));
  revalidatePath("/account/security");
  return { ok: true, message: "رمز عبور تعیین شد؛ حالا می‌توانید با رمز هم وارد شوید." };
}
