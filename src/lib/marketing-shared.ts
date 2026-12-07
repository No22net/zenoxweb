/**
 * فقط type/const/توابع خالص و بدون هیچ وابستگی به دیتابیس یا Node API — این
 * فایل هم از کامپوننت‌های سرور و هم از کامپوننت‌های کلاینت (مثل
 * src/app/admin/marketing/MarketingForm.tsx که "use client" است) ایمپورت
 * می‌شود. اگر resolveAudience (که به pg/دیتابیس وصل است) اینجا می‌بود،
 * باندلر Next.js کل درایور pg را هم داخل باندل مرورگر می‌کشید — چون هر دو در
 * یک فایل بودند و MarketingForm این فایل را ایمپورت می‌کند. برای منطق واقعی
 * دیتابیس‌محور به src/lib/marketing/audience.ts و service.ts نگاه کنید.
 */

export type AudienceType = "ALL" | "ROLE" | "PRODUCT_BUYERS" | "ORDER_STATUS" | "VERIFIED_ONLY";

export const AUDIENCE_LABELS: Record<AudienceType, string> = {
  ALL: "همه‌ی اعضا",
  ROLE: "بر اساس نقش (مشتری/ادمین)",
  PRODUCT_BUYERS: "خریداران یک نوع محصول خاص",
  ORDER_STATUS: "کاربرانی با سفارش در وضعیت خاص",
  VERIFIED_ONLY: "فقط اعضای تایید‌شده (موبایل یا ایمیل)",
};

export const MAX_RECIPIENTS_PER_CAMPAIGN = 5000;

export function escapeHtml(input: string): string {
  return input
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}
