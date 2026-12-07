import type { Metadata } from "next";
import Link from "next/link";
import { searchPosts } from "@/lib/queries";
import { toFa } from "@/lib/format";
import { BlogRegister } from "@/components/blog/BlogRegister";
import BlogSearchForm from "@/components/blog/BlogSearchForm";

/**
 * صفحه‌ی جست‌وجوی مقالات — کاملاً سروری و بدون جاوااسکریپت.
 *
 * چرا یک مسیر جداگانه به‌جای فیلترکردن همین فهرست:
 *  ۱) فهرست `/blog` باید ایستا/کش‌شده بماند؛ هر کوئری جست‌وجو آن را پویا می‌کرد
 *     و کش ساعتی‌اش را از بین می‌برد.
 *  ۲) نتیجه‌ی جست‌وجو یک نشانی واقعی می‌شود (`/blog/search?q=…`) که قابل
 *     اشتراک‌گذاری و بازگشت با دکمه‌ی مرورگر است.
 *
 * نسخه ۳.۲.۲ — جست‌وجو تحمل غلط املایی دارد (`searchPosts` در lib/queries):
 * اگر هیچ تطبیق مستقیمی نبود، نزدیک‌ترین بحث‌ها با یک هشدار «نتیجه‌ی دقیق
 * نبود» نمایش داده می‌شوند و عنوان بهترین نتیجه هم پیشنهاد می‌شود؛ صفحه هیچ‌وقت
 * برای یک غلط تایپی خالی نمی‌ماند.
 *
 * این صفحه عمداً noindex است: صفحات نتیجه‌ی جست‌وجو محتوای نازک تکراری
 * می‌سازند و نباید با مقالات اصلی در گوگل رقابت کنند (follow باز است تا
 * لینک‌های مقالات پیدا شوند).
 */
export const metadata: Metadata = {
  title: "جست‌وجو در مقالات",
  description: "جست‌وجو در مقالات و راهنماهای وبلاگ ZeNOxWeb.",
  robots: { index: false, follow: true },
};

type SearchParams = Promise<{ q?: string | string[] }>;

export default async function BlogSearchPage({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const raw = Array.isArray(params.q) ? params.q[0] : params.q;
  // سقف ۱۲۰ نویسه — همان سقفی که searchPosts اعمال می‌کند؛ URLهای چندکیلوبایتی
  // نباید در پیام «نتیجه‌ای پیدا نشد» هم بازتاب پیدا کنند.
  const query = String(raw ?? "").trim().slice(0, 120);
  // کمتر از دو نویسه جست‌وجو نمی‌شود (هم نتیجه‌ی مفید ندارد، هم کوئری سنگین است)
  const tooShort = query.length > 0 && query.length < 2;
  const results = query.length >= 2 ? await searchPosts(query) : null;
  const posts = results?.posts ?? [];
  const fuzzy = results?.fuzzy ?? false;
  const suggestionPost = fuzzy ? posts[0] ?? null : null;

  return (
    <div className="space-y-8">
      <header className="space-y-4 pt-4">
        <p className="eyebrow">جست‌وجو</p>
        <h1 className="display text-3xl text-[var(--text-primary)] md:text-4xl">جست‌وجو در مقالات</h1>
        <BlogSearchForm defaultValue={query} autoFocus={!query} />
        <hr className="hairline mt-2" />
      </header>

      {query.length === 0 && (
        <div className="rounded-lg border border-dashed border-[var(--border-subtle)] p-8 text-center">
          <p className="text-sm font-bold text-[var(--text-primary)]">عبارت مورد نظرتان را بنویسید.</p>
          <p className="mx-auto mt-2 max-w-md text-[13px] leading-7 text-[var(--text-secondary)]">
            جست‌وجو روی تیتر، خلاصه، متن کامل و برچسب‌های همه‌ی مقاله‌های منتشرشده انجام می‌شود. غلط
            املایی هم مشکلی نیست؛ نزدیک‌ترین بحث را پیدا می‌کنیم.
          </p>
          <Link href="/blog" className="btn btn-ghost mt-4 text-xs">
            دیدن همه‌ی مقاله‌ها
          </Link>
        </div>
      )}

      {tooShort && (
        <p className="rounded-lg border border-dashed border-[var(--border-subtle)] p-6 text-center text-[13px] text-[var(--text-secondary)]">
          برای جست‌وجو دست‌کم دو حرف بنویسید.
        </p>
      )}

      {results && (
        <section className="space-y-6">
          <p className="text-[12px] text-[var(--text-tertiary)]">
            {posts.length === 0
              ? `برای «${query}» مقاله‌ای پیدا نشد`
              : fuzzy
                ? `نتیجه‌ی دقیقی برای «${query}» نبود — نزدیک‌ترین بحث‌ها:`
                : `${toFa(posts.length)} مقاله برای «${query}» پیدا شد`}
          </p>

          {fuzzy && suggestionPost && (
            <div className="rounded-lg border border-[var(--brand)]/30 bg-[var(--brand-soft)] p-4">
              <p className="text-[12px] leading-6 text-[var(--text-secondary)]">
                شاید منظورت این بوده:
              </p>
              <Link
                href={`/blog/${suggestionPost.slug}`}
                className="mt-1 inline-flex items-center gap-1.5 text-sm font-bold text-[var(--brand)] hover:underline"
              >
                <span className="material-symbols text-base" aria-hidden>
                  lightbulb
                </span>
                {suggestionPost.title}
              </Link>
            </div>
          )}

          {posts.length > 0 ? (
            <BlogRegister posts={posts} highlight={query} />
          ) : (
            <div className="rounded-lg border border-dashed border-[var(--border-subtle)] p-8 text-center">
              <p className="text-sm font-bold text-[var(--text-primary)]">چیزی پیدا نشد.</p>
              <p className="mx-auto mt-2 max-w-md text-[13px] leading-7 text-[var(--text-secondary)]">
                املای کلمه را کوتاه‌تر امتحان کنید (مثلاً «سئو» به‌جای «سئوی سایت»). چند برچسب پرتکرار:
              </p>
              <div className="mt-3 flex flex-wrap justify-center gap-x-4 gap-y-2">
                <Link href="/blog/search?q=%D8%B3%D8%A6%D9%88" className="text-[12px] font-medium text-[var(--brand)] hover:underline">
                  #سئو
                </Link>
                <Link href="/blog/search?q=%D9%81%D8%B1%D9%88%D8%B4%DA%AF%D8%A7%D9%87" className="text-[12px] font-medium text-[var(--brand)] hover:underline">
                  #فروشگاه
                </Link>
                <Link href="/blog/search?q=Next.js" className="text-[12px] font-medium text-[var(--brand)] hover:underline">
                  #Next.js
                </Link>
              </div>
              <Link href="/blog" className="btn btn-ghost mt-4 text-xs">
                دیدن همه‌ی مقاله‌ها
              </Link>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
