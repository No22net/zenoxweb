import { getPublishedPosts } from "@/lib/queries";
import { STATIC_INTERNAL_LINKS, type InternalLinkSuggestion } from "@/lib/internal-links";

/**
 * فهرست پیشنهادی لینک برای ویرایشگر مقاله (فقط سمت سرور).
 *
 * = صفحه‌های ثابت سایت + همه‌ی مقاله‌های منتشرشده.
 * چرا این‌طور؟ نویسنده معمولاً عنوان مقاله را می‌داند، نه اسلاگ فارسی‌اش را؛
 * با این فهرست، لینک‌سازی داخلی (که هم برای خواننده و هم برای سئو ارزش دارد)
 * یک کلیک است و آدرس دستی نوشته نمی‌شود.
 *
 * هیچ‌وقت throw نمی‌کند: اگر کوئری مقاله‌ها به هر دلیل شکست بخورد، فقط
 * مسیرهای ثابت برمی‌گردند و ویرایشگر از کار نمی‌افتد.
 */
export async function getInternalLinkSuggestions(): Promise<InternalLinkSuggestion[]> {
  try {
    const posts = await getPublishedPosts();
    const seen = new Set(STATIC_INTERNAL_LINKS.map((item) => item.href));
    const fromPosts: InternalLinkSuggestion[] = [];
    for (const post of posts) {
      const href = `/blog/${post.slug}`;
      if (seen.has(href)) continue;
      seen.add(href);
      fromPosts.push({ label: post.title, href });
    }
    return [...STATIC_INTERNAL_LINKS, ...fromPosts];
  } catch {
    return STATIC_INTERNAL_LINKS;
  }
}
