import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import PortfolioCard from "@/components/PortfolioCard";
import { Reveal, StaggerGroup, StaggerItem } from "@/components/motion/primitives";
import { getPublishedPortfolio } from "@/lib/queries-v2";
import { getSettings } from "@/lib/settings";
import {
  parsePortfolioCategories,
  publicCategories,
  type PortfolioCategory,
} from "@/lib/portfolio-taxonomy";
import { PORTFOLIO_KIND_LABELS, type PortfolioKind } from "@/lib/portfolio-kinds";
import { toFa } from "@/lib/format";
import { decodeRouteParam } from "@/lib/route-params";
import { absoluteUrl, breadcrumbJsonLd, itemListJsonLd } from "@/lib/structured-data";
import {
  DEFAULT_OG_IMAGE,
  clampMetaTitle,
  ensureMetaDescription,
  jsonLdHtml,
  stripBrandSuffix,
} from "@/lib/seo";
import { isGradientCover } from "@/components/CoverImage";

/**
 * آرشیو یک دسته‌ی نمونه‌کار — `/ideas/category/<slug>`
 *
 * چرا این صفحه لازم بود؟ جستجوهایی مثل «سایت رزومه» یا «ربات تلگرام فروش» به یک
 * صفحه‌ی تجمیعی نیاز دارند؛ صفحه‌ی /ideas همه‌ی پروژه‌ها را قاطی می‌کند و
 * نمونه‌کار تک هم فقط یک پروژه را نشان می‌دهد. این آرشیو:
 *  - عنوان/توضیح/canonical اختصاصی دارد و در سایتمپ می‌آید؛
 *  - JSON-LD از نوع CollectionPage + ItemList + Breadcrumb می‌دهد؛
 *  - به بقیه‌ی دسته‌ها لینک داخلی می‌دهد (کشف بهتر و رتبه‌ی بالاتر).
 *
 * دسته‌ی خاموش/ناموجود → 404؛ دسته‌ی فعال ولی بدون آیتم → صفحه‌ی ۲۰۰ با
 * noindex (در سایتمپ هم نمی‌آید).
 */

type Params = Promise<{ slug: string }>;

async function resolveCategory(rawSlug: string): Promise<{
  category: PortfolioCategory | null;
  categories: PortfolioCategory[];
  settings: Awaited<ReturnType<typeof getSettings>> | null;
  items: Awaited<ReturnType<typeof getPublishedPortfolio>>;
}> {
  const slug = decodeRouteParam(rawSlug);
  const [settings, items] = await Promise.all([
    getSettings().catch(() => null),
    getPublishedPortfolio().catch(() => []),
  ]);
  const categories = publicCategories(parsePortfolioCategories(settings?.portfolioCategories));
  const category = categories.find((row) => row.slug === slug) ?? null;
  return { category, categories, settings, items };
}

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { category, items, settings } = await resolveCategory((await params).slug);
  if (!category) {
    // دسته‌ی ناموجود: بدون هیچ متاتگ ایندکس‌پذیر (notFound در خود صفحه می‌آید).
    return { title: "دسته پیدا نشد", robots: { index: false, follow: false } };
  }
  const brand = settings?.siteName || "ZeNOxWeb";
  const categoryItems = items.filter((item) => item.categoryId === category.id);
  const count = categoryItems.length;
  // این دور — دسته‌ی خالی دیگر صفحه‌ی ۲۰۰ + noindex نمی‌سازد؛ همان ۴۰۴
  // واقعی صفحه در ادامه برمی‌گردد. صفحه‌ی نازک قابل‌خزش، منبع آن هفت آدرس
  // «Excluded by noindex» در Search Console بود و در سایت‌مپ هم نمی‌آمد
  // (ناسازگاری سیگنال). اکنون هر دو یکسان‌اند: بدون آیتم = بدون صفحه.
  if (count === 0) {
    return { title: "دسته پیدا نشد", robots: { index: false, follow: false } };
  }
  // قالب عنوان ریشه خودش « | برند» را اضافه می‌کند؛ نوشتن برند این‌جا باعث
  // «… | ZeNOxWeb | ZeNOxWeb» می‌شد (همان باگی که برای مقالات رفع شده بود).
  // ترتیب اولویت: متای اختصاصی همین دسته (از پنل سئو) → عنوان/توضیح خودکار.
  // عنوان ذخیره‌شده ممکن است خودش با «| برند» تمام شده باشد؛ یک‌بار حذف
  // می‌شود تا قالب ریشه برند را دوباره و فقط یک‌بار اضافه کند.
  const title = clampMetaTitle(
    stripBrandSuffix(category.metaTitle.trim() || `${category.name} | نمونه‌کار`, brand),
    Math.max(24, 60 - ` | ${brand}`.length),
  );
  // «اختصاصی» یعنی عین متن مالک: توضیح دستی فقط به ۱۶۰ کاراکتر بریده می‌شود
  // و جمله‌ی تکمیلی خودکار به آن اضافه نمی‌شود (برخلاف متن خودکار پایین).
  const customDescription = category.metaDescription.trim();
  const description = customDescription
    ? ensureMetaDescription(customDescription, "")
    : ensureMetaDescription(
        category.description ||
          `نمونه‌کارهای ${category.name} توسط استودیو ${brand}؛ پروژه‌های اجراشده با توضیح و تصویر.`,
        `برای پروژه مشابه «${category.name}» با استودیو ${brand} در تماس باشید.`,
      );
  const canonical = `/ideas/category/${category.slug}`;
  // تصویر اشتراک‌گذاری: عکس اصلی اولین پروژه‌ی همین دسته (تصویر واقعی، نه
  // گرادیان CSS). اگر هیچ پروژه‌ای عکس نداشت، کارت برند ۱۲۰۰×۶۳۰ می‌آید.
  const cover = categoryItems.find(
    (item) => item.coverImage && !isGradientCover(item.coverImage),
  )?.coverImage;
  const shareImage = settings?.seoOgImage || (cover ? absoluteUrl(cover) : DEFAULT_OG_IMAGE);
  return {
    title,
    description,
    alternates: { canonical },
    robots: { index: true, follow: true },
    openGraph: {
      type: "website",
      locale: "fa_IR",
      siteName: brand,
      title,
      description,
      url: absoluteUrl(canonical),
      images: [
        cover
          ? { url: shareImage, alt: category.name }
          : { url: shareImage, width: 1200, height: 630, alt: title },
      ],
    },
    twitter: { card: "summary_large_image", title, description, images: [shareImage] },
  };
}

export default async function PortfolioCategoryPage({ params }: { params: Params }) {
  const { category, categories, items } = await resolveCategory((await params).slug);
  if (!category) notFound();

  const shown = items.filter((item) => item.categoryId === category.id);
  // این دور — دسته‌ی بدون آیتم صفحه ندارد (نه ۲۰۰ نازک با noindex).
  if (shown.length === 0) notFound();
  // لینک «دسته‌های دیگر» فقط به دسته‌هایی برود که واقعاً صفحه دارند؛ وگرنه
  // کاربر/خزنده به ۴۰۴ می‌رسد.
  const others = categories.filter(
    (row) => row.id !== category.id && items.some((item) => item.categoryId === row.id),
  );
  const kindLabel = category.kind ? PORTFOLIO_KIND_LABELS[category.kind as PortfolioKind] : "";

  const listJsonLd = {
    "@context": "https://schema.org",
    "@type": "CollectionPage",
    name: `${category.name} — نمونه‌کارها`,
    ...(category.description ? { description: category.description } : {}),
    url: absoluteUrl(`/ideas/category/${category.slug}`),
    ...(kindLabel ? { about: kindLabel } : {}),
    mainEntity: itemListJsonLd(
      `نمونه‌کارهای ${category.name}`,
      shown.map((item) => ({ name: item.title, path: `/ideas/${item.slug}` })),
    ),
  };
  const breadcrumbJson = breadcrumbJsonLd([
    { name: "خانه", path: "/" },
    { name: "نمونه‌کارها", path: "/ideas" },
    { name: category.name, path: `/ideas/category/${category.slug}` },
  ]);

  return (
    <div className="space-y-8 pt-4">
      <script
        type="application/ld+json"
        suppressHydrationWarning
        dangerouslySetInnerHTML={{ __html: jsonLdHtml([listJsonLd, breadcrumbJson]) }}
      />

      <header className="space-y-3">
        <nav aria-label="مسیر" className="flex flex-wrap items-center gap-1 text-[11px] text-[var(--text-tertiary)]">
          <Link href="/" className="hover:text-[var(--brand)]">
            خانه
          </Link>
          <span aria-hidden>/</span>
          <Link href="/ideas" className="hover:text-[var(--brand)]">
            نمونه‌کارها
          </Link>
          <span aria-hidden>/</span>
          <span className="text-[var(--text-secondary)]">{category.name}</span>
        </nav>
        <p className="eyebrow">{kindLabel || "نمونه‌کار"}</p>
        <h1 className="display text-3xl text-[var(--text-primary)] md:text-4xl">
          نمونه‌کارهای {category.name}
        </h1>
        {category.description && (
          <p className="max-w-2xl text-sm leading-8 text-[var(--text-secondary)]">
            {category.description}
          </p>
        )}
        <p className="text-[11px] text-[var(--text-tertiary)]">
          {shown.length > 0
            ? `${toFa(shown.length)} پروژه در این دسته`
            : "هنوز پروژه‌ای در این دسته منتشر نشده است."}
        </p>
      </header>

      {shown.length > 0 ? (
        <StaggerGroup className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {shown.map((item, index) => (
            <StaggerItem key={item.id} className="relative">
              <span className="stat-number absolute -top-5 right-0 text-xs text-[var(--text-tertiary)]">
                {toFa(String(index + 1).padStart(2, "0"))}
              </span>
              <PortfolioCard item={item} gallery={item.gallery} />
            </StaggerItem>
          ))}
        </StaggerGroup>
      ) : (
        <Reveal className="card rounded-lg border border-dashed border-[var(--border-strong)] p-10 text-center text-sm text-[var(--text-secondary)]">
          به‌زودی نمونه‌کارهای این دسته اینجا منتشر می‌شوند. می‌توانی همه‌ی نمونه‌کارها را ببینی.
          <div className="mt-4">
            <Link href="/ideas" className="btn btn-ghost text-xs">
              همه‌ی نمونه‌کارها
            </Link>
          </div>
        </Reveal>
      )}

      {/* لینک داخلی به بقیه‌ی دسته‌ها — هم برای کاربر، هم برای کشف بهتر توسط گوگل */}
      {others.length > 0 && (
        <section className="space-y-2 border-t border-[var(--border-subtle)] pt-6">
          <h2 className="text-xs font-black text-[var(--text-secondary)]">دسته‌های دیگر</h2>
          <div className="flex flex-wrap gap-2">
            {others.map((row) => (
              <Link
                key={row.id}
                href={`/ideas/category/${encodeURIComponent(row.slug)}`}
                className="rounded-sm border border-[var(--border-subtle)] px-3 py-1.5 text-xs text-[var(--text-secondary)] transition hover:border-[var(--brand)] hover:text-[var(--brand)]"
              >
                {row.name}
              </Link>
            ))}
          </div>
        </section>
      )}

      <Reveal as="section" className="rounded-lg bg-[var(--text-primary)] px-5 py-10 text-center sm:px-8">
        <h2 className="display mx-auto max-w-2xl text-balance text-2xl text-[var(--text-invert)] sm:text-3xl">
          پروژه‌ای شبیه این‌ها می‌خواهی؟
        </h2>
        <Link
          href="/consultation"
          className="btn mt-5 !border-[var(--bg-base)] !bg-[var(--bg-base)] !px-8 !py-3 text-sm !text-[var(--text-primary)] hover:!border-[var(--brand)] hover:!bg-[var(--brand)] hover:!text-[var(--text-invert)]"
        >
          درخواست مشاوره رایگان
        </Link>
      </Reveal>
    </div>
  );
}
