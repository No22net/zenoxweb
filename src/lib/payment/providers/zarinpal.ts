import type {
  CreatePaymentParams,
  CreatePaymentResult,
  PaymentProvider,
  VerifyPaymentParams,
  VerifyPaymentResult,
} from "../types";
import { PaymentProviderError, resolvePaymentTarget, targetQueryKey } from "../types";
import { fetchWithTimeout } from "@/lib/http";

type ZarinpalConfig = { merchantId?: string };

export class ZarinpalProvider implements PaymentProvider {
  readonly key = "ZARINPAL";
  readonly label = "زرین‌پال";

  isConfigured(config: Record<string, unknown>): boolean {
    const c = config as ZarinpalConfig;
    return Boolean(c.merchantId && c.merchantId.trim());
  }

  async createPayment(params: CreatePaymentParams): Promise<CreatePaymentResult> {
    const config = params.config as ZarinpalConfig;
    const merchantId = config.merchantId?.trim();
    if (!merchantId) {
      throw new PaymentProviderError("درگاه زرین‌پال پیکربندی نشده است (Merchant ID تنظیم نشده).");
    }    const target = resolvePaymentTarget(params);
    let authority: string | undefined;
    let code: number | undefined;
    try {
      const res = await fetchWithTimeout("https://api.zarinpal.com/pg/v4/payment/request.json", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          merchant_id: merchantId,
          amount: params.amount * 10, // ریال
          description: params.description ?? `پرداخت ${target.id}`,
          callback_url: `${params.baseUrl}/api/payment/callback?${targetQueryKey(target)}=${encodeURIComponent(target.id)}&provider=ZARINPAL`,
        }),
      });
      const data = (await res.json()) as { data?: { authority?: string; code?: number } };
      authority = data?.data?.authority;
      code = data?.data?.code;
    } catch (error) {
      console.error("Zarinpal request failed", error);
      throw new PaymentProviderError(
        "اتصال به درگاه پرداخت زرین‌پال ناموفق بود. لطفا چند دقیقه دیگر دوباره تلاش کنید.",
      );
    }

    if (!authority || (code !== undefined && code !== 100)) {
      throw new PaymentProviderError(
        "درگاه پرداخت زرین‌پال درخواست را نپذیرفت. لطفا با پشتیبانی تماس بگیرید.",
      );
    }

    return {
      providerRef: authority,
      redirectUrl: `https://www.zarinpal.com/pg/StartPay/${authority}`,
    };
  }

  async verifyPayment(params: VerifyPaymentParams): Promise<VerifyPaymentResult> {
    const config = params.config as ZarinpalConfig;
    const merchantId = config.merchantId?.trim();
    const authority = params.query.Authority;
    const status = params.query.Status;

    if (!merchantId) {
      return { success: false, message: "درگاه زرین‌پال پیکربندی نشده است." };
    }
    if (status !== "OK" || typeof authority !== "string") {
      return { success: false, message: "پرداخت توسط کاربر لغو شد یا ناموفق بود." };
    }

    try {
      const res = await fetchWithTimeout("https://api.zarinpal.com/pg/v4/payment/verify.json", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          merchant_id: merchantId,
          amount: params.amount * 10,
          authority,
        }),
      });
      const data = (await res.json()) as {
        data?: { code?: number; ref_id?: number | string };
        errors?: unknown;
      };
      const code = data?.data?.code;
      if (code === 100 || code === 101) {
        return { success: true, refId: String(data.data?.ref_id ?? authority) };
      }
      return { success: false, message: `تایید پرداخت توسط زرین‌پال رد شد (کد ${code ?? "نامشخص"}).` };
    } catch (error) {
      console.error("Zarinpal verify failed", error);
      return { success: false, message: "خطا در ارتباط با زرین‌پال هنگام تایید پرداخت." };
    }
  }
}
