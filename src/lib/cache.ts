/**
 * کش در-پردازه‌ای (in-process) با TTL برای کوئری‌های عمومی سایت — نسخه ۲.۵.
 *
 * چرا؟ صفحات عمومی (خانه/نمونه‌کار/وبلاگ) قبلاً force-dynamic بودند و هر بازدید
 * (مخصوصاً روی موبایل با شبکه‌ی کند) چند کوئری سنگین می‌زد. با این لایه:
 *  - بازدید اول: کوئری اجرا و نتیجه برای TTL کش می‌شود.
 *  - بازدیدهای بعدی: پاسخ فوری از حافظه (صفر کوئری DB).
 *  - بعد از TTL: یک بازدید کوئری را تازه می‌کند و بقیه از همان استفاده می‌کنند
 *    (single-flight — همزمان‌ها منتظر همان یک Promise می‌مانند).
 *  - بعد از هر تغییر ادمین (ساخت سفارش/مقاله/نمونه‌کار...) `invalidate` صدا
 *    زده می‌شود تا محتوای جدید بلافاصله دیده شود، بدون دست‌کاری stale-while-revalidate.
 *
 * این کش فقط برای داده‌ی **عمومی و کم‌تغییر** است؛ داده‌ی کاربر-محور (پنل،
 * سفارش‌های شخصی) هرگز نباید از اینجا رد شود.
 */

type Entry = { value: unknown; expiresAt: number };

const store = new Map<string, Entry>();
const inflight = new Map<string, Promise<unknown>>();

const MAX_ENTRIES = 200;

function evictIfNeeded() {
  if (store.size <= MAX_ENTRIES) return;
  // ساده‌ترین سیاست پاک‌سازی: قدیمی‌ترین ورودی‌ها (Map ترتیب درج را نگه می‌دارد)
  const overflow = store.size - MAX_ENTRIES;
  let i = 0;
  for (const key of store.keys()) {
    if (i++ >= overflow) break;
    store.delete(key);
  }
}

/** خواندن/محاسبه با کش TTL + single-flight. */
export async function cached<T>(key: string, ttlMs: number, fn: () => Promise<T>): Promise<T> {
  const now = Date.now();
  const hit = store.get(key) as Entry | undefined;
  if (hit && hit.expiresAt > now) return hit.value as T;

  const pending = inflight.get(key);
  if (pending) return pending as Promise<T>;

  const p = fn()
    .then((value) => {
      store.set(key, { value, expiresAt: Date.now() + ttlMs });
      evictIfNeeded();
      return value;
    })
    .finally(() => {
      inflight.delete(key);
    });
  inflight.set(key, p);
  return p;
}

