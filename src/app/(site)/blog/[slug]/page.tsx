import type { Metadata } from "next";
import Link from "next/link";
import { notFound, permanentRedirect } from "next/navigation";
import { getPostBySlug, getPublishedPosts } from "@/lib/queries";
import { faDate, toFa } from "@/lib/format";
import BlogContent from "@/components/blog/BlogContent";
import ArticleToc from "@/components/blog/ArticleToc";
import ArticleTocInline from "@/components/blog/ArticleTocInline";
import { BlogRow } from "@/components/blog/BlogRegister";
import AuthorBox from "@/components/blog/AuthorBox";
import {
  blogHeadingAnchors,
  blogReadingMinutes,
  collectFaqItems,
  parseBlogBlocks,
} from "@/lib/blog-blocks";
import { decodeRouteParam } from "@/lib/route-params";
import { stripInline } from "@/lib/blog-inline";
import { absoluteUrl, breadcrumbJsonLd } from "@/lib/structured-data";
import { getSettings } from "@/lib/settings";
import { resolveSlugRedirect } from "@/lib/slug-redirects";
import {
  DEFAULT_OG_IMAGE,
  clampMetaTitle,
  ensureMetaDescription,
  jsonLdHtml,
  stripBrandSuffix,
} from "@/lib/seo";
import { CoverMedia, isGradientCover } from "@/components/CoverImage";
import { getPublicStaffProfile } from "@/lib/staff-profile";

// نسخه ۲.۶ — ISR ایستا: هر مقاله بعد از اولین درخواست کش و تا ۱ ساعت سرو می‌شود.

type Params = Promise<{ slug: string }>;

/** مقالات مرتبط: اول اشتراک برچسب، بعد تازه‌ترین‌های دیگر — همان ردیف‌های دفتر */
function pickRelated<T extends { id: string; keywords: string[] }>(
  all: T[],
  current: { id: string; keywords: string[] },
  limit = 3,
): T[] {
  const others = all.filter((p) => p.id !== current.id);
  const shared = others.filter((p) => p.keywords.some((k) => current.keywords.includes(k)));
  const rest = others.filter((p) => !shared.includes(p));
  return [...shared, ...rest].slice(0, limit);
}

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const slug = decodeRouteParam((await params).slug);
  const post = await getPostBySlug(slug);
  // نسخه ۳.۵ — ریشه‌ی soft-404 در `src/app/(site)/loading.tsx` بود: آن فایل
  // یک Suspense بالای همه‌ی صفحات عمومی می‌ساخت، پوسته با کد ۲۰۰ ارسال می‌شد و
  // notFound() بعد از آن دیگر نمی‌توانست وضعیت را عوض کند. حالا هدرها فقط بعد
  // از رندر کامل فرستاده می‌شوند (تست: /blog/<ناموجود> → 404). این بررسی در
  // متادیتا هم می‌ماند تا برای صفحه‌ی ناموجود هیچ متاتگی ساخته نشود.
  if (!post || !post.isPublished) {
    // این دور — اگر اسلاگ عوض شده باشد، متادیتا نباید ۴۰۴ اعلام کند؛
    // خود صفحه با permanentRedirect به اسلاگ جدید می‌رود. اینجا فقط یک
    // متای خنثی/noindex برمی‌گردانیم تا مسیر ۳۰۸ تمیز بماند.
    const destination = await resolveSlugRedirect(`/blog/${slug}`);
    if (!destination) notFound();
    return { title: "انتقال", robots: { index: false, follow: false }, alternates: { canonical: null } };
  }
  // عنوان‌های ذخیره‌شده در پنل معمولاً با «| ZeNOxWeb» تمام می‌شوند؛ قالب
  // عنوان ریشه هم همان برند را اضافه می‌کند. یک‌بار حذفش می‌کنیم تا در نتایج
  // گوگل «عنوان | ZeNOxWeb | ZeNOxWeb» دیده نشود.
  const settings = await getSettings().catch(() => null);
  const brand = settings?.siteName || "ZeNOxWeb";
  // عنوان ذخیره‌شده در پنل گاهی یک جمله‌ی کامل است (مورد Title too long بینگ)؛
  // کوتاه‌کردن در مرز کلمه، هم عنوان قابل‌نمایش می‌سازد هم هشدار را می‌بندد.
  const title = clampMetaTitle(
    stripBrandSuffix(post.seoTitle || post.title, brand),
    Math.max(24, 60 - ` | ${brand}`.length),
  );
  // خلاصه‌ی کوتاه مقاله (کمتر از ۱۰۰ کاراکتر) با یک جمله‌ی مرتبط کامل می‌شود؛
  // محتوای اصلی و متن دیتابیس دست‌نخورده می‌ماند.
  const description = ensureMetaDescription(
    post.metaDescription || post.excerpt,
    `این مقاله را در وبلاگ ${brand} بخوانید؛ راهنمای کاربردی برای کسب‌وکارها و پروژه‌های وب.`,
  );
  // نسخه ۳.۶ — پیش‌نمایش لینک (تلگرام/واتساپ/توییتر) باید عکس خودِ مقاله باشد.
  //
  // قبلاً این صفحه اصلاً `openGraph.images` نداشت؛ چون Next وقتی صفحه‌ای خودش
  // `openGraph` تعریف می‌کند شیء والد را ادغام نمی‌کند، `og:image` کاملاً حذف
  // می‌شد و تلگرام به لوگوی سایت (twitter:image از layout ریشه) می‌افتاد.
  // حالا آدرس مطلق کاور مقاله می‌رود و اگر مقاله کاور واقعی نداشت (خالی یا
  // گرادیان CSS — که فایل تصویری نیست) لوگوی برند به‌عنوان جایگزین می‌آید.
  const coverImage =
    post.coverImage && !isGradientCover(post.coverImage) ? absoluteUrl(post.coverImage) : "";
  // نسخه ۳.۵ (این دور) — جایگزینِ لوگوی ۶۴px قبلی (که تلگرام تار نشان می‌داد)
  // کارت برند ۱۲۰۰×۶۳۰ است. اگر مقاله کاور واقعی داشته باشد، همان اولویت دارد.
  const shareImage = coverImage || absoluteUrl(DEFAULT_OG_IMAGE);
  const canonical = `/blog/${post.slug}`;
  const publishedTime = (post.publishedAt ?? post.createdAt).toISOString();
  // زمان ویرایش: گوگل از modified_time برای تازگی استفاده می‌کند و مقاله‌ی
  // به‌روزشده شانس بیشتری برای دیده‌شدن دارد؛ قبلاً این فیلد اصلاً نبود.
  const modifiedTime = (post.updatedAt ?? post.publishedAt ?? post.createdAt).toISOString();
  return {
    title,
    description,
    keywords: post.keywords,
    // نسخه ۳.۳.۱ — تصویر بزرگ در Discover و پیش‌نمایش کامل توضیح؛ پیش‌فرض
    // Next این دو را محدود می‌کند. صفحه‌ی منتشرشده همیشه index است و پیش‌نویس
    // حتی به این تابع نمی‌رسد (بالاتر notFound می‌شود).
    robots: {
      index: true,
      follow: true,
      "max-image-preview": "large",
      "max-snippet": -1,
      "max-video-preview": -1,
    },
    // نسخه ۳.۳.۱ — فید RSS صفحه‌ی مقاله هم معرفی می‌شود (گوگل/بینگ برای کشف).
    alternates: { canonical, types: { "application/rss+xml": "/blog/rss.xml" } },
    openGraph: {
      type: "article",
      locale: "fa_IR",
      siteName: settings?.siteName || "ZeNOxWeb",
      title,
      description,
      url: absoluteUrl(canonical),
      images: [
        coverImage
          ? { url: coverImage, alt: title }
          : { url: shareImage, width: 1200, height: 630, alt: title },
      ],
      publishedTime,
      modifiedTime,
      authors: post.authorName ? [post.authorName] : undefined,
      tags: post.keywords.length > 0 ? post.keywords : undefined,
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: [shareImage],
    },
  };
}

/**
 * صفحه‌ی مقاله — نسخه ۲.۹.۱، بازطراحی‌شده به «گستره‌ی ادیتوریال».
 *
 * ستون متن حداکثر ۶۸ کاراکتر عرض دارد (اندازه‌ی خوانا برای متن فارسی) و در
 * دسکتاپ یک حاشیه‌ی کناری کنارش می‌نشیند که **اطلاعات واقعی** می‌دهد: فهرست
 * مطالبی که خودکار از بلوک‌های «تیتر» ساخته می‌شود. در موبایل همان فهرست به یک
 * بازشوی بومی زیر خلاصه تبدیل می‌شود، پس هیچ‌چیز از دست نمی‌رود.
 */
export default async function BlogPostPage({ params }: { params: Params }) {
  // نسخه ۲.۱۰ — پارامتر مسیر می‌تواند percent-encoded برسد (اسلاگ فارسی)؛
  // بدون دیکد، جست‌وجوی مقاله همیشه ۴۰۴ می‌شد.
  const slug = decodeRouteParam((await params).slug);
  const post = await getPostBySlug(slug);
  if (!post || !post.isPublished) {
    // این دور — لایه‌ی دوم ریدایرکت اسلاگ قدیمی (proxy همین قاعده را از
    // جدول seo_redirects می‌خواند؛ اینجا برای وقتی کش/دیتابیس لحظه‌ای عقب است).
    const destination = await resolveSlugRedirect(`/blog/${slug}`);
    if (destination) permanentRedirect(destination);
    notFound();
  }

  const blocks = parseBlogBlocks(post.blocks);
  const toc = blogHeadingAnchors(blocks);
  const faq = collectFaqItems(blocks);
  const minutes = blogReadingMinutes(blocks, post.content);
  const related = pickRelated(await getPublishedPosts(), post);
  // پروفایل عمومی نویسنده فقط برای باکس «درباره‌ی نویسنده» و JSON-LD خوانده
  // می‌شود؛ مقاله‌های قدیمی authorId ندارند و همان امضای متنی را نگه می‌دارند.
  const authorProfile = post.authorId ? await getPublicStaffProfile(post.authorId) : null;

  const blogPostingJsonLd = {
    "@context": "https://schema.org",
    "@type": "BlogPosting",
    headline: post.title,
    description: post.metaDescription || post.excerpt,
    keywords: post.keywords.join(", "),
    author: {
      "@type": "Person",
      name: authorProfile?.name || post.authorName,
      ...(authorProfile?.jobTitle ? { jobTitle: authorProfile.jobTitle } : {}),
      ...(authorProfile?.bio ? { description: authorProfile.bio } : {}),
      ...(authorProfile?.avatar ? { image: absoluteUrl(authorProfile.avatar) } : {}),
    },
    datePublished: (post.publishedAt ?? post.createdAt).toISOString(),
    dateModified: (post.updatedAt ?? post.publishedAt ?? post.createdAt).toISOString(),
    // بخش و حجم محتوا — سیگنال‌های استاندارد BlogPosting که در نتایج غنی و
    // Discover کمک می‌کنند و تا امروز خالی بودند.
    ...(post.keywords.length > 0 ? { articleSection: post.keywords[0] } : {}),
    wordCount: (post.content || "").trim().split(/\s+/).filter(Boolean).length,
    // تصویر فقط وقتی هست که واقعاً کاوری وجود دارد — فیلد خالی در ساخت‌داده
    // اعتبارسنجی گوگل را خراب می‌کند. نسخه ۳.۵ — URLها مطلق شدند؛ گوگل برای
    // mainEntityOfPage آدرس نسبی را هم می‌فهمد ولی مطلق استاندارد است.
    ...(post.coverImage ? { image: [absoluteUrl(post.coverImage)] } : {}),
    mainEntityOfPage: absoluteUrl(`/blog/${post.slug}`),
    inLanguage: "fa-IR",
    publisher: { "@id": `${absoluteUrl("/")}#organization` },
  };

  const breadcrumbJson = breadcrumbJsonLd([
    { name: "خانه", path: "/" },
    { name: "وبلاگ", path: "/blog" },
    { name: post.title, path: `/blog/${post.slug}` },
  ]);

  // پرسش‌های متداول فقط وقتی‌که واقعاً بلوک FAQ داشته باشیم؛ پاسخ‌ها در همان
  // صفحه و در <details> بومی دیده می‌شوند، پس شرط «محتوا قابل‌مشاهده» برقرار است.
  const faqJsonLd =
    faq.length > 0
      ? {
          "@context": "https://schema.org",
          "@type": "FAQPage",
          mainEntity: faq.map((item) => ({
            "@type": "Question",
            // نسخه ۳.۳ — ساخت‌داده باید متن خام داشته باشد، نه نشانگرهای
            // مارک‌داون؛ وگرنه گوگل «**متن**» را در نتایج نشان می‌دهد.
            name: stripInline(item.q),
            acceptedAnswer: { "@type": "Answer", text: stripInline(item.a) },
          })),
        }
      : null;

  return (
    <div className="lg:grid lg:grid-cols-[minmax(0,68ch)_13rem] lg:justify-center lg:gap-10">
      {/* JSON-LD — اجراشدنی نیست (فقط داده‌ی خزنده‌هاست)؛ suppressHydrationWarning
          تا در dev ارور «script tag while rendering» ثبت نشود. */}
      <script
        type="application/ld+json"
        suppressHydrationWarning
        dangerouslySetInnerHTML={{
          __html: jsonLdHtml([blogPostingJsonLd, breadcrumbJson, ...(faqJsonLd ? [faqJsonLd] : [])]),
        }}
      />

      <article className="min-w-0 space-y-7 pt-4">
        <header className="space-y-5">
          {/* امضای مقاله: نویسنده اول (نام نویسنده بخشی از اعتبار متن است)،
              بعد تاریخ و زمان مطالعه. روی موبایل می‌شکند و وسط‌چین نمی‌شود. */}
          <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-[var(--text-tertiary)]">
            <span>
              نوشته‌ی <span className="font-bold text-[var(--text-secondary)]">{authorProfile?.name || post.authorName}</span>
            </span>
            <span aria-hidden className="h-3 w-px bg-[var(--border-subtle)]" />
            <span className="stat-number">{faDate(post.publishedAt ?? post.createdAt)}</span>
            <span aria-hidden className="h-3 w-px bg-[var(--border-subtle)]" />
            <span>{toFa(minutes)} دقیقه مطالعه</span>
          </p>

          <h1 className="display text-3xl leading-[1.45] text-[var(--text-primary)] md:text-[2.6rem] md:leading-[1.35]">
            {post.title}
          </h1>

          {post.excerpt.trim() && (
            <p className="border-r-2 border-[var(--brand)] pr-4 text-[0.95rem] leading-9 text-[var(--text-secondary)]">
              {post.excerpt}
            </p>
          )}

          <hr className="hairline" />
        </header>

        {/* فهرست مطالب موبایل — در دسکتاپ همان فهرست در حاشیه‌ی کناری می‌آید */}
        <ArticleTocInline items={toc} />

        {post.coverImage && (
          // نسخه ۳.۶ — عکس شاخص بدون بریدگی: ارتفاع آزاد با سقف ۷۰vh و
          // object-contain. پیش از این object-cover بدون ارتفاع ثابت بود
          // (بی‌اثر) و هیچ سقفی هم نداشت؛ عکس‌های بلند یا بلعیده می‌شدند یا
          // با نسبت متفاوت نسبت به فهرست به‌نظر «بریده» می‌آمدند.
          <CoverMedia
            src={post.coverImage}
            alt={post.title}
            fit="contain"
            className="block w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-2)]"
            style={{ maxHeight: "70vh" }}
          />
        )}

        {/* رندر بلوک‌های ماژولار (متن، تیتر، عکس، جدول، کد، مراحل، پرسش…).
            مقاله‌های قدیمی که بلوکی ندارند، همان رندر متنی قبلی را می‌گیرند. */}
        <BlogContent blocks={post.blocks} content={post.content} />

        {post.keywords.length > 0 && (
          <ul className="flex flex-wrap gap-x-4 gap-y-2 border-t border-[var(--border-subtle)] pt-5">
            {post.keywords.map((k) => (
              <li key={k} className="text-[11px] font-medium text-[var(--text-secondary)]">
                #{k}
              </li>
            ))}
          </ul>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link href="/blog" className="btn btn-ghost text-xs">
            <span className="material-symbols text-base text-[var(--brand)]" aria-hidden>
              arrow_forward
            </span>
            بازگشت به وبلاگ
          </Link>
        </div>

        <AuthorBox author={authorProfile} />

        {related.length > 0 && (
          <section className="space-y-2 border-t border-[var(--border-subtle)] pt-6">
            <h2 className="display text-lg text-[var(--text-primary)]">مقاله‌های مرتبط</h2>
            <div className="divide-y divide-[var(--border-subtle)]">
              {related.map((p) => (
                <BlogRow key={p.id} post={p} />
              ))}
            </div>
          </section>
        )}
      </article>

      {/*
        حاشیه‌ی مقاله: فهرست مطالب. نمایش/پنهان‌شدن بریک‌پوینت این‌جاست، نه داخل
        خودِ ریل — اگر کلاس‌های `hidden lg:block` روی ریل می‌بود، در برک‌پوینت
        دسکتاپ نسخه‌ی درون‌متنی هم نمایان می‌شد و فهرست دو بار دیده می‌شد.
      */}
      <aside className="hidden lg:block">
        <ArticleToc items={toc} />
      </aside>
    </div>
  );
}
