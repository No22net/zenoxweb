import { randomUUID } from "node:crypto";
import { resolvePaymentTarget, targetQueryKey, type CreatePaymentParams, type CreatePaymentResult, type PaymentProvider, type VerifyPaymentParams, type VerifyPaymentResult } from "../types";

/**
 * Provider آزمایشی — پرداخت را بدون تراکنش واقعی شبیه‌سازی می‌کند.
 *
 * این Provider هرگز به‌طور خودکار جایگزین یک Provider واقعی (مثل زرین‌پال)
 * نمی‌شود؛ تنها زمانی برای مشتری قابل‌استفاده است که ادمین صراحتاً آن را از
 * پنل مدیریت (تنظیمات پرداخت) فعال (isEnabled) کرده باشد — همان گیت اصلی
 * امنیتی. این وضعیت فعال/غیرفعال مستقل از NODE_ENV است و کاملاً دست ادمین.
 *
 * نکته: پیش‌تر یک محافظت اضافه هم این‌جا بود که verifyPayment را در
 * NODE_ENV=production همیشه با شکست مواجه می‌کرد. طبق درخواست صریح (تا پایان
 * پروژه، تایید پرداخت باید در حالت آزمایشی هم خودکار باشد، نه با تایید دستی
 * ادمین از پنل)، آن محافظت اضافه حذف شد؛ چون گیت واقعی و کافی همان
 * isEnabled در پنل ادمین است — مشتری تا وقتی ادمین این Provider را فعال
 * نکرده، اصلاً آن را در لیست درگاه‌ها نمی‌بیند (به resolveProviderKey در
 * src/lib/payment/index.ts نگاه کنید). یادآوری: بعد از پایان پروژه، از پنل
 * مدیریت → تنظیمات پرداخت، «حالت آزمایشی» را غیرفعال کنید تا این مسیر برای
 * مشتریان واقعی در دسترس نباشد.
 */
export class TestPaymentProvider implements PaymentProvider {
  readonly key = "TEST";
  readonly label = "حالت آزمایشی (Test Mode)";

  isConfigured(): boolean {
    return true; // نیازی به پیکربندی ندارد
  }

  async createPayment(params: CreatePaymentParams): Promise<CreatePaymentResult> {
    const providerRef = randomUUID();
    const target = resolvePaymentTarget(params);
    return {
      providerRef,
      redirectUrl: `/payment/gateway?tx=${providerRef}&${targetQueryKey(target)}=${encodeURIComponent(target.id)}`,
    };
  }

  async verifyPayment(params: VerifyPaymentParams): Promise<VerifyPaymentResult> {
    const result = params.query.result;
    if (result === "SUCCESS") {
      return { success: true, refId: `TEST-${Date.now().toString().slice(-10)}` };
    }
    return { success: false, message: "پرداخت آزمایشی توسط کاربر رد شد." };
  }
}
