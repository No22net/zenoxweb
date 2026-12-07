/**
 * قرارداد مشترک همه‌ی Providerهای پرداخت.
 *
 * برای افزودن یک درگاه جدید (مثلا پی‌پینگ)، کافیست یک کلاس جدید که این
 * اینترفیس را پیاده می‌کند در پوشه‌ی providers/ ساخته و در registry.ts
 * ثبت شود — هیچ تغییری در منطق سفارش/چک‌اوت لازم نیست.
 */

export type PaymentProviderKey = string;

export type CreatePaymentParams = {
  /** سفارش — یکی از orderId یا invoiceId باید مقدار داشته باشد. */
  orderId?: string;
  /** فاکتور (پرداخت قسط قرارداد یا فاکتور مستقل) */
  invoiceId?: string;
  amount: number; // تومان
  baseUrl: string;
  description?: string;
  config: Record<string, unknown>; // تنظیمات ذخیره‌شده در PaymentProviderSettings.config
};

/**
 * شناسه‌ای که در کال‌بک درگاه و در ResNum برمی‌گردد — هر پرداخت یا یک سفارش
 * است یا یک فاکتور؛ providerها این تایپ را به پارامترهای URL تبدیل می‌کنند.
 */
export type PaymentTarget =
  | { kind: "order"; id: string }
  | { kind: "invoice"; id: string };

export function resolvePaymentTarget(params: {
  orderId?: string;
  invoiceId?: string;
}): PaymentTarget {
  if (params.orderId) return { kind: "order", id: params.orderId };
  if (params.invoiceId) return { kind: "invoice", id: params.invoiceId };
  throw new PaymentProviderError("پرداخت بدون شناسه‌ی سفارش یا فاکتور معتبر نیست.");
}

/** نام پارامتر querystring کال‌بک برای هر نوع هدف */
export function targetQueryKey(target: PaymentTarget): "order" | "invoice" {
  return target.kind === "order" ? "order" : "invoice";
}

export type CreatePaymentResult = {
  redirectUrl: string;
  /** شناسه‌ای که provider برای پیگیری این تراکنش برمی‌گرداند (authority در زرین‌پال و مشابه) */
  providerRef: string;
  /**
   * اگر درگاه به‌جای 302 به فرم POST نیاز داشته باشد (مثل سامان سپ)، فیلدهای
   * فرم این‌جا برمی‌گردند. redirectUrl در این حالت یک مسیر داخلی است
   * (مثل /payment/sep/{orderId}) که فرم خودکار را به کاربر رندر می‌کند —
   * تا token هرگز در URL لو نرود.
   */
  postFields?: Record<string, string>;
};

export type VerifyPaymentParams = {
  /** پارامترهای بازگشتی از درگاه (query string کال‌بک) */
  query: Record<string, string | string[] | undefined>;
  amount: number;
  config: Record<string, unknown>;
};

export type VerifyPaymentResult =
  | { success: true; refId: string }
  | { success: false; message: string };

/** خطای قابل‌نمایش به کاربر؛ هرگز نباید باعث سقوط بی‌صدا به یک provider دیگر شود. */
export class PaymentProviderError extends Error {}

export interface PaymentProvider {
  readonly key: PaymentProviderKey;
  readonly label: string;
  /** آیا این provider نیاز به پیکربندی (مثل merchantId) دارد که هنوز ست نشده؟ */
  isConfigured(config: Record<string, unknown>): boolean;
  createPayment(params: CreatePaymentParams): Promise<CreatePaymentResult>;
  verifyPayment(params: VerifyPaymentParams): Promise<VerifyPaymentResult>;
}
