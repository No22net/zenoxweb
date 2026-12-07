/**
 * کمک‌کننده‌های داده‌ی ساخت‌یافته (JSON-LD) — نسخه ۳.۵
 *
 * چرا یک فایل جدا؟ قبلاً فقط Organization/WebSite در layout ریشه و BlogPosting
 * در صفحه‌ی مقاله بود؛ بقیه‌ی صفحات (خدمات، سوالات متداول، نمونه‌کارها، وبلاگ)
 * هیچ داده‌ی ساخت‌یافته‌ای نداشتند. یک منبع مشترک برای URL مطلق و
 * BreadcrumbList از تکرار و ناسازگاری جلوگیری می‌کند.
 */

/** آدرس پایه‌ی سایت، بدون اسلش پایانی (هم‌منبع با metadataBase). */
export function siteBaseUrl(): string {
  return (process.env.NEXT_PUBLIC_SITE_URL ?? "https://zenoxweb.ir").replace(/\/$/, "");
}

/** هر مسیر داخلی را به URL مطلق تبدیل می‌کند؛ آدرس‌های بیرونی دست‌نخورده می‌مانند. */
export function absoluteUrl(path: string): string {
  if (/^https?:\/\//i.test(path)) return path;
  return `${siteBaseUrl()}${path.startsWith("/") ? path : `/${path}`}`;
}

export type Breadcrumb = { name: string; path: string };

/** BreadcrumbList استاندارد — برای همه‌ی صفحات داخلی. */
export function breadcrumbJsonLd(items: Breadcrumb[]) {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((item, index) => ({
      "@type": "ListItem",
      position: index + 1,
      name: item.name,
      item: absoluteUrl(item.path),
    })),
  };
}

/** آیتم‌های لیست (ItemList) برای صفحات فهرستی مثل نمونه‌کارها و وبلاگ. */
export function itemListJsonLd(name: string, items: { name: string; path: string }[]) {
  return {
    "@context": "https://schema.org",
    "@type": "ItemList",
    name,
    numberOfItems: items.length,
    itemListElement: items.map((item, index) => ({
      "@type": "ListItem",
      position: index + 1,
      name: item.name,
      url: absoluteUrl(item.path),
    })),
  };
}
