/**
 * قرارداد مشترک Providerهای ارسال پیامک.
 * برای افزودن سرویس جدید، یک کلاس در providers/sms/ بسازید که این اینترفیس
 * را پیاده کند و در registry.ts ثبت کنید.
 */
export type SmsSendResult = {
  success: boolean;
  error?: string;
  /** شناسه‌ی پیام در Provider؛ برای استعلام وضعیت تحویل لازم است. */
  messageId?: string;
};

/** پاسخ خام استعلام تحویل — تفسیر کد در lib/notifications/delivery.ts است. */
export type SmsDeliveryRaw = {
  ok: boolean;
  error?: string;
  /** کد خام وضعیت؛ null یعنی گزارش هنوز نیامده. */
  rawState?: number | null;
  /** متن وضعیت از خود Provider (کاوه‌نگار statustext). */
  providerText?: string;
};

export interface SmsProvider {
  readonly key: string;
  readonly label: string;
  isConfigured(): boolean;
  send(params: { to: string; text: string }): Promise<SmsSendResult>;
  /**
   * اگر Provider بتواند کد OTP را با قالب اختصاصی خودش بفرستد (مثل
   * SMS.ir Verify) این متد پیاده می‌شود؛ در غیر این صورت otp.ts همان
   * پیامک متنی عمومی را می‌فرستد.
   */
  sendOtp?(params: { to: string; code: string }): Promise<SmsSendResult>;
  /** استعلام وضعیت تحویل با شناسه‌ی پیام؛ Providerهای بدون این API آن را ندارند. */
  getDelivery?(messageId: string): Promise<SmsDeliveryRaw>;
  /**
   * ارسال یک متن به چند گیرنده با یک درخواست (قابل‌پشتیبانی توسط Providerهایی
   * که endpoint گروهی دارند، مثل SMS.ir). نبود این متد یعنی سرویس کمپین
   * تک‌تک ارسال می‌کند؛ رفتار Providerهای دیگر تغییر نمی‌کند.
   */
  sendMany?(params: { to: string[]; text: string }): Promise<SmsSendManyResult>;
}

/** نتیجه‌ی ارسال گروهی — برای هر گیرنده وضعیت جدا، چون API ممکن است بخشی را رد کند. */
export type SmsSendManyResult = {
  results: { to: string; success: boolean; error?: string }[];
};

/**
 * سه هدف مستقل پیامکی — هرکدام می‌تواند توکن/خط اختصاصی خودش را داشته باشد
 * (مثلاً سه API Key جدا از یک حساب آموت) تا مثلاً مسدودشدن خط تبلیغاتی روی
 * ارسال کد تایید یا اطلاع‌رسانی سفارش اثر نگذارد.
 */
export type SmsPurpose = "MARKETING" | "ORDER" | "OTP";

/**
 * شناسه‌ی Providerهای پیامکی که ادمین می‌تواند برای هر هدف انتخاب کند.
 * خالی‌بودن انتخاب (= "") یعنی «خودکار»: همان زنجیره‌ی پیش‌فرض پروژه.
 */
export type SmsProviderKey = "SMSIR" | "AMOOT" | "KAVENEGAR" | "MELIPAYAMAK";

export const SMS_PROVIDER_LABELS: Record<SmsProviderKey, string> = {
  SMSIR: "SMS.ir",
  AMOOT: "آموت",
  KAVENEGAR: "کاوه‌نگار",
  MELIPAYAMAK: "ملی‌پیامک",
};

export const SMS_PROVIDER_KEYS = Object.keys(SMS_PROVIDER_LABELS) as SmsProviderKey[];

export function isSmsProviderKey(value: unknown): value is SmsProviderKey {
  return typeof value === "string" && value in SMS_PROVIDER_LABELS;
}

/**
 * قرارداد مشترک Providerهای ارسال ایمیل.
 */
export interface EmailProvider {
  readonly key: string;
  readonly label: string;
  isConfigured(): boolean;
  send(params: {
    to: string;
    subject: string;
    html: string;
  }): Promise<{ success: boolean; error?: string }>;
}

export type NotificationEvent =
  | "ORDER_CREATED"
  | "QUOTE_ISSUED"
  | "PAYMENT_CONFIRMED"
  | "ORDER_STATUS_CHANGED"
  | "SEO_REPORT_ADDED"
  | "MARKETING_BROADCAST"
  | "MARKETING_TEST"
  | "OTP";
