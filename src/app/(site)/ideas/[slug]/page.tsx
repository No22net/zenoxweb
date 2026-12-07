import type { Metadata } from "next";
import Link from "next/link";
import { notFound, permanentRedirect } from "next/navigation";
import HeroGallery from "@/components/HeroGallery";
import ImageGallery from "@/components/ImageGallery";
import PortfolioBlocks from "@/components/PortfolioBlocks";
import { ArrowLink } from "@/components/editorial";
import { Reveal } from "@/components/motion/primitives";
import { getPortfolioBySlug } from "@/lib/queries-v2";
import { PORTFOLIO_KIND_LABELS, type PortfolioKind } from "@/lib/portfolio-kinds";
import { daysWithUs, faDate, isSupportActive, helperNow } from "@/lib/format";
import { toFa } from "@/lib/format";
import { decodeRouteParam } from "@/lib/route-params";
import { isGradientCover } from "@/components/CoverImage";
import { absoluteUrl, breadcrumbJsonLd, siteBaseUrl } from "@/lib/structured-data";
import { DEFAULT_OG_IMAGE, clampMetaTitle, ensureMetaDescription, jsonLdHtml } from "@/lib/seo";
import { getSettings } from "@/lib/settings";
import { resolveSlugRedirect } from "@/lib/slug-redirects";
import {
  categoryNameById,
  parsePortfolioCategories,
  parsePortfolioTagRules,
  resolvePortfolioTags,
} from "@/lib/portfolio-taxonomy";

// نسخه ۲.۶ — ISR ایستا: هر نمونه‌کار بعد از اولین درخواست کش و تا ۱ ساعت
// سرو می‌شود (بازتولید پس‌زمینه‌ای). تغییر ادمین با revalidatePath("/ideas") فوری اعمال می‌شود.

type Params = Promise<{ slug: string }>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  // نسخه ۲.۱۰ — پارامتر مسیر ممکن است percent-encoded برسد (اسلاگ فارسی)
  const slug = decodeRouteParam((await params).slug);
  const item = await getPortfolioBySlug(slug);
  // نسخه ۳.۵ — بدون canonical، این صفحات با نسخه‌های پارامتری/encoded اسلاگ
  // می‌توانستند محتوای تکراری بسازند؛ حالا هر صفحه خودارجاع است و متای
  // اشتراک‌گذاری هم دارد.
  //
  // notFound() در متادیتا هم صدا زده می‌شود تا برای اسلاگ ناموجود هیچ متاتگی
  // ساخته نشود. کد وضعیت واقعی ۴۰۴ از حذف `(site)/loading.tsx` می‌آید: آن
  // فایل یک Suspense بالای صفحات می‌ساخت و پوسته با ۲۰۰ ارسال می‌شد («soft
  // 404»). تست شده: /ideas/<ناموجود> → 404.
  if (!item || !item.isPublished) {
    // این دور — اسلاگ عوض‌شده: متادیتا ۴۰۴ اعلام نمی‌کند؛ صفحه ۳۰۸ می‌دهد.
    const destination = await resolveSlugRedirect(`/ideas/${slug}`);
    if (!destination) notFound();
    return { title: "انتقال", robots: { index: false, follow: false }, alternates: { canonical: null } };
  }
  const settings = await getSettings().catch(() => null);
  const brand = settings?.siteName || "ZeNOxWeb";
  const title = clampMetaTitle(
    `${item.title} | نمونه‌کار`,
    Math.max(24, 60 - ` | ${brand}`.length),
  );
  // خلاصه‌ی کوتاه بعضی نمونه‌کارهای قدیمی (مثل ۳۱ کاراکتر) با یک جمله‌ی
  // مرتبط به حد قابل‌قبول بینگ می‌رسد؛ متن دیتابیس تغییر نمی‌کند.
  const description = ensureMetaDescription(
    item.summary || item.description.slice(0, 150),
    `این نمونه‌کار توسط استودیو ${brand} طراحی و اجرا شده است؛ برای پروژه مشابه و مشاوره طراحی با ما در تماس باشید.`,
  );
  const canonical = `/ideas/${item.slug}`;
  // کلیدواژه‌ها = تگ‌های دستی + تگ‌های خودکار دسته. چون تگ‌ها در لحظه ساخته
  // می‌شوند، تغییر قاعده‌ی تگ در پنل همین متا را هم برای همه‌ی نمونه‌کارهای
  // قبلی تازه می‌کند.
  const categories = parsePortfolioCategories(settings?.portfolioCategories);
  const categoryName = categoryNameById(categories, item.categoryId);
  const keywords = resolvePortfolioTags(
    item.tags,
    categoryName,
    parsePortfolioTagRules(settings?.portfolioTagRules),
  );
  // تصویر اشتراک‌گذاری: عکس اصلی نمونه‌کار؛ اگر کاور گرادیانی/خالی باشد کارت
  // برند ۱۲۰۰×۶۳۰ می‌آید. قبلاً `undefined` برمی‌گشت و Next کل og:image را
  // حذف می‌کرد — نتیجه در تلگرام/واتساپ یک لینک بی‌عکس بود.
  const hasRealCover = Boolean(item.coverImage) && !isGradientCover(item.coverImage);
  const image = hasRealCover
    ? [{ url: absoluteUrl(item.coverImage), alt: item.title }]
    : [{ url: absoluteUrl(DEFAULT_OG_IMAGE), width: 1200, height: 630, alt: title }];
  return {
    title,
    description,
    keywords,
    alternates: { canonical },
    robots: { index: true, follow: true },
    openGraph: {
      type: "article",
      locale: "fa_IR",
      siteName: brand,
      title,
      description,
      url: absoluteUrl(canonical),
      images: image,
      ...(item.updatedAt ? { modifiedTime: item.updatedAt.toISOString() } : {}),
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: image.map((entry) => entry.url),
    },
  };
}


export default async function PortfolioDetailPage({ params }: { params: Params }) {
  // نسخه ۲.۱۰ — دیکد پارامتر مسیر (همان باگ اسلاگ‌های فارسی)
  const slug = decodeRouteParam((await params).slug);
  const item = await getPortfolioBySlug(slug);
  if (!item || !item.isPublished) {
    // این دور — لایه‌ی دوم ریدایرکت اسلاگ قدیمی (proxy قاعده را دارد).
    const destination = await resolveSlugRedirect(`/ideas/${slug}`);
    if (destination) permanentRedirect(destination);
    notFound();
  }

  // دسته + تگ‌های نهایی (دستی + خودکار). کش تنظیمات ساعتی است، پس این خواندن
  // بار اضافه‌ای به دیتابیس نمی‌گذارد.
  const settings = await getSettings().catch(() => null);
  const categories = parsePortfolioCategories(settings?.portfolioCategories);
  const category = categories.find((row) => row.id === item.categoryId && row.enabled) ?? null;
  const resolvedTags = resolvePortfolioTags(
    item.tags,
    category?.name ?? "",
    parsePortfolioTagRules(settings?.portfolioTagRules),
  );

  // وضعیت پشتیبانی برای خط «همکاری» — تاریخ «الان» از helper تاریخ داده می‌شود.
  const supportActive = isSupportActive(item.supportEndDate, helperNow());

  // نسخه ۳.۵ — داده‌ی ساخت‌یافته‌ی نمونه‌کار + مسیر (BreadcrumbList) تا گوگل
  // این صفحه را به‌عنوان اثر/پروژه‌ی استودیو بشناسد و در نتایج مسیر نشان دهد.
  const workJsonLd = {
    "@context": "https://schema.org",
    "@type": "CreativeWork",
    name: item.title,
    headline: item.title,
    description: item.summary || item.description.slice(0, 300),
    url: absoluteUrl(`/ideas/${item.slug}`),
    ...(item.coverImage && !isGradientCover(item.coverImage)
      ? {
          image: [
            {
              "@type": "ImageObject",
              url: absoluteUrl(item.coverImage),
              name: item.title,
              ...(item.summary ? { caption: item.summary } : {}),
            },
          ],
        }
      : {}),
    ...(resolvedTags.length > 0 ? { keywords: resolvedTags.join(", ") } : {}),
    ...(item.clientName ? { about: item.clientName } : {}),
    ...(category ? { genre: category.name } : {}),
    creator: { "@id": `${siteBaseUrl()}/#organization` },
    ...(item.serviceStartDate ? { dateCreated: item.serviceStartDate.toISOString() } : {}),
    ...(item.updatedAt ? { dateModified: item.updatedAt.toISOString() } : {}),
    inLanguage: "fa-IR",
  };
  const breadcrumbJson = breadcrumbJsonLd([
    { name: "خانه", path: "/" },
    { name: "نمونه‌کارها", path: "/ideas" },
    { name: item.title, path: `/ideas/${item.slug}` },
  ]);

  return (
    <Reveal as="div" className="space-y-8 pt-4">
      <script
        type="application/ld+json"
        suppressHydrationWarning
        dangerouslySetInnerHTML={{ __html: jsonLdHtml([workJsonLd, breadcrumbJson]) }}
      />
      <div className="overflow-hidden rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-raised)]">
        {/* نسخه ۲.۰.۳ — عکس اصلی با لایت‌باکس و زوم + بندانگشتی‌های سوئیچ سریع.
            اگر گالری چندعکسی خالی بود فقط عکس اصلی نمایش داده می‌شود. */}
        <HeroGallery
          hero={item.coverImage}
          gallery={item.gallery ?? []}
          alt={item.title}
        />
        <div className="grid gap-6 p-6 sm:p-8 md:grid-cols-[1.5fr_1fr]">
          <div className="space-y-5">
            <div>
              <p className="eyebrow">{PORTFOLIO_KIND_LABELS[item.kind as PortfolioKind] ?? "پروژه"}</p>
              <h1 className="display mt-2 text-3xl text-[var(--text-primary)] md:text-4xl">{item.title}</h1>
            </div>
            {item.summary && (
              <p className="border-r-2 border-[var(--brand)] pr-4 text-sm leading-8 text-[var(--text-secondary)]">
                {item.summary}
              </p>
            )}
            {item.blocks && item.blocks.length > 0 ? (
              <PortfolioBlocks blocks={item.blocks} />
            ) : item.description ? (
              <div className="space-y-4 text-sm leading-9 text-[var(--text-primary)]">
                {item.description.split("\n").map((line, i) =>
                  line.trim() ? <p key={i}>{line}</p> : <br key={i} />,
                )}
              </div>
            ) : null}
            {item.inspirationNote && (
              <div className="rounded border border-[var(--border-subtle)] bg-[var(--bg-sunken)] p-4">
                <p className="text-xs font-bold text-[var(--brand)]">برای مشتریان آینده</p>
                <p className="mt-1.5 text-xs leading-7 text-[var(--text-secondary)]">{item.inspirationNote}</p>
                {item.blogLink && (
                  <Link href={item.blogLink} className="arrow-link mt-2 text-xs">
                    مقاله کامل این ایده در وبلاگ
                    <span className="material-symbols" aria-hidden>arrow_back</span>
                  </Link>
                )}
              </div>
            )}
            {/* گالری با کپشن (فاز ۲.۰.۱) — اگر آرایه‌ی gallery پر باشد همان
                استفاده می‌شود؛ وگرنه fallback به ستون قدیمی images تا هیچ
                داده‌ای از نسخه‌های قبل از دست نرود. */}
            {(item.gallery?.length ?? 0) > 0 ? (
              <ImageGallery images={item.gallery} alt={item.title} />
            ) : item.images.length > 0 ? (
              <ImageGallery images={item.images} alt={item.title} />
            ) : null}
          </div>

          <aside className="card h-fit space-y-5 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-raised)] p-6 md:sticky md:top-24">
            <div className="space-y-2 text-xs">
              {item.clientName && (
                <p className="flex justify-between">
                  <span className="text-[var(--text-tertiary)]">مشتری</span>
                  <span className="font-bold text-[var(--text-primary)]">{item.clientName}</span>
                </p>
              )}
              {item.domain && (
                <p className="flex justify-between">
                  <span className="text-[var(--text-tertiary)]">دامنه</span>
                  <a
                    href={`https://${item.domain}`}
                    target="_blank"
                    rel="noreferrer nofollow"
                    dir="ltr"
                    className="font-bold text-[var(--brand)] hover:underline"
                  >
                    {item.domain}
                  </a>
                </p>
              )}
              {/* نسخه ۲.۵ — مشخصات صریح گارانتی و همکاری: تاریخ شروع، تعداد روز
                  همکاری، و وضعیت گارانتی. بدون تاریخ گارانتی صریحاً «ثبت نشده»
                  دیده می‌شود (دیگر هرگز خالی = فعال نیست). */}
              {item.serviceStartDate && (
                <p className="flex justify-between">
                  <span className="text-[var(--text-tertiary)]">شروع همکاری</span>
                  <span className="font-bold text-[var(--text-primary)]">{faDate(item.serviceStartDate)}</span>
                </p>
              )}
              {(() => {
                const days = daysWithUs(item.serviceStartDate, helperNow());
                if (!days) return null;
                return (
                  <p className="flex justify-between">
                    <span className="text-[var(--text-tertiary)]">همکاری با ما</span>
                    <span className="font-bold text-[var(--text-primary)]">{toFa(days)} روز</span>
                  </p>
                );
              })()}
              <p className="flex justify-between">
                <span className="text-[var(--text-tertiary)]">گارانتی</span>
                {!item.supportEndDate ? (
                  <span className="rounded-full bg-[var(--surface-2)] px-2 py-0.5 text-[10px] font-bold text-[var(--text-tertiary)]">ثبت نشده</span>
                ) : supportActive ? (
                  <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
                    فعال تا {faDate(item.supportEndDate)}
                  </span>
                ) : (
                  <span className="rounded-full bg-rose-100 px-2 py-0.5 text-[10px] font-bold text-rose-700 dark:bg-rose-500/15 dark:text-rose-300">
                    تمام شده ({faDate(item.supportEndDate)})
                  </span>
                )}
              </p>
              <p className="flex justify-between">
                <span className="text-[var(--text-tertiary)]">نوع پروژه</span>
                <span className="font-bold text-[var(--text-primary)]">
                  {PORTFOLIO_KIND_LABELS[item.kind as PortfolioKind] ?? "پروژه"}
                </span>
              </p>
              {category && (
                <p className="flex justify-between">
                  <span className="text-[var(--text-tertiary)]">دسته‌بندی</span>
                  <Link
                    href={`/ideas/category/${encodeURIComponent(category.slug)}`}
                    className="font-bold text-[var(--brand)] hover:underline"
                  >
                    {category.name}
                  </Link>
                </p>
              )}
            </div>
            <hr className="hairline" />
            {resolvedTags.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {resolvedTags.map((t) => (
                  <span key={t} className="rounded-sm border border-[var(--border-subtle)] px-2 py-0.5 text-[10px] font-medium text-[var(--text-secondary)]">
                    {t}
                  </span>
                ))}
              </div>
            )}
            <div className="flex flex-col gap-2">
              {item.liveUrl && (
                <a href={item.liveUrl} target="_blank" rel="noreferrer" className="btn btn-ghost w-full">
                  مشاهده نسخه زنده
                </a>
              )}
              <Link href="/consultation" className="btn btn-primary w-full">
                پروژه مشابه می‌خواهم
              </Link>
            </div>
            <ArrowLink href="/ideas">همه نمونه‌کارها</ArrowLink>
          </aside>
        </div>
      </div>
    </Reveal>
  );
}
