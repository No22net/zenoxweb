import type { Metadata } from "next";

import {
  SEO_PAGE_DEFAULTS,
  keywordMapForPage,
  mergeKeywords,
  parseKeywordTargets,
  parseSeoPages,
  type SeoPageKey,
} from "./seo-pages";
import type { Settings } from "./settings";

/**
 * کارت پیش‌نمایش پیش‌فرض لینک (۱۲۰۰×۶۳۰).
 *
 * چرا لازم شد: قبلاً وقتی صفحه‌ای og:image اختصاصی نداشت، متای ریشه به
 * favicon (۱۹۲px) برمی‌گشت و در تلگرام/واتساپ یک لوگوی کوچک و تار نشان داده
 * می‌شد. این کارت با نسبت درست شبکه‌های اجتماعی ساخته شده و حجمش کم است
 * (۷۶KB) تا اسکرپر تلگرام سریع دانلودش کند.
 */
export const DEFAULT_OG_IMAGE = "/brand/og-default.png";

/**
 * سریال‌سازی امن JSON-LD برای تزریق داخل <script type="application/ld+json">.
 *
 * نسخه ۳.۲.۲ — `JSON.stringify` تنها کافی نیست: اگر عنوان مقاله یا پاسخ FAQ
 * شامل `</script>` باشد، رشته از تگ اسکریپت بیرون می‌زند و به HTML اجراشدنی
 * تبدیل می‌شود (XSS). جایگزینی `<` با `\u003c` (و همان برای U+2028/2029 که
 * در JS خط جدید محسوب می‌شوند) این خروج را غیرممکن می‌کند؛ JSON همچنان معتبر
 * و برای خزنده‌ها خوانا است.
 */
export function jsonLdHtml(data: unknown): string {
  return JSON.stringify(data)
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
}

/** متای og:image کامل با ابعاد صریح — اسکرپرها بدون ابعاد، قاب را حدس می‌زنند. */
export function defaultOgImage(alt = "زنوکس وب") {
  return { url: DEFAULT_OG_IMAGE, width: 1200, height: 630, alt };
}

/**
 * سازنده‌ی متادیتای هر صفحه — نسخه ۳.۲
 *
 * زنجیره‌ی اولویت (بدون شکستن رفتار قبلی):
 *   ۱) مقدار ذخیره‌شده‌ی همان صفحه در پنل تنظیمات → سئو
 *   ۲) برای صفحه اصلی: همان seoTitle/seoDescription/seoKeywords عمومی
 *   ۳) متن پیش‌فرض فعلی سایت از SEO_PAGE_DEFAULTS
 *
 * کلیدواژه‌های «نقشه‌ی جستجو» (عبارت‌هایی که مالک به این صفحه وصل کرده) هم
 * خودکار به متای همان صفحه اضافه می‌شوند — یعنی یک جستجو، یک صفحه‌ی مقصد.
 *
 * این تابع خالص است (بدون I/O) تا هم در generateMetadata صفحات و هم در
 * generateMetadata ریشه قابل استفاده باشد.
 */
/**
 * متای صفحات خصوصی (ورود، ثبت‌نام، حساب کاربری، پنل‌ها، پرداخت، قرارداد).
 *
 * نسخه ۳.۵ — قبلاً این صفحات canonicalِ صفحه‌ی اصلی را از layout ریشه ارث
 * می‌بردند و در Search Console به‌عنوان «Alternative page with proper
 * canonical tag» ثبت می‌شدند. حالا هیچ canonicalای ندارند و صریحاً noindex‌اند؛
 * حتی اگر روزی کسی canonical را به روت برگرداند، این صفحات مستقل می‌مانند.
 */
export function privatePageMetadata(title: string, description?: string): Metadata {
  return {
    title,
    ...(description ? { description } : {}),
    robots: { index: false, follow: false, nocache: true },
    alternates: { canonical: null },
  };
}

/**
 * حذف «برند تکراری» از انتهای عنوان.
 *
 * بعضی عنوان‌ها در پنل با پسوند «| زنوکس وب» ذخیره شده‌اند و قالب عنوان ریشه
 * (`%s | زنوکس وب`) هم همان برند را اضافه می‌کند؛ نتیجه در سرچ کنسول چیزی مثل
 * «عنوان مقاله | زنوکس وب | زنوکس وب» بود — بخشی از بودجه‌ی عنوان هدر می‌رفت
 * و عنوان در نتایج گوگل کوتاه‌شده دیده می‌شد.
 */
export function stripBrandSuffix(title: string, brandName: string): string {
  const brand = (brandName || "").trim();
  if (!brand) return title.trim();
  const escaped = brand.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const trimmed = title
    .replace(new RegExp(`\\s*[|\\u2013\\u2014\\-\u00b7\u2022]\\s*${escaped}\\s*$`, "i"), "")
    .trim();
  return trimmed || title.trim();
}

/**
 * کوتاه‌کردن امن عنوان متا — ترجیحاً در مرز کلمه، با حفظ معنا.
 *
 * چرا لازم شد: بینگ برای `/blog/what-is-domain` عنوانی ۱۲۰ کاراکتری دیده بود
 * (عنوان مقاله در دیتابیس یک جملهٔ کامل بود) و آن را «Title too long» ثبت
 * می‌کرد. عنوان متا باید حدود ۵۰–۶۰ کاراکتر باشد؛ بریدن وسط کلمه یا حذف
 * بی‌قاعده، عنوان را بی‌معنا می‌کند.
 */
export function clampMetaTitle(title: string, max = 60): string {
  const clean = title.replace(/\s+/g, " ").trim();
  if (clean.length <= max) return clean;
  const cut = clean.slice(0, Math.max(1, max - 1));
  const lastSpace = cut.lastIndexOf(" ");
  const base = (lastSpace > Math.floor(max * 0.55) ? cut.slice(0, lastSpace) : cut)
    .replace(/[\s،,.;:!?|–—-]+$/u, "")
    .trim();
  return `${base || cut.trim()}…`;
}

/**
 * تضمین حداقل طول توضیح متا — بدون تولید متن تکراری برای صفحاتی که از قبل
 * توضیح کافی دارند.
 *
 * بینگ توضیح‌های کوتاه‌تر از حدود ۱۰۰ کاراکتر را «too short» می‌داند. برای
 * مقالات/نمونه‌کارهای قدیمی که فقط یک خلاصهٔ ۳۰–۶۰ کاراکتری دارند، یک جملهٔ
 * تکمیلی مرتبط اضافه می‌شود؛ محتوای اصلی دست‌نخورده می‌ماند.
 */
function trimMetaDescription(value: string, max: number): string {
  if (value.length <= max) return value;
  const hard = value.slice(0, max).trim();
  const cut = hard.replace(/\s+\S*$/u, "").replace(/[\s،,.;:!?|–—-]+$/u, "").trim();
  return cut || hard;
}

export function ensureMetaDescription(
  description: string,
  fallbackTail: string,
  min = 100,
  max = 160,
): string {
  const clean = description.replace(/\s+/g, " ").trim();
  const tail = fallbackTail.replace(/\s+/g, " ").trim();
  if (!clean) return trimMetaDescription(tail, max);
  if (clean.length >= min) return trimMetaDescription(clean, max);
  if (!tail) return clean;
  const separator = /[.!؟…]$/.test(clean) ? " " : ". ";
  return trimMetaDescription((clean + separator + tail).replace(/\s+/g, " ").trim(), max);
}

/**
 * هندل توییتر برای کارت شبکه‌های اجتماعی — ورودی مالک ممکن است `@name`،
 * `name` یا لینک کامل `https://x.com/name` باشد؛ خروجی همیشه `@name` یا
 * رشته‌ی خالی است (مقدار نامعتبر هرگز به متادیتا نمی‌رسد).
 */
export function normalizeTwitterHandle(raw: string): string {
  const value = (raw || "").trim();
  if (!value) return "";
  const withoutUrl = value
    .replace(/^https?:\/\/(?:www\.)?(?:x|twitter)\.com\//i, "")
    .replace(/^@+/, "")
    .replace(/\/+$/, "");
  return /^[A-Za-z0-9_]{1,15}$/.test(withoutUrl) ? `@${withoutUrl}` : "";
}
export function buildPageMetadata(
  key: SeoPageKey,
  settings: Settings,
  extra?: { alternates?: Metadata["alternates"] },
): Metadata {
  const saved = parseSeoPages(settings.seoPages)[key] ?? {};
  const def = SEO_PAGE_DEFAULTS[key];
  const isHome = key === "home";
  const targets = parseKeywordTargets(settings.seoKeywordMap);

  // عنوان ذخیره‌شده در پنل ممکن است خودش با «| برند» تمام شده باشد؛ یک‌بار
  // حذف و بعد در مرز کلمه کوتاه می‌شود تا قالب ریشه دوباره برند را اضافه کند.
  const rawTitle = saved.title || (isHome ? settings.seoTitle.trim() : "") || def.title;
  const siteBrand = settings.siteName || "زنوکس وب";
  // بودجه‌ی ۶۰ کاراکتری پسوند « | برند» را هم حساب می‌کند؛ وگرنه عنوان ۶۰
  // کاراکتری با پسوند به ۷۰ می‌رسید و همان هشدار Title too long برمی‌گشت.
  const title = clampMetaTitle(
    stripBrandSuffix(rawTitle, siteBrand),
    Math.max(24, 60 - ` | ${siteBrand}`.length),
  );
  const description = ensureMetaDescription(
    saved.description || (isHome ? settings.seoDescription.trim() : "") || def.description,
    `برای مشاوره پروژه و مشاهده نمونهکارها با استودیو ${settings.siteName || "زنوکس وب"} در تماس باشید.`,
  );
  // اگر مالک برای صفحه کلیدواژه ننوشته، پیش‌فرض همان صفحه حفظ می‌شود؛
  // کلیدواژه‌های عمومی (صفحه اصلی) و نقشه‌ی جستجو هم به آن اضافه می‌شوند.
  const keywords = mergeKeywords(
    saved.keywords && saved.keywords.length > 0 ? saved.keywords : def.keywords,
    isHome ? settings.seoKeywords : undefined,
    keywordMapForPage(targets, key),
  );
  const canonical = saved.canonical || def.canonical;
  // تصویر پیش‌فرض اشتراک‌گذاری از پنل (تب پیش‌فرض‌ها) — خالی یعنی کارت برند.
  const ogImage = saved.ogImage || (settings.seoOgImage || "").trim();
  const ogTitle = saved.ogTitle?.trim() || title;
  const ogDescription = saved.ogDescription?.trim() || description;
  const twitterHandle = normalizeTwitterHandle(settings.seoTwitterHandle || "");
  const noindex = saved.noindex === true;
  const nofollow = saved.nofollow === true;

  return {
    title,
    description,
    keywords,
    alternates: {
      canonical,
      ...(extra?.alternates ?? {}),
    },
    openGraph: {
      type: "website",
      locale: "fa_IR",
      siteName: settings.siteName || "زنوکس وب",
      title: ogTitle,
      description: ogDescription,
      url: canonical,
      images: ogImage ? [{ url: ogImage }] : [defaultOgImage(title)],
    },
    twitter: {
      card: "summary_large_image",
      title: ogTitle,
      description: ogDescription,
      images: ogImage ? [ogImage] : [DEFAULT_OG_IMAGE],
      ...(twitterHandle ? { site: twitterHandle, creator: twitterHandle } : {}),
    },
    ...(noindex || nofollow
      ? { robots: { index: !noindex, follow: !nofollow } as Metadata["robots"] }
      : {}),
  };
}
