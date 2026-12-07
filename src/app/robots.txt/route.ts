import { buildRobotsTxt, parseRobotsRules } from "@/lib/seo-config";
import { getSettings } from "@/lib/settings";
import { SITE_URL_FALLBACK } from "@/lib/site-url";

/**
 * robots.txt با کنترل کامل — route handler به‌جای MetadataRoute
 *
 * چرا این تغییر لازم شد؟
 *  - `app/robots.ts` فقط می‌تواند «قواعد» بدهد؛ Next خودش فایل را می‌سازد و
 *    هیچ راهی برای سرو متن خامِ دلخواه مالک (چند User-agent، Crawl-delay،
 *    دستورهای سفارشی و…) ندارد.
 *  - مالک خواست همه‌ی محتوای فایل قابل‌تغییر باشد، نه فقط «افزودن قاعده».
 *    این handler متن ذخیره‌شده در پنل را عیناً سرو می‌کند.
 *
 * مرز امنیتی: robots.txt فقط یک «راهنما» برای خزنده است و هیچ دسترسی‌ای را
 * باز نمی‌کند؛ محافظت واقعی پنل‌ها با احراز هویت، proxy و X-Robots-Tag است.
 * سوییچ اضطراری «بستن کامل سایت» همچنان بر متن خام اولویت دارد.
 */
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const base = (process.env.NEXT_PUBLIC_SITE_URL || SITE_URL_FALLBACK).replace(/\/+$/, "");
  // خطای دیتابیس نباید robots.txt را به ۵۰۰ تبدیل کند؛ در آن حالت خروجی
  // استاندارد (باز) سرو می‌شود تا خزنده پشت خطا نماند.
  const settings = await getSettings().catch(() => null);
  const rules = parseRobotsRules(settings?.seoRobots);
  const body = buildRobotsTxt(settings?.seoRobotsText, rules, base);

  return new Response(body, {
    status: 200,
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "public, max-age=300, stale-while-revalidate=600",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
