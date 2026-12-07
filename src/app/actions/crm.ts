"use server";

import { revalidatePath } from "next/cache";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { crmPipelineStages, siteSettings } from "@/db/schema";
import { requireCrmWorkspace, requireOwner } from "@/lib/auth";
import { SETTINGS_ID, invalidateSettingsCache } from "@/lib/settings";
import {
  CrmError,
  addInteraction,
  archiveLead,
  convertDealToOrder,
  convertLeadToCustomer,
  createCustomer,
  createDeal,
  createLead,
  createPipelineStage,
  activatePipelineStage,
  deactivatePipelineStage,
  findUserByExactPhoneOrEmail,
  linkCustomerToUser,
  moveDealStage,
  saveSegment,
  setDealLostReason,
  touchLead,
  updateLeadFollowUp,
  updateLeadTemperature,
  type CrmCustomer,
  type CrmDeal,
  type CrmLead,
  type CrmSavedSegment,
} from "@/lib/crm";
import { createManualTask, type Task } from "@/lib/tasks";
import { auditLogInBackground } from "@/lib/audit";
import type { CrmDealProductType, InteractionType, LeadSource, LeadTemperature } from "@/lib/crm-shared";

const str = (fd: FormData, key: string) => String(fd.get(key) ?? "").trim();
const int = (fd: FormData, key: string, fallback = 0) => {
  const raw = String(fd.get(key) ?? "").replace(/[^\d-]/g, "");
  const n = Number(raw);
  return Number.isFinite(n) ? n : fallback;
};

export type CrmActionResult<T = undefined> = { ok: true; data?: T } | { ok: false; error: string };

function revalidateCrmViews(extra?: string) {
  revalidatePath("/admin/crm");
  revalidatePath("/admin/crm/leads");
  revalidatePath("/admin/crm/pipeline");
  revalidatePath("/admin/crm/customers");
  if (extra) revalidatePath(extra);
}

async function runCrmAction<T>(
  fn: () => Promise<T>,
  revalidateExtra?: string,
  audit?: { actorId: string; actorName: string; action: string; entityType: string; entityId?: string; label: string },
): Promise<CrmActionResult<T extends void ? undefined : T>> {
  try {
    const data = await fn();
    revalidateCrmViews(revalidateExtra);
    if (audit) {
      auditLogInBackground({
        actorId: audit.actorId,
        actorName: audit.actorName,
        action: audit.action,
        entityType: audit.entityType,
        entityId: audit.entityId ?? null,
        details: { label: audit.label },
      });
    }
    return { ok: true, data: data as T extends void ? undefined : T };
  } catch (error) {
    if (error instanceof CrmError) return { ok: false, error: error.message };
    console.error("crm action failed", error);
    return { ok: false, error: "خطای غیرمنتظره رخ داد. دوباره تلاش کنید." };
  }
}

/* ================================ سرنخ‌ها ================================ */

export async function createLeadAction(formData: FormData): Promise<CrmActionResult<CrmLead>> {
  const actor = await requireCrmWorkspace();
  return runCrmAction(
    () =>
      createLead(actor, {
        name: str(formData, "name"),
        phone: str(formData, "phone"),
        email: str(formData, "email"),
        source: (str(formData, "source") || "MANUAL") as LeadSource,
        temperature: (str(formData, "temperature") || "WARM") as LeadTemperature,
        notes: str(formData, "notes"),
      }),
    undefined,
    { actorId: actor.id, actorName: actor.name, action: "CRM_LEAD_CREATED", entityType: "crm_lead", label: "ساخت سرنخ" },
  );
}

export async function updateLeadTemperatureAction(leadId: string, temperature: LeadTemperature): Promise<CrmActionResult<CrmLead>> {
  const actor = await requireCrmWorkspace();
  return runCrmAction(() => updateLeadTemperature(actor, leadId, temperature));
}

export async function touchLeadAction(leadId: string, note?: string): Promise<CrmActionResult<CrmLead>> {
  const actor = await requireCrmWorkspace();
  return runCrmAction(() => touchLead(actor, leadId, note));
}

export async function archiveLeadAction(leadId: string): Promise<CrmActionResult> {
  const actor = await requireCrmWorkspace();
  return runCrmAction(() => archiveLead(actor, leadId));
}

export async function convertLeadToCustomerAction(leadId: string, linkedUserId?: string): Promise<CrmActionResult<CrmCustomer>> {
  const actor = await requireCrmWorkspace();
  return runCrmAction(
    () => convertLeadToCustomer(actor, leadId, linkedUserId),
    "/admin/crm/customers",
    { actorId: actor.id, actorName: actor.name, action: "CRM_LEAD_CONVERTED", entityType: "crm_lead", entityId: leadId, label: "تبدیل سرنخ به مشتری" },
  );
}

/* ================================ مشتریان ================================ */

export async function createCustomerAction(formData: FormData): Promise<CrmActionResult<CrmCustomer>> {
  const actor = await requireCrmWorkspace();
  return runCrmAction(() =>
    createCustomer(actor, {
      name: str(formData, "name"),
      phone: str(formData, "phone"),
      email: str(formData, "email"),
      notes: str(formData, "notes"),
      linkedUserId: str(formData, "linkedUserId") || undefined,
    }),
  );
}

export async function linkCustomerToUserAction(customerId: string, userId: string): Promise<CrmActionResult<CrmCustomer>> {
  const actor = await requireCrmWorkspace();
  return runCrmAction(() => linkCustomerToUser(actor, customerId, userId), `/admin/crm/customers/${customerId}`);
}

export async function findUserByExactPhoneOrEmailAction(query: string): Promise<CrmActionResult<{ id: string; name: string; phone: string; email: string } | null>> {
  await requireCrmWorkspace();
  return runCrmAction(() => findUserByExactPhoneOrEmail(query));
}

/* ================================ تعاملات ================================ */

export async function addInteractionAction(
  formData: FormData,
): Promise<CrmActionResult<Awaited<ReturnType<typeof addInteraction>>>> {
  const actor = await requireCrmWorkspace();
  const customerId = str(formData, "customerId");
  return runCrmAction(
    () =>
      addInteraction(actor, {
        customerId,
        dealId: str(formData, "dealId") || undefined,
        type: (str(formData, "type") || "OTHER") as InteractionType,
        summary: str(formData, "summary"),
      }),
    `/admin/crm/customers/${customerId}`,
  );
}

/* ================================ معامله‌ها (Deals) ================================ */

export async function createDealAction(formData: FormData): Promise<CrmActionResult<CrmDeal>> {
  const actor = await requireCrmWorkspace();
  const addonServiceIds = formData.getAll("addonServiceIds").map(String).filter(Boolean);
  return runCrmAction(() =>
    createDeal(actor, {
      customerId: str(formData, "customerId"),
      leadId: str(formData, "leadId") || undefined,
      title: str(formData, "title"),
      stageId: str(formData, "stageId") || undefined,
      productType: (str(formData, "productType") || "TEMPLATE") as CrmDealProductType,
      templateId: str(formData, "templateId") || undefined,
      telegramBotId: str(formData, "telegramBotId") || undefined,
      hostingPrice: int(formData, "hostingPrice"),
      quotedDesignPrice: int(formData, "quotedDesignPrice"),
      addonServiceIds,
    }),
  );
}

/** برای drag & drop — فراخوانی مستقیم با شناسه‌ها، نه FormData (از onDrop کلاینت). */
export async function moveDealStageAction(
  dealId: string,
  toStageId: string,
  lostReason?: string,
): Promise<CrmActionResult<CrmDeal>> {
  const actor = await requireCrmWorkspace();
  return runCrmAction(
    async () => {
    const stageRows = await db
      .select({ title: crmPipelineStages.title })
      .from(crmPipelineStages)
      .where(eq(crmPipelineStages.id, toStageId))
      .limit(1);
    const isLostStage = (stageRows[0]?.title ?? "") === "بازنده";
    // دلیل از دست رفت روی مرحله‌ی «بازنده» اجباری است — به‌صورت اتمیک همراه
    // خود جابه‌جایی ثبت می‌شود تا هیچ Deal بازنده‌ای بدون دلیل نماند.
    if (isLostStage) {
      if (!lostReason || !lostReason.trim()) {
        throw new CrmError("برای ثبت در «بازنده»، نوشتن دلیل از دست رفت اجباری است.");
      }
      const deal = await moveDealStage(actor, dealId, toStageId);
      await setDealLostReason(actor, dealId, lostReason);
      return deal;
    }
    return moveDealStage(actor, dealId, toStageId);
  },
    "/admin/crm/pipeline",
    { actorId: actor.id, actorName: actor.name, action: "CRM_DEAL_MOVED", entityType: "crm_deal", entityId: dealId, label: "جابه‌جایی معامله در پایپ‌لاین" },
  );
}

/* ==================== فاز ۲: فیلدهای پیگیری/تگ/ارزش و سگمنت‌ها ==================== */

export async function updateLeadFollowUpAction(
  leadId: string,
  input: { followUpAt?: string | null; tags?: string[]; telegramId?: string; valueEstimate?: number },
): Promise<CrmActionResult<CrmLead>> {
  const actor = await requireCrmWorkspace();
  return runCrmAction(() =>
    updateLeadFollowUp(actor, leadId, {
      followUpAt: input.followUpAt === undefined ? undefined : input.followUpAt === null ? null : new Date(input.followUpAt),
      tags: input.tags,
      telegramId: input.telegramId,
      valueEstimate: input.valueEstimate,
    }),
  );
}

export async function saveSegmentAction(
  formData: FormData,
): Promise<CrmActionResult<CrmSavedSegment>> {
  const actor = await requireCrmWorkspace();
  let filters: Record<string, string> = {};
  try {
    filters = JSON.parse(String(formData.get("filters") ?? "{}")) as Record<string, string>;
  } catch {
    filters = {};
  }
  return runCrmAction(() =>
    saveSegment(actor, {
      name: String(formData.get("name") ?? "").trim(),
      entity: (String(formData.get("entity") ?? "LEAD") as "LEAD" | "CUSTOMER"),
      filters,
    }),
  );
}

export async function convertDealToOrderAction(dealId: string): Promise<CrmActionResult<{ orderId: string }>> {
  const actor = await requireCrmWorkspace();
  return runCrmAction(
    () => convertDealToOrder(actor, dealId),
    "/admin/orders",
    { actorId: actor.id, actorName: actor.name, action: "CRM_DEAL_CONVERTED", entityType: "crm_deal", entityId: dealId, label: "تبدیل معامله به سفارش" },
  );
}

/* -------------------- تسک متصل به Deal/مشتری (بازاستفاده از ماژول تسک‌ها) -------------------- */

export async function createCrmTaskAction(formData: FormData): Promise<CrmActionResult<Task>> {
  const actor = await requireCrmWorkspace();
  const dueAtRaw = str(formData, "dueAt");
  try {
    const task = await createManualTask(actor, {
      title: str(formData, "title"),
      description: str(formData, "description"),
      type: "CRM",
      priority: int(formData, "priority", 0),
      dueAt: dueAtRaw ? new Date(dueAtRaw) : null,
      dealRef: str(formData, "dealRef") || undefined,
      customerRef: str(formData, "customerRef") || undefined,
    });
    revalidateCrmViews();
    revalidatePath("/admin/tasks");
    return { ok: true, data: task };
  } catch (error) {
    console.error("createCrmTaskAction failed", error);
    return { ok: false, error: "ساخت تسک ناموفق بود." };
  }
}

/* ------------------------- مراحل پایپ‌لاین (فقط OWNER) ------------------------- */

export async function createPipelineStageAction(
  formData: FormData,
): Promise<CrmActionResult<Awaited<ReturnType<typeof createPipelineStage>>>> {
  await requireOwner();
  return runCrmAction(() =>
    createPipelineStage({
      title: str(formData, "title"),
      sortOrder: int(formData, "sortOrder", 0),
      isTerminal: formData.get("isTerminal") === "on",
    }),
  );
}

export async function deactivatePipelineStageAction(stageId: string): Promise<CrmActionResult> {
  await requireOwner();
  return runCrmAction(() => deactivatePipelineStage(stageId));
}

/** فعال‌سازی مجدد مرحله‌ی غیرفعال پایپ‌لاین — فقط OWNER (رفع باگ ۱.۳.۳). */
export async function activatePipelineStageAction(stageId: string): Promise<CrmActionResult> {
  await requireOwner();
  return runCrmAction(() => activatePipelineStage(stageId));
}

/** ذخیره‌ی تنظیمات CRM (تعداد روز صف بی‌پاسخ) — فقط OWNER، هم‌الگو با saveLoyaltySettingsAction. */
export async function saveCrmSettingsAction(formData: FormData): Promise<CrmActionResult> {
  await requireOwner();
  try {
    await db
      .update(siteSettings)
      .set({ crmUnresponsiveLeadDays: Math.max(1, int(formData, "crmUnresponsiveLeadDays", 3)), updatedAt: new Date() })
      .where(eq(siteSettings.id, SETTINGS_ID));
    invalidateSettingsCache();
    revalidatePath("/admin/crm/settings");
    return { ok: true };
  } catch (error) {
    console.error("saveCrmSettingsAction failed", error);
    return { ok: false, error: "ذخیره‌ی تنظیمات ناموفق بود." };
  }
}
