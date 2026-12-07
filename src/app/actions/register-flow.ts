"use server";

import { createHmac, timingSafeEqual } from "node:crypto";
import { eq, or } from "drizzle-orm";
import { db } from "@/db";
import { users } from "@/db/schema";
import {
  hashPassword,
  MAX_PASSWORD_LENGTH,
  MIN_PASSWORD_LENGTH,
  newId,
  resolveSessionSecret,
  setSessionCookie,
} from "@/lib/auth";
import { consumeOtp, isRateLimited, issueOtp } from "@/lib/otp";
import { getSettings } from "@/lib/settings";
import { notifyAdminsInBackground } from "@/lib/realtime";
import { safeInternalNext } from "@/lib/safe-redirect";

/**
 * ثبت‌نام «اول تایید شماره، بعد ساخت اکانت» — برخلاف جریان قدیمی که اول حساب
 * ساخته می‌شد و بعد کد تایید می‌آمد.
 *
 * امنیت (اهمیت بالا):
 * - اطلاعات ثبت‌نام هرگز به کلاینت برنمی‌گردد و در هیچ کوکی قابل‌خواندنی
 *   ذخیره نمی‌شود؛ به‌جایش یک توکن opaque امضاشده (HMAC-SHA256 با AUTH_SECRET)
 *   تولید می‌شود که فقط شامل {phone, name, email, ph} است. رمز عبور اصلاً داخل
 *   توکن نیست — در مرحله‌ی آخر از فرم همان مرحله خوانده می‌شود.
 * - توکن امضاست اما رمزنگاری نیست؛ ولی چون فقط اطلاعات غیرحساس (بدون رمز)
 *   حمل می‌کند و دستکاری‌اش با verify امضا کشف می‌شود، این مدل کافی و استاندارد
 *   است (الگوی مشابه JWT ولی با پیاده‌سازی حداقلی داخلی).
 * - کد OTP همان زیرساخت امن قبلی است: هش HMAC در دیتابیس، انقضا، محدودیت
 *   تلاش (consumeOtp) و محدودیت ارسال (isRateLimited).
 */

const normalizePhone = (p: string) => p.replace(/\s|-/g, "").trim();

/** مدت اعتبار توکن مرحله‌ی ثبت‌نام — ۱۵ دقیقه (زمان کافی برای دریافت و واردکردن کد). */
const PENDING_TTL_SECONDS = 15 * 60;

type PendingPayload = { phone: string; name: string; email: string; ph: string; exp: number };

function signPending(payload: Omit<PendingPayload, "exp">): string {
  const body = Buffer.from(
    JSON.stringify({ ...payload, exp: Math.floor(Date.now() / 1000) + PENDING_TTL_SECONDS }),
  ).toString("base64url");
  const sig = createHmac("sha256", resolveSessionSecret()).update(body).digest("base64url");
  return `${body}.${sig}`;
}

function verifyPending(token: string): PendingPayload | null {
  const [body, sig] = token.split(".");
  if (!body || !sig) return null;
  const expected = createHmac("sha256", resolveSessionSecret()).update(body).digest("base64url");
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(body, "base64url").toString()) as PendingPayload;
    if (!parsed.phone || !parsed.name || !parsed.email) return null;
    // نسخه ۳.۲.۲ — توکن بدون انقضا هرگز پذیرفته نمی‌شود؛ توکن امضاشده‌ی
    // قدیمی (اگر به هر دلیلی نشت کند) نباید برای همیشه قابل استفاده بماند.
    if (typeof parsed.exp !== "number" || parsed.exp <= Math.floor(Date.now() / 1000)) return null;
    return parsed;
  } catch {
    return null;
  }
}

export type RegisterFlowState = {
  ok: boolean;
  message: string;
  step?: "FORM" | "VERIFY";
  pendingToken?: string;
  maskedPhone?: string;
  /** فقط در خروجی موفق completeRegistrationAction — مقصد هارد-ناوبری کلاینت
   *  (الگوی ok+redirectTo؛ رفع باگ حلقه‌ی لاگین — توضیح در auth.loginAction) */
  redirectTo?: string;
};

export async function requestRegistrationOtpAction(
  _prev: RegisterFlowState,
  formData: FormData,
): Promise<RegisterFlowState> {
  const name = String(formData.get("name") ?? "").trim();
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const phone = normalizePhone(String(formData.get("phone") ?? ""));

  if (name.length < 3) return { ok: false, message: "نام باید حداقل ۳ کاراکتر باشد." };
  if (!/^09\d{9}$/.test(phone)) return { ok: false, message: "شماره موبایل معتبر نیست (مثال: 09121234567)." };
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return { ok: false, message: "ایمیل معتبر نیست." };

  // ایمیل فقط برای اطلاع‌رسانی است — یکتا بودنش چک می‌شود ولی تایید نمی‌شود.
  const existing = await db
    .select({ id: users.id, email: users.email, phone: users.phone })
    .from(users)
    .where(or(eq(users.email, email), eq(users.phone, phone)))
    .limit(1);
  if (existing[0]) {
    return {
      ok: false,
      message:
        existing[0].phone === phone
          ? "این شماره موبایل قبلاً ثبت شده است. وارد شوید یا رمز را بازیابی کنید."
          : "این ایمیل قبلاً ثبت شده است.",
    };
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
    step: "VERIFY",
    pendingToken: signPending({ phone, name, email, ph: phone.slice(-4) }),
    maskedPhone: `09•• ${phone.slice(-4)}`,
    message: `کد تایید به شماره ${phone} پیامک شد.`,
  };
}

export async function resendRegistrationOtpAction(
  _prev: RegisterFlowState,
  formData: FormData,
): Promise<RegisterFlowState> {
  const token = String(formData.get("pendingToken") ?? "");
  const pending = verifyPending(token);
  if (!pending) return { ok: false, message: "اعتبار درخواست منقضی شده. از ابتدا ثبت‌نام کنید." };

  const limit = await isRateLimited(pending.phone);
  if (limit.limited) return { ok: false, message: limit.message, step: "VERIFY", pendingToken: token, maskedPhone: `09•• ${pending.ph}` };

  try {
    await issueOtp(pending.phone, "PHONE");
  } catch {
    return { ok: false, message: "ارسال مجدد ناموفق بود.", step: "VERIFY", pendingToken: token, maskedPhone: `09•• ${pending.ph}` };
  }
  return {
    ok: true,
    step: "VERIFY",
    pendingToken: token,
    maskedPhone: `09•• ${pending.ph}`,
    message: "کد تایید دوباره پیامک شد.",
  };
}

export async function completeRegistrationAction(
  _prev: RegisterFlowState,
  formData: FormData,
): Promise<RegisterCompleteState> {
  const token = String(formData.get("pendingToken") ?? "");
  const pending = verifyPending(token);
  if (!pending) return { ok: false, message: "اعتبار درخواست منقضی شده. از ابتدا ثبت‌نام کنید." };

  const password = String(formData.get("password") ?? "");
  const confirmPassword = String(formData.get("confirmPassword") ?? "");
  const code = String(formData.get("code") ?? "").trim();

  // نسخه ۳.۴ — حداقل/حداکثر طول رمز (حداکثر = محافظت از هزینه‌ی scrypt)
  if (password.length < MIN_PASSWORD_LENGTH) {
    return { ok: false, step: "VERIFY", pendingToken: token, message: `رمز عبور باید حداقل ${MIN_PASSWORD_LENGTH} کاراکتر باشد.` };
  }
  if (password.length > MAX_PASSWORD_LENGTH) {
    return { ok: false, step: "VERIFY", pendingToken: token, message: `رمز عبور نباید بیشتر از ${MAX_PASSWORD_LENGTH} کاراکتر باشد.` };
  }
  if (password !== confirmPassword) return { ok: false, step: "VERIFY", pendingToken: token, message: "تکرار رمز عبور مطابقت ندارد." };

  const ok = await consumeOtp(pending.phone, code);
  if (!ok) return { ok: false, step: "VERIFY", pendingToken: token, maskedPhone: `09•• ${pending.ph}`, message: "کد وارد شده نامعتبر یا منقضی شده است." };

  // جلوگیری از race: ممکن است بین ارسال کد و تاییدش، همین شماره/ایمیل جای
  // دیگری ثبت شده باشد — دوباره چک می‌کنیم.
  const existing = await db
    .select({ id: users.id })
    .from(users)
    .where(or(eq(users.email, pending.email), eq(users.phone, pending.phone)))
    .limit(1);
  if (existing[0]) {
    return { ok: false, message: "این شماره یا ایمیل هم‌اکنون ثبت شده است. وارد شوید." };
  }

  const id = newId();
  await db.insert(users).values({
    id,
    name: pending.name,
    email: pending.email,
    phone: pending.phone,
    // شماره همین الان با OTP تایید شده — حساب از لحظه‌ی ساخت تاییدشده است.
    passwordHash: hashPassword(password),
    role: "CUSTOMER",
    phoneVerified: true,
  });

  notifyAdminsInBackground({
    type: "new_user",
    title: `ثبت‌نام جدید: ${pending.name}`,
    body: `${pending.phone} — ${pending.email}`,
    link: `/admin/users`,
    refType: "user",
    refId: id,
  });

  try {
    const { ensureCustomerForUser } = await import("@/lib/crm");
    await ensureCustomerForUser({ userId: id, name: pending.name, phone: pending.phone, email: pending.email });
  } catch (error) {
    console.error("register: auto crm profile failed", error);
  }

  await setSessionCookie(id);

  // الگوی ok+redirectTo (توضیح در loginAction) — بدون redirect() سرور تا
  // Set-Cookie کوکی سشن تضمین‌شده به مرورگر برسد.
  return { ok: true, message: "حساب شما ساخته شد — خوش آمدید!", redirectTo: "/account?welcome=1" };
}

/* ------------------------------------------------------------------------- */
/* ورود با کد یک‌بارمصرف پیامکی — فقط وقتی از پنل تنظیمات فعال شده باشد.      */
/* ------------------------------------------------------------------------- */

export type LoginOtpState = { ok: boolean; message: string; step?: "PHONE" | "CODE"; phone?: string; redirectTo?: string };

/** خروجی completeRegistrationAction — الگوی ok+redirectTo (رفع باگ حلقه‌ی لاگین) */
export type RegisterCompleteState = RegisterFlowState;

export async function requestLoginOtpAction(
  _prev: LoginOtpState,
  formData: FormData,
): Promise<LoginOtpState> {
  // فعال بودن این روش از تنظیمات خوانده می‌شود — مالک می‌تواند کلا خاموشش کند.
  const settings = await getSettings();
  if (!settings.smsLoginEnabled) {
    return { ok: false, message: "ورود با کد پیامکی در حال حاضر غیرفعال است." };
  }

  const phone = normalizePhone(String(formData.get("phone") ?? ""));
  if (!/^09\d{9}$/.test(phone)) return { ok: false, message: "شماره موبایل معتبر نیست." };

  const rows = await db.select({ id: users.id, isActive: users.isActive }).from(users).where(eq(users.phone, phone)).limit(1);
  if (!rows[0] || !rows[0].isActive) {
    // پیام عمومی — فاش نکردن وجود/عدم وجود حساب (user enumeration)
    return { ok: false, message: "اگر حسابی با این شماره ثبت شده باشد، کد ورود پیامک می‌شود." };
  }

  const limit = await isRateLimited(phone);
  if (limit.limited) return { ok: false, message: limit.message };

  try {
    await issueOtp(phone, "PHONE");
  } catch {
    return { ok: false, message: "ارسال کد ناموفق بود. بعداً تلاش کنید." };
  }
  return { ok: true, step: "CODE", phone, message: `کد ورود به ${phone} پیامک شد.` };
}

export async function verifyLoginOtpAction(
  _prev: LoginOtpState,
  formData: FormData,
): Promise<LoginOtpState> {
  const next = safeInternalNext(formData.get("next"));
  const settings = await getSettings();
  if (!settings.smsLoginEnabled) return { ok: false, message: "ورود با کد پیامکی غیرفعال است." };

  const phone = normalizePhone(String(formData.get("phone") ?? ""));
  const code = String(formData.get("code") ?? "").trim();
  if (!/^09\d{9}$/.test(phone) || !code) return { ok: false, message: "اطلاعات ناقص است." };

  const rows = await db.select().from(users).where(eq(users.phone, phone)).limit(1);
  const user = rows[0];
  if (!user || !user.isActive) return { ok: false, message: "کد نامعتبر است." };

  const valid = await consumeOtp(phone, code);
  if (!valid) return { ok: false, step: "CODE", phone, message: "کد وارد شده نامعتبر یا منقضی شده است." };

  await setSessionCookie(user.id);
  // الگوی ok+redirectTo (توضیح در auth.loginAction) — بدون redirect() سرور
  if (user.role === "ADMIN" || user.role === "OWNER") {
    return { ok: true, message: "ورود موفق — در حال انتقال به پنل مدیریت...", redirectTo: "/admin" };
  }
  if (user.role === "SUPPORT") {
    return { ok: true, message: "ورود موفق — در حال انتقال به پنل پشتیبانی...", redirectTo: "/support" };
  }
  if (next) {
    return { ok: true, message: "ورود موفق — در حال انتقال...", redirectTo: next };
  }
  return { ok: true, message: "ورود موفق — در حال انتقال...", redirectTo: "/account" };
}

/** آیا ورود پیامکی از تنظیمات فعال است؟ (برای رندر شرطی فرم لاگین) */
export async function isSmsLoginEnabled(): Promise<boolean> {
  const settings = await getSettings();
  return settings.smsLoginEnabled;
}
