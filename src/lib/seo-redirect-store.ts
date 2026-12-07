import { eq } from "drizzle-orm";

import { db } from "@/db";
import { seoRedirects } from "@/db/schema";
import type { SeoRedirectRule } from "./seo-redirects";

/**
 * خواندن ریدایرکت‌ها برای proxy — نسخه ۳.۳
 *
 * چرا کش درون‌حافظه‌ای کوتاه؟ proxy روی هر درخواست HTML اجرا می‌شود و یک
 * کوئری دیتابیس به‌ازای هر درخواست، هم pool را اشغال می‌کند هم TTFB را بالا
 * می‌برد. با TTL بیست‌ثانیه‌ای، تغییر پنل حداکثر ۲۰ ثانیه بعد اعمال می‌شود و
 * در عوض فقط یک کوئری در هر ۲۰ ثانیه (به‌ازای هر پروسه) زده می‌شود.
 *
 * اگر دیتابیس در دسترس نباشد، به‌جای شکستن سایت، آخرین نسخه‌ی کش‌شده (یا لیست
 * خالی) برگردانده می‌شود و ۱۰ ثانیه تلاش دوباره نمی‌کند تا pool با خطا
 * اشباع نشود. ریدایرکت یک قابلیت «بهترین تلاش» است، نه مسیر حیاتی رندر.
 */

type RedirectCache = { at: number; rules: SeoRedirectRule[] };

let cache: RedirectCache | null = null;
let failedAt = 0;

const CACHE_TTL_MS = 20_000;
const FAILURE_BACKOFF_MS = 10_000;

/** بعد از ذخیره‌ی پنل، نسخه‌ی کش‌شده را دور می‌ریزیم (اگر همان پروسه باشد). */
export function invalidateSeoRedirectCache() {
  cache = null;
  failedAt = 0;
}

export async function getActiveRedirectRules(): Promise<SeoRedirectRule[]> {
  const now = Date.now();
  if (cache && now - cache.at < CACHE_TTL_MS) return cache.rules;
  if (now - failedAt < FAILURE_BACKOFF_MS) return cache?.rules ?? [];

  try {
    const rows = await db
      .select({
        id: seoRedirects.id,
        fromPath: seoRedirects.fromPath,
        toPath: seoRedirects.toPath,
        statusCode: seoRedirects.statusCode,
        enabled: seoRedirects.enabled,
        note: seoRedirects.note,
      })
      .from(seoRedirects)
      .where(eq(seoRedirects.enabled, true));

    const rules: SeoRedirectRule[] = rows.map((row) => ({
      id: row.id,
      fromPath: row.fromPath,
      toPath: row.toPath,
      statusCode: row.statusCode,
      enabled: row.enabled,
      note: row.note,
    }));
    cache = { at: now, rules };
    return rules;
  } catch (error) {
    failedAt = now;
    console.error("[seo-redirects] read failed", error);
    return cache?.rules ?? [];
  }
}

/** پیدا کردن قاعده‌ی منطبق؛ اسلش پایانی مبدأ و مسیر درخواست نادیده گرفته می‌شود. */
export async function matchSeoRedirect(pathname: string): Promise<SeoRedirectRule | null> {
  const normalized = pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname;
  const rules = await getActiveRedirectRules();
  return (
    rules.find((rule) => rule.fromPath === pathname || rule.fromPath === normalized) ?? null
  );
}
