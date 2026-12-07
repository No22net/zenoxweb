/**
 * دسترسی‌های سطحی قابل‌واگذاری به ادمین‌ها (نقش ADMIN).
 *
 * مهم: سه بخش حساس‌تر پنل — کاربران/ادمین‌ها، مالی و درگاه پرداخت،
 * اطلاع‌رسانی — عمداً در این لیست نیستند و همیشه فقط OWNER به آن‌ها دسترسی دارد؛
 * نه در پنل قابل‌فعال‌کردن‌اند و نه در سطح سرور. دلیل: اگر واگذاری این‌ها
 * ممکن بود، یک ADMIN می‌توانست از طریق بخش کاربران به خودش نقش OWNER بدهد
 * (privilege escalation) یا از طریق بخش مالی به پول واقعی دسترسی پیدا کند —
 * یعنی «دسترسی محدود» عملاً بی‌معنا می‌شد.
 *
 * نسخه ۲.۲.۰ — دسترسی‌های "plans" و "categories" حذف شدند (بخش‌های مرتبط
 * از پنل برداشته شدند). اگر رکورد permissions ادمینی قدیمی این کلیدها را
 * داشته باشد، sanitizePermissions خودکارشان را فیلتر می‌کند.
 */
export const ADMIN_PERMISSIONS = [
  "orders",
  "support",
  "contact_messages",
  "templates",
  "telegram_bots",
  "addon_services",
  "blog",
  "homepage",
  "settings",
  "marketing",
  "tasks",
  "loyalty",
  "crm",
  "analytics",
  // نسخه ۳.۳.۱ — دسترسی مستقل به پنل سئو (بدون دادن کل «تنظیمات سایت»)
  "seo",
  // نسخه ۳.۳.۱ — مشاهده‌ی لاگ حسابرسی (فقط خواندن؛ تغییر چیزی ممکن نیست)
  "audit",
] as const;

export type AdminPermission = (typeof ADMIN_PERMISSIONS)[number];

export const ADMIN_PERMISSION_LABELS: Record<AdminPermission, string> = {
  orders: "سفارش‌ها",
  support: "پشتیبانی",
  contact_messages: "پیام‌های تماس",
  templates: "نمونه‌کارها",
  telegram_bots: "ربات‌های تلگرامی",
  addon_services: "خدمات اضافه",
  blog: "وبلاگ",
  homepage: "صفحه اصلی",
  settings: "تنظیمات سایت",
  marketing: "پیام تبلیغاتی",
  tasks: "تسک‌ها و فعالیت‌ها",
  loyalty: "امتیاز و باشگاه مشتریان",
  crm: "مدیریت مشتریان (CRM)",
  analytics: "مرکز آنالیتیکس (آمار و نمودارها)",
  seo: "سئو و ایندکس",
  audit: "مشاهده‌ی لاگ حسابرسی",
};

/** ورودی کاربر (از فرم یا دیتابیس) را به آرایه‌ای امن از دسترسی‌های معتبر تبدیل می‌کند. */
export function sanitizePermissions(input: unknown): AdminPermission[] {
  if (!Array.isArray(input)) return [];
  const set = new Set(ADMIN_PERMISSIONS as readonly string[]);
  return input.filter((v): v is AdminPermission => typeof v === "string" && set.has(v));
}

/**
 * آیا کاربر جاری به بخش مشخص‌شده دسترسی دارد؟ OWNER همیشه true است.
 * برای ADMIN، فقط اگر permission در لیست permissions ذخیره‌شده‌ی او باشد.
 * CUSTOMER همیشه false (این تابع فقط برای بخش‌های پنل ادمین استفاده می‌شود).
 */
export function hasAdminPermission(
  user: { role: string; permissions?: unknown } | null | undefined,
  permission: AdminPermission,
): boolean {
  if (!user) return false;
  if (user.role === "OWNER") return true;
  if (user.role !== "ADMIN") return false;
  return sanitizePermissions(user.permissions).includes(permission);
}
