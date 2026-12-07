import { getSitemapBlogRows, getSitemapPortfolioRows } from "./data";
import {
  blogEntries,
  categoryEntries,
  portfolioEntries,
  staticEntries,
} from "./sources";
import type { SitemapEntry } from "./types";
import { parsePortfolioCategories, publicCategories } from "@/lib/portfolio-taxonomy";
import { getSettings } from "@/lib/settings";

export type { SitemapEntry } from "./types";

/**
 * سازنده‌ی ماژولار نقشه‌ی سایت
 *
 * هر بخش مستقل اجرا می‌شود و خطای یک بخش (مثلاً قطع موقت دیتابیس) فقط همان
 * بخش را خالی می‌کند؛ بقیه‌ی سایت‌مپ سالم برمی‌گردد. این همان چیزی است که در
 * Search Console از ثبت «Couldn't fetch» جلوگیری می‌کند.
 *
 * ساختار نهایی: یک sitemap index در `/sitemap.xml` با چهار فایل فرزند
 * (`/sitemaps/pages.xml`، `blog.xml`، `ideas.xml`، `categories.xml`). جداکردن
 * بخش‌ها یعنی هر فایل کوچک و مستقل از خطای دیگری است و افزودن منبع تازه فقط
 * یک کلید در `SITEMAP_SECTIONS` است — نه دست‌زدن به روت‌ها.
 *
 * آدرس پایه فقط از env می‌آید (هم‌منبع با metadataBase و JSON-LD) و اسلش
 * پایانی‌اش حذف می‌شود تا هیچ URL دوتایی `//` ساخته نشود.
 */

export type SitemapSection = "pages" | "blog" | "ideas" | "categories";

export const SITEMAP_SECTIONS: { key: SitemapSection; label: string }[] = [
  { key: "pages", label: "صفحات ثابت" },
  { key: "blog", label: "مقالات وبلاگ" },
  { key: "ideas", label: "نمونه‌کارها" },
  { key: "categories", label: "دسته‌بندی نمونه‌کارها" },
];

export function siteBase(): string {
  return (process.env.NEXT_PUBLIC_SITE_URL ?? "https://zenoxweb.ir").replace(/\/+$/, "");
}

/** ورودی‌های یک بخش؛ خطای هر منبع همان بخش را خالی می‌کند، نه کل سایت‌مپ را. */
export async function buildSitemapSection(
  section: SitemapSection,
  base = siteBase(),
): Promise<SitemapEntry[]> {
  switch (section) {
    case "pages":
      return staticEntries(base);
    case "blog":
      return getSitemapBlogRows()
        .then((rows) => blogEntries(base, rows))
        .catch(() => [] as SitemapEntry[]);
    case "ideas":
      return getSitemapPortfolioRows()
        .then((rows) => portfolioEntries(base, rows))
        .catch(() => [] as SitemapEntry[]);
    case "categories":
      return Promise.all([
        getSitemapPortfolioRows().catch(() => []),
        getSettings()
          .then((settings) => publicCategories(parsePortfolioCategories(settings.portfolioCategories)))
          .catch(() => []),
      ]).then(([rows, categories]) => categoryEntries(base, categories, rows));
    default:
      return [];
  }
}

/** همه‌ی ورودی‌ها (برای شمارش در پنل و بررسی یکجا). */
export async function buildSitemap(): Promise<SitemapEntry[]> {
  const base = siteBase();
  const [blog, portfolio, categories] = await Promise.all([
    buildSitemapSection("blog", base),
    buildSitemapSection("ideas", base),
    buildSitemapSection("categories", base),
  ]);

  // حذف تکراری‌ها — Google تکراری را نادیده می‌گیرد، ولی فایل تمیزتر است.
  const seen = new Set<string>();
  return [...staticEntries(base), ...blog, ...portfolio, ...categories].filter((entry) => {
    if (!entry.url || seen.has(entry.url)) return false;
    seen.add(entry.url);
    return true;
  });
}
