import { getPublishedPosts } from "@/lib/queries";
import { getSettings } from "@/lib/settings";

/**
 * خوراک RSS وبلاگ — `/blog/rss.xml`.
 *
 * چرا لازم است: خیلی از خواننده‌ها و ابزارهای محتوا (و بعضی موتورهای جست‌وجو و
 * خبرنامه‌ها) هنوز RSS می‌خوانند، و خوراک، «کشف خودکار» مقالات تازه را از
 * سایت‌مپ ساده‌تر می‌کند. هیچ‌جای دیگری هم به URL مقاله‌ها وابسته نمی‌شود.
 *
 * جزئیات:
 *  - فقط مقالات منتشرشده (همان کوئری کش‌شده‌ی صفحه‌ی فهرست؛ بدون کوئری اضافه).
 *  - ۳۰ مورد آخر کافی است؛ خوراک برای «تازه‌ها»ست نه آرشیو کامل.
 *  - نام نویسنده با `dc:creator` می‌آید (فیلد `author` در RSS باید ایمیل باشد
 *    و این‌جا ایمیل نویسنده نداریم — dc:creator درست‌ترین جای نام است).
 *  - همه‌ی مقادیر XML-escape می‌شوند؛ تیتر مقاله متن کاربر است.
 *  - خطای دیتابیس به‌جای ۵۰۰، یک خوراک خالی و سالم برمی‌گرداند (هم‌الگوی
 *    sitemap.ts) تا خواننده‌ها خطای دائمی ثبت نکنند.
 */
export const revalidate = 300;

/**
 * تاریخ RFC-822 برای pubDate.
 *
 * نکته‌ی مهم (باگی که فقط در مسیر کش‌شده ظاهر می‌شد): مقالات از کوئری
 * کش‌شده‌ی `unstable_cache` می‌آیند و Next مقادیر کش را سریالایز می‌کند —
 * یعنی `publishedAt` در همان اجرای اول یک Date است و در اجراهای بعدی (کش
 * گرم) یک رشته‌ی ISO. هر دو حالت پوشش داده می‌شود تا خوراک هرگز ۵۰۰ ندهد.
 */
function toRfc822(value: Date | string | null | undefined): string {
  if (!value) return new Date().toUTCString();
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? new Date().toUTCString() : date.toUTCString();
}

function escapeXml(value: string): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

export async function GET() {
  const base = process.env.NEXT_PUBLIC_SITE_URL ?? "https://zenoxweb.ir";

  let siteName = "ZeNOxWeb";
  try {
    siteName = (await getSettings()).siteName || siteName;
  } catch {
    // دیتابیس در دسترس نیست — با نام پیش‌فرض ادامه می‌دهیم
  }

  let posts: Awaited<ReturnType<typeof getPublishedPosts>> = [];
  try {
    posts = await getPublishedPosts();
  } catch {
    posts = [];
  }

  const items = posts
    .slice(0, 30)
    .map((post) => {
      const url = `${base}/blog/${encodeURIComponent(post.slug)}`;
      const published = post.publishedAt ?? post.createdAt;
      return [
        "    <item>",
        `      <title>${escapeXml(post.title)}</title>`,
        `      <link>${escapeXml(url)}</link>`,
        `      <guid isPermaLink="true">${escapeXml(url)}</guid>`,
        `      <pubDate>${toRfc822(published)}</pubDate>`,
        `      <dc:creator>${escapeXml(post.authorName)}</dc:creator>`,
        `      <description>${escapeXml(post.excerpt || post.metaDescription)}</description>`,
        `      <category>${escapeXml("وبلاگ")}</category>`,
        "    </item>",
      ].join("\n");
    })
    .join("\n");

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom" xmlns:dc="http://purl.org/dc/elements/1.1/">
  <channel>
    <title>وبلاگ ${escapeXml(siteName)}</title>
    <link>${escapeXml(`${base}/blog`)}</link>
    <description>مقالات تخصصی درباره طراحی سایت، سئو و راه‌اندازی کسب‌وکار آنلاین.</description>
    <language>fa-IR</language>
    <lastBuildDate>${new Date().toUTCString()}</lastBuildDate>
    <atom:link href="${escapeXml(`${base}/blog/rss.xml`)}" rel="self" type="application/rss+xml" />
${items}
  </channel>
</rss>
`;

  return new Response(xml, {
    headers: {
      "Content-Type": "application/rss+xml; charset=utf-8",
      // فید یک صفحه‌ی HTML نیست؛ برای خواننده‌ها باز می‌ماند ولی گوگل آن را
      // به‌عنوان صفحه ایندکس نمی‌کند (در GSC «Crawled - currently not
      // indexed» ثبت می‌شد).
      "X-Robots-Tag": "noindex, follow",
      "Cache-Control": "public, max-age=0, s-maxage=1800, stale-while-revalidate=3600",
    },
  });
}
