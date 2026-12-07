/**
 * تایپ‌های نقشه‌ی سایت
 *
 * عمداً مستقل از Next هستند تا هر منبع (فایل‌های ماژولار sitemap) بتواند
 * بدون وابستگی به فریم‌ورک تست/استفاده شود. لایه‌ی رندر XML در `xml.ts` همین
 * ساختار را به sitemap استاندارد (به‌همراه Image sitemap) تبدیل می‌کند.
 */

export type SitemapChangeFrequency =
  | "always"
  | "hourly"
  | "daily"
  | "weekly"
  | "monthly"
  | "yearly"
  | "never";

/**
 * تصویر یک صفحه برای Image sitemap.
 * `caption` همان توضیحی است که مالک در گالری نمونه‌کار وارد کرده و `title`
 * عنوان آیتم است؛ گوگل از این دو برای فهم تصویر استفاده می‌کند، نه از نام فایل.
 */
export type SitemapImage = {
  url: string;
  title?: string;
  caption?: string;
};

export type SitemapEntry = {
  /** آدرس مطلق (با https و دامنه‌ی سایت) */
  url: string;
  lastModified?: Date;
  changeFrequency?: SitemapChangeFrequency;
  /** بین ۰ و ۱ — فقط راهنمای اولویت خزش است، نه رتبه */
  priority?: number;
  /** تصاویر مهم همان صفحه (Google Image sitemap extension) */
  images?: SitemapImage[];
};
