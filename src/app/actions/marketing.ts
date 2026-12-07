"use server";

import { revalidatePath } from "next/cache";
import { auditLog } from "@/lib/audit";
import { requirePermission } from "@/lib/auth";
import type { AudienceType } from "@/lib/marketing-shared";
import { cancelCampaign, createCampaign, previewAudience, retryFailedCampaign, sendCampaignBatch, sendTestSms } from "@/lib/marketing/service";
import type {
  AudiencePreview,
  BatchSendResult,
  CampaignProgress,
  CreateCampaignResult,
  MarketingChannel,
  SimpleResult,
} from "@/lib/marketing/types";

/**
 * Server Actionهای بازاریابی — فقط «گارد دسترسی + بازفرستادن به سرویس».
 *
 * منطق واقعی در `lib/marketing/service.ts` است تا:
 *  • برای تست/استفاده‌ی آینده (CLI، کرون، API) بدون UI قابل فراخوانی باشد،
 *  • قاعده‌ی «use server فقط تابع async export می‌کند» با منطق طولانی قاطی نشود،
 *  • هر اکشن مستقل permission چک کند (UI تنها مرز امنیتی نیست).
 */

type ProgressResult = { ok: true; progress: CampaignProgress } | { ok: false; message: string };

export async function previewAudienceCountAction(
  audienceType: AudienceType,
  audienceParam: string,
  channel: MarketingChannel,
): Promise<AudiencePreview> {
  await requirePermission("marketing");
  return previewAudience(audienceType, audienceParam, channel);
}

/** ساخت کمپین و snapshot مخاطب — ارسال در این مرحله انجام نمی‌شود. */
export async function createMarketingCampaignAction(formData: FormData): Promise<CreateCampaignResult> {
  const admin = await requirePermission("marketing");

  const channel = String(formData.get("channel") ?? "SMS");
  const result = await createCampaign(
    {
      channel: channel === "EMAIL" ? "EMAIL" : "SMS",
      audienceType: String(formData.get("audienceType") ?? "ALL") as AudienceType,
      audienceParam: String(formData.get("audienceParam") ?? "").trim(),
      subject: String(formData.get("subject") ?? ""),
      body: String(formData.get("body") ?? ""),
    },
    { id: admin.id, name: admin.name },
  );

  if (result.ok) {
    await auditLog({
      actorId: admin.id,
      actorName: admin.name,
      action: "MARKETING_CAMPAIGN_CREATED",
      entityType: "marketing_campaign",
      entityId: result.campaignId,
      details: {
        channel,
        audienceType: String(formData.get("audienceType") ?? "ALL"),
        recipients: result.total,
      },
    });
    revalidatePath("/admin/marketing");
  }

  return result;
}

/**
 * ارسال یک دسته (حداکثر ۲۰ گیرنده). کلاینت این اکشن را تا `done` تکرار
 * می‌کند؛ هر بار قفل ردیف تضمین می‌کند دو تب هم‌زمان یک شماره را دوبار نگیرند.
 */
export async function sendCampaignBatchAction(campaignId: string): Promise<BatchSendResult> {
  await requirePermission("marketing");
  if (typeof campaignId !== "string" || !campaignId.trim()) {
    return { ok: false, message: "شناسه کمپین نامعتبر است." };
  }

  const result = await sendCampaignBatch(campaignId);
  if (result.ok && result.done) revalidatePath("/admin/marketing");
  return result;
}export async function cancelCampaignAction(campaignId: string): Promise<ProgressResult> {
  const admin = await requirePermission("marketing");
  const progress = await cancelCampaign(campaignId);
  if (!progress) return { ok: false, message: "کمپین پیدا نشد." };

  await auditLog({
    actorId: admin.id,
    actorName: admin.name,
    action: "MARKETING_CAMPAIGN_CANCELLED",
    entityType: "marketing_campaign",
    entityId: campaignId,
    details: { processed: progress.processed, remaining: progress.remaining },
  });
  revalidatePath("/admin/marketing");
  return { ok: true, progress };
}

/** فقط ناموفق‌ها را به صف برمی‌گرداند؛ به موفق‌ها دوباره پیام نمی‌رود. */
export async function retryCampaignAction(campaignId: string): Promise<ProgressResult> {
  const admin = await requirePermission("marketing");
  const progress = await retryFailedCampaign(campaignId);
  if (!progress) return { ok: false, message: "کمپین پیدا نشد." };

  await auditLog({
    actorId: admin.id,
    actorName: admin.name,
    action: "MARKETING_CAMPAIGN_RETRIED",
    entityType: "marketing_campaign",
    entityId: campaignId,
    details: { failed: progress.failed },
  });
  revalidatePath("/admin/marketing");
  return { ok: true, progress };
}

/** ارسال آزمایشی متن به یک شماره — برای تست خط/قالب قبل از کمپین واقعی. */
export async function sendTestSmsAction(formData: FormData): Promise<SimpleResult> {
  await requirePermission("marketing");
  return sendTestSms(String(formData.get("phone") ?? ""), String(formData.get("body") ?? ""));
}
