import { createHmac, randomInt, timingSafeEqual } from "node:crypto";
import { and, desc, eq, gt } from "drizzle-orm";
import { db } from "@/db";
import { otpCodes } from "@/db/schema";
import { newId, resolveSessionSecret } from "./auth";
import { getAmootOtpProvider, getEmailProvider, getSmsProviderFor } from "./notifications/registry";
import { htmlTemplate } from "./email";
import { checkRateLimit, clientIpFromHeaders } from "./rate-limit";

/** شناسه‌ی external_provider ذخیره‌شده روی ردیف‌هایی که با SendQuickOTP آموت صادر شده‌اند. */
const AMOOT_QUICKOTP = "AMOOT_QUICKOTP";

const WINDOW_MS = 5 * 60 * 1000;
/** حداکثر تعداد تلاش نادرست برای تایید یک کد پیش از باطل‌شدن آن (جلوگیری از حدس‌زدن brute-force) */
const MAX_VERIFY_ATTEMPTS = 5;

/** حداقل فاصله‌ی زمانی مجاز بین دو درخواست کد پیاپی برای یک شناسه (جلوگیری از اسپم/کمپین رد شدن به‌خاطر ارسال پشت‌سرهم) */
const MIN_GAP_MS = 2 * 60 * 1000;
/** حداکثر تعداد کد مجاز در یک بازه‌ی یک‌ساعته برای یک شناسه */
const HOURLY_LIMIT = 5;
const HOUR_MS = 60 * 60 * 1000;

/**
 * کد در دیتابیس هرگز به‌صورت متن‌ساده ذخیره نمی‌شود؛ فقط هش HMAC آن ذخیره
 * می‌شود. این یعنی حتی اگر دیتابیس (یا یک بکاپ از آن) به هر شکلی افشا شود،
 * کدهای فعال قابل استخراج نیستند — دقیقاً مشابه الگویی که برای رمز عبور
 * (scrypt) و توکن سشن (HMAC) در auth.ts استفاده شده است.
 */
/**
 * هش کد یک‌بارمصرف — نسخه ۳.۲.۲
 *
 * `salt` همان شناسه‌ی تصادفی ردیف OTP است. بدون آن، اگر AUTH_SECRET لو برود
 * (که در نسخه‌ی قبل در `.env.example` منتشر شده بود)، مهاجم می‌توانست هر
 * ۹۰۰٬۰۰۰ کد ممکن را بیرون از سرور محاسبه کند و بدون حتی یک تلاش آنلاین،
 * کد درست را پیدا کند. با salt ردیف، محاسبه‌ی آفلاین بدون دسترسی به دیتابیس
 * ممکن نیست. کدهای در جریان هنگام استقرار منقضی می‌شوند (۵ دقیقه) و کاربر
 * یک کد تازه می‌گیرد.
 */
function hashCode(identifier: string, code: string, salt: string): string {
  // identifier هم در HMAC لحاظ می‌شود تا هش یک کد مشخص برای دو شناسه‌ی
  // متفاوت یکسان نباشد (جلوگیری از جدول‌های از پیش محاسبه‌شده‌ی قابل استفاده مجدد).
  return createHmac("sha256", resolveSessionSecret())
    .update(`${identifier}:${salt}:${code}`)
    .digest("hex");
}

/**
 * ارسال پیامک کد تایید از طریق Provider پیامکی اختصاصی هدف OTP (SMS.ir
 * Verify اگر Template ID تنظیم شده باشد، توکن جدای آموت، یا در نبود آن،
 * اولین Provider عمومی (مرکز اتصالات/env)).
 * اگر هیچ Provider ای پیکربندی نشده باشد، خطا می‌دهیم؛ کد هرگز در لاگ چاپ
 * نمی‌شود چون لاگ سرور هم یک کانال نشتی بالقوه است (مثلاً برای هرکسی که به
 * پنل لاگ/مانیتورینگ دسترسی دارد). در محیط توسعه از یک Provider تست
 * (مثلاً کنسول محدود به NODE_ENV=development) استفاده کنید، نه این مسیر.
 */
async function sendSms(phone: string, code: string) {
  const provider = await getSmsProviderFor("OTP");
  if (!provider) {
    // محیط توسعه بدون Provider — مطابق README کد در لاگ سرور چاپ می‌شود تا
    // جریان‌های OTP (ثبت‌نام/ورود/مشاوره/فراموشی رمز) قابل تست باشند. در
    // پروداکشن (NODE_ENV=production) هرگز چیزی لاگ نمی‌شود و خطا می‌دهد.
    if (process.env.NODE_ENV !== "production") {
      console.info(`[DEV-OTP] کد تایید پیامکی برای ${phone}: ${code}`);
      return;
    }
    throw new Error(
      "هیچ Provider پیامکی پیکربندی نشده است. برای ارسال کد تایید، یک سرویس پیامک (SMS.ir/آموت/کاوه‌نگار/ملی‌پیامک) را در تنظیمات پیکربندی کنید.",
    );
  }
  const result = provider.sendOtp
    ? await provider.sendOtp({ to: phone, code })
    : await provider.send({ to: phone, text: `کد تایید ZeNOxWeb: ${code}` });
  if (!result.success) {
    console.error("OTP SMS send failed", result.error);
    // دلیل واقعی Provider (مثلاً کد ۱۱۷ SMS.ir = متن روی خط خدماتی مجاز نیست)
    // به کاربر/ادمین نشان داده می‌شود؛ پیام کلی «ناموفق بود» عیب‌یابی را
    // غیرممکن می‌کرد.
    const detail = (result.error ?? "").slice(0, 240);
    throw new Error(detail ? `ارسال پیامک کد تایید ناموفق بود — ${detail}` : "ارسال پیامک کد تایید ناموفق بود.");
  }
}

/** ارسال ایمیل کد تایید از طریق SMTP. مشابه sendSms، کد هرگز لاگ نمی‌شود. */
async function sendEmail(email: string, code: string) {
  const provider = await getEmailProvider();
  if (!provider) {
    // هم‌الگوی sendSms — فقط در توسعه، برای تست جریان‌های OTP
    if (process.env.NODE_ENV !== "production") {
      console.info(`[DEV-OTP] کد تایید ایمیلی برای ${email}: ${code}`);
      return;
    }
    throw new Error(
      "هیچ Provider ایمیلی پیکربندی نشده است. برای ارسال کد تایید، تنظیمات SMTP را در محیط اجرا پیکربندی کنید.",
    );
  }
  const result = await provider.send({
    to: email,
    subject: "کد تایید ZeNOxWeb",
    html: htmlTemplate(`<p>کد تایید شما: <b>${code}</b></p>`),
  });
  if (!result.success) {
    console.error("OTP email send failed", result.error);
    throw new Error("ارسال ایمیل کد تایید ناموفق بود.");
  }
}

export type RateLimitResult = { limited: false } | { limited: true; message: string };

/**
 * محدودیت نرخ درخواست کد تایید برای یک شناسه (شماره موبایل یا ایمیل)، طبق دو
 * قانون مستقل که هر دو باید رعایت شوند:
 *  ۱) حداقل ۲ دقیقه فاصله بین دو درخواست پیاپی — تا کسی نتواند پشت‌سرهم
 *     چندین پیامک بفرستد (که هم هزینه‌ی غیرضروری پیامک دارد و هم می‌تواند
 *     باعث رد شدن کمپین پیامکی نزد اپراتور به‌خاطر الگوی مشکوک شود).
 *  ۲) حداکثر ۵ درخواست در هر بازه‌ی یک‌ساعته.
 */
export async function isRateLimited(identifier: string): Promise<RateLimitResult> {
  const now = Date.now();
  const hourAgo = new Date(now - HOUR_MS);

  const recent = await db
    .select()
    .from(otpCodes)
    .where(and(eq(otpCodes.identifier, identifier), gt(otpCodes.createdAt, hourAgo)))
    .orderBy(desc(otpCodes.createdAt));

  const last = recent[0];
  if (last) {
    const elapsedMs = now - last.createdAt.getTime();
    if (elapsedMs < MIN_GAP_MS) {
      const waitSec = Math.ceil((MIN_GAP_MS - elapsedMs) / 1000);
      return {
        limited: true,
        message: `لطفاً ${waitSec} ثانیه دیگر دوباره درخواست دهید (فاصله‌ی مجاز بین دو کد ۲ دقیقه است).`,
      };
    }
  }

  if (recent.length >= HOURLY_LIMIT) {
    return {
      limited: true,
      message: "شما در یک ساعت اخیر بیش از حد مجاز (۵ بار) درخواست کد کرده‌اید. کمی بعد دوباره تلاش کنید.",
    };
  }

  return { limited: false };
}

/**
 * سقف ارسال کد از یک شبکه/IP — نسخه ۳.۲.۲
 *
 * محدودیت فعلی per-identifier است؛ مهاجم می‌توانست با چرخاندن شماره‌ها
 * هزاران پیامک بفرستد (هزینه‌ی مالی + لو رفتن الگو نزد اپراتور). این سقف
 * ۴۰ کد در ساعت برای هر IP جلوی آن را می‌گیرد، بدون آزار کاربران پشت NAT
 * مشترک (که هر کدام identifier جدا دارند).
 *
 * headers() فقط در بستر درخواست کار می‌کند؛ در cron/after بدون درخواست،
 * خطا را نادیده می‌گیریم تا ارسال بک‌گراند نشکند.
 */
async function ipOtpQuotaOk(): Promise<boolean> {
  try {
    const { headers } = await import("next/headers");
    const h = await headers();
    const ip = clientIpFromHeaders(h);
    if (!ip || ip === "unknown") return true;
    return checkRateLimit(`otp-ip:${ip}`, 40, 60 * 60 * 1000).allowed;
  } catch {
    return true;
  }
}

export async function issueOtp(identifier: string, channel: "PHONE" | "EMAIL"): Promise<void> {
  if (!(await ipOtpQuotaOk())) {
    throw new Error("تعداد درخواست کد تایید از این شبکه بیش از حد مجاز است. کمی بعد تلاش کنید.");
  }
  // برای موبایل، اگر SMS.ir قالب Verify داشته باشد، getAmootOtpProvider
  // عمداً undefined برمی‌گرداند تا OTP با کد داخلی + /v1/send/verify برود.
  // در غیر این صورت اگر توکن اختصاصی OTP آموت ثبت شده باشد، از SendQuickOTP
  // آموت استفاده می‌کنیم: کد آن‌جا تولید و پیامک می‌شود و ما فقط OTPId را
  // نگه می‌داریم.
  if (channel === "PHONE") {
    const amoot = await getAmootOtpProvider();
    if (amoot) {
      const result = await amoot.sendQuickOtp({ to: identifier });
      if (!result.success || !result.otpId) {
        console.error("Amoot QuickOTP send failed", result.error);
        throw new Error("ارسال پیامک کد تایید ناموفق بود.");
      }
      await db.insert(otpCodes).values({
        id: newId(),
        identifier,
        channel,
        code: "",
        externalProvider: AMOOT_QUICKOTP,
        externalRef: result.otpId,
        expiresAt: new Date(Date.now() + WINDOW_MS),
      });
      return;
    }
  }

  // روش داخلی (پیش‌فرض برای ایمیل، و fallback برای موبایل وقتی توکن OTP
  // آموت تنظیم نشده): از crypto.randomInt به‌جای Math.random استفاده
  // می‌شود چون Math.random قابل‌پیش‌بینی است و برای تولید کد امنیتی مناسب نیست.
  const code = String(randomInt(100000, 1000000));
  // شناسه‌ی ردیف به‌عنوان salt هش استفاده می‌شود (توضیح در hashCode).
  const otpId = newId();
  await db.insert(otpCodes).values({
    id: otpId,
    identifier,
    channel,
    code: hashCode(identifier, code, otpId),
    expiresAt: new Date(Date.now() + WINDOW_MS),
  });
  if (channel === "PHONE") await sendSms(identifier, code);
  else await sendEmail(identifier, code);
  // مهم: کد هرگز از این تابع برگردانده نمی‌شود. تنها راه دریافت کد توسط
  // کاربر، پیامک/ایمیل واقعی است. برگرداندن کد به لایه‌ی بالاتر یعنی راهی
  // برای رسیدن آن به مرورگر (Server Action response) باز می‌شود که کل هدف
  // تایید دومرحله‌ای (چیزی که فقط از طریق کانال ارسال‌شده در دسترس است) را
  // بی‌اثر می‌کند.
}

export async function consumeOtp(identifier: string, code: string): Promise<boolean> {
  // آخرین کد فعال (مصرف‌نشده و منقضی‌نشده) این شناسه را می‌گیریم — صرف‌نظر از
  // اینکه با کد ورودی مطابقت دارد یا نه — تا بتوانیم شمارنده‌ی تلاش نادرست را
  // حتی برای کدهای اشتباه هم افزایش دهیم و از حدس‌زدن brute-force جلوگیری کنیم.
  const rows = await db
    .select()
    .from(otpCodes)
    .where(
      and(
        eq(otpCodes.identifier, identifier),
        eq(otpCodes.consumed, false),
        gt(otpCodes.expiresAt, new Date()),
      ),
    )
    .orderBy(desc(otpCodes.createdAt))
    .limit(1);
  const row = rows[0];
  if (!row) return false;

  if (row.attempts >= MAX_VERIFY_ATTEMPTS) {
    // کد به‌خاطر تلاش‌های زیاد باطل می‌شود؛ کاربر باید کد جدید درخواست کند.
    await db.update(otpCodes).set({ consumed: true }).where(eq(otpCodes.id, row.id));
    return false;
  }

  // ردیف‌هایی که با SendQuickOTP آموت صادر شده‌اند، هیچ کد/هشی این‌جا ندارند؛
  // تایید واقعی با فراخوانی VerifyQuickOTP آموت (با همان OTPId ذخیره‌شده)
  // انجام می‌شود.
  if (row.externalProvider === AMOOT_QUICKOTP && row.externalRef) {
    const amoot = await getAmootOtpProvider();
    if (!amoot) {
      // توکن OTP آموت بین ارسال و تایید از تنظیمات حذف شده؛ حالت غیرعادی —
      // کد را به‌جای گیرکردن کاربر، نامعتبر در نظر می‌گیریم تا او دوباره
      // درخواست کد بدهد.
      await db.update(otpCodes).set({ consumed: true }).where(eq(otpCodes.id, row.id));
      return false;
    }
    const result = await amoot.verifyQuickOtp({ otpId: row.externalRef, code: code.trim() });
    if (!result.success) {
      await db
        .update(otpCodes)
        .set({ attempts: row.attempts + 1 })
        .where(eq(otpCodes.id, row.id));
      return false;
    }
    await db.update(otpCodes).set({ consumed: true }).where(eq(otpCodes.id, row.id));
    return true;
  }

  const candidateHash = hashCode(identifier, code.trim(), row.id);
  const storedHash = Buffer.from(row.code, "hex");
  const candidateBuf = Buffer.from(candidateHash, "hex");
  const matches =
    storedHash.length === candidateBuf.length && timingSafeEqual(storedHash, candidateBuf);

  if (!matches) {
    await db
      .update(otpCodes)
      .set({ attempts: row.attempts + 1 })
      .where(eq(otpCodes.id, row.id));
    return false;
  }

  await db.update(otpCodes).set({ consumed: true }).where(eq(otpCodes.id, row.id));
  return true;
}
