/**
 * چرخش رندوم روزانه (۲۴ ساعته) نمونه‌کارهای هیرو.
 *
 * هر ۲۴ ساعت (یک پنجره در شبانه‌روز به وقت UTC) یک
 * «bucket» جدید ساخته می‌شود؛ با یک PRNG دانه‌دار (mulberry32) روی همان
 * bucket، ترتیب نمونه‌کارهای منتشرشده به‌صورت کاملاً رندوم به‌هم می‌ریزد و
 * ۵ تای اول انتخاب می‌شوند.
 *
 * نتیجه: داخل هر پنجره‌ی ۲۴ ساعته همه‌ی بازدیدکننده‌ها **همان ۵ نمونه** را
 * می‌بینند (انتخاب پایدار و قابل‌کش)، و در پنجره‌ی بعدی یک انتخاب کاملاً
 * متفاوت و غیرقابل‌پیش‌بینی — بدون نیاز به cron یا کران‌جاب.
 */

/** PRNG سبک و دانه‌پذیر — خروجی یکسان برای دانه‌ی یکسان */
function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** شماره پنجره‌ی ۲۴ ساعته‌ی فعلی (UTC) — هر ۸۶۴۰۰ ثانیه یک واحد بالا می‌رود */
export function currentShowcaseBucket(now: number = Date.now()): number {
  return Math.floor(now / 86_400_000);
}

/**
 * انتخاب رندوم ۵ نمونه برای پنجره‌ی فعلی.
 * - items خالی → آرایه خالی
 * - کمتر از ۵ → همه به همان ترتیب رندوم
 */
export function pickShowcaseItems<T extends { id: string }>(
  items: T[],
  now: number = Date.now(),
  count = 5,
): T[] {
  if (items.length === 0) return [];
  const seed = currentShowcaseBucket(now) ^ 0x9e3779b9; // طلایی‌بخش دانه
  const rnd = mulberry32(seed);
  const shuffled = [...items];
  // Fisher–Yates
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  return shuffled.slice(0, count);
}
