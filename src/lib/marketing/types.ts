/**
 * تایپ‌های مشترک ماژول بازاریابی — فقط type، بدون هیچ import زمان‌اجرا از
 * دیتابیس/Provider. همین فایل هم در Server Actionها و هم در کامپوننت‌های
 * «use client» استفاده می‌شود؛ اگر مقدار/تابع واقعی اینجا بیاید، باندل کلاینت
 * ممکن است درایور pg را هم بکشد.
 */

import type { AudienceType } from "@/lib/marketing-shared";

export type MarketingChannel = "SMS" | "EMAIL";

/** چرخه‌ی عمر کمپین. کمپین‌های قدیمیِ قبل از این نسخه COMPLETED در نظر گرفته می‌شوند. */
export type CampaignStatus =
  | "READY"
  | "SENDING"
  | "COMPLETED"
  | "PARTIAL"
  | "FAILED"
  | "CANCELLED";

export type RecipientStatus = "PENDING" | "SENDING" | "SENT" | "FAILED" | "SKIPPED";

/** پیش‌نویس کمپین — همان چیزی که فرم ادمین می‌فرستد. */
export type CampaignDraft = {
  channel: MarketingChannel;
  audienceType: AudienceType;
  audienceParam: string;
  subject: string;
  body: string;
};

/** یک گیرنده‌ی نهایی (بعد از نرمال‌سازی/حذف تکراری). */
export type AudienceRecipient = {
  userId: string;
  name: string;
  /** موبایل نرمال‌شده (`09…`) یا ایمیل پایین‌آورده‌شده. */
  address: string;
};

export type AudienceSnapshot = {
  recipients: AudienceRecipient[];
  /** چند شماره/ایمیل تکراری حذف شد. */
  duplicates: number;
  /** چند مقدار غیرقابل‌استفاده (شماره‌ی خراب/ایمیل نامعتبر) کنار گذاشته شد. */
  invalid: number;
  /** چند نفر از دریافت پیامک تبلیغاتی انصراف داده‌اند (فقط کانال SMS). */
  optOut: number;
};

export type AudiencePreview = {
  count: number;
  duplicates: number;
  invalid: number;
  optOut: number;
  /** تعداد پیامک لازم با احتساب بخش‌ها (فقط SMS)؛ برای EMAIL صفر. */
  smsParts?: number;
};

/** وضعیت قابل‌نمایش/قابل‌ادامه‌ی یک کمپین. */
export type CampaignProgress = {
  campaignId: string;
  channel: MarketingChannel;
  status: CampaignStatus;
  total: number;
  sent: number;
  failed: number;
  skipped: number;
  processed: number;
  remaining: number;
};

export type CreateCampaignResult =
  | {
      ok: true;
      campaignId: string;
      total: number;
      duplicates: number;
      invalid: number;
      optOut: number;
      smsParts: number;
      providerLabel: string;
    }
  | { ok: false; message: string };

export type BatchSendResult =
  | { ok: true; progress: CampaignProgress; done: boolean }
  | { ok: false; message: string };

export type SimpleResult = { ok: boolean; message: string };
