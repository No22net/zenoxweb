import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import { marketingCampaigns, marketingRecipients, notificationLogs } from "@/db/schema";
import { newId } from "@/lib/auth";
import { htmlTemplate } from "@/lib/email";
import {
  AUDIENCE_LABELS,
  escapeHtml,
  MAX_RECIPIENTS_PER_CAMPAIGN,
  type AudienceType,
} from "@/lib/marketing-shared";
import { describeSmsRouting, getEmailProvider } from "@/lib/notifications/registry";
import { resolveAudience } from "./audience";
import { normalizeIranianMobile } from "./phone";
import { analyzeSmsText, validateSmsText } from "./sms-text";
import type {
  AudiencePreview,
  BatchSendResult,
  CampaignDraft,
  CampaignProgress,
  CampaignStatus,
  CreateCampaignResult,
  MarketingChannel,
  RecipientStatus,
  SimpleResult,
} from "./types";

/**
 * سرویس کمپین — هسته‌ی ماژولار ارسال تبلیغاتی.
 *
 * طراحی در سه جمله:
 *   ۱) «ساخت» از «ارسال» جدا است: ساخت، مخاطب را snapshot و کمپین را READY
 *      ذخیره می‌کند؛ هیچ پیامکی در همان درخواست نمی‌رود.
 *   ۲) «ارسال» دسته‌ای است: هر فراخوانی حداکثر BATCH_SIZE گیرنده را با قفل
 *      FOR UPDATE SKIP LOCKED برمی‌دارد، می‌فرستد و پیشرفت را برمی‌گرداند.
 *      مرورگر تا تمام‌شدن دسته‌ها ادامه می‌دهد؛ بستن مرورگر ارسال را خراب
 *      نمی‌کند، فقط متوقف می‌کند و از پنل «ادامه» می‌شود.
 *   ۳) هر گیرنده وضعیت مستقل دارد؛ «تلاش مجدد فقط ناموفق‌ها» بدون ارسال
 *      دوباره به موفق‌ها انجام می‌شود.
 *
 * این فایل فقط از Server Actionها/Server Componentها ایمپورت شود (به pg وصل
 * است)؛ typeهای مشترک در lib/marketing/types.ts بدون وابستگی‌اند.
 */

const BATCH_SIZE = 20;
const SEND_GAP_MS = 120;
const STALE_CLAIM_MINUTES = 10;

type CampaignRow = typeof marketingCampaigns.$inferSelect;
type RecipientRow = typeof marketingRecipients.$inferSelect;

type Counts = { total: number; sent: number; failed: number; pending: number; skipped: number };

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function isTerminal(status: string): status is CampaignStatus {
  return status === "COMPLETED" || status === "PARTIAL" || status === "FAILED" || status === "CANCELLED";
}

function isChannel(value: unknown): value is MarketingChannel {
  return value === "SMS" || value === "EMAIL";
}

export function isAudienceType(value: unknown): value is AudienceType {
  return typeof value === "string" && value in AUDIENCE_LABELS;
}

async function countsFor(campaignId: string): Promise<Counts> {
  const rows = await db
    .select({
      status: marketingRecipients.status,
      n: sql<number>`count(*)::int`,
    })
    .from(marketingRecipients)
    .where(eq(marketingRecipients.campaignId, campaignId))
    .groupBy(marketingRecipients.status);

  const byStatus = new Map(rows.map((r) => [r.status as RecipientStatus, r.n]));
  const total = rows.reduce((sum, r) => sum + r.n, 0);
  return {
    total,
    sent: byStatus.get("SENT") ?? 0,
    failed: byStatus.get("FAILED") ?? 0,
    pending: (byStatus.get("PENDING") ?? 0) + (byStatus.get("SENDING") ?? 0),
    skipped: byStatus.get("SKIPPED") ?? 0,
  };
}

function progressFrom(campaign: CampaignRow, counts: Counts): CampaignProgress {
  return {
    campaignId: campaign.id,
    channel: campaign.channel as MarketingChannel,
    status: campaign.status as CampaignStatus,
    total: counts.total,
    sent: counts.sent,
    failed: counts.failed,
    skipped: counts.skipped,
    processed: counts.total - counts.pending,
    remaining: counts.pending,
  };
}

async function campaignRow(campaignId: string): Promise<CampaignRow | undefined> {
  const [row] = await db
    .select()
    .from(marketingCampaigns)
    .where(eq(marketingCampaigns.id, campaignId))
    .limit(1);
  return row;
}

export async function getCampaignProgress(campaignId: string): Promise<CampaignProgress | null> {
  const campaign = await campaignRow(campaignId);
  if (!campaign) return null;
  return progressFrom(campaign, await countsFor(campaign.id));
}

/**
 * ساخت کمپین + snapshot مخاطب. هیچ ارسالی انجام نمی‌شود.
 * خطاها به‌صورت پیام فارسی برگردانده می‌شوند تا UI فرم را از دست ندهد.
 */
export async function createCampaign(
  draft: CampaignDraft,
  actor: { id: string; name: string },
): Promise<CreateCampaignResult> {
  if (!isChannel(draft.channel)) {
    return { ok: false, message: "کانال ارسال نامعتبر است." };
  }
  if (!isAudienceType(draft.audienceType)) {
    return { ok: false, message: "دسته‌بندی مخاطب نامعتبر است." };
  }

  const channel = draft.channel;
  const subject = String(draft.subject ?? "").trim();
  let body = "";
  let smsParts = 0;

  if (channel === "SMS") {
    const textError = validateSmsText(String(draft.body ?? ""));
    if (textError) return { ok: false, message: textError };
    const analysis = analyzeSmsText(String(draft.body ?? ""));
    body = analysis.text;
    smsParts = analysis.parts;
  } else {
    body = String(draft.body ?? "").trim();
    if (!body) return { ok: false, message: "متن ایمیل نمی‌تواند خالی باشد." };
    if (!subject) return { ok: false, message: "برای ایمیل، موضوع (Subject) الزامی است." };
  }

  let providerKey = "";
  let providerLabel = "";
  if (channel === "SMS") {
    const routing = await describeSmsRouting("MARKETING");
    if (!routing.provider) return { ok: false, message: routing.reason };
    providerKey = routing.provider.key;
    providerLabel = routing.provider.label;
  } else {
    const emailProvider = await getEmailProvider();
    if (!emailProvider) return { ok: false, message: "هیچ Provider ایمیلی در تنظیمات پیکربندی نشده است." };
    providerKey = emailProvider.key;
    providerLabel = emailProvider.label;
  }

  const audience = await resolveAudience(draft.audienceType, draft.audienceParam, channel);
  if (audience.recipients.length === 0) {
    return {
      ok: false,
      message:
        channel === "SMS"
          ? "با این فیلتر هیچ شماره‌ی معتبری برای ارسال پیدا نشد (شماره خالی، تکراری یا انصراف‌داده حذف شدند)."
          : "با این فیلتر هیچ ایمیل معتبری پیدا نشد.",
    };
  }
  if (audience.recipients.length > MAX_RECIPIENTS_PER_CAMPAIGN) {
    return {
      ok: false,
      message: `تعداد مخاطبان (${audience.recipients.length} نفر) بیش از سقف مجاز هر کمپین (${MAX_RECIPIENTS_PER_CAMPAIGN} نفر) است. فیلتر را محدودتر کنید.`,
    };
  }

  const campaignId = newId();
  await db.insert(marketingCampaigns).values({
    id: campaignId,
    channel,
    audienceType: draft.audienceType,
    audienceParam: draft.audienceParam,
    subject: channel === "EMAIL" ? subject : "",
    body,
    recipientCount: audience.recipients.length,
    sentCount: 0,
    failedCount: 0,
    errorSummary: "",
    status: "READY",
    provider: providerKey,
    processedCount: 0,
    createdBy: actor.id,
  });

  // درج دسته‌ای برای جلوگیری از ساختن یک INSERT غول‌آسا با هزاران پارامتر.
  const CHUNK = 500;
  for (let i = 0; i < audience.recipients.length; i += CHUNK) {
    const chunk = audience.recipients.slice(i, i + CHUNK);
    await db.insert(marketingRecipients).values(
      chunk.map((recipient) => ({
        id: newId(),
        campaignId,
        userId: recipient.userId,
        channel,
        name: recipient.name,
        address: recipient.address,
        status: "PENDING",
        errorMessage: "",
      })),
    );
  }

  return {
    ok: true,
    campaignId,
    total: audience.recipients.length,
    duplicates: audience.duplicates,
    invalid: audience.invalid,
    optOut: audience.optOut,
    smsParts,
    providerLabel,
  };
}

/**
 * گرفتن یک دسته با قفل ردیف. claim قدیمی‌تر از ۱۰ دقیقه آزاد می‌شود تا اگر
 * پروسه/مرورگر وسط ارسال مرده باشد، گیرنده برای همیشه SENDING نماند.
 */
async function claimRecipients(campaignId: string): Promise<RecipientRow[]> {
  return db.transaction(async (tx) => {
    await tx.execute(sql`
      UPDATE "marketing_recipients"
      SET "status" = 'PENDING', "claimed_at" = NULL
      WHERE "campaign_id" = ${campaignId}
        AND "status" = 'SENDING'
        AND "claimed_at" < now() - (${STALE_CLAIM_MINUTES} * interval '1 minute')
    `);

    const rows = await tx
      .select()
      .from(marketingRecipients)
      .where(and(eq(marketingRecipients.campaignId, campaignId), eq(marketingRecipients.status, "PENDING")))
      .orderBy(asc(marketingRecipients.createdAt), asc(marketingRecipients.id))
      .limit(BATCH_SIZE)
      .for("update", { skipLocked: true });

    if (rows.length > 0) {
      await tx
        .update(marketingRecipients)
        .set({ status: "SENDING", claimedAt: new Date() })
        .where(inArray(marketingRecipients.id, rows.map((r) => r.id)));
    }
    return rows;
  });
}

async function releaseClaims(ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  await db
    .update(marketingRecipients)
    .set({ status: "PENDING", claimedAt: null })
    .where(inArray(marketingRecipients.id, ids));
}

/** بازمحاسبه‌ی شمارنده‌ها/وضعیت/خلاصه‌ی خطا از روی جدول گیرندگان. */
async function finalizeCampaign(campaignId: string): Promise<CampaignProgress | null> {
  const campaign = await campaignRow(campaignId);
  if (!campaign) return null;
  const counts = await countsFor(campaignId);

  const errorRows = await db
    .select({
      message: marketingRecipients.errorMessage,
      n: sql<number>`count(*)::int`,
    })
    .from(marketingRecipients)
    .where(and(eq(marketingRecipients.campaignId, campaignId), eq(marketingRecipients.status, "FAILED")))
    .groupBy(marketingRecipients.errorMessage)
    .orderBy(desc(sql`count(*)`))
    .limit(3);

  const errorSummary = errorRows
    .map((row) => row.message.trim())
    .filter(Boolean)
    .join(" | ")
    .slice(0, 900);

  let status: CampaignStatus;
  if (campaign.status === "CANCELLED") {
    // توقف کاربر قطعی است: دسته‌ای که همان لحظه در شبکه بود ممکن است چند
    // گیرنده را SENT کند، ولی وضعیت کمپین نباید دوباره SENDING/COMPLETED شود.
    status = "CANCELLED";
  } else if (counts.pending > 0) {
    status = "SENDING";
  } else if (counts.failed > 0) {
    status = counts.sent > 0 ? "PARTIAL" : "FAILED";
  } else {
    status = "COMPLETED";
  }

  await db
    .update(marketingCampaigns)
    .set({
      sentCount: counts.sent,
      failedCount: counts.failed,
      processedCount: counts.total - counts.pending,
      status,
      errorSummary,
      finishedAt: counts.pending === 0 ? new Date() : null,
      startedAt: campaign.startedAt ?? new Date(),
    })
    .where(eq(marketingCampaigns.id, campaignId));

  const updated = { ...campaign, status } as CampaignRow;
  return progressFrom(updated, counts);
}

type Outcome = { recipient: RecipientRow; success: boolean; error?: string };

async function sendSmsBatch(
  campaign: CampaignRow,
  recipients: RecipientRow[],
): Promise<{ outcomes: Outcome[]; providerKey: string } | { error: string }> {
  const routing = await describeSmsRouting("MARKETING");
  const provider = routing.provider;
  if (!provider) return { error: routing.reason || "Provider پیامک در دسترس نیست." };

  const outcomes: Outcome[] = [];

  if (provider.sendMany) {
    const bulk = await provider.sendMany({ to: recipients.map((r) => r.address), text: campaign.body });
    const byAddress = new Map<string, { success: boolean; error?: string }>();
    for (const result of bulk.results) {
      const key = normalizeIranianMobile(result.to) ?? result.to;
      byAddress.set(key, { success: result.success, error: result.error });
    }
    for (const recipient of recipients) {
      const key = normalizeIranianMobile(recipient.address) ?? recipient.address;
      const result = byAddress.get(key);
      outcomes.push(
        result
          ? { recipient, success: result.success, error: result.error }
          : { recipient, success: false, error: "Provider برای این شماره پاسخی برنگرداند." },
      );
    }
    return { outcomes, providerKey: provider.key };
  }

  for (let i = 0; i < recipients.length; i += 1) {
    const recipient = recipients[i];
    const result = await provider.send({ to: recipient.address, text: campaign.body });
    outcomes.push({ recipient, success: result.success, error: result.error });
    if (i < recipients.length - 1) await sleep(SEND_GAP_MS);
  }
  return { outcomes, providerKey: provider.key };
}

async function sendEmailBatch(
  campaign: CampaignRow,
  recipients: RecipientRow[],
): Promise<{ outcomes: Outcome[]; providerKey: string } | { error: string }> {
  const provider = await getEmailProvider();
  if (!provider) return { error: "Provider ایمیل در دسترس نیست." };

  const html = htmlTemplate(
    `<div class="header"><h1>${escapeHtml(campaign.subject)}</h1></div><div class="content"><p style="white-space:pre-wrap">${escapeHtml(campaign.body)}</p></div>`,
  );

  const outcomes: Outcome[] = [];
  for (let i = 0; i < recipients.length; i += 1) {
    const recipient = recipients[i];
    const result = await provider.send({ to: recipient.address, subject: campaign.subject, html });
    outcomes.push({ recipient, success: result.success, error: result.error });
    if (i < recipients.length - 1) await sleep(SEND_GAP_MS);
  }
  return { outcomes, providerKey: provider.key };
}

/**
 * ارسال یک دسته. ادمین باید قبلاً دسترسی‌اش در Server Action چک شده باشد؛
 * این تابع خودش احراز هویت نمی‌کند تا از Server Actionهای مختلف قابل استفاده
 * باشد.
 */
export async function sendCampaignBatch(campaignId: string): Promise<BatchSendResult> {
  const campaign = await campaignRow(campaignId);
  if (!campaign) return { ok: false, message: "کمپین پیدا نشد." };

  if (isTerminal(campaign.status)) {
    const progress = await getCampaignProgress(campaignId);
    if (!progress) return { ok: false, message: "کمپین پیدا نشد." };
    return { ok: true, progress, done: true };
  }

  if (campaign.status === "READY") {
    await db
      .update(marketingCampaigns)
      .set({ status: "SENDING", startedAt: campaign.startedAt ?? new Date() })
      .where(eq(marketingCampaigns.id, campaignId));
  }

  const recipients = await claimRecipients(campaignId);
  if (recipients.length === 0) {
    const progress = await finalizeCampaign(campaignId);
    if (!progress) return { ok: false, message: "کمپین پیدا نشد." };
    return { ok: true, progress, done: true };
  }

  const result =
    campaign.channel === "SMS"
      ? await sendSmsBatch(campaign, recipients)
      : await sendEmailBatch(campaign, recipients);

  if ("error" in result) {
    // دسته را آزاد می‌کنیم تا با رفع مشکل (مثلاً تنظیم Provider) از همان‌جا
    // ادامه شود؛ هیچ گیرنده‌ای در حالت SENDING گیر نمی‌کند.
    await releaseClaims(recipients.map((r) => r.id));
    return { ok: false, message: result.error };
  }

  const { outcomes, providerKey } = result;

  await db.insert(notificationLogs).values(
    outcomes.map(({ recipient, success, error }) => ({
      id: newId(),
      channel: campaign.channel,
      provider: providerKey,
      event: "MARKETING_BROADCAST",
      recipient: recipient.address,
      subject: campaign.channel === "EMAIL" ? campaign.subject : "",
      body: campaign.body,
      status: success ? "SENT" : "FAILED",
      errorMessage: error,
      attempts: 1,
      sentAt: success ? new Date() : undefined,
    })),
  );

  // update تک‌تک گیرندگان؛ BATCH_SIZE کوچک است و این‌جا تعداد کوئری‌ها مهم نیست،
  // ولی وضعیت دقیق هر نفر برای retry/progress ضروری است.
  for (const { recipient, success, error } of outcomes) {
    await db
      .update(marketingRecipients)
      .set({
        status: success ? "SENT" : "FAILED",
        errorMessage: (error ?? "").slice(0, 500),
        sentAt: success ? new Date() : null,
        claimedAt: null,
      })
      .where(eq(marketingRecipients.id, recipient.id));
  }

  const progress = await finalizeCampaign(campaignId);
  if (!progress) return { ok: false, message: "کمپین پیدا نشد." };
  return { ok: true, progress, done: progress.remaining === 0 };
}

/** توقف کمپین: گیرندگان در انتظار/در حال ارسال SKIPPED می‌شوند. */
export async function cancelCampaign(campaignId: string): Promise<CampaignProgress | null> {
  const campaign = await campaignRow(campaignId);
  if (!campaign) return null;
  if (isTerminal(campaign.status)) return progressFrom(campaign, await countsFor(campaignId));

  await db
    .update(marketingRecipients)
    .set({ status: "SKIPPED", claimedAt: null })
    .where(
      and(
        eq(marketingRecipients.campaignId, campaignId),
        inArray(marketingRecipients.status, ["PENDING", "SENDING"]),
      ),
    );

  const counts = await countsFor(campaignId);
  await db
    .update(marketingCampaigns)
    .set({
      status: "CANCELLED",
      processedCount: counts.total - counts.pending,
      finishedAt: new Date(),
    })
    .where(eq(marketingCampaigns.id, campaignId));

  return progressFrom({ ...campaign, status: "CANCELLED" } as CampaignRow, counts);
}

/** فقط گیرندگان ناموفق را به صف برمی‌گرداند؛ موفق‌ها دوباره پیام نمی‌گیرند. */
export async function retryFailedCampaign(campaignId: string): Promise<CampaignProgress | null> {
  const campaign = await campaignRow(campaignId);
  if (!campaign) return null;

  await db
    .update(marketingRecipients)
    .set({ status: "PENDING", errorMessage: "", claimedAt: null })
    .where(
      and(eq(marketingRecipients.campaignId, campaignId), eq(marketingRecipients.status, "FAILED")),
    );

  const counts = await countsFor(campaignId);
  await db
    .update(marketingCampaigns)
    .set({
      status: "SENDING",
      processedCount: counts.total - counts.pending,
      failedCount: 0,
      errorSummary: "",
      finishedAt: null,
      startedAt: campaign.startedAt ?? new Date(),
    })
    .where(eq(marketingCampaigns.id, campaignId));

  return progressFrom({ ...campaign, status: "SENDING", errorSummary: "" } as CampaignRow, counts);
}

/** پیش‌نمایش سبک برای فرم — فقط شمارش، بدون snapshot. */
export async function previewAudience(
  audienceType: AudienceType,
  audienceParam: string,
  channel: MarketingChannel,
): Promise<AudiencePreview> {
  if (!isChannel(channel) || !isAudienceType(audienceType)) {
    return { count: 0, duplicates: 0, invalid: 0, optOut: 0 };
  }
  const snapshot = await resolveAudience(audienceType, audienceParam, channel);
  return {
    count: snapshot.recipients.length,
    duplicates: snapshot.duplicates,
    invalid: snapshot.invalid,
    optOut: snapshot.optOut,
  };
}

/** ارسال آزمایشی به یک شماره — بدون ساختن کمپین، برای تست متن/خط. */
export async function sendTestSms(toRaw: string, text: string): Promise<SimpleResult> {
  const to = normalizeIranianMobile(toRaw);
  if (!to) return { ok: false, message: "شماره موبایل معتبر نیست (مثال: 09121234567)." };

  const textError = validateSmsText(text);
  if (textError) return { ok: false, message: textError };

  const routing = await describeSmsRouting("MARKETING");
  if (!routing.provider) return { ok: false, message: routing.reason };

  const analysis = analyzeSmsText(text);
  const result = await routing.provider.send({ to, text: analysis.text });

  await db.insert(notificationLogs).values({
    id: newId(),
    channel: "SMS",
    provider: routing.provider.key,
    event: "MARKETING_TEST",
    recipient: to,
    subject: "",
    body: analysis.text,
    status: result.success ? "SENT" : "FAILED",
    errorMessage: result.error,
    attempts: 1,
    sentAt: result.success ? new Date() : undefined,
  });

  return result.success
    ? { ok: true, message: `پیامک آزمایشی به ${to} ارسال شد (${analysis.parts} بخش).` }
    : { ok: false, message: result.error ?? "ارسال آزمایشی ناموفق بود." };
}

export { BATCH_SIZE };
