/**
 * انواع، ثابت‌ها و توابع خالص ماژول CRM — بدون هیچ وابستگی به دیتابیس یا
 * next/headers. این فایل هم در Server Component/Server Action و هم در
 * Client Component ("use client") قابل import است.
 *
 * منطق دیتابیسی (query ها، create/convert/moveStage و ...) در lib/crm.ts
 * باقی می‌ماند — هم‌الگو با جدایی tasks.ts / tasks-shared.ts در همین پروژه.
 */

export type LeadSource = "SITE_FORM" | "TELEGRAM" | "WHATSAPP" | "PHONE_CALL" | "AD" | "REFERRAL" | "MANUAL";
export type LeadTemperature = "HOT" | "WARM" | "COLD";
export type InteractionType = "CALL" | "CHAT" | "MEETING" | "OTHER";
export type CrmDealProductType = "TEMPLATE" | "TELEGRAM_BOT";

export const LEAD_SOURCE_LABELS: Record<LeadSource, string> = {
  SITE_FORM: "فرم سایت",
  TELEGRAM: "تلگرام",
  WHATSAPP: "واتساپ",
  PHONE_CALL: "تماس تلفنی",
  AD: "تبلیغات",
  REFERRAL: "معرفی",
  MANUAL: "ثبت دستی",
};

export const LEAD_TEMPERATURE_LABELS: Record<LeadTemperature, string> = {
  HOT: "داغ",
  WARM: "ولرم",
  COLD: "سرد",
};

export function leadTemperatureColor(temp: string): string {
  switch (temp) {
    case "HOT":
      return "bg-rose-100 text-rose-800 border-rose-200";
    case "WARM":
      return "bg-amber-100 text-amber-800 border-amber-200";
    case "COLD":
      return "bg-sky-100 text-sky-800 border-sky-200";
    default:
      return "bg-slate-100 text-slate-700 border-slate-200";
  }
}

export const INTERACTION_TYPE_LABELS: Record<InteractionType, string> = {
  CALL: "تماس تلفنی",
  CHAT: "چت",
  MEETING: "جلسه",
  OTHER: "سایر",
};

export const CRM_DEAL_PRODUCT_TYPE_LABELS: Record<CrmDealProductType, string> = {
  TEMPLATE: "قالب سایت",
  TELEGRAM_BOT: "ربات تلگرامی",
};

/** پیش‌فرض روزهای یادآوری تمدید هاستینگ/دامنه قبل از تاریخ انقضا. */
export const RENEWAL_REMINDER_DAYS = [14, 3] as const;

export class CrmError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CrmError";
  }
}

export const ERR_CRM_NOT_FOUND = "مورد درخواستی پیدا نشد.";
export const ERR_DEAL_ALREADY_CONVERTED = "این معامله قبلاً به سفارش تبدیل شده است.";
export const ERR_DEAL_NO_LINKED_USER =
  "برای تبدیل این معامله به سفارش، ابتدا باید مشتری را به یک حساب کاربری ثبت‌نام‌شده در سایت متصل کنید (از پروفایل مشتری).";
export const ERR_DEAL_NO_PRODUCT = "برای تبدیل به سفارش، ابتدا باید یک قالب یا ربات تلگرامی برای این معامله انتخاب شود.";
export const ERR_STAGE_IN_USE = "این مرحله حداقل یک معامله‌ی فعال دارد و قابل حذف نیست؛ می‌توانید غیرفعالش کنید.";
