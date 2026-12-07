import type { SmsProvider } from "../types";
import { fetchWithTimeout } from "@/lib/http";

/**
 * Provider پیامک آموت (AmootSMS).
 * env مورد نیاز (fallback وقتی توکن صریح پاس داده نشود): AMOOT_TOKEN، و
 * اختیاری AMOOT_LINE_NUMBER (پیش‌فرض "Public")
 *
 * دو مسیر مجزا پیاده‌سازی شده:
 *  ۱) send() → متد SendSimple (ارسال فوری با متن دلخواه) — برای پیامک‌های
 *     تبلیغاتی و اطلاع‌رسانی سفارش که کد داخلی ما تولید/فرمت شده است.
 *  ۲) sendQuickOtp()/verifyQuickOtp() → متد اختصاصی SendQuickOTP/VerifyQuickOTP
 *     — برای کد تایید موبایل، وقتی ادمین توکن OTP اختصاصی را در تنظیمات
 *     ثبت کرده باشد؛ در این مسیر کد را خود آموت تولید/تایید می‌کند (نه ما).
 */
export class AmootProvider implements SmsProvider {
  readonly key = "AMOOT";
  readonly label = "آموت (AmootSMS)";

  /**
   * توکن/خط این نمونه از Provider. اگر صراحتاً پاس داده نشوند (مثلاً وقتی
   * از پنل ادمین برای یک هدف خاص مثل اطلاع‌رسانی سفارش تنظیم شده‌اند)، به
   * env عمومی (AMOOT_TOKEN/AMOOT_LINE_NUMBER) برمی‌گردیم تا رفتار قبلی
   * (تک-توکن سراسری) هم همچنان کار کند.
   */
  constructor(
    private readonly explicitToken?: string,
    private readonly explicitLine?: string,
  ) {}

  /**
   * تست اعتبار توکن بدون ارسال پیامک — متد رایگان GetDeliveries با محدوده‌ی
   * تاریخ امروز صدا زده می‌شود؛ فقط صحت Authorization را می‌سنجد.
   * هرگز throw نمی‌کند. (برای دکمه‌ی «تست اتصال» مرکز اتصالات)
   */
  async verifyConnection(): Promise<{ ok: boolean; error?: string }> {
    const token = this.resolveToken();
    if (!token) return { ok: false, error: "توکن آموت تنظیم نشده است." };
    try {
      const today = new Date().toISOString().slice(0, 10);
      const res = await fetchWithTimeout(
        `https://portal.amootsms.com/rest/GetDeliveries?StartDate=${today}&EndDate=${today}`,
        { headers: { Authorization: token } },
      );
      const raw = await res.text();
      let data: unknown;
      try {
        data = JSON.parse(raw);
      } catch {
        return { ok: false, error: `پاسخ نامعتبر از آموت: ${raw.slice(0, 200)}` };
      }
      if (!res.ok) {
        return { ok: false, error: extractErrorMessage(data) ?? `HTTP ${res.status}` };
      }
      const explicitError = extractErrorMessage(data);
      if (explicitError) return { ok: false, error: explicitError };
      return { ok: true };
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : "خطای ناشناخته" };
    }
  }

  private resolveToken(): string | undefined {
    return this.explicitToken || process.env.AMOOT_TOKEN;
  }

  isConfigured(): boolean {
    return Boolean(this.resolveToken());
  }

  async send(params: { to: string; text: string }): Promise<{ success: boolean; error?: string }> {
    const token = this.resolveToken();
    if (!token) return { success: false, error: "توکن آموت تنظیم نشده است." };

    const lineNumber = this.explicitLine || process.env.AMOOT_LINE_NUMBER || "Public";
    // آموت شماره موبایل را بدون صفر ابتدایی می‌خواهد (مثلا 9120000000)
    const mobile = params.to.replace(/^0/, "");

    try {
      const body = new URLSearchParams({
        Mobiles: mobile,
        SendDateTime: "0", // 0 یعنی ارسال فوری (بدون زمان‌بندی)
        SMSMessageText: params.text,
        LineNumber: lineNumber,
      });

      const res = await fetchWithTimeout("https://portal.amootsms.com/rest/SendSimple", {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
          // آموت توکن را از طریق هدر Authorization می‌خواند (مطابق نمونه‌کدهای رسمی)
          Authorization: token,
        },
        body: body.toString(),
      });

      const raw = await res.text();
      let data: unknown;
      try {
        data = JSON.parse(raw);
      } catch {
        return { success: false, error: `پاسخ نامعتبر از آموت: ${raw.slice(0, 200)}` };
      }

      if (!res.ok) {
        const message = extractErrorMessage(data) ?? `HTTP ${res.status}`;
        return { success: false, error: message };
      }

      // اگر پاسخ صراحتاً خطا اعلام کرده باشد (مثلا توکن نامعتبر یا اعتبار ناکافی)
      const explicitError = extractErrorMessage(data);
      if (explicitError) {
        return { success: false, error: explicitError };
      }

      // در پاسخ موفق SendSimple، result.Data آرایه‌ای غیرخالی از رکوردهای
      // ارسال (هرکدام با Status/MessageID/Mobile) برمی‌گرداند.
      const dataArray = extractDataArray(data);
      if (dataArray && dataArray.length > 0) {
        return { success: true };
      }

      return { success: false, error: `پاسخ غیرمنتظره از آموت: ${raw.slice(0, 200)}` };
    } catch (error) {
      return { success: false, error: error instanceof Error ? error.message : "خطای ناشناخته" };
    }
  }

  /**
   * ارسال کد تایید چندرقمی از طریق متد اختصاصی SendQuickOTP آموت — کد اینجا
   * تولید *نمی‌شود*، بلکه توسط خود آموت تولید، پیامک و (بعداً با
   * verifyQuickOtp) تایید می‌شود. این یعنی src/lib/otp.ts دیگر خودش کد یا
   * هش آن را نگه نمی‌دارد؛ فقط شناسه‌ی OTPId بازگشتی این متد را ذخیره
   * می‌کند تا در مرحله‌ی تایید به آموت پس بدهد.
   *
   * ⚠️ ساختار دقیق پاسخ (نام فیلدها) بر پایه‌ی الگوی رایج API-های مشابه
   * آموت (مثل SendSimple) حدس زده شده، چون مستندات رسمی در زمان پیاده‌سازی
   * در دسترس نبود (robots block روی doc.amootsms.com). قبل از استفاده در
   * پروداکشن، اولین ارسال واقعی را با لاگ کامل پاسخ تست کنید — در صورت
   * تفاوت نام فیلد OTPId/Status، فقط extractOtpId و extractErrorMessage
   * پایین همین فایل نیاز به اصلاح دارند، بقیه‌ی جریان کد بدون تغییر می‌ماند.
   */
  async sendQuickOtp(params: {
    to: string;
    codeLength?: number;
  }): Promise<{ success: boolean; otpId?: string; error?: string }> {
    const token = this.resolveToken();
    if (!token) return { success: false, error: "توکن آموت (OTP) تنظیم نشده است." };

    const mobile = params.to.replace(/^0/, "");
    try {
      const body = new URLSearchParams({
        Mobile: mobile,
        CodeLength: String(params.codeLength ?? 5),
        OptionalCode: "",
      });

      const res = await fetchWithTimeout("https://portal.amootsms.com/rest/SendQuickOTP", {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
          Authorization: token,
        },
        body: body.toString(),
      });

      const raw = await res.text();
      let data: unknown;
      try {
        data = JSON.parse(raw);
      } catch {
        return { success: false, error: `پاسخ نامعتبر از آموت: ${raw.slice(0, 200)}` };
      }

      if (!res.ok) {
        return { success: false, error: extractErrorMessage(data) ?? `HTTP ${res.status}` };
      }
      const explicitError = extractErrorMessage(data);
      if (explicitError) return { success: false, error: explicitError };

      const otpId = extractOtpId(data);
      if (!otpId) return { success: false, error: `پاسخ غیرمنتظره از آموت: ${raw.slice(0, 200)}` };

      return { success: true, otpId };
    } catch (error) {
      return { success: false, error: error instanceof Error ? error.message : "خطای ناشناخته" };
    }
  }

  /**
   * تایید کدی که کاربر وارد کرده، در برابر OTPId بازگشتی از sendQuickOtp.
   * تایید نهایی کد کاملاً سمت آموت انجام می‌شود؛ سرور ما فقط نتیجه را منتقل
   * می‌کند (به همین دلیل otp.ts هم دیگر هش/تلاش این نوع کد را خودش نمی‌شمارد
   * — محدودیت تلاش احتمالاً خود آموت هم اعمال می‌کند).
   */
  async verifyQuickOtp(params: { otpId: string; code: string }): Promise<{ success: boolean; error?: string }> {
    const token = this.resolveToken();
    if (!token) return { success: false, error: "توکن آموت (OTP) تنظیم نشده است." };

    try {
      const body = new URLSearchParams({
        OTPId: params.otpId,
        Code: params.code,
      });
      const res = await fetchWithTimeout("https://portal.amootsms.com/rest/VerifyQuickOTP", {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
          Authorization: token,
        },
        body: body.toString(),
      });

      const raw = await res.text();
      let data: unknown;
      try {
        data = JSON.parse(raw);
      } catch {
        return { success: false, error: `پاسخ نامعتبر از آموت: ${raw.slice(0, 200)}` };
      }

      if (!res.ok) {
        return { success: false, error: extractErrorMessage(data) ?? `HTTP ${res.status}` };
      }
      const explicitError = extractErrorMessage(data);
      if (explicitError) return { success: false, error: explicitError };

      if (isVerifiedResponse(data)) return { success: true };
      return { success: false, error: "کد وارد شده نامعتبر یا منقضی شده است." };
    } catch (error) {
      return { success: false, error: error instanceof Error ? error.message : "خطای ناشناخته" };
    }
  }
}

/** استخراج پیام خطا از پاسخ‌های احتمالی مختلف آموت بدون فرض قطعی روی یک schema ثابت. */
function extractErrorMessage(data: unknown): string | undefined {
  if (!data || typeof data !== "object") return undefined;
  const obj = data as Record<string, unknown>;
  const message = obj.explanation ?? obj.Message ?? obj.message ?? obj.Error ?? obj.error;
  if (typeof message === "string" && message.trim()) {
    // برخی پیام‌های موفقیت هم ممکن است در explanation بیایند؛ فقط وقتی که
    // صراحتاً یک فیلد وضعیت خطا هم همراهش باشد، آن را خطا در نظر می‌گیریم.
    const successFlag = obj.IsSuccessful ?? obj.isSuccessful ?? obj.Success;
    if (successFlag === false) return message;
  }
  return undefined;
}

/** استخراج آرایه‌ی result.Data از پاسخ SendSimple، با چند احتمال نام‌گذاری. */
function extractDataArray(data: unknown): unknown[] | undefined {
  if (!data || typeof data !== "object") return undefined;
  const obj = data as Record<string, unknown>;
  const result = (obj.result ?? obj.Result ?? obj) as Record<string, unknown>;
  const arr = result?.Data ?? result?.data ?? obj.Data ?? obj.data;
  return Array.isArray(arr) ? arr : undefined;
}

/** استخراج شناسه‌ی OTPId از پاسخ SendQuickOTP، با چند احتمال نام‌گذاری. */
function extractOtpId(data: unknown): string | undefined {
  if (!data || typeof data !== "object") return undefined;
  const obj = data as Record<string, unknown>;
  const result = (obj.result ?? obj.Result ?? obj) as Record<string, unknown>;
  const id = result?.OTPId ?? result?.OtpId ?? result?.otpId ?? obj.OTPId ?? obj.OtpId;
  if (typeof id === "string" && id) return id;
  if (typeof id === "number") return String(id);
  return undefined;
}

/** آیا پاسخ VerifyQuickOTP نشان‌دهنده‌ی تایید موفق است؟ */
function isVerifiedResponse(data: unknown): boolean {
  if (!data || typeof data !== "object") return false;
  const obj = data as Record<string, unknown>;
  const result = (obj.result ?? obj.Result ?? obj) as Record<string, unknown>;
  const status = result?.Status ?? result?.status ?? obj.Status;
  const isSuccessful = result?.IsSuccessful ?? result?.isSuccessful ?? obj.IsSuccessful;
  if (isSuccessful === true) return true;
  if (typeof status === "string") {
    const normalized = status.trim().toLowerCase();
    return normalized === "verified" || normalized === "success" || normalized === "ok";
  }
  return false;
}
