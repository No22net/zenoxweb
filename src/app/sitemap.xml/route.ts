import { renderSitemapIndex, xmlResponse } from "@/lib/sitemap/xml";
import { siteBase } from "@/lib/sitemap";

/**
 * `/sitemap.xml` — فهرست نقشه‌ها (sitemap index)
 *
 * چرا index و نه یک فایل بزرگ؟
 *  - هر بخش (صفحات/وبلاگ/نمونه‌کار/دسته‌ها) فایل مستقل خودش را دارد؛ خطای
 *    کوئری یک بخش بقیه را از کار نمی‌اندازد و هر فایل جداگانه در Search Console
 *    قابل‌بررسی است.
 *  - Google استاندارد index را کامل پشتیبانی می‌کند و سقف ۵۰٬۰۰۰ آدرس/۵۰MB
 *    برای هر فایل تازه خیلی دیر می‌رسد.
 *
 * این روت به دیتابیس دست نمی‌زند (فقط لیست ثابت بخش‌ها را می‌نویسد)، پس حتی
 * اگر دیتابیس در دسترس نباشد فایل index سالم و ۲۰۰ برمی‌گردد.
 */
export const dynamic = "force-dynamic";

export async function GET() {
  return xmlResponse(renderSitemapIndex(siteBase()));
}
