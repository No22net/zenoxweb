import { unstable_cache } from "next/cache";

/**
 * کش ISR سراسری داده‌های عمومی — نسخه ۲.۶ (تصمیم مالک درباره‌ی سرعت سایت)
 *
 * مالک درخواست کرد: صفحاتی که «رندر پویا لازم ندارند» ایستا شوند و داده‌شان
 * هر ۱ ساعت یک‌بار تازه شود (۶ ساعت خیلی زیاد بود). این ماژول پوشش استاندارد
 * `unstable_cache` را حول کوئری‌های عمومی می‌گذارد:
 *
 *  - در build و اولین درخواست: کوئری زده می‌شود و نتیجه ذخیره می‌شود.
 *  - درخواست‌های بعدی تا ۱ ساعت: پاسخ فوری از کش Next (بدون رفت‌وبرگشت DB).
 *  - بعد از ۱ ساعت: بازتولید پس‌زمینه‌ای (stale-while-revalidate) — بازدیدکننده
 *    نسخه‌ی کهنه (اما سالم) را می‌بیند و درخواست بعدی نسخه‌ی تازه را.
 *  - تغییرات ادمین (ذخیره‌ی نمونه‌کار/تنظیمات/وبلاگ) با revalidatePath که
 *    در actionهای موجود هست، بلافاصله کش را می‌شکند — یعنی «ایستا ولی زنده».
 *
 * نکته‌ی build بدون دیتابیس: مرحله‌ی build در Dockerfile قبل از بالا آمدن
 * Postgres اجرا می‌شود؛ اگر کوئری حین build شکست بخورد، اینجا با fallback
 * مقدار امن برمی‌گردیم تا build هرگز قرمز نشود و در runtime داده‌ی واقعی با
 * اولین درخواستِ موفق جایگزین شود.
 */

/**
 * عمر کش داده‌های عمومی — نسخه ۲.۷ (تصمیم مالک): ۴ ساعت (۱۴۴۰۰ ثانیه).
 * «هر چند ساعت یک‌بار رندر گرفته شود تا سرعت لود فوق‌العاده بالا برود»؛
 * تغییرات ادمین همچنان با revalidatePath بلافاصله اعمال می‌شوند و پوسته
 * HTML مهمان (middleware) با max-age=60 سرو کهنه‌ی زنده دارد.
 */
export const ISR_REVALIDATE_SECONDS = 14400;

/** آپشن‌های استاندارد unstable_cache این پروژه — در Next 16 کلید keyPrefix ندارد. */
export function isrOptions(key: string) {
  return {
    revalidate: ISR_REVALIDATE_SECONDS,
    tags: [key] as [string],
  } as const;
}

/**
 * دور تا کوئری عمومی با کش Next — بدون هیچ تغییر رفتاری نسبت به فراخوانی مستقیم db.
 * key به‌عنوان cacheKey و tag (برای invalidation دقیق) استفاده می‌شود.
 */
export function unstableCacheHour<T>(key: string, fn: () => Promise<T>): Promise<T> {
  return unstable_cache(fn, [key], isrOptions(key))();
}

/**
 * کوئری عمومی با کش ۱ ساعته + fallback امن.
 * اگر DB در دسترس نباشد (حین build یا خطای گذرای runtime) به‌جای انداختن خطا،
 * مقدار fallback برگردانده می‌شود — صفحه‌ی ایستا هرگز 500 نمی‌دهد.
 */
export async function unstableCacheHourSafe<T>(
  key: string,
  fn: () => Promise<T>,
  fallback: T,
): Promise<T> {
  try {
    return await unstableCacheHour(key, fn);
  } catch (error) {
    // حین build دیتابیس نیست؛ در runtime خطای گذراست — هر دو با fallback جواب می‌گیرند.
    console.error(`[isr-cache] query "${key}" failed, using fallback`, error);
    return fallback;
  }
}
