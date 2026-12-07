import { SITEMAP_SECTIONS, type SitemapSection } from "./index";
import type { SitemapEntry } from "./types";

/**
 * رندر XML نقشه‌ی سایت — تنها جایی که XML ساخته می‌شود.
 *
 * چرا دستی و نه `MetadataRoute.Sitemap`؟
 *  - آن API فقط `images: string[]` می‌دهد؛ بدون `image:caption`/`image:title`.
 *    همین توضیح است که در Google Images به فهم تصویر کمک می‌کند.
 *  - برای sitemap index (چند فایل مستقل) هم ساختار آماده ندارد.
 *
 * امنیت: همه‌ی مقادیر با `escapeXml` می‌آیند. عنوان/توضیح نمونه‌کارها ورودی
 * مالک است؛ بدون escape یک `&` ساده کل فایل را برای خزنده نامعتبر می‌کرد.
 */

const XML_ESCAPES: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&apos;",
};

export function escapeXml(value: string): string {
  return String(value).replace(/[&<>"']/g, (char) => XML_ESCAPES[char] ?? char);
}

function isoDate(value: Date | undefined): string {
  if (!value || Number.isNaN(value.getTime())) return "";
  return value.toISOString();
}

/** یک `<url>` با تصاویر اختیاری. */
function renderUrl(entry: SitemapEntry): string {
  const lines: string[] = [];
  lines.push(`    <loc>${escapeXml(entry.url)}</loc>`);
  const lastmod = isoDate(entry.lastModified);
  if (lastmod) lines.push(`    <lastmod>${lastmod}</lastmod>`);
  if (entry.changeFrequency) lines.push(`    <changefreq>${entry.changeFrequency}</changefreq>`);
  if (typeof entry.priority === "number") {
    lines.push(`    <priority>${entry.priority.toFixed(1)}</priority>`);
  }
  for (const image of entry.images ?? []) {
    lines.push("    <image:image>");
    lines.push(`      <image:loc>${escapeXml(image.url)}</image:loc>`);
    if (image.title) lines.push(`      <image:title>${escapeXml(image.title)}</image:title>`);
    if (image.caption) lines.push(`      <image:caption>${escapeXml(image.caption)}</image:caption>`);
    lines.push("    </image:image>");
  }
  return `  <url>\n${lines.join("\n")}\n  </url>`;
}

/** نقشه‌ی یک بخش. */
export function renderUrlset(entries: SitemapEntry[]): string {
  const body = entries
    .filter((entry) => Boolean(entry.url))
    .map(renderUrl)
    .join("\n");
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"',
    '        xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">',
    body,
    "</urlset>",
    "",
  ].join("\n");
}

/** فهرست نقشه‌ها (sitemap index) — `/sitemap.xml` همین را برمی‌گرداند. */
export function renderSitemapIndex(base: string): string {
  const items = SITEMAP_SECTIONS.map((section: { key: SitemapSection }) => {
    const loc = `${base}/sitemaps/${section.key}.xml`;
    return `  <sitemap>\n    <loc>${escapeXml(loc)}</loc>\n  </sitemap>`;
  });
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...items,
    "</sitemapindex>",
    "",
  ].join("\n");
}

export function xmlResponse(body: string): Response {
  return new Response(body, {
    status: 200,
    headers: {
      "Content-Type": "application/xml; charset=utf-8",
      "Cache-Control": "public, max-age=300, stale-while-revalidate=600",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
