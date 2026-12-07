import { permanentRedirect } from "next/navigation";
import { getPortfolioBySlug } from "@/lib/queries-v2";
import { decodeRouteParam } from "@/lib/route-params";

/**
 * ربات‌های تلگرامی به‌عنوان محصول حذف شدند (pivot ۲.۰).
 *
 * نسخه ۳.۵ — همان اصلاح `/templates/<slug>`: اگر اسلاگ قدیمی در نمونه‌کارها
 * هست به همان صفحه برو، وگرنه به ایندکس `/ideas` — تا هیچ ریدایرکتی به ۴۰۴
 * ختم نشود.
 */
export default async function OldBotPage({ params }: { params: Promise<{ slug: string }> }) {
  const slug = decodeRouteParam((await params).slug);
  const item = await getPortfolioBySlug(slug).catch(() => null);
  permanentRedirect(item?.isPublished ? `/ideas/${item.slug}` : "/ideas");
}
