import { cache } from "react";
import { and, asc, desc, eq, gte, isNotNull } from "drizzle-orm";
import { db } from "@/db";
// نسخه ۲.۵ — کش چندلایه: لایه ۱ (react cache) درخواست‌های همزمان یک رندر را
 // dedupe می‌کند؛ لایه ۲ (کش ISR زیر) نتایج عمومی را بین درخواست‌ها با بازتولید
 // ساعتی نگه می‌دارد تا صفحات پربازدید روی موبایل بدون زدن کوئری سنگین فوراً رندر شوند.
// نسخه ۲.۶ — کش ISR صفحات ایستا: بازتولید پس‌زمینه‌ای هر ۱ ساعت (تصمیم مالک؛
// ۶ ساعت خیلی زیاد بود). تغییرات ادمین با revalidatePath بلافاصله اعمال می‌شود.
import { unstableCacheHourSafe } from "@/lib/isr-cache";
import {
  portfolioItems,
  consultationRequests,
  invoices,
  contracts,
  chatMessages,
} from "@/db/schema";

/* ------------------------------- نمونه‌کارها ------------------------------ */

import type { PortfolioKind } from "@/lib/portfolio-kinds";
export type { PortfolioKind };


/**
 * پورتفولیوی عمومی — نسخه ۲.۶: آیتم‌های «زنوکس پلتفرم» (platform=true) هرگز
 * در ویترین‌های عمومی (هیرو، /ideas، کارهای انجام‌شده) نمایش داده نمی‌شوند؛
 * آن‌ها فقط در صفحه‌ی اختصاصی /platform می‌آیند. پس اینجا همیشه platform=false فیلتر می‌شود.
 *
 * سبک‌سازی ۲.۶: کوئری سنگین «فول» حذف شد — تنها مصرف‌کننده‌اش (/ideas) فقط
 * به ستون‌های کارت + گالری نیاز داشت؛ حالا همان getPublishedPortfolioLite با
 * گالری سرو می‌شود و sitemap از getPublishedPortfolioSlugs (فقط ۲ ستون) می‌خواند.
 */
export type PublishedPortfolioItem = {
  id: string;
  slug: string;
  title: string;
  kind: string;
  summary: string;
  description: string;
  coverImage: string;
  images: string[];
  gallery: { url: string; caption: string }[];
  clientName: string;
  liveUrl: string;
  domain: string;
  serviceStartDate: Date | null;
  supportEndDate: Date | null;
  tags: string[];
  inspirationNote: string;
  blogLink: string;
  isFeatured: boolean;
  /** id دسته در site_settings.portfolio_categories (خالی = بدون دسته) */
  categoryId: string;
  updatedAt: Date;
};

export const getPublishedPortfolio = cache(async function getPublishedPortfolio(): Promise<PublishedPortfolioItem[]> {
  return unstableCacheHourSafe(
    "portfolio:published:cards",
    () =>
      db
        .select({
          id: portfolioItems.id,
          slug: portfolioItems.slug,
          title: portfolioItems.title,
          kind: portfolioItems.kind,
          summary: portfolioItems.summary,
          description: portfolioItems.description,
          coverImage: portfolioItems.coverImage,
          images: portfolioItems.images,
          gallery: portfolioItems.gallery,
          clientName: portfolioItems.clientName,
          liveUrl: portfolioItems.liveUrl,
          domain: portfolioItems.domain,
          serviceStartDate: portfolioItems.serviceStartDate,
          supportEndDate: portfolioItems.supportEndDate,
          tags: portfolioItems.tags,
          inspirationNote: portfolioItems.inspirationNote,
          blogLink: portfolioItems.blogLink,
          isFeatured: portfolioItems.isFeatured,
          categoryId: portfolioItems.categoryId,
          updatedAt: portfolioItems.updatedAt,
        })
        .from(portfolioItems)
        // نسخه ۲.۷ — آیتم‌های «زنوکس اکوسیستم» (مثل platform) هرگز در ویترین‌های
        // عمومی (/ideas، هیرو، کارهای انجام‌شده) نمی‌آیند؛ فقط در سکشن اکوسیستم صفحه اصلی.
        .where(and(eq(portfolioItems.isPublished, true), eq(portfolioItems.platform, false), eq(portfolioItems.ecosystem, false)))
        .orderBy(desc(portfolioItems.isFeatured), asc(portfolioItems.sortOrder), desc(portfolioItems.createdAt)),
    [] as PublishedPortfolioItem[],
  );
});

/** کوئری فوق‌سبک sitemap: فقط slug + createdAt. */
export const getPublishedPortfolioSlugs = cache(async function getPublishedPortfolioSlugs() {
  return unstableCacheHourSafe(
    "portfolio:published:slugs",
    () =>
      db
        .select({ slug: portfolioItems.slug, createdAt: portfolioItems.createdAt })
        .from(portfolioItems)
        .where(and(eq(portfolioItems.isPublished, true), eq(portfolioItems.platform, false), eq(portfolioItems.ecosystem, false)))
        .orderBy(desc(portfolioItems.createdAt)),
    [] as { slug: string; createdAt: Date }[],
  );
});

/**
 * نسخه‌ی سبک برای صفحات پربازدید عمومی (هیرو صفحه اصلی + کارت‌های منتخب):
 * فقط ستون‌های لازم برای کارت/ماکاپ را می‌خواند — نه description و گالری و
 * یادداشت‌ها که می‌توانند طولانی باشند. روی صفحه اصلی هر بازدیدکننده این
 * کوئری زده می‌شود؛ انتقال داده‌ی کمتر از دیتابیس = رندر سریع‌تر.
 */
export const getPublishedPortfolioLite = cache(async function getPublishedPortfolioLite() {
  return unstableCacheHourSafe(
    "portfolio:published:lite",
    () =>
      db
        .select({
          id: portfolioItems.id,
          slug: portfolioItems.slug,
          title: portfolioItems.title,
          kind: portfolioItems.kind,
          summary: portfolioItems.summary,
          coverImage: portfolioItems.coverImage,
          tags: portfolioItems.tags,
          isFeatured: portfolioItems.isFeatured,
        })
        .from(portfolioItems)
        .where(and(eq(portfolioItems.isPublished, true), eq(portfolioItems.platform, false), eq(portfolioItems.ecosystem, false)))
        .orderBy(desc(portfolioItems.isFeatured), asc(portfolioItems.sortOrder), desc(portfolioItems.createdAt)),
    [] as { id: string; slug: string; title: string; kind: string; summary: string; coverImage: string; tags: string[]; isFeatured: boolean }[],
  );
});

/**
 * نسخه ۲.۶ — ویترین «زنوکس پلتفرم» (صفحه /platform): فقط نمونه‌کارهای
 * داخلی/شخصی تیم زنوکس (platform=true و منتشرشده). همان ستون‌های سبک کارت
 * تا صفحه پلتفرم هم سریع بماند؛ کش ۱ ساعته مثل بقیه‌ی ویترین‌های عمومی.
 */
export type PlatformItem = {
  id: string;
  slug: string;
  title: string;
  kind: string;
  summary: string;
  coverImage: string;
  tags: string[];
  isFeatured: boolean;
};

export const getPublishedPlatformLite = cache(async function getPublishedPlatformLite(): Promise<PlatformItem[]> {
  return unstableCacheHourSafe(
    "portfolio:platform:lite",
    () =>
      db
        .select({
          id: portfolioItems.id,
          slug: portfolioItems.slug,
          title: portfolioItems.title,
          kind: portfolioItems.kind,
          summary: portfolioItems.summary,
          coverImage: portfolioItems.coverImage,
          tags: portfolioItems.tags,
          isFeatured: portfolioItems.isFeatured,
        })
        .from(portfolioItems)
        .where(and(eq(portfolioItems.isPublished, true), eq(portfolioItems.platform, true)))
        .orderBy(desc(portfolioItems.isFeatured), asc(portfolioItems.sortOrder), desc(portfolioItems.createdAt)),
    [] as PlatformItem[],
  );
});

/**
 * نسخه ۲.۷ — ویترین «زنوکس اکوسیستم» (سکشن صفحه اصلی): سایت‌های مشتریانی که
 * عضو اکوسیستم جامع زنوکس هستند (تیک «زنوکس اکوسیستم» در پنل نمونه‌کارها).
 * این آیتم‌ها فقط همین‌جا نمایش داده می‌شوند و از همه‌ی ویترین‌های عمومی دیگر
 * حذف شده‌اند (فیلتر در بقیه‌ی کوئری‌ها). ستون‌های سبک کارت + دامنه/تاریخ
 * شروع همکاری برای بج «از فلان ماه با ماست».
 */
export type EcosystemItem = {
  id: string;
  slug: string;
  title: string;
  kind: string;
  summary: string;
  coverImage: string;
  tags: string[];
  isFeatured: boolean;
  domain: string;
  serviceStartDate: Date | null;
};

export const getPublishedEcosystemLite = cache(async function getPublishedEcosystemLite(): Promise<EcosystemItem[]> {
  return unstableCacheHourSafe(
    "portfolio:ecosystem:lite",
    () =>
      db
        .select({
          id: portfolioItems.id,
          slug: portfolioItems.slug,
          title: portfolioItems.title,
          kind: portfolioItems.kind,
          summary: portfolioItems.summary,
          coverImage: portfolioItems.coverImage,
          tags: portfolioItems.tags,
          isFeatured: portfolioItems.isFeatured,
          domain: portfolioItems.domain,
          serviceStartDate: portfolioItems.serviceStartDate,
        })
        .from(portfolioItems)
        .where(and(eq(portfolioItems.isPublished, true), eq(portfolioItems.ecosystem, true)))
        .orderBy(desc(portfolioItems.isFeatured), asc(portfolioItems.sortOrder), desc(portfolioItems.createdAt)),
    [] as EcosystemItem[],
  );
});

// نسخه ۲.۶ — getAllPortfolio حذف شد (توابع مرده: هیچ مصرف‌کننده‌ای نداشت).
// پنل ادمین مستقیماً db.select می‌زند و نیازی به این پوشش نبود.

export const getPortfolioBySlug = cache(async function getPortfolioBySlug(slug: string) {
  const rows = await db.select().from(portfolioItems).where(eq(portfolioItems.slug, slug)).limit(1);
  return rows[0] ?? null;
});

/**
 * نسخه ۲.۳ — ویترین «کارهای انجام‌شده» صفحه اصلی:
 * فقط وب‌سایت‌هایی که تاریخ شروع همکاری ثبت شده و گارانتی/پشتیبانی‌شان تاریخ
 * پایان صریحِ آینده دارند. نسخه ۲.۵ — منطق صریح گارانتی: نمونه‌کار بدون تاریخ
 * پایان گارانتی (null) دیگر هرگز «فعال» فرض نمی‌شود و از این ویترین خارج است
 * تا اعداد/ادعاهای صفحه اصلی همیشه واقعی بمانند. برای هرکدام فقط ستون‌های
 * لازم برای کارت خوانده می‌شود — سبک و با پوشش ایندکس portfolio_items_service_start_idx.
 */
export type SupportedWebsiteItem = {
  id: string;
  slug: string;
  title: string;
  summary: string;
  kind: string;
  coverImage: string;
  tags: string[];
  isFeatured: boolean;
  domain: string;
  serviceStartDate: Date | null;
  supportEndDate: Date | null;
};

export const getSupportedWebsitesLite = cache(async function getSupportedWebsitesLite(): Promise<SupportedWebsiteItem[]> {
  return unstableCacheHourSafe(
    "portfolio:supported:lite",
    () =>
      db
      .select({
        id: portfolioItems.id,
        slug: portfolioItems.slug,
        title: portfolioItems.title,
        summary: portfolioItems.summary,
        kind: portfolioItems.kind,
        coverImage: portfolioItems.coverImage,
        tags: portfolioItems.tags,
        isFeatured: portfolioItems.isFeatured,
        domain: portfolioItems.domain,
        serviceStartDate: portfolioItems.serviceStartDate,
        supportEndDate: portfolioItems.supportEndDate,
      })
      .from(portfolioItems)
      .where(
        and(
          eq(portfolioItems.isPublished, true),
          eq(portfolioItems.kind, "WEBSITE"),
          // آیتم‌های زنوکس پلتفرم هرگز در «کارهای انجام‌شده» نمی‌آیند (نسخه ۲.۶)
          eq(portfolioItems.platform, false),
          // آیتم‌های زنوکس اکوسیستم هم فقط در سکشن اکوسیستم می‌آیند (نسخه ۲.۷)
          eq(portfolioItems.ecosystem, false),
          isNotNull(portfolioItems.serviceStartDate),
          // گارانتی فعال = تاریخ پایان صریح و در آینده — نسخه ۲.۵: بدون تاریخ
          // صریح، گارانتی «ثبت نشده» است (نه فعال) و در ویترین نمی‌آید.
          isNotNull(portfolioItems.supportEndDate),
          gte(portfolioItems.supportEndDate, new Date()),
        ),
      )
      .orderBy(desc(portfolioItems.isFeatured), desc(portfolioItems.serviceStartDate)),
    [] as SupportedWebsiteItem[],
  );
});

/* ---------------------------- درخواست مشاوره ----------------------------- */

export const getConsultationQueue = cache(async function getConsultationQueue() {
  return db
    .select()
    .from(consultationRequests)
    .orderBy(desc(consultationRequests.createdAt))
    .limit(100);
});

/* --------------------------- فاکتور و قرارداد ---------------------------- */

export const getInvoiceByToken = cache(async function getInvoiceByToken(token: string) {
  const rows = await db.select().from(invoices).where(eq(invoices.token, token)).limit(1);
  return rows[0] ?? null;
});

export const getContractByToken = cache(async function getContractByToken(token: string) {
  const rows = await db.select().from(contracts).where(eq(contracts.token, token)).limit(1);
  return rows[0] ?? null;
});

export const listInvoices = cache(async function listInvoices() {
  return db.select().from(invoices).orderBy(desc(invoices.createdAt)).limit(200);
});

export const listContracts = cache(async function listContracts() {
  return db.select().from(contracts).orderBy(desc(contracts.createdAt)).limit(200);
});

/* --------------------------------- چت ----------------------------------- */

export async function getChatMessages(threadId: string) {
  return db
    .select()
    .from(chatMessages)
    .where(eq(chatMessages.threadId, threadId))
    .orderBy(asc(chatMessages.createdAt))
    .limit(200);
}
