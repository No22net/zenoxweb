import { permanentRedirect } from "next/navigation";
import { getPortfolioBySlug } from "@/lib/queries-v2";
import { decodeRouteParam } from "@/lib/route-params";

/**
 * صفحات قالب‌ها حذف شدند (pivot ۲.۰) — به نمونه‌کارها می‌روند.
 *
 * نسخه ۳.۵ — قبل از این، هر `/templates/<slug>` بی‌قید‌و‌شرط به
 * `/ideas/<slug>` می‌رفت؛ برای اسلاگ‌هایی که در نمونه‌کارها وجود نداشتند
 * مقصد ۴۰۴ می‌شد و گوگل زنجیره‌ی «ریدایرکت → ۴۰۴» را در Search Console ثبت
 * می‌کرد. حالا فقط وقتی اسلاگ واقعاً منتشر شده به صفحه‌ی آن می‌رویم، وگرنه به
 * ایندکس نمونه‌کارها (همیشه ۲۰۰) — یک پرش، مقصد سالم.
 */
export default async function OldTemplatePage({ params }: { params: Promise<{ slug: string }> }) {
  const slug = decodeRouteParam((await params).slug);
  const item = await getPortfolioBySlug(slug).catch(() => null);
  permanentRedirect(item?.isPublished ? `/ideas/${item.slug}` : "/ideas");
}
