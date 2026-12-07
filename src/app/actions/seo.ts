"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";

import { db } from "@/db";
import { seoRedirects, siteSettings } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { hasAdminPermission } from "@/lib/permissions";
import { invalidateSettingsCache, SETTINGS_ID } from "@/lib/settings";
import {
  SEO_PAGES,
  mergePageKeywordsIntoTargets,
  parseKeywordTargets,
  parseSeoPages,
  splitKeywords,
} from "@/lib/seo-pages";
import {
  buildRobotsTxt,
  normalizeIndexNowKey,
  normalizeRobotsText,
  parseRobotsRules,
  parseVerificationFiles,
} from "@/lib/seo-config";
import { parsePortfolioCategories, parsePortfolioTagRules } from "@/lib/portfolio-taxonomy";
import { getSettings } from "@/lib/settings";
import { parseSeoRedirects } from "@/lib/seo-redirects";
import { invalidateSeoRedirectCache } from "@/lib/seo-redirect-store";
import { signalFailure, signalSuccess } from "@/lib/action-signals";
import { safeCopyHref } from "@/lib/site-copy";
import { SITE_URL_FALLBACK } from "@/lib/site-url";

/**
 * گارد مشترک همه‌ی اکشن‌های پنل سئو.
 *
 * صفحه‌ی `/admin/seo` از قبل با دسترسی `seo` هم باز می‌شد، ولی اکشن‌ها فقط
 * `settings` می‌پذیرفتند؛ نتیجه یک پنل قابل‌مشاهده و غیرقابل‌ویرایش بود که هر
 * ذخیره‌اش FORBIDDEN می‌داد. هر دو دسترسی معتبرند تا ادمین‌های فعلی `settings`
 * چیزی از دست ندهند.
 */
async function requireSeoEditor(): Promise<void> {
  const user = await getCurrentUser();
  const allowed = Boolean(
    user &&
      (user.role === "OWNER" ||
        hasAdminPermission(user, "seo") ||
        hasAdminPermission(user, "settings")),
  );
  if (!allowed) throw new Error("FORBIDDEN");
}
import { submitSitemapToIndexNow } from "@/lib/indexnow";
import { toFa } from "@/lib/format";

/**
 * اکشن‌های بخش مستقل «سئو» — نسخه ۳.۳
 *
 * هر تب فرم و اکشن مستقل دارد؛ ذخیره‌ی یک بخش هیچ فیلد بخش دیگر را بازنویسی
 * نمی‌کند (برخلاف اکشن قدیمی که کل تنظیمات سئو را یک‌جا می‌نوشت).
 */

const str = (fd: FormData, key: string) => String(fd.get(key) ?? "").trim();

/** خواندن JSON از یک فیلد مخفی؛ هر ورودی خراب → null. */
function jsonField(fd: FormData, key: string): unknown {
  const raw = fd.get(key);
  if (typeof raw !== "string" || !raw.trim()) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

/** canonical/OG: فقط مسیر داخلی یا http/https؛ پروتکل-نسبی (`//`) رد می‌شود. */
function safeSeoUrl(raw: string): string {
  const href = safeCopyHref(raw);
  return href && !href.startsWith("//") ? href : "";
}

/**
 * ذخیره‌ی افزایشی + تازه‌سازی همه‌ی لایه‌ها.
 *
 * متاتگ‌ها در root layout و metadata صفحات خوانده می‌شوند؛ پس علاوه بر
 * `/admin/seo`، کل درخت layout و مسیر همه‌ی صفحات عمومی تازه می‌شود.
 */
async function persist(patch: Partial<typeof siteSettings.$inferInsert>) {
  await db
    .update(siteSettings)
    .set({ ...patch, updatedAt: new Date() })
    .where(eq(siteSettings.id, SETTINGS_ID));
  invalidateSettingsCache();
  revalidatePath("/admin/seo");
  revalidatePath("/admin/settings");
  revalidatePath("/", "layout");
  for (const page of SEO_PAGES) {
    if (page.path !== "/") revalidatePath(page.path);
  }
}

/* ---------------------- پیش‌فرض‌های عمومی سایت ---------------------- */

export async function saveSeoDefaultsAction(formData: FormData) {
  await requireSeoEditor();

  await persist({
    seoTitle: str(formData, "seoTitle").replace(/\s+/g, " ").slice(0, 120),
    seoDescription: str(formData, "seoDescription").replace(/\s+/g, " ").slice(0, 320),
    seoKeywords: splitKeywords(str(formData, "seoKeywords")),
    // خالی = همان کارت پیش‌فرض برند؛ مقدار نامعتبر هم خالی ذخیره می‌شود تا
    // هرگز آدرس آلوده به متادیتا نرسد.
    seoOgImage: safeSeoUrl(str(formData, "seoOgImage")),
    seoTwitterHandle: str(formData, "seoTwitterHandle").slice(0, 60),
  });

  return signalSuccess("پیش‌فرض‌های سئو ذخیره شد.");
}

/* --------------------------- متای هر صفحه --------------------------- */

export async function saveSeoPagesAction(formData: FormData) {
  await requireSeoEditor();

  // کل فرم به‌صورت یک JSON مخفی می‌آید؛ parseSeoPages خودش طول‌ها، انواع و
  // کلیدهای مجاز را دوباره بررسی می‌کند (اعتماد به کلاینت نداریم).
  const pages = parseSeoPages(jsonField(formData, "seoPagesJson") ?? {});
  const current = await getSettings().catch(() => null);
  const keywordMap = mergePageKeywordsIntoTargets(
    pages,
    parseKeywordTargets(current?.seoKeywordMap),
  );

  // canonical و تصویر OG فقط مسیر داخلی یا http/https می‌پذیرند؛ هر ورودی
  // دیگری (مثل javascript: یا //evil) حذف می‌شود تا متای صفحه آلوده نشود.
  // این همان قاعده‌ی اکشن قدیمی تنظیمات است که با جداشدن بخش سئو نباید گم شود.
  for (const page of SEO_PAGES) {
    const entry = pages[page.key];
    if (!entry) continue;
    if (entry.canonical) {
      const safe = safeSeoUrl(entry.canonical);
      if (safe) entry.canonical = safe;
      else delete entry.canonical;
    }
    if (entry.ogImage) {
      const safe = safeSeoUrl(entry.ogImage);
      if (safe) entry.ogImage = safe;
      else delete entry.ogImage;
    }
  }

  // کلیدواژه‌های دستی همین فرم در نقشه‌ی جستجو هم ثبت می‌شوند؛ وگرنه دو تب
  // داده‌ی جدا نگه می‌داشتند و مالک مجبور بود هر عبارت را دوباره وارد کند.
  await persist({ seoPages: pages, seoKeywordMap: keywordMap });

  return signalSuccess("متای همه‌ی صفحات ذخیره شد و کلیدواژه‌های تازه در نقشه‌ی کلمات ثبت شدند.");
}

/* ------------------------ نقشه‌ی کلمات کلیدی ------------------------ */

export async function saveSeoKeywordMapAction(formData: FormData) {
  await requireSeoEditor();

  const targets = parseKeywordTargets(jsonField(formData, "seoKeywordMap") ?? []);
  await persist({ seoKeywordMap: targets });

  return signalSuccess("نقشه‌ی کلمات کلیدی ذخیره شد.");
}

/* ------------------- تأیید مالکیت + فایل‌های ریشه ------------------- */

export async function saveSeoVerificationAction(formData: FormData) {
  await requireSeoEditor();

  const files = parseVerificationFiles(jsonField(formData, "seoVerificationFilesJson") ?? []);

  // فایل تأیید در ریشه‌ی دامنه سرو می‌شود؛ اگر .html آن کد اجرایی داشته باشد،
  // عملاً یک XSS عمومی روی دامنه است. محتوای تأیید گوگل/یاندکس هیچ اسکریپتی
  // ندارد، پس هر الگوی اجرایی رد می‌شود (هدر CSP هم توسط proxy بازنویسی
  // می‌شود و نمی‌شود به آن تکیه کرد).
  const executableHtml =
    /<\s*(script|iframe|object|embed|link|style|form|base)\b|on[a-z]+\s*=|javascript:/i;
  const unsafeFile = files.find(
    (file) => /\.html?$/i.test(file.name) && executableHtml.test(file.content),
  );
  if (unsafeFile) {
    return signalFailure(
      `فایل «${unsafeFile.name}» شامل کد اجرایی است. برای تأیید مالکیت فقط محتوای استاندارد (مثل خط google-site-verification) مجاز است.`,
    );
  }

  await persist({
    googleSiteVerification: str(formData, "googleSiteVerification").slice(0, 200),
    bingSiteVerification: str(formData, "bingSiteVerification").slice(0, 200),
    seoVerificationFiles: files,
  });

  const metaCodes = [
    str(formData, "googleSiteVerification") ? "گوگل" : "",
    str(formData, "bingSiteVerification") ? "بینگ" : "",
  ].filter(Boolean);

  return signalSuccess(
    `کدهای تأیید ذخیره شد${metaCodes.length ? ` (${metaCodes.join(" و ")})` : ""} — ` +
      `${toFa(files.length)} فایل ریشه فعال است.`,
  );
}

/* ------------------------------ IndexNow ------------------------------ */

export async function saveIndexNowSettingsAction(formData: FormData) {
  await requireSeoEditor();

  const key = normalizeIndexNowKey(str(formData, "indexNowKey"));
  if (!key) {
    return signalFailure(
      "کلید IndexNow باید ۸ تا ۱۲۸ کاراکتر و فقط شامل حروف انگلیسی، عدد و خط تیره باشد.",
    );
  }

  await persist({
    indexNowKey: key,
    indexNowAutoSubmit: formData.get("indexNowAutoSubmit") === "on",
  });

  return signalSuccess("کلید و تنظیمات IndexNow ذخیره شد.");
}

/* ---------------------------- robots.txt ---------------------------- */

/**
 * ذخیره‌ی robots.txt با کنترل کامل.
 *
 * مالک خواست همه‌ی محتوای فایل قابل‌تغییر باشد (نه فقط افزودن قاعده)، پس متن
 * خام ذخیره می‌شود و `src/app/robots.txt/route.ts` همان را عیناً سرو می‌کند.
 * سوییچ اضطراری `robotsBlockAll` می‌ماند و در خروجی بر متن خام اولویت دارد؛
 * قواعد اضافی قدیمی هم دست‌نخورده نگه داشته می‌شوند تا داده‌ای از دست نرود
 * (متن ذخیره‌شده از قبل شامل آن‌هاست).
 */
export async function saveSeoRobotsAction(formData: FormData) {
  await requireSeoEditor();

  const current = parseRobotsRules((await getSettings().catch(() => null))?.seoRobots);
  const blockAll = formData.get("robotsBlockAll") === "on";
  const robotsText = normalizeRobotsText(str(formData, "robotsText"));

  // متن خام حتی در حالت «بستن کامل» حفظ می‌شود: سوییچ اضطراری روی خروجی
  // اعمال می‌شود و بعد از خاموش‌کردنش، متن قبلی مالک دوباره سرو می‌شود
  // (قبلاً متن پاک می‌شد و بازکردن سایت، فایل را به پیش‌فرض برمی‌گرداند).
  const rules = { ...current, blockAll };
  const savedText = robotsText;

  await persist({ seoRobots: rules, seoRobotsText: savedText });
  revalidatePath("/robots.txt");

  const effective = buildRobotsTxt(
    savedText,
    rules,
    (process.env.NEXT_PUBLIC_SITE_URL || SITE_URL_FALLBACK).replace(/\/+$/, ""),
  );
  const lineCount = effective.split("\n").filter((line) => line.trim()).length;

  return signalSuccess(
    blockAll
      ? "robots.txt ذخیره شد — سایت موقتاً برای همه‌ی خزنده‌ها بسته است."
      : `robots.txt با ${toFa(lineCount)} خط ذخیره شد.`,
  );
}

/* ------------------ دسته‌بندی نمونه‌کارها + قواعد تگ ------------------ */

/**
 * ذخیره‌ی دسته‌ها و قواعد تگ خودکار.
 *
 * چرا در بخش سئو؟ چون این دو مستقیم روی کلیدواژه‌های متای نمونه‌کارها و
 * آرشیوهای دسته اثر می‌گذارند؛ مالک باید در همان‌جا ببیند چه چیزی به گوگل
 * می‌رود. چون تگ‌ها در لحظه‌ی نمایش ساخته می‌شوند، همین ذخیره فوراً روی همه‌ی
 * نمونه‌کارهای قبلی اعمال می‌شود.
 */
export async function savePortfolioTaxonomyAction(formData: FormData) {
  await requireSeoEditor();

  const categories = parsePortfolioCategories(jsonField(formData, "portfolioCategoriesJson") ?? []);
  const rules = parsePortfolioTagRules(jsonField(formData, "portfolioTagRulesJson") ?? []);

  await persist({ portfolioCategories: categories, portfolioTagRules: rules });
  revalidatePath("/ideas");
  revalidatePath("/ideas/category/[slug]", "page");
  revalidatePath("/admin/templates");

  return signalSuccess(
    `${toFa(categories.length)} دسته و ${toFa(rules.filter((rule) => rule.enabled).length)} قاعده‌ی تگ فعال ذخیره شد — روی همه‌ی نمونه‌کارهای قبلی هم اعمال شد.`,
  );
}

/* ------------------------- بررسی سلامت فایل ------------------------- */

function siteBase(): string {
  return (process.env.NEXT_PUBLIC_SITE_URL || SITE_URL_FALLBACK).replace(/\/+$/, "");
}

/**
 * بررسی دسترس‌پذیری یک فایل ریشه (کلید IndexNow / فایل تأیید).
 *
 * اول آدرس عمومی سایت بررسی می‌شود (همان چیزی که گوگل/بینگ می‌بیند) و اگر
 * شبکه/DNS/پروکسی اجازه نداد، نسخه‌ی loopback همان پنل. این تفکیک مهم است:
 * در محیط داکر، ممکن است دامنه هنوز DNS نشده باشد ولی خود اپ فایل را درست
 * سرو کند.
 */
export async function checkSeoAssetAction(rawPath: string) {
  await requireSeoEditor();

  const path = typeof rawPath === "string" ? rawPath.trim().slice(0, 300) : "";
  if (!path.startsWith("/") || path.startsWith("//") || path.includes("..") || /[\s<>"'`]/.test(path)) {
    return { ok: false, status: 0, url: "", message: "مسیر فایل نامعتبر است." };
  }

  const base = siteBase();
  const candidates = [
    `${base}${path}`,
    `http://127.0.0.1:${process.env.PORT ?? "3000"}${path}`,
  ];

  let lastStatus = 0;
  let lastUrl = candidates[0];

  for (const url of candidates) {
    lastUrl = url;
    try {
      const response = await fetch(url, {
        cache: "no-store",
        redirect: "follow",
        signal: AbortSignal.timeout(8_000),
        headers: { "user-agent": "ZenoxWeb-SEO-Check/1.0" },
      });
      lastStatus = response.status;
      if (response.ok) {
        const body = (await response.text()).slice(0, 400).trim();
        return {
          ok: true,
          status: response.status,
          url,
          message: body
            ? `فایل سرو می‌شود (کد ${response.status}) — محتوا: ${body.slice(0, 80)}${body.length > 80 ? "…" : ""}`
            : `فایل با کد ${response.status} سرو می‌شود ولی پاسخ خالی است.`,
        };
      }
    } catch {
      // آدرس بعدی (loopback) را امتحان کن
    }
  }

  return {
    ok: false,
    status: lastStatus,
    url: lastUrl,
    message: lastStatus
      ? `پاسخ ${lastStatus} دریافت شد؛ فایل در دسترس نیست.`
      : "اتصال به آدرس برقرار نشد (DNS/شبکه/پروکسی).",
  };
}

/* --------------------- ارسال سایتمپ به IndexNow --------------------- */

export async function submitSitemapIndexNowAction() {
  await requireSeoEditor();

  const result = await submitSitemapToIndexNow({ force: true });

  if (!result.ok) {
    return signalFailure(`IndexNow: ${result.message}`);
  }
  if (result.submitted === 0) {
    return signalFailure(`IndexNow: ${result.message}`);
  }

  return signalSuccess(
    `IndexNow: ${toFa(result.submitted)} آدرس ارسال شد (کد ${toFa(result.status)}).`,
  );
}

/* --------------------- ریدایرکت‌های سئو --------------------- */

/**
 * ذخیره‌ی کل جدول ریدایرکت‌ها (جایگزینی کامل).
 *
 * چرا جایگزینی کامل؟ UI یک جدول کوچک است و ذخیره‌ی تک‌تک ردیف‌ها با چند فرم
 * جداگانه، هم پیچیده‌تر است هم امکان جاافتادن یک تغییر را دارد. کل عملیات در
 * یک تراکنش انجام می‌شود: یا همه‌ی ردیف‌ها ذخیره می‌شوند یا هیچ‌کدام.
 */
export async function saveSeoRedirectsAction(formData: FormData) {
  await requireSeoEditor();

  const rules = parseSeoRedirects(jsonField(formData, "seoRedirectsJson") ?? []);
  const now = new Date();

  await db.transaction(async (tx) => {
    await tx.delete(seoRedirects);
    if (rules.length > 0) {
      await tx.insert(seoRedirects).values(
        rules.map((rule) => ({
          id: rule.id,
          fromPath: rule.fromPath,
          toPath: rule.toPath,
          statusCode: rule.statusCode,
          enabled: rule.enabled,
          note: rule.note,
          updatedAt: now,
        })),
      );
    }
  });

  invalidateSeoRedirectCache();
  revalidatePath("/admin/seo");

  return signalSuccess(
    rules.length > 0
      ? `${toFa(rules.length)} ریدایرکت ذخیره شد.`
      : "همه‌ی ریدایرکت‌ها حذف شد.",
  );
}
