/**
 * آمار واقعی صفحه اصلی — نسخه ۲.۱ (تصمیم مالک):
 *
 * اعداد بلوک «چرا ZeNOxWeb؟» = آمار واقعی دیتابیس + عدد دستی مالک.
 * مالک در پنل (بلوک «آمار و اعتمادسازی») داخل توکن عدد دستی می‌نویسد:
 *
 *   {{customers+50}}  → واقعی + ۵۰
 *   {{customers-2}}   → واقعی − ۲ (نمایش حداقل صفر)
 *   {{customers+0}} یا {{customers}} → کاملاً واقعی
 *
 * پس «صفر» یعنی آمار کاملاً واقعی و هر عدد دیگر، همان‌قدر به عدد واقعی
 * «اضافه» می‌شود (همیشه به‌علاوه — نه جایگزینی مطلق) تا عدد هرگز با واقعیت
 * ناسازگار نشود؛ رشد واقعی سایت هم به نمایش اضافه می‌شود.
 *
 * توکن‌های پشتیبانی‌شده (بدون آفست هم کار می‌کنند):
 *   {{portfolio_count}}  → تعداد نمونه‌کارهای منتشرشده (بدون آیتم‌های داخلی)
 *   {{delivered_orders}} → تعداد سفارش‌های واقعاً تحویل‌شده
 *   {{customers}}        → تعداد مشتریان ثبت‌نام‌شده (بدون کارکنان/مالک)
 *   {{supported_sites}}  → تعداد سایت‌های دارای پشتیبانی فعال
 *
 * اگر مقداری قابل محاسبه نباشد (مثلا خطای گذرای دیتابیس)، توکن با «۰»
 * جایگزین می‌شود — هرگز توکن خام به بازدیدکننده نشان داده نمی‌شود.
 */

import { and, eq, gte, isNotNull, sql } from "drizzle-orm";
import { db } from "@/db";
import { orders, portfolioItems, users } from "@/db/schema";
import { HOME_STAT_TOKEN_PATTERN, toFaDigits, type HomeStatToken } from "@/lib/home-stat-tokens";
// نسخه ۲.۶ — سه کوئری COUNT در هر بازدیدِ صفحه اصلی با کش ISR ساعتی حذف
// می‌شود؛ اعداد اعتمادسازی به‌ندرت عوض می‌شوند و تأخیر یک‌ساعته بی‌ضرر است.
import { unstableCacheHourSafe } from "@/lib/isr-cache";

export { toFaDigits, HOME_STAT_TOKEN_PATTERN };
export type { HomeStatToken };

/** مقادیر واقعی همه‌ی توکن‌ها را یک‌جا (موازی) می‌خواند — سبک: سه count ساده (کش ساعتی ISR). */
export async function readHomeStatValues(): Promise<Record<HomeStatToken, number>> {
  const fallbackValues: Record<HomeStatToken, number> = {
    portfolio_count: 0,
    delivered_orders: 0,
    customers: 0,
    supported_sites: 0,
  };
  return unstableCacheHourSafe("home-stats:v2", async () => {
  const values: Record<HomeStatToken, number> = {
    portfolio_count: 0,
    delivered_orders: 0,
    customers: 0,
    supported_sites: 0,
  };
  try {
    const now = new Date();
    const [portfolio, delivered, customers, supported] = await Promise.all([
      // فقط نمونه‌کارهای عمومی و منتشرشده — ابزارهای داخلی «زنوکس پلتفرم»
      // و سایت‌های اکوسیستم جزو دستاورد مشتری‌ها حساب نمی‌شوند.
      db
        .select({ c: sql<number>`count(*)::int` })
        .from(portfolioItems)
        .where(
          and(
            eq(portfolioItems.isPublished, true),
            eq(portfolioItems.platform, false),
            eq(portfolioItems.ecosystem, false),
          ),
        ),
      db
        .select({ c: sql<number>`count(*)::int` })
        .from(orders)
        .where(eq(orders.status, "DELIVERED")),
      // فقط نقش مشتری؛ مالک و کارکنان جزو «مشتریان» نیستند. قبلاً count کل
      // جدول users بود و چند حساب داخلی عدد اعتماد را بالا می‌برد.
      db
        .select({ c: sql<number>`count(*)::int` })
        .from(users)
        .where(eq(users.role, "CUSTOMER")),
      // همان شرط ویترین «کارهای انجام‌شده»: گارانتی/پشتیبانی تاریخ پایان
      // صریح و آینده دارد. بدون این شرط، عدد «سایت تحت پشتیبانی» دروغ می‌شد.
      db
        .select({ c: sql<number>`count(*)::int` })
        .from(portfolioItems)
        .where(
          and(
            eq(portfolioItems.isPublished, true),
            eq(portfolioItems.kind, "WEBSITE"),
            eq(portfolioItems.platform, false),
            eq(portfolioItems.ecosystem, false),
            isNotNull(portfolioItems.serviceStartDate),
            isNotNull(portfolioItems.supportEndDate),
            gte(portfolioItems.supportEndDate, now),
          ),
        ),
    ]);
    values.portfolio_count = portfolio[0]?.c ?? 0;
    values.delivered_orders = delivered[0]?.c ?? 0;
    values.customers = customers[0]?.c ?? 0;
    values.supported_sites = supported[0]?.c ?? 0;
  } catch (error) {
    // خطای گذرای دیتابیس هرگز صفحه اصلی را نباید بشکند — صفرها می‌مانند.
    // (fallback بیرونی هم همین صفرها را برمی‌گرداند.)
    console.error("readHomeStatValues failed", error);
  }
  return values;
  }, fallbackValues);
}

/**
 * توکن‌های داخل متن را جایگزین می‌کند: مقدار واقعی + آفست دستی مالک
 * ({{token+N}})؛ نتیجه هرگز منفی نمی‌شود و با ارقام فارسی نمایش داده می‌شود.
 * نسخه ۲.۶ — علاوه بر توکن‌ها، اگر مالک در متن پنل عدد انگلیسی نوشته باشد
 * (مثلا «50 مشتری» یا "1,250")، همان هم اتوماتیک به ارقام فارسی تبدیل می‌شود
 * تا همه‌ی اعداد سایت همیشه فارسی باشند.
 */
export function applyHomeStatTokens(text: string, values: Record<HomeStatToken, number>): string {
  return text
    .replace(HOME_STAT_TOKEN_PATTERN, (_m, token: HomeStatToken, sign: string | undefined, offset: string | undefined) => {
      const real = values[token] ?? 0;
      const manual = offset ? Number(offset) * (sign === "-" ? -1 : 1) : 0;
      return String(Math.max(0, real + manual));
    })
    // قاعده‌ی سراسری اعداد فارسی — هر عدد باقی‌مانده در متن پنل هم فارسی شود
    .replace(/\d[\d,]*/g, (m) => toFaDigits(m.replace(/,/g, "")));
}
