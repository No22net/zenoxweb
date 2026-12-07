/**
 * نوع خدمت در فرم مشاوره — تنها منبع مشترک بین فرم، صفحه‌های خدمت و پنل.
 *
 * چرا این فایل؟
 *  - صفحه‌ی `/services` از قبل لینک `/consultation?service=<id>` می‌ساخت، اما
 *    فرم هیچ‌وقت آن پارامتر را نمی‌خواند؛ یعنی انتخاب خدمت بی‌اثر بود.
 *  - مقدار `serviceKind` در دیتابیس متن آزاد است (بدون enum)، پس افزودن
 *    «سئو» و «پشتیبانی» نیازی به مهاجرت ندارد؛ فقط باید برچسب پنل داشته باشد.
 *  - اسلاگ صفحه‌های خدمت (`/services/web-design`، `/services/seo`، …) و
 *    شناسه‌های قدیمی `servicesContent` (`web`، `brand`، …) هر دو به یک kind
 *    نگاشت می‌شوند تا لینک‌های قدیمی و جدید هر دو کار کنند.
 *
 * فایل خالص است (بدون React/دیتابیس) تا هم کامپوننت کلاینت و هم سرور و هم
 * پنل پشتیبانی بتوانند از آن استفاده کنند.
 */

export type ServiceKind =
  | "WEBSITE"
  | "SEO"
  | "LOGO"
  | "BANNER"
  | "GROWTH"
  | "AUTOMATION"
  | "SUPPORT"
  | "OTHER";

/** گزینه‌های کشویی فرم — ترتیب عمداً از پرتکرارترین خدمت شروع می‌شود. */
export const SERVICE_KIND_OPTIONS: { value: ServiceKind; label: string }[] = [
  { value: "WEBSITE", label: "طراحی وب‌سایت" },
  { value: "SEO", label: "سئو و رشد ارگانیک" },
  { value: "LOGO", label: "طراحی لوگو و هویت بصری" },
  { value: "BANNER", label: "طراحی بنر" },
  { value: "GROWTH", label: "ارتقای کسب‌وکار" },
  { value: "AUTOMATION", label: "اتوماسیون کسب‌وکار" },
  { value: "SUPPORT", label: "ارتقا و پشتیبانی سایت" },
  { value: "OTHER", label: "چیز دیگر / مطمئن نیستم" },
];

/** برچسب فارسی هر kind — استفاده در صف مشاوره و گزارش‌های پشتیبانی. */
export const SERVICE_KIND_LABELS: Record<ServiceKind, string> = {
  WEBSITE: "طراحی سایت",
  SEO: "سئو و رشد ارگانیک",
  LOGO: "طراحی لوگو",
  BANNER: "طراحی بنر",
  GROWTH: "ارتقای کسب‌وکار",
  AUTOMATION: "اتوماسیون",
  SUPPORT: "پشتیبانی سایت",
  OTHER: "سایر",
};

/**
 * نگاشت اسلاگ/شناسه به kind. کلیدها lowercase هستند.
 * - شناسه‌های فعلی `servicesContent`: web، brand، growth، seo، automation
 * - اسلاگ صفحه‌های خدمت فاز ۱: web-design، brand-identity، banner، support
 */
const SLUG_TO_KIND: Record<string, ServiceKind> = {
  web: "WEBSITE",
  website: "WEBSITE",
  "web-design": "WEBSITE",
  "website-design": "WEBSITE",
  site: "WEBSITE",
  seo: "SEO",
  "seo-growth": "SEO",
  brand: "LOGO",
  "brand-identity": "LOGO",
  logo: "LOGO",
  identity: "LOGO",
  banner: "BANNER",
  campaign: "BANNER",
  growth: "GROWTH",
  automation: "AUTOMATION",
  telegram: "AUTOMATION",
  support: "SUPPORT",
  maintenance: "SUPPORT",
  upgrade: "SUPPORT",
};

const KIND_BY_VALUE = new Map<string, ServiceKind>(
  SERVICE_KIND_OPTIONS.map((option) => [option.value.toLowerCase(), option.value]),
);

/**
 * ورودی نامعتبر هرگز خطا نمی‌دهد: پیش‌فرض «طراحی وب‌سایت» است تا فرم همیشه
 * یک انتخاب معتبر داشته باشد.
 */
export function resolveServiceKind(raw: string | string[] | null | undefined): ServiceKind {
  const value = Array.isArray(raw) ? raw[0] : raw;
  const key = (value ?? "").trim().toLowerCase();
  if (!key) return "WEBSITE";
  return KIND_BY_VALUE.get(key) ?? SLUG_TO_KIND[key] ?? "WEBSITE";
}

/** ورودی دلخواه پنل/دیتابیس را به برچسب خوانا تبدیل می‌کند. */
export function serviceKindLabel(raw: string | null | undefined): string {
  const kind = resolveServiceKind(raw);
  return SERVICE_KIND_LABELS[kind];
}
