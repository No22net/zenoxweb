import type { PortfolioCategory } from "@/lib/portfolio-taxonomy";

import type { SitemapBlogRow, SitemapPortfolioRow } from "./data";
import type { SitemapEntry, SitemapImage } from "./types";

/**
 * منابع نقشه‌ی سایت
 *
 * هر منبع یک تابع خالص است: «آدرس پایه + داده → لیست ورودی». بنابراین:
 *  - اضافه‌کردن بخش تازه فقط یعنی یک تابع جدید و یک خط در `index.ts`؛
 *  - تست/بازبینی هر بخش بدون دیتابیس ممکن است؛
 *  - خطای یک بخش (مثلاً کوئری وبلاگ) بقیه‌ی سایت‌مپ را خراب نمی‌کند.
 */

/** تبدیل مسیر داخلی به آدرس مطلق؛ آدرس‌های بیرونی دست‌نخورده می‌مانند. */
export function absolute(base: string, pathOrUrl: string): string {
  const value = (pathOrUrl ?? "").trim();
  if (!value) return "";
  if (/^https?:\/\//i.test(value)) return value;
  return `${base}${value.startsWith("/") ? "" : "/"}${value}`;
}

/** فقط URLهای مطلقِ قابل‌استفاده در تصویر سایت‌مپ. */
function absoluteImage(base: string, path: string | null | undefined): string {
  if (!path) return "";
  const url = absolute(base, path);
  return /^https?:\/\//i.test(url) ? url : "";
}

/**
 * تصاویر یک صفحه برای Image sitemap — همراه عنوان/توضیح.
 * ورودی‌های خالی یا گرادیان‌های CSS (که فایل تصویری نیستند) حذف می‌شوند.
 */
function imageList(
  base: string,
  title: string,
  items: { url: string; caption?: string }[],
): SitemapImage[] {
  const seen = new Set<string>();
  const out: SitemapImage[] = [];
  for (const item of items) {
    const url = absoluteImage(base, item.url);
    if (!url || seen.has(url)) continue;
    // مقادیر seed قدیمی مثل `linear-gradient(...)` تصویر نیستند.
    if (/gradient\(|^data:/i.test(item.url)) continue;
    seen.add(url);
    const caption = (item.caption ?? "").trim();
    out.push({
      url,
      title,
      ...(caption ? { caption } : {}),
    });
    if (out.length >= 20) break;
  }
  return out;
}

/** صفحات ثابت عمومی — تنها جاهایی که واقعاً ۲۰۰ و ایندکس‌پذیرند. */
export function staticEntries(base: string): SitemapEntry[] {
  return [
    {
      url: `${base}/`,
      priority: 1,
      changeFrequency: "weekly",
      // لوگوی سازمان (JSON-LD هم همین را اعلام می‌کند) + کارت شبکه‌های اجتماعی.
      images: imageList(base, "ZeNOxWeb", [
        { url: "/api/brand/logo", caption: "لوگوی استودیو زنوکس" },
        { url: "/brand/og-default.png", caption: "کارت پیش‌نمایش ZeNOxWeb" },
      ]),
    },
    { url: `${base}/services`, priority: 0.9, changeFrequency: "monthly" },
    // نسخه ۴.۰.۰ — صفحات تخصصی خدمات و دو صفحهٔ اعتماد/تعرفه
    { url: `${base}/services/web-design`, priority: 0.9, changeFrequency: "monthly" },
    { url: `${base}/services/seo`, priority: 0.9, changeFrequency: "monthly" },
    { url: `${base}/services/brand-identity`, priority: 0.8, changeFrequency: "monthly" },
    { url: `${base}/services/banner`, priority: 0.8, changeFrequency: "monthly" },
    { url: `${base}/services/automation`, priority: 0.8, changeFrequency: "monthly" },
    { url: `${base}/services/support`, priority: 0.8, changeFrequency: "monthly" },
    { url: `${base}/about`, priority: 0.6, changeFrequency: "yearly" },
    { url: `${base}/pricing`, priority: 0.8, changeFrequency: "monthly" },
    { url: `${base}/ideas`, priority: 0.9, changeFrequency: "weekly" },
    { url: `${base}/platform`, priority: 0.8, changeFrequency: "weekly" },
    { url: `${base}/consultation`, priority: 0.9, changeFrequency: "monthly" },
    { url: `${base}/faq`, priority: 0.7, changeFrequency: "monthly" },
    { url: `${base}/contact`, priority: 0.7, changeFrequency: "monthly" },
    { url: `${base}/blog`, priority: 0.7, changeFrequency: "weekly" },
    // صفحات حقوقی؛ گوگل برای OAuth و اعتماد کاربر به آن‌ها نیاز دارد.
    { url: `${base}/privacy`, priority: 0.4, changeFrequency: "yearly" },
    { url: `${base}/terms`, priority: 0.4, changeFrequency: "yearly" },
  ];
}

export function blogEntries(base: string, rows: SitemapBlogRow[]): SitemapEntry[] {
  return rows
    .filter((row) => Boolean(row.slug))
    .map((row) => ({
      url: `${base}/blog/${encodeURIComponent(row.slug)}`,
      priority: 0.6,
      changeFrequency: "monthly" as const,
      // زمان ویرایش هم می‌تواند تازه‌تر از انتشار باشد؛ new‌ترین معتبر است.
      lastModified: maxDate(row.updatedAt, row.publishedAt, row.createdAt),
      images: imageList(base, row.title, [{ url: row.coverImage }]),
    }));
}

export function portfolioEntries(base: string, rows: SitemapPortfolioRow[]): SitemapEntry[] {
  return rows
    .filter((row) => Boolean(row.slug))
    .map((row) => ({
      url: `${base}/ideas/${encodeURIComponent(row.slug)}`,
      priority: 0.7,
      changeFrequency: "monthly" as const,
      lastModified: maxDate(row.updatedAt, row.createdAt),
      // گالری هم می‌آید: هر تصویر با توضیح خودش، تا در Google Images پیدا شود.
      images: imageList(base, row.title, [row.coverImage, ...(row.gallery ?? [])].map((item) =>
        typeof item === "string" ? { url: item } : item,
      )),
    }));
}

/**
 * آرشیو دسته‌ها — فقط دسته‌های فعالی که واقعاً آیتم منتشرشده دارند.
 * دسته‌ی خالی صفحه‌ی ۲۰۰ ندارد/نمی‌سازد، پس نباید در سایت‌مپ باشد.
 */
export function categoryEntries(
  base: string,
  categories: PortfolioCategory[],
  rows: SitemapPortfolioRow[],
): SitemapEntry[] {
  const counts = new Map<string, number>();
  for (const row of rows) {
    if (!row.categoryId) continue;
    counts.set(row.categoryId, (counts.get(row.categoryId) ?? 0) + 1);
  }
  return categories
    .filter((category) => category.enabled && category.slug && (counts.get(category.id) ?? 0) > 0)
    .map((category) => ({
      url: `${base}/ideas/category/${encodeURIComponent(category.slug)}`,
      priority: 0.8,
      changeFrequency: "weekly" as const,
      lastModified: maxDate(
        ...rows.filter((row) => row.categoryId === category.id).flatMap((row) => [row.updatedAt, row.createdAt]),
      ),
      images: imageList(
        base,
        category.name,
        rows.filter((row) => row.categoryId === category.id).map((row) => ({ url: row.coverImage })),
      ),
    }));
}

/** بزرگ‌ترین تاریخ معتبر از چند مقدار؛ هیچ مقدار معتبری → undefined. */
function maxDate(...values: (Date | null | undefined)[]): Date | undefined {
  let best: Date | undefined;
  for (const value of values) {
    if (!value) continue;
    const date = value instanceof Date ? value : new Date(value);
    if (Number.isNaN(date.getTime())) continue;
    if (!best || date.getTime() > best.getTime()) best = date;
  }
  return best;
}
