import { SITEMAP_SECTIONS, buildSitemapSection, siteBase, type SitemapSection } from "@/lib/sitemap";
import { renderUrlset, xmlResponse } from "@/lib/sitemap/xml";

/**
 * فایل‌های فرزند سایت‌مپ — `/sitemaps/pages.xml`، `blog.xml`، `ideas.xml`،
 * `categories.xml`.
 *
 * مسیر با whitelist بررسی می‌شود؛ هر نام دیگری ۴۰۴ است تا این روت به یک
 * نقطه‌ی تولید محتوای دلخواه تبدیل نشود. خطای منبع (مثلاً قطع دیتابیس) با
 * یک urlset خالی و کد ۲۰۰ مدیریت می‌شود، نه ۵۰۰ — Google خزش را رها نمی‌کند.
 */
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ file: string }> },
) {
  const { file } = await params;
  // ورودی همیشه `<section>.xml` است؛ هم با پسوند و هم بدون آن پذیرفته می‌شود.
  const key = decodeURIComponent(file ?? "")
    .trim()
    .toLowerCase()
    .replace(/\.xml$/, "");

  const section = SITEMAP_SECTIONS.find((item) => item.key === key);
  if (!section) {
    return new Response("Not found", {
      status: 404,
      headers: { "Content-Type": "text/plain; charset=utf-8" },
    });
  }

  const entries = await buildSitemapSection(section.key as SitemapSection, siteBase()).catch(() => []);
  return xmlResponse(renderUrlset(entries));
}
