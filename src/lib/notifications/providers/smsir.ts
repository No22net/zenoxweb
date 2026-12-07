import type { SmsDeliveryRaw, SmsProvider, SmsSendManyResult } from "../types";
import { fetchWithTimeout } from "@/lib/http";
import type { SmsIrConfig } from "@/lib/integrations";

const API_BASE = "https://api.sms.ir/v1";

type SmsIrEnvelope = {
  status?: number;
  message?: string;
  data?: unknown;
};

type SendResult = { success: boolean; error?: string; messageId?: string };

export type SmsIrVerifyResult = {
  ok: boolean;
  error?: string;
  /** نکته‌ی غیرمهلک (اعتبار صفر، جفت تبلیغات ناقص، بررسی خط ممکن نشد) */
  warning?: string;
  credit?: number;
  lines?: number[];
};

/**
 * Provider پیامک SMS.ir (Panel V2 / REST v1) — مطابق مستندات رسمی
 * https://api.sms.ir/swagger/index.html و https://sms.ir/rest-api
 *
 * سه مسیر جدا:
 *  ۱) send() → POST /v1/send/bulk — متن آزاد با «خط اختصاصی/تبلیغاتی».
 *     روی خط خدماتی، متن آزاد مجاز نیست و SMS.ir کد ۱۱۷/۱۰۱ برمی‌گرداند.
 *  ۲) sendOtp() → POST /v1/send/verify — کد OTP با قالب از پیش تاییدشده
 *     (Template ID + نام پارامتر). بدون Template ID به bulk برمی‌گردد.
 *  ۳) خط/کلید تبلیغات: registry نمونه‌ای با جفت کلید+خط تبلیغاتی می‌سازد
 *     (هر دو با هم؛ ترکیب کلید عمومی با خط تبلیغاتی خطای ۱۰۱ می‌دهد).
 *
 * تست اتصال: GET /v1/credit و GET /v1/line برای هر کلید — بدون ارسال پیامک،
 * اما این‌بار «خط» هم واقعاً اعتبارسنجی می‌شود تا حالت «ذخیره موفق ولی ارسال
 * ناموفق» رخ ندهد.
 */
export class SmsIrProvider implements SmsProvider {
  readonly key = "SMSIR";
  readonly label = "SMS.ir";

  constructor(private readonly config?: SmsIrConfig) {}

  private resolve(): SmsIrConfig {
    return {
      apiKey: (this.config?.apiKey || process.env.SMSIR_API_KEY || "").trim(),
      lineNumber: (this.config?.lineNumber || process.env.SMSIR_LINE_NUMBER || "").trim(),
      otpApiKey: (this.config?.otpApiKey || process.env.SMSIR_OTP_API_KEY || "").trim(),
      otpTemplateId: (this.config?.otpTemplateId || process.env.SMSIR_OTP_TEMPLATE_ID || "").trim(),
      otpParameterName:
        (this.config?.otpParameterName || process.env.SMSIR_OTP_PARAMETER_NAME || "Code").trim() || "Code",
      marketingApiKey: (this.config?.marketingApiKey || process.env.SMSIR_MARKETING_API_KEY || "").trim(),
      marketingLineNumber: (
        this.config?.marketingLineNumber ||
        process.env.SMSIR_MARKETING_LINE_NUMBER ||
        ""
      ).trim(),
    };
  }

  isConfigured(): boolean {
    const { apiKey, lineNumber } = this.resolve();
    return Boolean(apiKey && /^\d+$/.test(lineNumber));
  }

  async send(params: { to: string; text: string }): Promise<SendResult> {
    const { apiKey, lineNumber } = this.resolve();
    if (!apiKey) return { success: false, error: "کلید API SMS.ir تنظیم نشده است." };
    if (!/^\d+$/.test(lineNumber)) {
      return { success: false, error: "شماره خط SMS.ir معتبر نیست (باید فقط عدد باشد)." };
    }
    if (!params.text.trim()) return { success: false, error: "متن پیامک خالی است." };

    const mobile = normalizeMobile(params.to);
    if (!mobile) return { success: false, error: `شماره موبایل گیرنده معتبر نیست: ${params.to}` };

    return this.sendBulk({ apiKey, lineNumber, mobile, text: params.text });
  }

  /**
   * ارسال گروهی با یک درخواست — برای کمپین‌های تبلیغاتی.
   *
   * چرا مهم است؟ ارسال تک‌تک ۵۰۰۰ شماره یعنی ۵۰۰۰ درخواست HTTP و ریسک
   * rate-limit؛ endpoint `/send/bulk` همان API رسمی است و تا صد شماره را در
   * یک درخواست می‌پذیرد. پاسخ `messageIds` هم‌ترتیب با `mobiles` است، پس اگر
   * بخشی از شماره‌ها در لیست سیاه باشند فقط همان‌ها FAILED می‌شوند، نه کل دسته.
   */
  async sendMany(params: { to: string[]; text: string }): Promise<SmsSendManyResult> {
    const failAll = (error: string): SmsSendManyResult => ({
      results: params.to.map((to) => ({ to, success: false, error })),
    });

    const { apiKey, lineNumber } = this.resolve();
    if (!apiKey) return failAll("کلید API SMS.ir تنظیم نشده است.");
    if (!/^\d+$/.test(lineNumber)) return failAll("شماره خط SMS.ir معتبر نیست (باید فقط عدد باشد).");
    if (!params.text.trim()) return failAll("متن پیامک خالی است.");
    if (params.to.length === 0) return { results: [] };

    const results: SmsSendManyResult["results"] = params.to.map((to) => ({
      to,
      success: false,
      error: "ارسال نشد.",
    }));
    const valid: { index: number; mobile: string }[] = [];

    params.to.forEach((to, index) => {
      const mobile = normalizeMobile(to);
      if (!mobile) {
        results[index] = { to, success: false, error: `شماره موبایل گیرنده معتبر نیست: ${to}` };
        return;
      }
      valid.push({ index, mobile });
    });

    if (valid.length === 0) return { results };

    try {
      const res = await fetchWithTimeout(`${API_BASE}/send/bulk`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
          "x-api-key": apiKey,
        },
        body: JSON.stringify({
          lineNumber: Number(lineNumber),
          messageText: params.text,
          mobiles: valid.map((v) => v.mobile),
          sendDateTime: null,
        }),
        timeoutMs: 20_000,
      });
      const data = await parseJson(res);
      if (!res.ok || data?.status !== 1) {
        return failAll(failureMessage(res, data));
      }

      const payload = (data.data ?? null) as { messageIds?: (number | null)[] } | null;
      const ids = Array.isArray(payload?.messageIds) ? payload!.messageIds! : null;

      valid.forEach((item, position) => {
        const id = ids?.[position];
        if (ids && ids.length > 0 && !id) {
          results[item.index] = {
            to: params.to[item.index],
            success: false,
            error:
              "SMS.ir ۱۱۵: شماره گیرنده در لیست سیاه سامانه است و پیامک ارسال نشد.",
          };
          return;
        }
        results[item.index] = { to: params.to[item.index], success: true };
      });
      return { results };
    } catch (error) {
      return failAll(networkError(error));
    }
  }

  /**
   * ارسال کد OTP با قالب Verify. اگر قالب تنظیم نشده باشد، به پیامک متنی
   * عمومی برمی‌گردد — اما این مسیر روی خط خدماتی معمولاً با ۱۱۷ رد می‌شود،
   * پس پیام خطا صریح می‌گوید Template ID لازم است.
   */
  async sendOtp(params: { to: string; code: string }): Promise<SendResult> {
    const { apiKey, otpApiKey, otpTemplateId, otpParameterName } = this.resolve();
    if (!otpTemplateId) {
      const result = await this.send({ to: params.to, text: `کد تایید ZeNOxWeb: ${params.code}` });
      if (!result.success) {
        return {
          success: false,
          error: `${result.error ?? "ارسال ناموفق"} — برای ارسال OTP روی خط خدماتی، در مرکز اتصالات «Template ID» قالب Verify را ثبت کنید.`,
        };
      }
      return result;
    }

    const verifyKey = otpApiKey || apiKey;
    if (!verifyKey) return { success: false, error: "کلید API SMS.ir تنظیم نشده است." };
    if (!/^\d+$/.test(otpTemplateId)) {
      return { success: false, error: "Template ID SMS.ir باید عددی باشد." };
    }
    if (!otpParameterName) {
      return { success: false, error: "نام پارامتر کد در قالب SMS.ir خالی است." };
    }
    if (!params.code.trim()) return { success: false, error: "کد تایید خالی است." };

    const mobile = normalizeMobile(params.to);
    if (!mobile) return { success: false, error: `شماره موبایل گیرنده معتبر نیست: ${params.to}` };

    try {
      const res = await fetchWithTimeout(`${API_BASE}/send/verify`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
          "x-api-key": verifyKey,
        },
        body: JSON.stringify({
          mobile,
          templateId: Number(otpTemplateId),
          parameters: [{ name: otpParameterName, value: params.code }],
        }),
        timeoutMs: 15_000,
      });
      const data = await parseJson(res);
      if (!res.ok || data?.status !== 1) {
        return { success: false, error: failureMessage(res, data) };
      }
      // پاسخ Verify هم messageId دارد؛ برای گزارش تحویل همان را نگه می‌داریم.
      const payload = (data.data ?? null) as { messageId?: number | null } | null;
      return {
        success: true,
        messageId: payload?.messageId ? String(payload.messageId) : undefined,
      };
    } catch (error) {
      return { success: false, error: networkError(error) };
    }
  }

  /**
   * گزارش تحویل: GET /v1/send/{messageId}
   * `deliveryState` تا وقتی گزارش مخابرات نرسیده null است؛ همان را null
   * برمی‌گردانیم تا UI «در انتظار» نشان دهد، نه خطا.
   */
  async getDelivery(messageId: string): Promise<SmsDeliveryRaw> {
    const { apiKey } = this.resolve();
    if (!apiKey) return { ok: false, error: "کلید API SMS.ir تنظیم نشده است." };
    if (!/^\d+$/.test(messageId)) {
      return { ok: false, error: "شناسه‌ی پیام SMS.ir باید عددی باشد." };
    }

    try {
      const res = await fetchWithTimeout(`${API_BASE}/send/${messageId}`, {
        headers: { Accept: "application/json", "x-api-key": apiKey },
        timeoutMs: 15_000,
      });
      const data = await parseJson(res);
      if (!res.ok || data?.status !== 1) {
        return { ok: false, error: failureMessage(res, data) };
      }
      const payload = (data.data ?? null) as { deliveryState?: number | null } | null;
      return {
        ok: true,
        rawState: typeof payload?.deliveryState === "number" ? payload.deliveryState : null,
      };
    } catch (error) {
      return { ok: false, error: networkError(error) };
    }
  }

  private async sendBulk(params: {
    apiKey: string;
    lineNumber: string;
    mobile: string;
    text: string;
  }): Promise<SendResult> {
    try {
      const res = await fetchWithTimeout(`${API_BASE}/send/bulk`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
          "x-api-key": params.apiKey,
        },
        body: JSON.stringify({
          // API عدد می‌خواهد، نه رشته؛ ۱۴ رقم خط از محدوده‌ی safe integer
          // جاوااسکریپت کوچک‌تر است.
          lineNumber: Number(params.lineNumber),
          messageText: params.text,
          mobiles: [params.mobile],
          sendDateTime: null,
        }),
        timeoutMs: 15_000,
      });
      const data = await parseJson(res);
      if (!res.ok || data?.status !== 1) {
        return { success: false, error: failureMessage(res, data) };
      }

      // status=1 یعنی درخواست پذیرفته شد؛ اما برای یک شماره، messageId صفر
      // یعنی همان شماره در لیست سیاه سامانه است و پیامک ارسال نشده.
      const payload = (data.data ?? null) as { messageIds?: (number | null)[] } | null;
      const ids = Array.isArray(payload?.messageIds) ? payload!.messageIds! : null;
      if (ids && ids.length > 0 && ids.every((id) => !id)) {
        return {
          success: false,
          error:
            "SMS.ir ۱۱۵: شماره گیرنده در لیست سیاه سامانه است و پیامک ارسال نشد — ارسال به لیست سیاه فقط با متد Verify و قالب تاییدشده ممکن است.",
        };
      }
      return { success: true, messageId: ids?.[0] ? String(ids[0]) : undefined };
    } catch (error) {
      return { success: false, error: networkError(error) };
    }
  }

  /**
   * تست اعتبار کلید(ها) و اعتبارسنجی شماره خط/قالب بدون ارسال پیامک:
   *  - GET /v1/credit برای هر کلید متمایز (کلید نامعتبر/غیرفعال اینجا لو می‌رود)
   *  - GET /v1/line برای کلید عمومی و (در صورت وجود) جفت تبلیغاتی تا مطمئن
   *    شویم خط ثبت‌شده واقعاً در حساب همان کلید است.
   * هرگز throw نمی‌کند.
   */
  async verifyConnection(): Promise<SmsIrVerifyResult> {
    const config = this.resolve();
    const { apiKey, lineNumber, otpApiKey, otpTemplateId, otpParameterName } = config;
    const { marketingApiKey, marketingLineNumber } = config;

    if (!apiKey) return { ok: false, error: "کلید API SMS.ir تنظیم نشده است." };
    if (!/^\d+$/.test(lineNumber)) {
      return { ok: false, error: "شماره خط SMS.ir معتبر نیست (باید فقط عدد باشد)." };
    }
    if (otpTemplateId && !/^\d+$/.test(otpTemplateId)) {
      return { ok: false, error: "Template ID SMS.ir باید عددی باشد." };
    }
    if (otpTemplateId && !otpParameterName) {
      return { ok: false, error: "نام پارامتر کد در قالب SMS.ir خالی است." };
    }
    if (marketingLineNumber && !/^\d+$/.test(marketingLineNumber)) {
      return { ok: false, error: "شماره خط تبلیغات SMS.ir باید فقط عدد باشد." };
    }

    const warnings: string[] = [];

    // کلید عمومی: اعتبار
    const credit = await this.getCredit(apiKey);
    if (!credit.ok) return { ok: false, error: `کلید عمومی: ${credit.error ?? "خطای نامشخص"}` };
    if (credit.credit !== undefined && credit.credit <= 0) {
      warnings.push("اعتبار حساب SMS.ir صفر است؛ ارسال‌ها با کد ۱۰۲ (اعتبار کافی نمی‌باشد) رد می‌شوند.");
    }

    // کلید عمومی: خط
    const mainLine = await this.checkLine(apiKey, lineNumber, "کلید عمومی");
    if (mainLine.error) return { ok: false, error: mainLine.error };
    if (mainLine.warning) warnings.push(mainLine.warning);

    // کلید OTP (اگر جدا است) — فقط اعتبار کلید؛ خط همان خط عمومی است.
    if (otpApiKey && otpApiKey !== apiKey) {
      const otp = await this.getCredit(otpApiKey);
      if (!otp.ok) return { ok: false, error: `کلید OTP: ${otp.error ?? "خطای نامشخص"}` };
      if (otp.credit !== undefined && otp.credit <= 0) {
        warnings.push("اعتبار کلید OTP صفر است.");
      }
    }

    // جفت تبلیغاتی: فقط وقتی کامل باشد معنا دارد.
    if (marketingApiKey && marketingLineNumber) {
      if (marketingApiKey !== apiKey) {
        const mCredit = await this.getCredit(marketingApiKey);
        if (!mCredit.ok) {
          return { ok: false, error: `کلید تبلیغات: ${mCredit.error ?? "خطای نامشخص"}` };
        }
      }
      const mLine = await this.checkLine(marketingApiKey, marketingLineNumber, "کلید تبلیغات");
      if (mLine.error) return { ok: false, error: mLine.error };
      if (mLine.warning) warnings.push(mLine.warning);
    } else if (marketingApiKey || marketingLineNumber) {
      warnings.push(
        "جفت «کلید + خط تبلیغات» ناقص است؛ تا تکمیل نشدن هر دو، کمپین‌های تبلیغاتی از جفت عمومی استفاده می‌کنند.",
      );
    }

    return {
      ok: true,
      warning: warnings.length > 0 ? warnings.join(" ") : undefined,
      credit: credit.credit,
      lines: mainLine.lines,
    };
  }

  private async getCredit(apiKey: string): Promise<{ ok: boolean; error?: string; credit?: number }> {
    const res = await this.getJson("/credit", apiKey);
    if (!res.ok) return { ok: false, error: res.error };
    const value = typeof res.data === "number" ? res.data : Number(res.data);
    return { ok: true, credit: Number.isFinite(value) ? value : undefined };
  }

  /**
   * بررسی اینکه خط پیکربندی‌شده در حساب این کلید وجود دارد. اگر خود endpoint
   * خطا بدهد، ذخیره را قفل نمی‌کنیم و فقط هشدار می‌دهیم؛ اما اگر لیست خطوط
   * برگشت و خط در آن نبود، خطا برمی‌گردانیم (خطای ۱۰۱ در ارسال واقعی).
   */
  private async checkLine(
    apiKey: string,
    line: string,
    label: string,
  ): Promise<{ error?: string; warning?: string; lines?: number[] }> {
    const res = await this.getJson("/line", apiKey);
    if (!res.ok) {
      return {
        warning: `بررسی خودکار لیست خطوط ناموفق بود (${res.error ?? "خطای نامشخص"})؛ خط را دستی در پنل SMS.ir بررسی کنید.`,
      };
    }
    const lines = Array.isArray(res.data)
      ? (res.data as unknown[]).map((n) => Number(n)).filter((n) => Number.isFinite(n))
      : [];
    if (lines.length === 0) {
      return { warning: "لیست خطوط حساب خالی بود؛ بررسی خودکار تطبیق خط ممکن نشد." };
    }
    if (!lines.includes(Number(line))) {
      return {
        error: `${label}: شماره خط ${line} در حساب این کلید نیست (SMS.ir خطای ۱۰۱ می‌دهد). خطوط مجاز: ${lines.join("، ")}`,
      };
    }
    return { lines };
  }

  private async getJson(
    path: string,
    apiKey: string,
  ): Promise<{ ok: boolean; error?: string; data?: unknown }> {
    try {
      const res = await fetchWithTimeout(`${API_BASE}${path}`, {
        headers: { Accept: "application/json", "x-api-key": apiKey },
        timeoutMs: 15_000,
      });
      const envelope = await parseJson(res);
      if (!res.ok || envelope?.status !== 1) {
        return { ok: false, error: failureMessage(res, envelope) };
      }
      return { ok: true, data: envelope.data };
    } catch (error) {
      return { ok: false, error: networkError(error) };
    }
  }
}

/**
 * کدهای وضعیت رسمی SMS.ir + کاری که ادمین باید بکند. عدد status همان چیزی
 * است که قبلاً دور ریخته می‌شد و فقط «HTTP 400» به کاربر می‌رسید.
 */
const STATUS_HINTS: Record<number, string> = {
  0: "سامانه SMS.ir دچار خطای داخلی شده؛ چند دقیقه بعد دوباره تلاش کنید.",
  10: "کلید API نامعتبر است؛ کلید را از پنل SMS.ir → برنامه‌نویسان دوباره کپی کنید.",
  11: "کلید API غیرفعال شده است؛ در پنل SMS.ir آن را فعال کنید.",
  12: "این کلید محدود به IPهای تعریف‌شده است؛ IP سرور را در SMS.ir مجاز کنید.",
  13: "حساب کاربری SMS.ir غیرفعال است.",
  14: "حساب کاربری SMS.ir در حالت تعلیق است؛ با پشتیبانی SMS.ir تماس بگیرید.",
  20: "تعداد درخواست‌ها از حد مجاز بیشتر است؛ کمی صبر کنید و دوباره بفرستید.",
  101: "شماره خط ارسال نامعتبر است: خط ثبت‌شده در حساب این کلید نیست یا فعال نشده است.",
  102: "اعتبار حساب SMS.ir کافی نیست؛ پنل را شارژ کنید.",
  103: "متن پیامک خالی است.",
  104: "شماره موبایل گیرنده نادرست است.",
  105: "تعداد گیرندگان بیش از حد مجاز (۱۰۰ شماره در هر درخواست) است.",
  107: "لیست شماره‌ها خالی است.",
  113: "قالب (Template) با این شناسه در SMS.ir پیدا نشد.",
  114: "طول مقدار پارامتر قالب بیش از ۲۵ کاراکتر است.",
  115: "شماره در لیست سیاه سامانه است؛ فقط با متد Verify و قالب تاییدشده می‌توان به آن پیامک فرستاد.",
  116: "نام پارامتر قالب خالی است.",
  117: "متن پیامک تایید نشده است: روی خط خدماتی ارسال متن آزاد مجاز نیست — یا خط تبلیغاتی/اختصاصی بدهید یا متن را به قالب تاییدشده (Verify) منتقل کنید.",
  118: "تعداد پیام‌ها بیش از حد مجاز است.",
  123: "خط ارسال‌کننده نیاز به فعال‌سازی دارد؛ در پنل SMS.ir وضعیت خط را بررسی کنید.",
};

function httpHint(status: number): string {
  switch (status) {
    case 401:
      return "احراز هویت رد شد (HTTP 401)؛ کلید API را دوباره از پنل SMS.ir کپی کنید.";
    case 403:
      return "دسترسی این کلید به این عملیات مجاز نیست (HTTP 403).";
    case 429:
      return "تعداد درخواست‌ها بیش از حد مجاز است (HTTP 429)؛ چند لحظه صبر کنید.";
    case 500:
      return "خطای داخلی سرویس SMS.ir (HTTP 500)؛ بعداً دوباره تلاش کنید.";
    default:
      return "";
  }
}

/** ساخت پیام خطای خوانا از پاسخ SMS.ir: کد + پیام رسمی + راهنمای عملی. */
function failureMessage(res: Response, envelope: SmsIrEnvelope | null): string {
  const code = typeof envelope?.status === "number" ? envelope.status : undefined;
  const official = (envelope?.message ?? "").trim();
  const hint = (code !== undefined ? STATUS_HINTS[code] : undefined) ?? httpHint(res.status);
  const head = code !== undefined ? `SMS.ir ${code}` : `SMS.ir HTTP ${res.status}`;
  const base = official ? `${head}: ${official}` : head;
  return hint ? `${base} — ${hint}` : base;
}

function networkError(error: unknown): string {
  if (error instanceof Error) {
    if (error.name === "TimeoutError" || error.name === "AbortError") {
      return "مهلت پاسخ SMS.ir تمام شد؛ اتصال اینترنت سرور یا دسترسی به api.sms.ir را بررسی کنید.";
    }
    return error.message;
  }
  return "خطای ناشناخته در تماس با SMS.ir";
}

async function parseJson(res: Response): Promise<SmsIrEnvelope | null> {
  const raw = await res.text();
  if (!raw) return null;
  try {
    return JSON.parse(raw) as SmsIrEnvelope;
  } catch {
    return null;
  }
}

/**
 * شماره‌ی موبایل را به شکل موردقبول SMS.ir (09xxxxxxxxx) نرمال می‌کند.
 * ورودی‌های +98، 0098، 98 و 9xxxxxxxxx هم پشتیبانی می‌شوند.
 */
function normalizeMobile(input: string): string {
  let digits = input.replace(/[^\d+]/g, "");
  if (digits.startsWith("+")) digits = digits.slice(1);
  if (digits.startsWith("0098")) digits = digits.slice(4);
  else if (digits.startsWith("98") && digits.length === 12) digits = digits.slice(2);
  if (digits.startsWith("9") && digits.length === 10) digits = `0${digits}`;
  return /^09\d{9}$/.test(digits) ? digits : "";
}
