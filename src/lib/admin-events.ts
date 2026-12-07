import { adminQueryKeys } from "@/lib/admin-query-keys";

// نسخه ۳.۱ — کلید مجزای «تعداد خوانده‌نشده» حذف شد: شمارِ badge از همان پاسخ
// لیست اعلان‌ها می‌آید (queryKey ریشه‌ی "admin-notifications").

/**
 * نقشه‌ی «رویداد SSE → کلیدهای query که باید invalidate شوند».
 * این تنها جای مرکزی است که روابط بین رویدادها و داده‌های UI را نگه می‌دارد؛
 * افزودن صفحه/لیست جدید در فازهای بعدی فقط یعنی افزودن کلید به همین نقشه.
 */
export const EVENT_QUERY_MAP: Record<string, readonly (readonly unknown[])[]> = {
  new_order: [
    adminQueryKeys.orders(),
    adminQueryKeys.dashboard(),
    adminQueryKeys.payments(),
    adminQueryKeys.tasks,
    adminQueryKeys.analytics("overview", "current"),
  ],
  order_status_changed: [
    adminQueryKeys.orders(),
    adminQueryKeys.order("*"), // wildcard: invalidate با prefix در helper زیر
    adminQueryKeys.dashboard(),
    adminQueryKeys.analytics("overview", "current"),
  ],
  new_payment: [
    adminQueryKeys.payments(),
    adminQueryKeys.orders(),
    adminQueryKeys.dashboard(),
    adminQueryKeys.analytics("overview", "current"),
  ],
  new_ticket: [adminQueryKeys.tickets(), adminQueryKeys.dashboard()],
  new_ticket_message: [adminQueryKeys.tickets(), adminQueryKeys.ticket("*")],
  new_user: [adminQueryKeys.users(), adminQueryKeys.dashboard()],
  new_contact_message: [adminQueryKeys.contactMessages(), adminQueryKeys.dashboard()],
  task_updated: [adminQueryKeys.tasks, adminQueryKeys.task("*"), adminQueryKeys.dashboard()],
  reminder_due: [adminQueryKeys.notificationsRoot],
  lead_stage_changed: [adminQueryKeys.crmPipeline, adminQueryKeys.crmDashboard],
  new_lead: [adminQueryKeys.crmLeads(), adminQueryKeys.crmDashboard],
  // نسخه ۲.۰.۳ — رویدادهای پشتیبانی: پنل پشتیبانی هم realtime دارد
  consultation_new: [adminQueryKeys.dashboard()],
  chat_new: [adminQueryKeys.dashboard()],
  invoice_paid: [adminQueryKeys.payments(), adminQueryKeys.orders(), adminQueryKeys.dashboard()],
  contract_approved: [adminQueryKeys.dashboard()],
};

/**
 * wildcard (*): کلیدهای حاوی "*" به‌صورت prefix invalidate می‌شوند
 * (مثلا order: "*" یعنی همه‌ی جزئیات سفارش‌ها).
 */
export function computeInvalidationKeys(eventType: string): readonly (readonly unknown[])[] {
  const keys = EVENT_QUERY_MAP[eventType] ?? [];
  return keys.map((key) => {
    const hasWildcard = key.includes("*");
    if (!hasWildcard) return key;
    const idx = key.indexOf("*");
    return key.slice(0, idx);
  });
}
