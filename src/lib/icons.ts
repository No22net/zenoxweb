/**
 * مسیر تمام آیکون‌های ثابت سایت (غیر از آیکون‌های بلوک‌های صفحه اصلی که در
 * دیتابیس/پنل ادمین ذخیره می‌شوند). فایل‌های واقعی SVG یا PNG را با همین نام
 * دقیق در پوشه‌ی public/icons/ قرار دهید. راهنمای کامل: public/icons/README.md
 */
/**
 * نام آیکون‌های پیش‌فرض Material Symbols (فونت آیکون گوگل) برای تمام
 * آیکون‌های ثابت سایت. این‌ها فقط «پیش‌فرض» هستند — مالک سایت می‌تواند هرکدام
 * را از تنظیمات (/admin/settings → بخش آیکون‌ها) با نام آیکون دیگری از
 * fonts.google.com/icons بازتعریف کند؛ نام واقعی که رندر می‌شود از
 * resolveIcon() در src/lib/settings.ts می‌آید که ابتدا override ذخیره‌شده و
 * در نبود آن همین پیش‌فرض را برمی‌گرداند.
 */
/** الگوی نام معتبر Material Symbols (snake_case انگلیسی). */
export const ICON_NAME_RE = /^[a-z][a-z0-9_]*$/;

/** آیا مقدار، یک «نام آیکون» معتبر است (نه URL یا متن آزاد)؟ */
export function isIconName(value: unknown): value is string {
  return typeof value === "string" && ICON_NAME_RE.test(value.trim());
}

export const ADMIN_NAV_ICONS = {
  dashboard: "dashboard",
  orders: "receipt_long",
  support: "support_agent",
  templates: "palette",
  addonServices: "add_task",
  blog: "edit_note",
  homepage: "home",
  settings: "settings",
  users: "group",
  payments: "credit_card",
  notifications: "notifications",
  connections: "cable",
  telegramBots: "smart_toy",
  security: "shield_person",
  marketing: "campaign",
  tasks: "checklist",
  loyalty: "redeem",
  crm: "contact_page",
  analytics: "monitoring",
  audit: "history",
  // نسخه ۳.۳ — بخش مستقل سئو
  seo: "search",
} as const;

export const UI_ICONS = {
  // این دو را می‌توانید در تنظیمات سایت (/admin/settings) هم بازتعریف کنید؛
  // این مقدار فقط زمانی استفاده می‌شود که در تنظیمات چیزی ثبت نشده باشد.
  checkDefault: "check_circle",
  crossDefault: "cancel",
  support: "support_agent",
  cart: "shopping_cart",
  lightning: "bolt",
  menu: "menu",
  telegram: "send",
  whatsapp: "chat",
  // آیکون‌های نوار پایین موبایل (Bottom Navigation)
  home: "home",
  shop: "storefront",
  blog: "quiz",
  article: "article",
  account: "person",
} as const;

/** همه‌ی کلید/پیش‌فرض‌های قابل‌بازتعریف در یک‌جا، برای رندر فرم تنظیمات آیکون در پنل ادمین. */
export const ALL_DEFAULT_ICONS: Record<string, string> = {
  ...Object.fromEntries(Object.entries(ADMIN_NAV_ICONS).map(([k, v]) => [`nav_${k}`, v])),
  ...Object.fromEntries(Object.entries(UI_ICONS).map(([k, v]) => [`ui_${k}`, v])),
};

/** برچسب فارسی هر کلید آیکون، برای نمایش در فرم تنظیمات. */
export const ICON_LABELS: Record<string, string> = {
  nav_dashboard: "داشبورد (پنل ادمین)",
  nav_orders: "سفارش‌ها (پنل ادمین)",
  nav_support: "پشتیبانی (پنل ادمین)",
  nav_templates: "نمونه‌کارها (پنل ادمین)",
  nav_addonServices: "خدمات اضافه (پنل ادمین)",
  nav_blog: "وبلاگ (پنل ادمین)",
  nav_homepage: "صفحه اصلی (پنل ادمین)",
  nav_settings: "تنظیمات سایت (پنل ادمین)",
  nav_users: "کاربران و ادمین‌ها (پنل ادمین)",
  nav_payments: "مالی و درگاه (پنل ادمین)",
  nav_notifications: "اطلاع‌رسانی (پنل ادمین)",
  nav_connections: "مرکز اتصالات و API (پنل ادمین)",
  nav_telegramBots: "ربات‌های تلگرامی (پنل ادمین)",
  nav_security: "امنیت حساب (پنل ادمین)",
  nav_marketing: "پیام تبلیغاتی (پنل ادمین)",
  nav_tasks: "فعالیت ادمین‌ها و تسک‌ها (پنل ادمین)",
  nav_loyalty: "امتیاز و باشگاه مشتریان (پنل ادمین)",
  nav_crm: "مدیریت مشتریان CRM (پنل ادمین)",
  nav_analytics: "مرکز آنالیتیکس (پنل ادمین)",
  nav_seo: "سئو و ایندکس (پنل ادمین)",
  nav_audit: "لاگ حسابرسی (پنل ادمین)",
  ui_checkDefault: "تیک (پیش‌فرض جدول مقایسه)",
  ui_crossDefault: "ضربدر (پیش‌فرض جدول مقایسه)",
  ui_support: "پشتیبانی (پنل کاربری)",
  ui_cart: "سبد خرید",
  ui_lightning: "نشان «ساخته‌شده با Next.js»",
  ui_menu: "منوی موبایل",
  ui_telegram: "تلگرام (فوتر)",
  ui_whatsapp: "واتساپ (فوتر)",
  ui_home: "خانه (نوار پایین موبایل)",
  ui_shop: "فروشگاه (نوار پایین موبایل)",
  ui_blog: "سوالات متداول (نوار پایین موبایل)",
  ui_article: "وبلاگ (نوار پایین موبایل، برای کاربر مهمان)",
  ui_account: "حساب کاربری (نوار پایین موبایل)",
};
