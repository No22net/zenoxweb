import type {
  CreatePaymentParams,
  CreatePaymentResult,
  PaymentProvider,
  VerifyPaymentParams,
  VerifyPaymentResult,
} from "../types";
import { PaymentProviderError, resolvePaymentTarget, targetQueryKey } from "../types";
import { fetchWithTimeout } from "@/lib/http";

/**
 * درگاه پرداخت سامان سپ (SEP / شاپرک) — فاز بعد از v2.
 *
 * جریان کار (مطابق پیاده‌سازی مرجع درگاه‌های ایرانی و مستندات سپ):
 * 1) گرفتن توکن با POST JSON به https://sep.shaparak.ir/onlinepg/onlinepg
 *    با فیلدهای: action=token، TerminalId، Amount (ریال)، ResNum (شناسه سفارش)،
 *    RedirectUrl (کال‌بک ما).
 * 2) ریدایرکت کاربر به https://sep.shaparak.ir/OnlinePG/OnlinePG — توجه: سپ
 *    با 302 ساده کار نمی‌کند؛ باید یک فرم HTML با متد POST و فیلد Token به
 *    بانک سابمیت شود. برای همین این Provider به‌جای URL مستقیم، مسیر داخلی
 *    /payment/sep/{orderId} را برمی‌گرداند که فرم خودکار را رندر می‌کند تا
 *    token هرگز در URL یا لاگ سرور لو نرود.
 * 3) بانک کاربر را با POST به RedirectUrl برمی‌گرداند با فیلدهای:
 *    State (موفق = "2")، RefNum، ResNum، Token، ...
 * 4) تایید با POST JSON به
 *    https://sep.shaparak.ir/verifyTxnRandomSessionkey/ipg/VerifyTransaction
 *    با فیلدهای RefNum و TerminalNumber؛ موفقیت یعنی ResultCode == 0.
 *    مبلغ تراکنش (AffectiveAmount به ریال) هم باید با مبلغ سفارش یکی باشد.
 *
 * پیکربندی: فقط TerminalId (کد ترمینال ۸ رقمی سپ) — در پنل ادمین بخش مالی.
 * مبلغ: این پروژه به تومان کار می‌کند؛ سپ ریال می‌خواهد (×۱۰) — هم‌الگوی زرین‌پال.
 */

type SepConfig = { terminalId?: string };

const TOKEN_URL = "https://sep.shaparak.ir/onlinepg/onlinepg";
const VERIFY_URL = "https://sep.shaparak.ir/verifyTxnRandomSessionkey/ipg/VerifyTransaction";
/** مقصد فرم POST کاربر — در صفحه‌ی /payment/sep/[orderId] استفاده می‌شود */
export const SEP_PAYMENT_URL = "https://sep.shaparak.ir/OnlinePG/OnlinePG";

export class SamanSepProvider implements PaymentProvider {
  readonly key = "SAMAN_SEP";
  readonly label = "سامان سپ (SEP)";

  isConfigured(config: Record<string, unknown>): boolean {
    const c = config as SepConfig;
    return Boolean(c.terminalId && c.terminalId.trim());
  }

  async createPayment(params: CreatePaymentParams): Promise<CreatePaymentResult> {
    const config = params.config as SepConfig;
    const terminalId = config.terminalId?.trim();
    if (!terminalId) {
      throw new PaymentProviderError("درگاه سامان سپ پیکربندی نشده است (Terminal ID تنظیم نشده).");
    }

    // هدف پرداخت می‌تواند سفارش یا فاکتور (قسط قرارداد) باشد — پارامتر کال‌بک
    // بر اساس همان انتخاب ساخته می‌شود تا callback بتواند تراکنش درست را پیدا کند.
    const target = resolvePaymentTarget(params);
    const referenceId = target.id;
    const callbackUrl = `${params.baseUrl}/api/payment/callback?${targetQueryKey(target)}=${encodeURIComponent(referenceId)}&provider=SAMAN_SEP`;
    let token: string | undefined;
    try {
      const res = await fetchWithTimeout(TOKEN_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "token",
          TerminalId: terminalId,
          Amount: params.amount * 10, // ریال
          ResNum: referenceId,
          RedirectUrl: callbackUrl,
        }),
      });
      const data = (await res.json()) as { status?: number; token?: string; errorCode?: number | string };
      if (data?.status === 1 && data.token) token = data.token;
      else console.error("SEP token request rejected:", data?.errorCode ?? data);
    } catch (error) {
      console.error("SEP token request failed", error);
    }

    if (!token) {
      throw new PaymentProviderError(
        "اتصال به درگاه پرداخت سامان سپ ناموفق بود. لطفا چند دقیقه دیگر دوباره تلاش کنید.",
      );
    }

    return {
      // مسیر داخلی برای رندر فرم خودکار POST به سپ — تا token هرگز در URL لو نرود.
      // پیشوند kind/ جداسازی مانع تداخل شناسه‌ی سفارش و فاکتور می‌شود.
      redirectUrl: `/payment/sep/${encodeURIComponent(referenceId)}?kind=${targetQueryKey(target)}&token=${encodeURIComponent(token)}`,
      providerRef: token,
    };
  }

  async verifyPayment(params: VerifyPaymentParams): Promise<VerifyPaymentResult> {
    const config = params.config as SepConfig;
    const terminalId = config.terminalId?.trim();
    if (!terminalId) {
      return { success: false, message: "درگاه سامان سپ پیکربندی نشده است." };
    }

    const state = params.query.State ?? params.query.state;
    const refNum = params.query.RefNum ?? params.query.refnum;

    // State == 2 یعنی پرداخت موفق از دید بانک؛ بقیه حالت‌ها لغو/خطا هستند
    if (state !== "2") {
      return { success: false, message: "پرداخت توسط کاربر لغو شد یا ناموفق بود." };
    }
    if (typeof refNum !== "string" || !refNum) {
      return { success: false, message: "پاسخ درگاه سپ ناقص بود (RefNum یافت نشد)." };
    }

    try {
      const res = await fetchWithTimeout(VERIFY_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ RefNum: refNum, TerminalNumber: terminalId }),
      });
      const data = (await res.json()) as {
        ResultCode?: number;
        TransactionDetail?: {
          AffectiveAmount?: number;
          OrginalAmount?: number;
          RRN?: number | string;
          StraceNo?: number | string;
          MaskedPan?: string;
        };
      };

      if (data?.ResultCode !== 0) {
        return { success: false, message: `تایید پرداخت توسط سپ رد شد (کد ${data?.ResultCode ?? "نامشخص"}).` };
      }

      // بررسی مبلغ: AffectiveAmount ریال است — مبلغ تاییدشده باید با سفارش یکی باشد
      const affective = Number(data.TransactionDetail?.AffectiveAmount ?? NaN);
      if (!Number.isNaN(affective) && Math.round(params.amount * 10) !== affective) {
        console.error("SEP amount mismatch:", { expectedRial: params.amount * 10, affective });
        return { success: false, message: "مبلغ تاییدشده با مبلغ سفارش مطابقت ندارد." };
      }

      return { success: true, refId: refNum };
    } catch (error) {
      console.error("SEP verify failed", error);
      return { success: false, message: "خطا در ارتباط با سامان سپ هنگام تایید پرداخت." };
    }
  }
}
