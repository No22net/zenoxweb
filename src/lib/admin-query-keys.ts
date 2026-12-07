/**
 * کلیدهای متمرکز React Query پنل ادمین.
 * همه‌ی فازهای بعدی (CRM، تسک‌ها، آنالیتیکس) از همین کلیدها استفاده می‌کنند تا
 * invalidation خودکار مبتنی بر رویداد SSE (admin-events.ts) یکدست بماند.
 */
export const adminQueryKeys = {
  notifications: (page = 1) => ["admin-notifications", page] as const,
  /**
   * ریشه‌ی کلید اعلان‌ها — نسخه ۳.۱.
   *
   * قبلاً یک query جداگانه («admin-notifications-unread») برای شمارِ
   * خوانده‌نشده وجود داشت؛ یعنی هر بار باز شدن پنل دو درخواست می‌رفت (لیست +
   * شمارش) در حالی که پاسخ لیست خودش `unread` را برمی‌گرداند. آن کلید حذف شد
   * و برای invalidation از همین ریشه‌ی prefix استفاده می‌شود (همه‌ی صفحه‌های
   * لیست را یک‌جا باطل می‌کند).
   */
  notificationsRoot: ["admin-notifications"] as const,
  prefs: ["admin-prefs"] as const,

  // فازهای بعدی — از الان تعریف می‌شوند تا نقشه‌ی invalidation کامل باشد:
  dashboard: (range = "30d") => ["admin-dashboard", range] as const,
  orders: (page = 1) => ["admin-orders", page] as const,
  order: (id: string) => ["admin-order", id] as const,
  tickets: (page = 1) => ["admin-tickets", page] as const,
  ticket: (id: string) => ["admin-ticket", id] as const,
  tasks: ["admin-tasks"] as const,
  task: (id: string) => ["admin-task", id] as const,
  crmDashboard: ["crm-dashboard"] as const,
  crmLeads: (page = 1) => ["crm-leads", page] as const,
  crmPipeline: ["crm-pipeline"] as const,
  crmCustomers: (page = 1) => ["crm-customers", page] as const,
  crmCustomer: (id: string) => ["crm-customer", id] as const,
  contactMessages: (page = 1) => ["admin-contact-messages", page] as const,
  payments: (page = 1) => ["admin-payments", page] as const,
  users: (page = 1) => ["admin-users", page] as const,
  analytics: (tab: string, range: string) => ["admin-analytics", tab, range] as const,
};
