import { and, desc, eq } from "drizzle-orm";

import { db } from "@/db";
import { blogPosts, portfolioItems } from "@/db/schema";
import { unstableCacheHourSafe } from "@/lib/isr-cache";

/**
 * کوئری‌های مخصوص نقشه‌ی سایت
 *
 * چرا جدا از `queries.ts`؟
 *  - نقشه‌ی سایت به ستون‌های متفاوتی نیاز دارد (اسلاگ + تاریخ + کاور + گالری
 *    برای Image sitemap) و نباید برای همین چند فیلد، کوئری سنگین صفحات عمومی را
 *    عوض کند.
 *  - هر کوئری با `unstableCacheHourSafe` کش می‌شود (هم‌الگوی بقیه‌ی سایت)؛
 *    پس حتی اگر گوگل هر ساعت سایت‌مپ را بکشد، فشار دیتابیس ثابت می‌ماند.
 *  - خطا هرگز به بالادست پرتاب نمی‌شود: منبع خراب = آرایه‌ی خالی، و بقیه‌ی
 *    بخش‌های سایت‌مپ سالم می‌مانند.
 */

export type SitemapBlogRow = {
  slug: string;
  title: string;
  publishedAt: Date | null;
  createdAt: Date;
  /** آخرین ویرایش — مبنای دقیق lastmod */
  updatedAt: Date;
  coverImage: string;
};

export type SitemapPortfolioRow = {
  slug: string;
  title: string;
  summary: string;
  createdAt: Date;
  updatedAt: Date;
  coverImage: string;
  gallery: { url: string; caption: string }[];
  /** id دسته‌بندی پایدار — برای ساخت آرشیو دسته‌ها */
  categoryId: string;
};

export async function getSitemapBlogRows(): Promise<SitemapBlogRow[]> {
  return unstableCacheHourSafe(
    "sitemap:blog:rows",
    () =>
      db
        .select({
          slug: blogPosts.slug,
          title: blogPosts.title,
          publishedAt: blogPosts.publishedAt,
          createdAt: blogPosts.createdAt,
          updatedAt: blogPosts.updatedAt,
          coverImage: blogPosts.coverImage,
        })
        .from(blogPosts)
        .where(eq(blogPosts.isPublished, true))
        .orderBy(desc(blogPosts.publishedAt)),
    [] as SitemapBlogRow[],
  );
}

export async function getSitemapPortfolioRows(): Promise<SitemapPortfolioRow[]> {
  return unstableCacheHourSafe(
    "sitemap:portfolio:rows",
    () =>
      db
        .select({
          slug: portfolioItems.slug,
          title: portfolioItems.title,
          summary: portfolioItems.summary,
          createdAt: portfolioItems.createdAt,
          updatedAt: portfolioItems.updatedAt,
          coverImage: portfolioItems.coverImage,
          gallery: portfolioItems.gallery,
          categoryId: portfolioItems.categoryId,
        })
        .from(portfolioItems)
        // همان قاعده‌ی ویترین عمومی: آیتم‌های اکوسیستم/پلتفرم صفحه‌ی عمومی
        // ایندکس‌پذیر ندارند و نباید در سایت‌مپ بیایند.
        .where(
          and(
            eq(portfolioItems.isPublished, true),
            eq(portfolioItems.platform, false),
            eq(portfolioItems.ecosystem, false),
          ),
        )
        .orderBy(desc(portfolioItems.createdAt)),
    [] as SitemapPortfolioRow[],
  );
}
