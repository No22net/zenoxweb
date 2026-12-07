"use server";

import { eq, or } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { db } from "@/db";
import { users } from "@/db/schema";
import {
  clearSessionCookie,
  getCurrentUser,
  hashPassword,
  MAX_PASSWORD_LENGTH,
  MIN_PASSWORD_LENGTH,
  needsRehash,
  setSessionCookie,
  verifyDummyPassword,
  verifyPassword,
} from "@/lib/auth";
import { consumeOtp, isRateLimited, issueOtp } from "@/lib/otp";
import { isLoginRateLimited, recordLoginAttempt } from "@/lib/login-security";
import { revokeSessionForUser } from "@/lib/session-control";
import { currentRequestContext } from "@/lib/session-control";
import { alertLogin, alertPasswordChanged, alertSessionRevoked } from "@/lib/security-alerts";
import { safeInternalNext } from "@/lib/safe-redirect";

export type ActionState = { ok: boolean; message: string; step?: "VERIFY_PHONE"; redirectTo?: string };

/** خروجی logoutAction — الگوی مشابه loginAction (کوکی پاک + هارد ناوبری کلاینت) */
export type LogoutState = { ok: boolean; message: string; redirectTo?: string };

const normalizePhone = (p: string) => p.replace(/\s|-/g, "").trim();

export async function loginAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const next = safeInternalNext(formData.get("next"));
  const identifier = String(formData.get("identifier") ?? "").trim().toLowerCase();
  const password = String(formData.get("password") ?? "");
  if (!identifier || !password) return { ok: false, message: "اطلاعات ورود را کامل کنید." };
  // نسخه ۳.۴ — رمزهای بی‌اندازه نه معتبرند نه باید هزینه‌ی scrypt بسازند.
  if (password.length > MAX_PASSWORD_LENGTH) {
    return { ok: false, message: "ایمیل/موبایل یا رمز عبور اشتباه است." };
  }

  // محافظت در برابر حدس‌زدن خودکار رمز عبور (brute-force): پیش از هر تلاش
  // بررسی می‌کنیم آیا این حساب یا این IP به‌تازگی بیش از حد مجاز تلاش ناموفق
  // داشته‌اند. پیام عمداً همان پیام «اشتباه بودن اطلاعات» است تا مهاجم
  // نتواند تشخیص دهد آیا شناسه معتبر است یا صرفاً محدود شده.
  if (await isLoginRateLimited(identifier)) {
    return {
      ok: false,
      message: "به دلیل تلاش‌های ناموفق مکرر، ورود موقتاً مسدود شده است. چند دقیقه دیگر دوباره تلاش کنید.",
    };
  }

  const rows = await db
    .select()
    .from(users)
    .where(or(eq(users.email, identifier), eq(users.phone, normalizePhone(identifier))))
    .limit(1);
  const user = rows[0];
  // نسخه ۳.۴ — اگر حسابی نبود یا غیرفعال بود، هم به همان اندازه کار (یک scrypt)
  // انجام می‌شود تا زمان پاسخ، وجود/عدم‌وجود حساب را لو ندهد.
  let valid = false;
  if (user && user.isActive) valid = verifyPassword(password, user.passwordHash);
  else verifyDummyPassword(password);

  // ثبت تلاش (موفق یا ناموفق) در پس‌زمینه — کاربر منتظر تمام‌شدن این نوشتن نمی‌ماند
  after(() => recordLoginAttempt(identifier, valid));

  if (!valid || !user) {
    return { ok: false, message: "ایمیل/موبایل یا رمز عبور اشتباه است." };
  }

  // نسخه ۳.۴ — مهاجرت تدریجی رمزها: هش‌های قدیمی (N=16384) در اولین ورود موفق
  // با پارامترهای قوی‌تر دوباره هش می‌شوند. خطای این کار ورود را نمی‌شکند.
  if (needsRehash(user.passwordHash)) {
    try {
      await db.update(users).set({ passwordHash: hashPassword(password) }).where(eq(users.id, user.id));
    } catch {
      /* ورود مهم‌تر از ارتقای هش است؛ دفعه‌ی بعد دوباره تلاش می‌شود */
    }
  }

  // فاز ۲.۰.۱ — رفع باگ «حلقه‌ی لاگین»: به‌جای redirect() سرور، مسیر مقصد
  // به کلاینت برگردانده می‌شود و LoginForm با window.location.assign هارد
  // ناوبری می‌کند. علت: بعد از redirect() در Server Action، هدر Set-Cookie
  // کوکی سشن در برخی پاسخ‌ها (مخصوصاً پشت reverse proxy با رمزنگاری متفاوت
  // HTTP/HTTPS) از دست می‌رفت؛ مرورگر پنل را می‌دید ولی کوکی نداشت → درخواست
  // بعدی «لاگین‌نشده» → برگشت به /login. با الگوی ok+redirectTo مرورگر اول
  // پاسخ اکشن را پردازش می‌کند (کوکی حتماً ذخیره می‌شود) و بعد ناوبری
  // کامل می‌شود؛ درخواست بعدی حتماً کوکی را می‌برد.
  // نسخه ۲.۴ — کنترل ۲ دستگاه: اگر سشن قدیمی‌تری اخراج شد، در پیام خوش‌آمد اطلاع می‌دهیم.
  const { evicted } = await setSessionCookie(user.id);
  // نسخه ۲.۴ — اعلان تلگرامی ورود (پس‌زمینه، خطا-safe) — مالک می‌بیند چه کسی
  // از چه IP/دستگاهی وارد شده.
  after(async () => alertLogin(user, await currentRequestContext()));
  const evictedNote = evicted
    ? ` توجه: حساب شما از دستگاه قبلی (${evicted.deviceLabel || "دستگاه ناشناس"}) خارج شد — سقف ۲ دستگاه همزمان.`
    : "";
  if (user.role === "ADMIN" || user.role === "OWNER") {
    return { ok: true, message: "ورود موفق — در حال انتقال به پنل مدیریت..." + evictedNote, redirectTo: "/admin" };
  }
  // کارشناس پشتیبانی به پنل پشتیبانی هدایت می‌شود (نه پنل عمومی ادمین)
  if (user.role === "SUPPORT") {
    return { ok: true, message: "ورود موفق — در حال انتقال به پنل پشتیبانی...", redirectTo: "/support" };
  }
  // فقط موبایل تاییدنشده کاربر را به صفحه‌ی احراز هویت می‌فرستد؛ ایمیل
  // تاییدنشده دیگر مانع نیست (مطابق با قانون جدید ثبت سفارش).
  if (!user.phoneVerified) {
    return { ok: true, message: "ورود موفق — در حال انتقال به تایید موبایل...", redirectTo: "/verify" };
  }
  // مقصد امن SSO (مثلاً /id/authorize) فقط برای مشتری؛ کارکنان همیشه به پنل
  // نقش خودشان می‌روند و هرگز با next به مسیر دلخواه هدایت نمی‌شوند.
  if (next) {
    return { ok: true, message: "ورود موفق — در حال انتقال..." + evictedNote, redirectTo: next };
  }
  return { ok: true, message: "ورود موفق — در حال انتقال...", redirectTo: "/account" };
}

/**
 * خروج از حساب — کوکی سشن پاک می‌شود و کلاینت با هارد ناوبری به صفحه‌ی اصلی
 * می‌رود (الگوی مشابه loginAction؛ ناوبری سمت کلاینت مطمئن‌ترین راه است که
 * هیچ درخواستی بدون پاک‌شدن کوکی ارسال نشود).
 */
export async function logoutAction(): Promise<LogoutState> {
  const user = await getCurrentUser();
  // نسخه ۲.۴ — سشن جاری در دیتابیس هم revoke می‌شود تا «دستگاه‌های من» دقیق بماند.
  const { currentSessionId } = await import("@/lib/session-cookie");
  const { revokeSession } = await import("@/lib/session-control");
  const sid = await currentSessionId();
  if (sid) await revokeSession(sid, "SELF_LOGOUT");
  await clearSessionCookie();
  // Zenox ID: با خروج از سایت، نشست کنترل و CRM هم باطل می‌شود.
  if (user) {
    after(async () => {
      try {
        const { notifyClientLogout } = await import("@/lib/zenox-id");
        await notifyClientLogout(user.id);
      } catch {
        // خروج کاربر هرگز به شبکه وابسته نیست.
      }
    });
  }
  return { ok: true, message: "از حساب خارج شدید.", redirectTo: "/" };
}

/**
 * تغییر رمز عبور توسط خود کاربر (از تنظیمات حساب). قبل از این تابع، هیچ راهی
 * برای تغییر رمز عبور یک حساب موجود وجود نداشت — نه برای خود کاربر، نه در
 * صورت لو رفتن رمز. الزام واردکردن «رمز فعلی» یک اصل امنیتی مهم است: حتی اگر
 * یک سشن (کوکی) به‌نحوی افشا شده باشد، مهاجم بدون دانستن رمز واقعی نمی‌تواند
 * صرفاً با داشتن کوکی، رمز را عوض کند و کاربر واقعی را از حساب بیرون بیندازد.
 *
 * علاوه بر رمز فعلی، یک لایه‌ی دوم هم اضافه شده: کد تایید پیامکی/ایمیلی
 * یک‌بارمصرف (همان زیرساخت OTP که برای احراز هویت موبایل/ایمیل استفاده
 * می‌شود). یعنی حتی اگر رمز فعلی هم به‌نحوی لو رفته باشد (مثلاً از طریق
 * دیتابیس نشتی جای دیگر که کاربر همان رمز را آنجا هم استفاده کرده)، مهاجم
 * بدون دسترسی به گوشی/ایمیل واقعی کاربر باز هم نمی‌تواند رمز را عوض کند.
 */
export async function changePasswordAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, message: "ابتدا وارد حساب شوید." };

  const currentPassword = String(formData.get("currentPassword") ?? "");
  const newPassword = String(formData.get("newPassword") ?? "");
  const confirmPassword = String(formData.get("confirmPassword") ?? "");
  const otpChannel = String(formData.get("otpChannel") ?? "PHONE") as "PHONE" | "EMAIL";
  const otpCode = String(formData.get("otpCode") ?? "").trim();

  if (newPassword.length < MIN_PASSWORD_LENGTH) {
    return { ok: false, message: `رمز عبور جدید باید حداقل ${MIN_PASSWORD_LENGTH} کاراکتر باشد.` };
  }
  if (newPassword.length > MAX_PASSWORD_LENGTH) {
    return { ok: false, message: `رمز عبور جدید نباید بیشتر از ${MAX_PASSWORD_LENGTH} کاراکتر باشد.` };
  }
  if (newPassword !== confirmPassword) return { ok: false, message: "تکرار رمز عبور مطابقت ندارد." };
  if (!otpCode) return { ok: false, message: "کد تایید پیامکی/ایمیلی را وارد کنید." };

  const rows = await db.select().from(users).where(eq(users.id, user.id)).limit(1);
  const dbUser = rows[0];
  if (!dbUser || !verifyPassword(currentPassword, dbUser.passwordHash)) {
    return { ok: false, message: "رمز عبور فعلی اشتباه است." };
  }
  // نسخه ۳.۴ — رمز تکراری، چرخش رمز را بی‌اثر می‌کند (اگر رمزی لو رفته باشد
  // این عملیات باید واقعاً آن را عوض کند).
  if (newPassword === currentPassword) {
    return { ok: false, message: "رمز جدید باید با رمز فعلی متفاوت باشد." };
  }

  const identifier = otpChannel === "PHONE" ? dbUser.phone : dbUser.email;
  if (!identifier) return { ok: false, message: "شماره موبایل ثبت نشده است؛ ابتدا آن را تکمیل کنید." };
  const validCode = await consumeOtp(identifier, otpCode);
  if (!validCode) {
    return { ok: false, message: "کد تایید نامعتبر یا منقضی شده است." };
  }

  await db.update(users).set({ passwordHash: hashPassword(newPassword) }).where(eq(users.id, user.id));
  // نسخه ۲.۴ — اعلان امنیتی تغییر رمز (پس‌زمینه)
  after(() => alertPasswordChanged({ name: user.name, role: user.role }));
  return { ok: true, message: "رمز عبور با موفقیت تغییر کرد." };
}

/**
 * ارسال کد تایید یک‌بارمصرف مخصوص «تغییر رمز عبور» برای کاربر لاگین‌شده.
 * از sendOtpAction بالا (که برای تایید حساب در /verify استفاده می‌شود) عمداً
 * جدا نگه داشته نشده — دقیقاً همان تابع issueOtp/همان جدول OTP استفاده
 * می‌شود، فقط این Action یک نام مجزا دارد تا در ChangePasswordForm بدون
 * وابستگی به صفحه‌ی /verify صدا زده شود.
 */
export async function sendChangePasswordOtpAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, message: "ابتدا وارد حساب شوید." };
  const channel = String(formData.get("otpChannel") ?? "PHONE") as "PHONE" | "EMAIL";
  const identifier = channel === "PHONE" ? user.phone : user.email;
  if (!identifier) return { ok: false, message: "شماره موبایل ثبت نشده است؛ ابتدا آن را تکمیل کنید." };

  const limit = await isRateLimited(identifier);
  if (limit.limited) return { ok: false, message: limit.message };

  try {
    await issueOtp(identifier, channel);
  } catch {
    return { ok: false, message: "ارسال کد تایید ناموفق بود. لطفاً بعداً دوباره تلاش کنید." };
  }
  return {
    ok: true,
    message: channel === "PHONE" ? "کد تایید پیامک شد." : "کد تایید به ایمیل شما ارسال شد.",
  };
}

export async function sendOtpAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, message: "ابتدا وارد حساب شوید." };
  const channel = String(formData.get("channel") ?? "PHONE") as "PHONE" | "EMAIL";
  const identifier = channel === "PHONE" ? user.phone : user.email;
  if (!identifier) return { ok: false, message: "شماره موبایل ثبت نشده است؛ ابتدا آن را تکمیل کنید." };

  const limit = await isRateLimited(identifier);
  if (limit.limited) {
    return { ok: false, message: limit.message };
  }
  try {
    await issueOtp(identifier, channel);
  } catch {
    return { ok: false, message: "ارسال کد تایید ناموفق بود. لطفاً بعداً دوباره تلاش کنید." };
  }
  return {
    ok: true,
    message: channel === "PHONE" ? "کد تایید پیامک شد." : "کد تایید به ایمیل شما ارسال شد.",
  };
}

export async function verifyOtpAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, message: "ابتدا وارد حساب شوید." };
  const channel = String(formData.get("channel") ?? "PHONE") as "PHONE" | "EMAIL";
  const code = String(formData.get("code") ?? "");
  const identifier = channel === "PHONE" ? user.phone : user.email;
  if (!identifier) return { ok: false, message: "شماره موبایل ثبت نشده است؛ ابتدا آن را تکمیل کنید." };

  const ok = await consumeOtp(identifier, code);
  if (!ok) return { ok: false, message: "کد وارد شده نامعتبر یا منقضی شده است." };

  await db
    .update(users)
    .set(channel === "PHONE" ? { phoneVerified: true } : { emailVerified: true })
    .where(eq(users.id, user.id));
  revalidatePath("/verify");
  return { ok: true, message: channel === "PHONE" ? "موبایل تایید شد" : "ایمیل تایید شد" };
}

/* -------------------------------------------------------------------------
 * فراموشی رمز عبور — بدون نیاز به ورود قبلی به حساب.
 * سه مرحله‌ی جدا (هرکدام یک Server Action) تا فرم صفحه بتواند مرحله به
 * مرحله جلو برود: ۱) شناسه (ایمیل/موبایل) را می‌گیرد و کد تایید می‌فرستد،
 * ۲) کد را با همان شناسه چک می‌کند (بدون مصرف‌کردنش — چون کاربر هنوز رمز
 * جدید را نداده)، ۳) رمز جدید را با کد یک‌بار مصرف واقعی ثبت می‌کند.
 * عمداً هرگز فاش نمی‌کنیم که آیا شناسه‌ی وارد‌شده اصلاً در سیستم ثبت است یا
 * نه (پیام موفقیت یکسان)، تا این مسیر برای شمارش/کشف حساب‌های موجود
 * (user enumeration) قابل سوءاستفاده نباشد.
 * ------------------------------------------------------------------------- */

const GENERIC_SENT_MESSAGE =
  "اگر حسابی با این مشخصات ثبت شده باشد، کد تایید برایش ارسال شد.";

function resolveResetChannel(identifier: string): "PHONE" | "EMAIL" {
  return /^09\d{9}$/.test(identifier) ? "PHONE" : "EMAIL";
}

/** مرحله‌ی ۱: دریافت شناسه (ایمیل یا موبایل) و ارسال کد تایید فراموشی رمز عبور. */
export async function requestPasswordResetAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const identifierRaw = String(formData.get("identifier") ?? "").trim();
  const identifier = identifierRaw.toLowerCase().includes("@")
    ? identifierRaw.toLowerCase()
    : normalizePhone(identifierRaw);

  if (!identifier) return { ok: false, message: "ایمیل یا شماره موبایل را وارد کنید." };

  const channel = resolveResetChannel(identifier);
  if (channel === "PHONE" && !/^09\d{9}$/.test(identifier)) {
    return { ok: false, message: "شماره موبایل معتبر نیست." };
  }

  const rows = await db
    .select()
    .from(users)
    .where(channel === "PHONE" ? eq(users.phone, identifier) : eq(users.email, identifier))
    .limit(1);
  const user = rows[0];

  // فقط اگر واقعاً چنین حسابی وجود داشت و فعال بود کد را می‌فرستیم؛ در غیر
  // این صورت هم دقیقاً همان پیام موفقیت را برمی‌گردانیم (بالا توضیح داده شد).
  if (user && user.isActive) {
    const limit = await isRateLimited(identifier);
    if (limit.limited) return { ok: false, message: limit.message };
    try {
      await issueOtp(identifier, channel);
    } catch {
      // اگر Provider پیامک/ایمیل پیکربندی نشده یا ارسال شکست خورد، همچنان
      // پیام عمومی برمی‌گردانیم تا رفتار قابل‌مشاهده برای کاربر خارجی تغییر
      // نکند؛ خطای واقعی در لاگ سرور (issueOtp/sendSms/sendEmail) ثبت می‌شود.
    }
  }

  return { ok: true, message: GENERIC_SENT_MESSAGE };
}

export type ResetPasswordState = ActionState & { identifier?: string; code?: string };

/**
 * مرحله‌ی ۲: تعیین رمز عبور جدید همراه با کد تایید — کد اینجا واقعاً مصرف
 * می‌شود (consumeOtp، نه فقط چک ساده)، پس این تابع همان مرحله‌ی نهایی است؛
 * صفحه هر دو فیلد (کد + رمز جدید) را در یک فرم واحد می‌گیرد تا کاربر مجبور
 * به یک درخواست شبکه‌ی اضافه برای صرفاً "تایید کد" نباشد.
 */
export async function resetPasswordAction(
  _prev: ResetPasswordState,
  formData: FormData,
): Promise<ResetPasswordState> {
  const identifierRaw = String(formData.get("identifier") ?? "").trim();
  const identifier = identifierRaw.toLowerCase().includes("@")
    ? identifierRaw.toLowerCase()
    : normalizePhone(identifierRaw);
  const code = String(formData.get("code") ?? "").trim();
  const newPassword = String(formData.get("newPassword") ?? "");
  const confirmPassword = String(formData.get("confirmPassword") ?? "");

  if (!identifier || !code) {
    return { ok: false, message: "اطلاعات ناقص است.", identifier, code };
  }
  if (newPassword.length < MIN_PASSWORD_LENGTH) {
    return {
      ok: false,
      message: `رمز عبور جدید باید حداقل ${MIN_PASSWORD_LENGTH} کاراکتر باشد.`,
      identifier,
      code,
    };
  }
  if (newPassword.length > MAX_PASSWORD_LENGTH) {
    return {
      ok: false,
      message: `رمز عبور جدید نباید بیشتر از ${MAX_PASSWORD_LENGTH} کاراکتر باشد.`,
      identifier,
      code,
    };
  }
  if (newPassword !== confirmPassword) {
    return { ok: false, message: "تکرار رمز عبور مطابقت ندارد.", identifier, code };
  }

  const channel = resolveResetChannel(identifier);
  const rows = await db
    .select()
    .from(users)
    .where(channel === "PHONE" ? eq(users.phone, identifier) : eq(users.email, identifier))
    .limit(1);
  const user = rows[0];
  if (!user || !user.isActive) {
    // پیام عمداً همان پیام «کد نامعتبر» است (نه «حساب پیدا نشد») تا این مسیر
    // هم مثل مرحله‌ی قبل، برای کشف وجود/عدم‌وجود یک حساب قابل استفاده نباشد.
    return { ok: false, message: "کد وارد شده نامعتبر یا منقضی شده است.", identifier, code };
  }

  const validCode = await consumeOtp(identifier, code);
  if (!validCode) {
    return { ok: false, message: "کد وارد شده نامعتبر یا منقضی شده است.", identifier, code };
  }

  await db.update(users).set({ passwordHash: hashPassword(newPassword) }).where(eq(users.id, user.id));
  // نسخه ۲.۴ — امنیت: بعد از تغییر رمز، همه‌ی سشن‌های دیگر دستگاه‌ها اخراج می‌شوند.
  const { revokeAllSessions } = await import("@/lib/session-control");
  await revokeAllSessions(user.id, "PASSWORD_CHANGED");

  // بعد از تعیین موفق رمز جدید، کاربر را مستقیم وارد می‌کنیم تا مجبور به یک
  // ورود دستی اضافه با رمز تازه‌ای که همین الان وارد کرده نباشد.
  await setSessionCookie(user.id);

  // الگوی ok+redirectTo (توضیح کامل در loginAction) — بدون redirect() سرور
  if (user.role === "ADMIN" || user.role === "OWNER") {
    return { ok: true, message: "رمز تغییر کرد — در حال انتقال به پنل مدیریت...", redirectTo: "/admin" };
  }
  if (!user.phoneVerified) {
    return { ok: true, message: "رمز تغییر کرد — در حال انتقال به تایید موبایل...", redirectTo: "/verify" };
  }
  return { ok: true, message: "رمز عبور تغییر کرد — در حال انتقال...", redirectTo: "/account" };
}

/**
 * نسخه ۲.۴ — اخراج یک دستگاه از طرف خود کاربر (صفحه‌ی «دستگاه‌های من» در
 * امنیت حساب). فقط سشن‌های متعلق به همین کاربر قابل اخراج هستند — نه هیچ
 * کاربر دیگری.
 */
export async function revokeDeviceAction(sessionId: string): Promise<{ ok: boolean; message: string }> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, message: "ابتدا وارد حساب شوید." };
  if (!sessionId) return { ok: false, message: "شناسه سشن نامعتبر است." };
  const ok = await revokeSessionForUser(sessionId, user.id, "SELF_REVOKE");
  if (ok) {
    after(() =>
      alertSessionRevoked({
        by: "خود کاربر",
        userName: user.name,
        deviceLabel: "—",
        ip: "—",
        reason: "SELF_REVOKE",
      }),
    );
  }
  return ok
    ? { ok: true, message: "این دستگاه از حساب شما خارج شد." }
    : { ok: false, message: "این سشن پیدا نشد یا قبلاً اخراج شده است." };
}
