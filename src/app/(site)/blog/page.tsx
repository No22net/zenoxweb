import type { Metadata } from "next";
import Link from "next/link";
import { getPublishedPosts } from "@/lib/queries";
import { BlogLead, BlogRegister } from "@/components/blog/BlogRegister";
import CopyPageHeader from "@/components/CopyPageHeader";
import BlogSearchForm from "@/components/blog/BlogSearchForm";
import { getSettings } from "@/lib/settings";
import { buildPageMetadata, jsonLdHtml } from "@/lib/seo";
import { absoluteUrl, breadcrumbJsonLd, itemListJsonLd } from "@/lib/structured-data";

// نسخه ۲.۶ — ایستا با ISR: فهرست مقالات کش ساعتی دارد.
// نسخه ۳.۲ — متادیتا از تب سئو + کشف خودکار خوراک RSS.

export async function generateMetadata(): Promise<Metadata> {
  return buildPageMetadata("blog", await getSettings(), {
    alternates: { types: { "application/rss+xml": "/blog/rss.xml" } },
  });
}

/**
 * فهرست وبلاگ — نسخه ۲.۹.۱، بازطراحی‌شده.
 *
 * قبلاً یک شبکه‌ی سه‌ستونی از کارت‌های هم‌اندازه بود. حالا جدیدترین مقاله یک
 * «گستره» می‌گیرد و بقیه در یک «دفترِ تاریخ‌دار» ردیف می‌شوند (جزئیات در
 * BlogRegister). دلیلش ساده است: ترتیب و تاریخ در یک وبلاگ اطلاعات واقعی‌اند و
 * این چیدمان همان را نشان می‌دهد، به‌جای این‌که همه‌ی مقاله‌ها هم‌وزن به‌نظر بیایند.
 *
 * عمداً هیچ انیمیشن ورودیِ تازه‌ای اضافه نشد: پوسته‌ی عمومی سایت خودش با
 * `pt-fade` یک ورود دارد، و محو-ظاهر شدنِ تک‌تک ردیف‌ها فقط سرعت را کم می‌کند.
 */
export default async function BlogPage() {
  const [posts, settings] = await Promise.all([getPublishedPosts(), getSettings()]);
  const [lead, ...rest] = posts;

  // نسخه ۳.۵ — ItemList مقالات + مسیر صفحه؛ به کشف و ایندکس مقاله‌ها کمک می‌کند.
  const listJsonLd = {
    ...itemListJsonLd(
      "مقالات وبلاگ ZeNOxWeb",
      posts.map((post) => ({ name: post.title, path: `/blog/${post.slug}` })),
    ),
    url: absoluteUrl("/blog"),
  };
  const breadcrumbJson = breadcrumbJsonLd([
    { name: "خانه", path: "/" },
    { name: "وبلاگ", path: "/blog" },
  ]);

  return (
    <div className="space-y-8">
      <script
        type="application/ld+json"
        suppressHydrationWarning
        dangerouslySetInnerHTML={{ __html: jsonLdHtml([listJsonLd, breadcrumbJson]) }}
      />
      {/* نسخه ۲.۱۰ — متن سربرگ + لینک کمکی از پنل تنظیمات */}
      <CopyPageHeader settings={settings} page="blog" />

      {/*
        جست‌وجو، بالای فهرست و خارج از حالت خالی/پرِ مقالات.
        نکته‌ی چیدمان: این فرم فقط ۳ زیرشاخه دارد و در حالت موبایل تک‌ستونی
        می‌شود؛ دکمه در همان ردیف ورودی می‌ماند تا ارتفاع سربرگ زیاد نشود.
      */}
      <BlogSearchForm className="max-w-2xl" />

      {posts.length === 0 ? (
        // حالت خالی: به‌جای جمله‌ی تعارفی، مسیر بعدی را نشان می‌دهد.
        <div className="rounded-lg border border-dashed border-[var(--border-subtle)] p-8 text-center">
          <p className="text-sm font-bold text-[var(--text-primary)]">هنوز مقاله‌ای منتشر نشده است.</p>
          <p className="mx-auto mt-2 max-w-md text-[13px] leading-7 text-[var(--text-secondary)]">
            تا اولین مقاله منتشر شود، می‌توانید نمونه‌کارها را ببینید یا درباره‌ی پروژه‌تان مشاوره بگیرید.
          </p>
          <div className="mt-4 flex flex-wrap justify-center gap-3">
            <Link href="/ideas" className="btn btn-ghost text-xs">
              نمونه‌کارها
            </Link>
            <Link href="/consultation" className="btn btn-primary text-xs">
              مشاوره رایگان
            </Link>
          </div>
        </div>
      ) : (
        <>
          {lead && <BlogLead post={lead} />}
          {rest.length > 0 && <BlogRegister posts={rest} />}
        </>
      )}
    </div>
  );
}
