import Link from "next/link";
import { redirect } from "next/navigation";

import { db } from "@/db";
import { blogPosts, portfolioItems, seoRedirects } from "@/db/schema";
import {
  savePortfolioTaxonomyAction,
  saveSeoDefaultsAction,
  saveSeoKeywordMapAction,
  saveSeoPagesAction,
  saveSeoRedirectsAction,
  saveSeoRobotsAction,
} from "@/app/actions/seo";
import FeedbackForm from "@/components/admin/FeedbackForm";
import Icon from "@/components/Icon";
import SeoKeywordMap from "@/components/admin/seo/SeoKeywordMap";
import SeoGoogleChecklist from "@/components/admin/seo/SeoGoogleChecklist";
import SeoHealthReport from "@/components/admin/seo/SeoHealthReport";
import SeoOverview from "@/components/admin/seo/SeoOverview";
import SeoPagesEditor from "@/components/admin/seo/SeoPagesEditor";
import SeoPortfolioTaxonomy from "@/components/admin/seo/SeoPortfolioTaxonomy";
import SeoRedirectsEditor from "@/components/admin/seo/SeoRedirectsEditor";
import SeoVerificationSection from "@/components/admin/seo/SeoVerificationSection";
import ServicesSection from "@/app/admin/settings/ServicesSection";
import { parseServicesContent } from "@/lib/services-content";
import RobotsTextEditor from "@/components/admin/seo/RobotsTextEditor";
import RobotsAccessTester from "@/components/admin/seo/RobotsAccessTester";
import { getCurrentUser } from "@/lib/auth";
import { toFa } from "@/lib/format";
import { hasAdminPermission } from "@/lib/permissions";
import {
  LEGACY_INDEXNOW_KEY,
  buildRobotsTxt,
  defaultRobotsText,
  normalizeIndexNowKey,
  normalizeRobotsText,
  parseRobotsRules,
  parseVerificationFiles,
} from "@/lib/seo-config";
import {
  categoryNameById,
  parsePortfolioCategories,
  parsePortfolioTagRules,
  resolvePortfolioTags,
} from "@/lib/portfolio-taxonomy";
import { auditSeoRows, type SeoAuditRow } from "@/lib/seo-health";
import { DEFAULT_OG_IMAGE } from "@/lib/seo";
import type { SeoRedirectRule } from "@/lib/seo-redirects";
import { SEO_PAGES, parseKeywordTargets, parseSeoPages, resolveSeoPage } from "@/lib/seo-pages";
import { getSettings } from "@/lib/settings";
import { SITE_URL_FALLBACK } from "@/lib/site-url";
import { buildSitemap, buildSitemapSection, SITEMAP_SECTIONS } from "@/lib/sitemap";

/**
 * بخش مستقل سئو — نسخه ۳.۳
 *
 * چرا از تنظیمات جدا شد؟ سئو یک جریان کاری مستقل است (متا → نقشه‌ی کلمات →
 * تأیید مالکیت → IndexNow → robots)، نه یک تب کنار «اطلاعات تماس». جداکردن
 * آن یعنی می‌توان بدون بازکردن فرم سنگین تنظیمات، هر بخش را جدا ذخیره کرد.
 *
 * دسترسی: همان permission «settings» (گارد در همین صفحه + requirePermission
 * در تک‌تک اکشن‌ها). هیچ داده‌ی حساسی (توکن/کلید درگاه) به این صفحه نمی‌آید.
 */

export const dynamic = "force-dynamic";

type SearchParams = Promise<{ tab?: string }>;

const TABS = [
  { key: "overview", label: "نمای کلی", icon: "insights" },
  { key: "health", label: "سلامت سئو", icon: "insights" },
  { key: "gsc", label: "چک‌لیست گوگل", icon: "verified" },
  { key: "pages", label: "متای صفحات", icon: "search" },
  { key: "keywords", label: "نقشه‌ی کلمات", icon: "travel_explore" },
  { key: "taxonomy", label: "دسته‌بندی نمونه‌کارها", icon: "label" },
  { key: "services", label: "سئوی خدمات", icon: "search" },
  { key: "verification", label: "تأیید و IndexNow", icon: "verified" },
  { key: "redirects", label: "ریدایرکت‌ها", icon: "travel_explore" },
  { key: "robots", label: "robots و سایتمپ", icon: "smart_toy" },
  { key: "defaults", label: "پیش‌فرض‌ها", icon: "tune" },
] as const;

export default async function AdminSeoPage({ searchParams }: { searchParams: SearchParams }) {
  const me = await getCurrentUser();
  if (!me || !(hasAdminPermission(me, "seo") || hasAdminPermission(me, "settings"))) redirect("/admin");

  const settings = await getSettings();
  const servicesContent = parseServicesContent(settings.servicesContent);
  const savedPages = parseSeoPages(settings.seoPages);
  const targets = parseKeywordTargets(settings.seoKeywordMap);
  const files = parseVerificationFiles(settings.seoVerificationFiles);
  const robots = parseRobotsRules(settings.seoRobots);

  // ریدایرکت‌های مدیریت‌شده — خطای دیتابیس نباید کل صفحه‌ی سئو را بشکند؛
  // در آن حالت جدول خالی نشان داده می‌شود و ذخیره‌ی بعدی دوباره تلاش می‌کند.
  const redirectRows = await db
    .select({
      id: seoRedirects.id,
      fromPath: seoRedirects.fromPath,
      toPath: seoRedirects.toPath,
      statusCode: seoRedirects.statusCode,
      enabled: seoRedirects.enabled,
      note: seoRedirects.note,
    })
    .from(seoRedirects)
    .orderBy(seoRedirects.createdAt)
    .catch(() => [] as SeoRedirectRule[]);
  const redirectRules: SeoRedirectRule[] = redirectRows;

  // اطلاعات «همه‌ی صفحات»: سایتمپ مشترک و وضعیت متای مقالات منتشرشده.
  // خطای دیتابیس/سایتمپ پنل را نمی‌شکند؛ فقط عدد صفر نمایش داده می‌شود.
  const sitemapEntries = await buildSitemap().catch(() => []);
  const blogRows = await db
    .select({
      id: blogPosts.id,
      title: blogPosts.title,
      slug: blogPosts.slug,
      excerpt: blogPosts.excerpt,
      coverImage: blogPosts.coverImage,
      keywords: blogPosts.keywords,
      updatedAt: blogPosts.updatedAt,
      seoTitle: blogPosts.seoTitle,
      metaDescription: blogPosts.metaDescription,
      isPublished: blogPosts.isPublished,
    })
    .from(blogPosts)
    .catch(() => []);
  const publishedPosts = blogRows.filter((row) => row.isPublished);
  const blogMissingMeta = publishedPosts.filter(
    (row) => !row.seoTitle.trim() || !row.metaDescription.trim(),
  ).length;

  // رقابت داخلی: یک عبارت که به بیش از یک صفحه وصل شده.
  const queryPages = new Map<string, Set<string>>();
  for (const target of targets) {
    const query = target.query.trim().toLowerCase();
    if (!query) continue;
    const set = queryPages.get(query) ?? new Set<string>();
    set.add(target.page);
    queryPages.set(query, set);
  }
  const duplicateQueries = [...queryPages.entries()]
    .filter(([, pages]) => pages.size > 1)
    .map(([query]) => query);

  const auditPages = SEO_PAGES.map((page) => {
    const entry = resolveSeoPage(settings.seoPages, page.key);
    return {
      key: page.key,
      label: page.label,
      path: page.path,
      group: page.group,
      title: entry.title,
      description: entry.description,
      noindex: entry.noindex,
      nofollow: entry.nofollow,
      hasTitle: Boolean(savedPages[page.key]?.title),
      hasDescription: Boolean(savedPages[page.key]?.description),
      targets: targets.filter((target) => target.page === page.key).length,
    };
  });

  const panelIndexNowKey = normalizeIndexNowKey(settings.indexNowKey);
  const effectiveIndexNowKey = panelIndexNowKey || LEGACY_INDEXNOW_KEY;
  const siteUrl = (process.env.NEXT_PUBLIC_SITE_URL || SITE_URL_FALLBACK).replace(/\/+$/, "");
  const metaGoogle = Boolean(settings.googleSiteVerification || process.env.GOOGLE_SITE_VERIFICATION);
  const metaBing = Boolean(settings.bingSiteVerification || process.env.BING_SITE_VERIFICATION);
  const defaultOgImage = settings.seoOgImage || DEFAULT_OG_IMAGE;

  // داده‌ی تب «دسته‌بندی نمونه‌کارها»: دسته‌ها + قواعد تگ + شمارش واقعی آیتم‌ها.
  // خطای کوئری پنل را نمی‌شکند؛ فقط شمارش‌ها صفر می‌شوند.
  const taxonomyCategories = parsePortfolioCategories(settings.portfolioCategories);
  const tagRules = parsePortfolioTagRules(settings.portfolioTagRules);
  const portfolioAuditRows = await db
    .select({
      categoryId: portfolioItems.categoryId,
      coverImage: portfolioItems.coverImage,
      isPublished: portfolioItems.isPublished,
      platform: portfolioItems.platform,
      ecosystem: portfolioItems.ecosystem,
    })
    .from(portfolioItems)
    .catch(() => [] as { categoryId: string; coverImage: string; isPublished: boolean; platform: boolean; ecosystem: boolean }[]);
  const livePortfolio = portfolioAuditRows.filter(
    (row) => row.isPublished && !row.platform && !row.ecosystem,
  );
  const categoryCounts: Record<string, number> = {};
  for (const row of livePortfolio) {
    if (!row.categoryId) continue;
    categoryCounts[row.categoryId] = (categoryCounts[row.categoryId] ?? 0) + 1;
  }
  const uncategorizedCount = livePortfolio.filter((row) => !row.categoryId).length;
  const missingCoverCount = livePortfolio.filter((row) => !row.coverImage).length;

  // داده‌ی تب «چک‌لیست گوگل»: شمارش واقعی هر فایل سایتمپ + آخرین آدرس‌های
  // قابل‌درخواست. سکشن‌ها با کش ساعتی خوانده می‌شوند، پس هزینه‌ی اضافه ندارد.
  const sitemapSections = await Promise.all(
    SITEMAP_SECTIONS.map(async (section) => ({
      key: section.key,
      label: section.label,
      path: `/sitemaps/${section.key}.xml`,
      count: (await buildSitemapSection(section.key).catch(() => [])).length,
    })),
  );
  const latestIndexableUrls = sitemapEntries
    .filter((entry) => /\/(blog|ideas)\//.test(entry.url))
    .sort((a, b) => (b.lastModified?.getTime() ?? 0) - (a.lastModified?.getTime() ?? 0))
    .slice(0, 8)
    .map((entry) => {
      const path = entry.url.startsWith(siteUrl) ? entry.url.slice(siteUrl.length) : entry.url;
      const kind = path.includes("/category/")
        ? "دسته"
        : path.startsWith("/blog/")
          ? "مقاله"
          : "نمونه‌کار";
      return { url: entry.url, label: decodeURIComponent(path), kind };
    });

  // داده‌ی تب «سلامت سئو»: هر آیتم با همان فیلدهایی که در نتایج گوگل دیده
  // می‌شود. گزارش در `src/lib/seo-health.ts` و روی سرور محاسبه می‌شود تا
  // کامپوننت فقط فیلتر/نمایش کند.
  const healthPortfolioRows = await db
    .select({
      id: portfolioItems.id,
      title: portfolioItems.title,
      slug: portfolioItems.slug,
      summary: portfolioItems.summary,
      description: portfolioItems.description,
      coverImage: portfolioItems.coverImage,
      tags: portfolioItems.tags,
      categoryId: portfolioItems.categoryId,
      isPublished: portfolioItems.isPublished,
      updatedAt: portfolioItems.updatedAt,
    })
    .from(portfolioItems)
    .catch(() => []);

  const healthRows: SeoAuditRow[] = [
    ...healthPortfolioRows
      .filter((row) => row.isPublished)
      .map((row) => {
        const categoryName = categoryNameById(taxonomyCategories, row.categoryId);
        return {
          id: row.id,
          kind: "portfolio" as const,
          title: row.title,
          slug: row.slug,
          path: `/ideas/${row.slug}`,
          editHref: `/admin/templates?edit=${row.id}`,
          metaTitle: "",
          metaDescription: "",
          description: row.summary || row.description,
          coverImage: row.coverImage,
          tags: resolvePortfolioTags(row.tags, categoryName, tagRules),
          categoryName,
          updatedAt: row.updatedAt,
        };
      }),
    ...blogRows
      .filter((row) => row.isPublished)
      .map((row) => ({
        id: row.id,
        kind: "post" as const,
        title: row.title,
        slug: row.slug,
        path: `/blog/${row.slug}`,
        editHref: `/admin/blog/${row.id}`,
        metaTitle: row.seoTitle,
        metaDescription: row.metaDescription,
        description: row.excerpt,
        coverImage: row.coverImage,
        tags: row.keywords,
        categoryName: "",
        updatedAt: row.updatedAt,
      })),
  ];
  const health = auditSeoRows(healthRows);

  const { tab: tabParam } = await searchParams;
  const tab = TABS.find((item) => item.key === tabParam)?.key ?? "overview";

  // متن قابل‌ویرایش ادیتور = متن ذخیره‌شده، وگرنه خروجی استاندارد. عمداً خروجی
  // «بستن کامل» اینجا نشان داده نمی‌شود؛ وگرنه مالک با یک ذخیره در حالت اضطراری،
  // متن اصلی را با `Disallow: /` جایگزین می‌کرد و بعد از بازکردن سایت هم همان
  // می‌ماند. سوییچ اضطراری مستقل از این متن است.
  const standardRobotsText = defaultRobotsText(siteUrl, { ...robots, blockAll: false });
  const robotsText = normalizeRobotsText(settings.seoRobotsText) || standardRobotsText;
  // متن مؤثری که همین حالا در /robots.txt سرو می‌شود (سوییچ blockAll اولویت دارد).
  const effectiveRobotsText = buildRobotsTxt(settings.seoRobotsText, robots, siteUrl);

  return (
    <div className="@container space-y-4">
      <div className="glass card p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-xl font-black text-[var(--text-primary)]">سئو و ایندکس</h1>
            <p className="mt-1 max-w-3xl text-xs leading-6 text-[var(--text-secondary)]">
              مدیریت متای همه‌ی صفحات، نقشه‌ی کلمات کلیدی، تأیید مالکیت گوگل/بینگ، IndexNow و
              robots.txt — جدا از تنظیمات عمومی سایت.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <a
              href="/sitemap.xml"
              target="_blank"
              rel="noreferrer"
              className="rounded-lg bg-[var(--glass-soft-bg)] px-3 py-1.5 text-[11px] font-bold text-[var(--text-secondary)] hover:bg-[var(--surface-hover)]"
            >
              sitemap.xml
            </a>
            <a
              href="/robots.txt"
              target="_blank"
              rel="noreferrer"
              className="rounded-lg bg-[var(--glass-soft-bg)] px-3 py-1.5 text-[11px] font-bold text-[var(--text-secondary)] hover:bg-[var(--surface-hover)]"
            >
              robots.txt
            </a>
          </div>
        </div>

        <div className="mt-4 -mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
          {TABS.map((item) => (
            <Link
              key={item.key}
              href={`/admin/seo?tab=${item.key}`}
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                tab === item.key
                  ? "brand-gradient text-[var(--text-invert)]"
                  : "bg-[var(--glass-soft-bg)] text-[var(--text-secondary)] hover:bg-[var(--surface-hover)]"
              }`}
            >
              <Icon src={item.icon} size={15} />
              {item.label}
            </Link>
          ))}
        </div>
      </div>

      {/* ============================ نمای کلی ============================ */}
      {tab === "overview" && (
        <SeoOverview
          pages={auditPages}
          targetCount={targets.length}
          duplicateQueries={duplicateQueries}
          filesCount={files.length}
          metaGoogle={metaGoogle}
          metaBing={metaBing}
          indexNowCustom={Boolean(panelIndexNowKey)}
          indexNowAutoSubmit={settings.indexNowAutoSubmit !== false}
          redirectCount={redirectRules.filter((rule) => rule.enabled).length}
          robotsBlockAll={robots.blockAll}
          sitemapCount={sitemapEntries.length}
          blogTotal={publishedPosts.length}
          blogMissingMeta={blogMissingMeta}
        />
      )}

      {/* ========================= سلامت سئو ========================= */}
      {tab === "health" && (
        <SeoHealthReport items={health.items} summary={health.summary} />
      )}

      {/* ======================= چک‌لیست گوگل ======================= */}
      {tab === "gsc" && (
        <SeoGoogleChecklist
          siteUrl={siteUrl}
          sections={sitemapSections}
          latestUrls={latestIndexableUrls}
          robotsBlockAll={robots.blockAll}
          metaGoogle={metaGoogle}
          metaBing={metaBing}
          indexNowAutoSubmit={settings.indexNowAutoSubmit !== false}
        />
      )}

      {/* =========================== متای صفحات =========================== */}
      {tab === "pages" && (
        <FeedbackForm
          action={saveSeoPagesAction}
          label="ذخیره متای صفحات"
          className="space-y-4"
        >
          <SeoPagesEditor
            savedPages={savedPages}
            targets={targets}
            siteName={settings.siteName || "ZeNOxWeb"}
            siteUrl={siteUrl}
            defaultOgImage={defaultOgImage}
          />
          <div className="glass card flex flex-wrap items-center gap-3 p-4">
            <button type="submit" className="btn btn-primary">
              ذخیره متای صفحات
            </button>
            <p className="text-[11px] text-[var(--text-tertiary)]">
              بعد از ذخیره، متای همه‌ی مسیرهای عمومی و کارت شبکه‌های اجتماعی بلافاصله تازه می‌شود.
            </p>
          </div>
        </FeedbackForm>
      )}

      {/* ======================== نقشه‌ی کلمات ======================== */}
      {tab === "keywords" && (
        <FeedbackForm
          action={saveSeoKeywordMapAction}
          label="ذخیره نقشه‌ی کلمات کلیدی"
          className="space-y-4"
        >
          <SeoKeywordMap targets={targets} />
          <div className="glass card flex flex-wrap items-center gap-3 p-4">
            <button type="submit" className="btn btn-primary">
              ذخیره نقشه‌ی کلمات
            </button>
            <p className="text-[11px] text-[var(--text-tertiary)]">
              عبارت‌ها خودکار به کلیدواژه‌های متای صفحه‌ی مقصد اضافه می‌شوند؛ نیازی به کپی دستی نیست.
            </p>
          </div>
        </FeedbackForm>
      )}

      {/* =================== دسته‌بندی نمونه‌کارها =================== */}
      {tab === "taxonomy" && (
        <FeedbackForm
          action={savePortfolioTaxonomyAction}
          label="ذخیره دسته‌بندی نمونه‌کارها"
          className="space-y-4"
        >
          <SeoPortfolioTaxonomy
            categories={taxonomyCategories}
            rules={tagRules}
            counts={categoryCounts}
            uncategorized={uncategorizedCount}
            totalItems={livePortfolio.length}
          />
          <div className="glass card space-y-2 p-4">
            <div className="flex flex-wrap items-center gap-3">
              <button type="submit" className="btn btn-primary">
                ذخیره دسته‌ها و قواعد تگ
              </button>
              <p className="text-[11px] text-[var(--text-tertiary)]">
                بعد از ذخیره، تگ‌های همه‌ی نمونه‌کارهای قبلی، متای آرشیو دسته‌ها و سایتمپ فوراً تازه
                می‌شوند.
              </p>
            </div>
            {missingCoverCount > 0 && (
              <p className="rounded-lg bg-amber-50 px-3 py-2 text-[11px] leading-5 text-amber-800 dark:bg-amber-500/10 dark:text-amber-300">
                <span className="font-bold">نکته‌ی سئو:</span> {toFa(missingCoverCount)} نمونه‌کار
                منتشرشده کاور تصویری ندارد؛ پیش‌نمایش لینک آن‌ها در گوگل/تلگرام همان کارت برند
                می‌شود. برای بهترین نتیجه، عکس اصلی هر نمونه‌کار را از فرم نمونه‌کارها آپلود کن.
              </p>
            )}
          </div>
        </FeedbackForm>
      )}

      {/* ====================== تأیید و IndexNow ====================== */}
      {tab === "verification" && (
        <SeoVerificationSection
          googleSiteVerification={settings.googleSiteVerification}
          bingSiteVerification={settings.bingSiteVerification}
          files={files}
          indexNowKey={effectiveIndexNowKey}
          indexNowCustom={Boolean(panelIndexNowKey)}
          indexNowAutoSubmit={settings.indexNowAutoSubmit !== false}
          siteUrl={siteUrl}
        />
      )}

      {/* ======================== ریدایرکت‌ها ======================== */}
      {tab === "redirects" && (
        <FeedbackForm
          action={saveSeoRedirectsAction}
          label="ذخیره ریدایرکت‌ها"
          className="space-y-4"
        >
          <SeoRedirectsEditor rules={redirectRules} />
          <div className="glass card flex flex-wrap items-center gap-3 p-4">
            <button type="submit" className="btn btn-primary">
              ذخیره ریدایرکت‌ها
            </button>
            <p className="text-[11px] text-[var(--text-tertiary)]">
              بعد از ذخیره، حداکثر ۲۰ ثانیه (تا تازه‌شدن کش proxy) روی سایت اعمال می‌شود.
            </p>
          </div>
        </FeedbackForm>
      )}

      {/* ======================= robots و سایتمپ ======================= */}
      {tab === "robots" && (
        <div className="@container space-y-4">
          <FeedbackForm
            action={saveSeoRobotsAction}
            label="ذخیره robots.txt"
            className="glass card space-y-4 p-6"
          >
            <div>
              <h2 className="text-sm font-bold text-[var(--text-primary)]">متن کامل robots.txt</h2>
              <p className="mt-1 max-w-3xl text-[11px] leading-6 text-[var(--text-tertiary)]">
                همه‌ی محتوای فایل قابل تغییر است — هر User-agent، هر Allow/Disallow و هر دستور
                سفارشی. متن ذخیره‌شده عیناً در <span dir="ltr" className="font-mono">/robots.txt</span>{" "}
                سرو می‌شود؛ فیلد خالی = خروجی استاندارد. سوییچ قرمز پایین در هر حالت بر متن اولویت دارد.
              </p>
            </div>

            <label className="flex cursor-pointer items-start gap-2 rounded-lg border border-rose-200 bg-rose-50/60 p-3 text-xs dark:border-rose-500/30 dark:bg-rose-500/10">
              <input type="checkbox" name="robotsBlockAll" defaultChecked={robots.blockAll} className="mt-0.5" />
              <span>
                <span className="font-bold text-rose-700 dark:text-rose-300">
                  بستن کامل سایت برای همه‌ی خزنده‌ها
                </span>
                <span className="block text-[11px] leading-5 text-rose-700/80 dark:text-rose-200/80">
                  این گزینه را فقط در زمان تعمیرات/پیش‌از‌انتشار روشن کن. تا وقتی روشن است، گوگل و
                  بینگ هیچ صفحه‌ای را نمی‌بینند.
                </span>
              </span>
            </label>

            <RobotsTextEditor defaultValue={robotsText} defaultText={standardRobotsText} />

            <div className="flex flex-wrap items-center gap-3">
              <button type="submit" className="btn btn-primary">
                ذخیره robots.txt
              </button>
              <p className="text-[11px] text-[var(--text-tertiary)]">
                خروجی بلافاصله تازه می‌شود؛ کش robots.txt پنج‌دقیقه‌ای است.
              </p>
            </div>
          </FeedbackForm>

          {/* این دور — تست دسترسی خزنده روی متن مؤثر robots */}
          <RobotsAccessTester text={effectiveRobotsText} />

          <div className="glass card space-y-3 p-6">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h2 className="text-sm font-bold text-[var(--text-primary)]">نقشه‌ی سایت</h2>
                <p className="mt-1 text-[11px] leading-6 text-[var(--text-tertiary)]">
                  سایتمپ یک فهرست (index) است و هر بخش فایل مستقل خودش را دارد: صفحات ثابت، وبلاگ،
                  نمونه‌کارها و دسته‌بندی نمونه‌کارها. همین آدرس <span dir="ltr" className="font-mono">
                    /sitemap.xml
                  </span>{" "}
                  را در Search Console ثبت کن؛ خطای یک بخش بقیه را خراب نمی‌کند.
                </p>
              </div>
              <span className="rounded-full bg-[var(--brand-soft)] px-3 py-1 text-[11px] font-bold text-[var(--brand)]">
                {toFa(sitemapEntries.length)} آدرس
              </span>
            </div>
            <div className="flex flex-wrap gap-2">
              <a href="/sitemap.xml" target="_blank" rel="noreferrer" className="btn btn-ghost px-3 py-2 text-xs">
                مشاهده sitemap.xml
              </a>
              <a href="/robots.txt" target="_blank" rel="noreferrer" className="btn btn-ghost px-3 py-2 text-xs">
                مشاهده robots.txt
              </a>
              <a
                href="/sitemaps/pages.xml"
                target="_blank"
                rel="noreferrer"
                className="btn btn-ghost px-3 py-2 text-xs"
              >
                صفحات ثابت
              </a>
              <a
                href="/sitemaps/blog.xml"
                target="_blank"
                rel="noreferrer"
                className="btn btn-ghost px-3 py-2 text-xs"
              >
                وبلاگ
              </a>
              <a
                href="/sitemaps/ideas.xml"
                target="_blank"
                rel="noreferrer"
                className="btn btn-ghost px-3 py-2 text-xs"
              >
                نمونه‌کارها
              </a>
              <a
                href="/sitemaps/categories.xml"
                target="_blank"
                rel="noreferrer"
                className="btn btn-ghost px-3 py-2 text-xs"
              >
                دسته‌بندی‌ها
              </a>
              <Link href="/admin/seo?tab=verification" className="btn btn-ghost px-3 py-2 text-xs">
                ارسال سایتمپ به IndexNow
              </Link>
            </div>
          </div>
        </div>
      )}

      {/* ========================= سئوی خدمات ========================= */}
      {tab === "services" && <ServicesSection services={servicesContent} mode="seo" />}

      {/* ========================== پیش‌فرض‌ها ========================== */}
      {tab === "defaults" && (
        <FeedbackForm
          action={saveSeoDefaultsAction}
          label="ذخیره پیش‌فرض‌های سئو"
          className="glass card grid gap-4 p-6 @4xl:grid-cols-2"
        >
          <div className="@4xl:col-span-2">
            <h2 className="text-sm font-bold text-[var(--text-primary)]">پیش‌فرض‌های سایت</h2>
            <p className="mt-1 max-w-3xl text-[11px] leading-6 text-[var(--text-tertiary)]">
              این مقادیر مبنای صفحه‌ی اصلی و fallback صفحات دیگرند. اگر در تب «متای صفحات» عنوان یا
              توضیح اختصاصی بنویسی، همان اولویت دارد.
            </p>
          </div>

          <div className="@4xl:col-span-2">
            <label className="label" htmlFor="seoTitle">
              عنوان پیش‌فرض سایت (Title)
            </label>
            <input
              id="seoTitle"
              name="seoTitle"
              className="input"
              defaultValue={settings.seoTitle}
              placeholder="زنوکس وب | طراحی وبسایت حرفه‌ای و سایت اختصاصی"
            />
          </div>

          <div className="@4xl:col-span-2">
            <label className="label" htmlFor="seoDescription">
              توضیح متای پیش‌فرض (Meta Description)
            </label>
            <textarea
              id="seoDescription"
              name="seoDescription"
              className="input min-h-24"
              defaultValue={settings.seoDescription}
              placeholder="توضیح کوتاه و جذاب درباره سایت که زیر عنوان در نتایج گوگل نمایش داده می‌شود."
            />
          </div>

          <div className="@4xl:col-span-2">
            <label className="label" htmlFor="seoKeywords">
              کلیدواژه‌های عمومی (با کاما جدا کن)
            </label>
            <textarea
              id="seoKeywords"
              name="seoKeywords"
              className="input min-h-20"
              dir="rtl"
              defaultValue={settings.seoKeywords.join(", ")}
              placeholder="طراحی سایت, طراحی سایت اختصاصی, طراحی لوگو"
            />
            <p className="mt-1 text-[11px] text-[var(--text-tertiary)]">
              این کلیدواژه‌ها به متای صفحه‌ی اصلی اضافه می‌شوند.
            </p>
          </div>

          <div>
            <label className="label" htmlFor="seoOgImage">
              تصویر پیش‌فرض اشتراک‌گذاری (OG)
            </label>
            <input
              id="seoOgImage"
              name="seoOgImage"
              className="input text-xs"
              dir="ltr"
              defaultValue={settings.seoOgImage}
              placeholder={DEFAULT_OG_IMAGE}
            />
            <p className="mt-1 text-[11px] text-[var(--text-tertiary)]">
              خالی = کارت ۱۲۰۰×۶۳۰ برند. آدرس داخلی (`/uploads/…`) یا https.
            </p>
          </div>

          <div>
            <label className="label" htmlFor="seoTwitterHandle">
              هندل توییتر/ایکس (اختیاری)
            </label>
            <input
              id="seoTwitterHandle"
              name="seoTwitterHandle"
              className="input text-xs"
              dir="ltr"
              defaultValue={settings.seoTwitterHandle}
              placeholder="@zenoxweb"
            />
            <p className="mt-1 text-[11px] text-[var(--text-tertiary)]">
              در کارت توییتر به‌صورت `twitter:site` و `twitter:creator` استفاده می‌شود.
            </p>
          </div>

          <div className="@4xl:col-span-2 flex flex-wrap items-center gap-3">
            <button type="submit" className="btn btn-primary">
              ذخیره پیش‌فرض‌ها
            </button>
            <p className="text-[11px] text-[var(--text-tertiary)]">
              تغییر این‌ها روی همه‌ی صفحاتی که متن اختصاصی ندارند اثر می‌گذارد.
            </p>
          </div>
        </FeedbackForm>
      )}
    </div>
  );
}
