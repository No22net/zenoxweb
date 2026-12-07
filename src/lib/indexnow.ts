import { SITE_URL_FALLBACK } from "./site-url";
import { LEGACY_INDEXNOW_KEY, isValidIndexNowKey, normalizeIndexNowKey } from "./seo-config";

/**
 * IndexNow — اعلام فوری آدرس‌های تازه/ویرایش‌شده به Bing، Yandex، Naver و
 * Seznam (گوگل از IndexNow پشتیبانی نمی‌کند و مسیرش سایتمپ/URL Inspection است).
 *
 * نسخه ۳.۳ — کلید دیگر در کد ثابت نیست: از پنل `/admin/seo` خوانده می‌شود و
 * فایلش به‌صورت داینامیک در `/<key>.txt` سرو می‌شود. کلید قدیمی فقط به‌عنوان
 * fallback سازگاری باقی مانده تا تأیید قبلی بینگ نشکند.
 *
 * همه‌ی خطاها بلعیده می‌شوند: IndexNow یک سیگنال «بهترین تلاش» است و هرگز
 * نباید انتشار مقاله یا استقرار سایت را با شکست مواجه کند.
 */
export const INDEXNOW_KEY = LEGACY_INDEXNOW_KEY;

function siteBase(): string {
  return (process.env.NEXT_PUBLIC_SITE_URL || SITE_URL_FALLBACK).replace(/\/+$/, "");
}

/** تبدیل مسیر داخلی به URL مطلق؛ URLهای مطلق دست‌نخورده می‌مانند. */
export function indexNowUrl(path: string): string {
  if (/^https?:\/\//i.test(path)) return path;
  return `${siteBase()}${path.startsWith("/") ? "" : "/"}${path}`;
}

export type IndexNowResult = {
  ok: boolean;
  status: number;
  submitted: number;
  /** پیام فارسی قابل‌نمایش در پنل/لاگ */
  message: string;
};

export type IndexNowOptions = {
  /** ارسال دستی از پنل، حتی وقتی ارسال خودکار خاموش است. */
  force?: boolean;
  /** کلید صریح (تست/ابزارها) — پیش‌فرض: کلید پنل و بعد کلید قدیمی. */
  key?: string;
  keyLocation?: string;
};

type ResolvedIndexNowConfig = {
  base: string;
  host: string;
  key: string;
  keyLocation: string;
  autoSubmit: boolean;
};

/** پیکربندی مؤثر: کلید پنل → کلید قدیمی → ارسال خودکار روشن. */
async function resolveConfig(options?: IndexNowOptions): Promise<ResolvedIndexNowConfig> {
  const base = siteBase();
  const host = new URL(base).host;

  if (options?.key && isValidIndexNowKey(options.key)) {
    const key = options.key.trim();
    return { base, host, key, keyLocation: options.keyLocation || `${base}/${key}.txt`, autoSubmit: true };
  }

  try {
    const { getSettings } = await import("./settings");
    const settings = await getSettings();
    const key = normalizeIndexNowKey(settings.indexNowKey) || INDEXNOW_KEY;
    return {
      base,
      host,
      key,
      keyLocation: `${base}/${key}.txt`,
      autoSubmit: settings.indexNowAutoSubmit !== false,
    };
  } catch {
    return {
      base,
      host,
      key: INDEXNOW_KEY,
      keyLocation: `${base}/${INDEXNOW_KEY}.txt`,
      autoSubmit: true,
    };
  }
}

/** توضیح فارسی کدهای پاسخ رسمی IndexNow (برای نمایش در پنل). */
function statusMessage(status: number): string {
  switch (status) {
    case 200:
      return "ارسال شد؛ آدرس‌ها دریافت شدند.";
    case 202:
      return "دریافت شد؛ اعتبارسنجی کلید در حال انجام است (معمولاً چند دقیقه).";
    case 400:
      return "درخواست نامعتبر است (ساختار URLها/کلید).";
    case 403:
      return "کلید یا فایل کلید نامعتبر است؛ «بررسی فایل کلید» را اجرا کنید.";
    case 422:
      return "آدرس‌ها با دامنه‌ی سایت هم‌خوان نیستند (host/keyLocation).";
    case 429:
      return "سهمیه/نرخ ارسال زیاد است؛ کمی بعد دوباره تلاش کنید.";
    default:
      return status ? `پاسخ ${status} از IndexNow.` : "اتصال به IndexNow برقرار نشد.";
  }
}

/**
 * ارسال حداکثر ۱۰٬۰۰۰ URL یک‌جا. پروتکل فقط URLهای همان host را می‌پذیرد،
 * پس ورودی‌های بیرونی بی‌صدا حذف می‌شوند.
 */
export async function submitIndexNow(
  urls: readonly string[],
  options?: IndexNowOptions,
): Promise<IndexNowResult> {
  const config = await resolveConfig(options);
  const list = Array.from(
    new Set(
      urls
        .map((url) => url.trim())
        .filter((url) => url === config.base || url.startsWith(`${config.base}/`)),
    ),
  ).slice(0, 10_000);

  if (list.length === 0) {
    return { ok: true, status: 0, submitted: 0, message: "هیچ آدرس معتبری از همین دامنه پیدا نشد." };
  }

  // خاموش‌بودن ارسال خودکار فقط مسیرهای پس‌زمینه را می‌بندد؛ ارسال دستی پنل
  // با force انجام می‌شود.
  if (!config.autoSubmit && !options?.force) {
    return { ok: true, status: 0, submitted: 0, message: "ارسال خودکار IndexNow خاموش است." };
  }

  try {
    const response = await fetch("https://api.indexnow.org/indexnow", {
      method: "POST",
      headers: { "Content-Type": "application/json; charset=utf-8" },
      body: JSON.stringify({
        host: config.host,
        key: config.key,
        keyLocation: config.keyLocation,
        urlList: list,
      }),
      cache: "no-store",
      signal: AbortSignal.timeout(10_000),
    });
    // 200 = پذیرفته شد؛ 202 = کلید در انتظار تأیید (موتور بعداً بررسی می‌کند).
    return {
      ok: response.ok || response.status === 202,
      status: response.status,
      submitted: list.length,
      message: statusMessage(response.status),
    };
  } catch (error) {
    console.error("[indexnow] submit failed", error);
    return { ok: false, status: 0, submitted: 0, message: statusMessage(0) };
  }
}

/**
 * ارسال همه‌ی آدرس‌های سایتمپ به IndexNow.
 *
 * ابتدا سایتمپ را مستقیم از همان ماژول `lib/sitemap` می‌سازد (بدون وابستگی به
 * شبکه/دامنه‌ی عمومی) و اگر آن شکست خورد، نسخه‌ی HTTP را می‌خواند.
 */
export async function submitSitemapToIndexNow(options?: IndexNowOptions): Promise<IndexNowResult> {
  try {
    const { buildSitemap } = await import("./sitemap");
    const entries = await buildSitemap();
    if (entries.length > 0) {
      return submitIndexNow(entries.map((entry) => entry.url), options);
    }
  } catch (error) {
    console.error("[indexnow] local sitemap build failed", error);
  }

  const base = siteBase();

  /**
   * خواندن یک فایل سایتمپ؛ اگر خودش index باشد، فایل‌های فرزند را هم می‌خواند.
   * بدون این منطق، پس از تبدیل `/sitemap.xml` به index، آدرس‌هایی که به
   * IndexNow می‌رفتند خودِ فایل‌های سایتمپ بودند نه صفحه‌های واقعی سایت.
   */
  const collectUrls = async (url: string): Promise<string[]> => {
    const response = await fetch(url, {
      cache: "no-store",
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) return [];
    const xml = await response.text();
    const locs = [...xml.matchAll(/<loc>(.*?)<\/loc>/g)].map((match) =>
      match[1].replace(/&amp;/g, "&").trim(),
    );
    if (/<sitemapindex[\s>]/i.test(xml)) {
      const nested = await Promise.all(locs.map((child) => collectUrls(child).catch(() => [])));
      return nested.flat();
    }
    return locs;
  };

  try {
    const urls = await collectUrls(`${base}/sitemap.xml`);
    if (urls.length === 0) {
      return { ok: false, status: 0, submitted: 0, message: "خواندن سایتمپ ناموفق بود." };
    }
    return submitIndexNow(urls, options);
  } catch (error) {
    console.error("[indexnow] sitemap fetch failed", error);
    return { ok: false, status: 0, submitted: 0, message: "خواندن سایتمپ ناموفق بود." };
  }
}
