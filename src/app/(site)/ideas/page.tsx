import type { Metadata } from "next";
import Link from "next/link";
import CopyPageHeader from "@/components/CopyPageHeader";
import PortfolioCard from "@/components/PortfolioCard";
import { Reveal, StaggerGroup, StaggerItem } from "@/components/motion/primitives";
import { getPublishedPortfolio } from "@/lib/queries-v2";
import { PORTFOLIO_KINDS, PORTFOLIO_KIND_LABELS, type PortfolioKind } from "@/lib/portfolio-kinds";
import { toFa } from "@/lib/format";
import { getSettings } from "@/lib/settings";
import { buildPageMetadata, jsonLdHtml } from "@/lib/seo";
import { absoluteUrl, breadcrumbJsonLd, itemListJsonLd } from "@/lib/structured-data";
import { parsePortfolioCategories, publicCategories } from "@/lib/portfolio-taxonomy";

// نسخه ۲.۶ — ایستا با ISR: داده نمونه‌کارها کش ساعتی دارد؛ فیلتر kind فقط
// رندر سمت سرور لیست کش‌شده است (بدون کوئری اضافه). تغییر ادمین فوری اعمال می‌شود.
// نسخه ۳.۲ — متادیتا از تب سئوی پنل تنظیمات می‌آید.

export async function generateMetadata(): Promise<Metadata> {
  return buildPageMetadata("ideas", await getSettings());
}

type SearchParams = Promise<{ kind?: string }>;

export default async function IdeasPage({ searchParams }: { searchParams: SearchParams }) {
  const { kind } = await searchParams;
  const settings = await getSettings();
  const items = await getPublishedPortfolio();
  const kinds = PORTFOLIO_KINDS;
  const shown = kind && kinds.includes(kind as PortfolioKind) ? items.filter((i) => i.kind === kind) : items;
  // دسته‌های فعال با آرشیو خودشان — لینک داخلی دائمی به صفحات دسته (سئو) و
  // یک مسیر ساده‌تر برای مشتری: «چیزی شبیه سایت رزومه می‌خواهم».
  const categories = publicCategories(parsePortfolioCategories(settings.portfolioCategories))
    .map((category) => ({
      ...category,
      count: items.filter((item) => item.categoryId === category.id).length,
    }))
    .filter((category) => category.count > 0);

  // نسخه ۳.۵ — CollectionPage + ItemList تا گوگل فهرست نمونه‌کارها را بشناسد
  // و لینک‌های داخلی هر پروژه را در زنجیره‌ی خزش بهتر ببیند.
  const listJsonLd = {
    ...itemListJsonLd(
      "نمونه‌کارهای ZeNOxWeb",
      items.map((item) => ({ name: item.title, path: `/ideas/${item.slug}` })),
    ),
    url: absoluteUrl("/ideas"),
  };
  const breadcrumbJson = breadcrumbJsonLd([
    { name: "خانه", path: "/" },
    { name: "نمونه‌کارها", path: "/ideas" },
  ]);

  return (
    <div className="space-y-10">
      <script
        type="application/ld+json"
        suppressHydrationWarning
        dangerouslySetInnerHTML={{ __html: jsonLdHtml([listJsonLd, breadcrumbJson]) }}
      />
      {/* نسخه ۲.۱۰ — متن سربرگ از پنل تنظیمات قابل‌ویرایش است */}
      <CopyPageHeader settings={settings} page="ideas" />

      {/* فیلتر نوع پروژه — چیپ‌های خطی */}
      <Reveal className="flex flex-wrap gap-2">
        <Link
          href="/ideas"
          className={`rounded-sm border px-3 py-1.5 text-xs font-bold transition ${
            !kind
              ? "border-[var(--text-primary)] bg-[var(--text-primary)] text-[var(--text-invert)]"
              : "border-[var(--border-subtle)] text-[var(--text-secondary)] hover:border-[var(--text-primary)]"
          }`}
        >
          همه
        </Link>
        {kinds.map((k) => (
          <Link
            key={k}
            href={`/ideas?kind=${k}`}
            className={`rounded-sm border px-3 py-1.5 text-xs font-bold transition ${
              kind === k
                ? "border-[var(--text-primary)] bg-[var(--text-primary)] text-[var(--text-invert)]"
                : "border-[var(--border-subtle)] text-[var(--text-secondary)] hover:border-[var(--text-primary)]"
            }`}
          >
            {PORTFOLIO_KIND_LABELS[k]}
          </Link>
        ))}
      </Reveal>

      {/* آرشیو دسته‌ها — فقط دسته‌های دارای نمونه‌کار منتشرشده */}
      {categories.length > 0 && (
        <Reveal as="section" className="space-y-2">
          <h2 className="text-xs font-black text-[var(--text-secondary)]">بر اساس دسته‌بندی</h2>
          <div className="flex flex-wrap gap-2">
            {categories.map((category) => (
              <Link
                key={category.id}
                href={`/ideas/category/${encodeURIComponent(category.slug)}`}
                className="rounded-sm border border-[var(--border-subtle)] px-3 py-1.5 text-xs text-[var(--text-secondary)] transition hover:border-[var(--brand)] hover:text-[var(--brand)]"
              >
                {category.name} ({toFa(category.count)})
              </Link>
            ))}
          </div>
        </Reveal>
      )}

      {shown.length > 0 ? (
        <StaggerGroup className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {shown.map((item, i) => (
            <StaggerItem key={item.id} className="relative">
              <span className="stat-number absolute -top-5 right-0 text-xs text-[var(--text-tertiary)]">
                {toFa(String(i + 1).padStart(2, "0"))}
              </span>
              {/* نسخه ۲.۰.۳ — گالری به کارت پاس داده می‌شود تا badge تعداد عکس
                  و hover preview چندعکسی داشته باشد. */}
              <PortfolioCard item={item} gallery={item.gallery} />
            </StaggerItem>
          ))}
        </StaggerGroup>
      ) : (
        <Reveal className="card rounded-lg border border-dashed border-[var(--border-strong)] p-10 text-center text-sm text-[var(--text-secondary)]">
          هنوز نمونه‌کاری در این دسته منتشر نشده — اما همین امروز می‌توانی پروژه‌ات را شروع کنی.
        </Reveal>
      )}

      {/* CTA مشاوره */}
      <Reveal as="section" className="rounded-lg bg-[var(--text-primary)] px-5 py-12 text-center sm:px-10">
        <h2 className="display mx-auto max-w-2xl text-balance text-2xl text-[var(--text-invert)] sm:text-3xl">
          چیزی شبیه این‌ها می‌خواهی؟
        </h2>
        <p className="mx-auto mt-3 max-w-xl text-sm leading-8 text-[var(--text-invert)] opacity-80">
          یک جلسه مشاوره رایگان تنظیم کن؛ درباره ایده‌ات حرف می‌زنیم و مسیر اجرا را مشخص می‌کنیم.
        </p>
        <Link
          href="/consultation"
          className="btn mt-6 !border-[var(--bg-base)] !bg-[var(--bg-base)] !px-8 !py-3 text-base !text-[var(--text-primary)] hover:!border-[var(--brand)] hover:!bg-[var(--brand)] hover:!text-[var(--text-invert)]"
        >
          درخواست مشاوره رایگان
        </Link>
      </Reveal>
    </div>
  );
}
