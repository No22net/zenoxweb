import { eq } from "drizzle-orm";

import { db } from "@/db";
import { seoRedirects } from "@/db/schema";
import { invalidateSeoRedirectCache, matchSeoRedirect } from "@/lib/seo-redirect-store";

/**
 * تاریخچه‌ی اسلاگ — این دور
 *
 * چرا لازم شد؟ چهار آدرس با کلیک و نمایش تاریخی در Search Console الان ۴۰۴
 * می‌دهند (`/ideas/zenox-fx`، `/ideas/elyas-archviz`، `/blog/resume-website-guide`
 * و …). علت: اسلاگ مقاله/نمونه‌کار در پنل عوض شده و آدرس قبلی هیچ ردی از خودش
 * نداشته است.
 *
 * راه‌حل: از جدول موجود `seo_redirects` استفاده می‌کنیم (نه جدول جدید) تا
 * قاعده‌ها همان‌جایی بیایند که مالک در تب «ریدایرکت‌ها»ی پنل سئو می‌بیند و
 * می‌تواند غیرفعال/ویرایش کند. proxy همان جدول را با کش ۲۰ ثانیه‌ای می‌خواند،
 * پس ریدایرکت خودکار هم بلافاصله اعمال می‌شود.
 */

export type SlugKind = "blog" | "ideas";

const NOTE_PREFIX = "خودکار: تغییر اسلاگ";

function pathFor(kind: SlugKind, slug: string): string {
  return `/${kind === "blog" ? "blog" : "ideas"}/${slug}`;
}

function newId(): string {
  try {
    return `slug-${crypto.randomUUID()}`;
  } catch {
    return `slug-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  }
}

/**
 * ثبت ریدایرکت دائمی از آدرس قدیمی به اسلاگ جدید.
 *
 * - اگر همان مبدأ از قبل قاعده دارد، مقصدش به نسخه‌ی جدید به‌روز می‌شود
 *   (نه ردیف تکراری؛ `from_path` یکتاست).
 * - قاعده‌هایی که به **مبدأ فعلی** اشاره می‌کنند هم به مقصد جدید وصل می‌شوند
 *   تا زنجیره‌ی ۳۰۸→۳۰۸ ساخته نشود.
 */
export async function recordSlugRedirect({
  kind,
  oldSlug,
  newSlug,
}: {
  kind: SlugKind;
  oldSlug: string;
  newSlug: string;
}): Promise<void> {
  const oldSlugClean = oldSlug.trim();
  const newSlugClean = newSlug.trim();
  if (!oldSlugClean || !newSlugClean || oldSlugClean === newSlugClean) return;

  const fromPath = pathFor(kind, oldSlugClean);
  const toPath = pathFor(kind, newSlugClean);
  const now = new Date();

  try {
    // ردیف‌هایی که مقصدشان آدرس قدیمی است، مستقیم به مقصد جدید می‌روند.
    await db
      .update(seoRedirects)
      .set({ toPath, updatedAt: now })
      .where(eq(seoRedirects.toPath, fromPath));

    const existing = await db
      .select({ id: seoRedirects.id })
      .from(seoRedirects)
      .where(eq(seoRedirects.fromPath, fromPath))
      .limit(1);

    if (existing[0]) {
      await db
        .update(seoRedirects)
        .set({ toPath, enabled: true, updatedAt: now })
        .where(eq(seoRedirects.id, existing[0].id));
    } else {
      await db.insert(seoRedirects).values({
        id: newId(),
        fromPath,
        toPath,
        statusCode: 301,
        enabled: true,
        note: NOTE_PREFIX,
        updatedAt: now,
      });
    }
    invalidateSeoRedirectCache();
  } catch (error) {
    // ریدایرکت یک قابلیت «بهترین تلاش» است؛ ذخیره‌ی محتوا هرگز نباید بشکند.
    console.error("[slug-redirects] record failed", error);
  }
}

/**
 * مقصد ریدایرکت برای یک مسیر بدون صفحه — فقط برای استفاده در صفحات ۴۰۴
 * (proxy همین قاعده‌ها را قبل از رندر می‌بیند؛ این تابع لایه‌ی دوم است برای
 * وقتی کش/دیتابیس لحظه‌ای عقب است).
 */
export async function resolveSlugRedirect(pathname: string): Promise<string | null> {
  const rule = await matchSeoRedirect(pathname).catch(() => null);
  if (!rule || !rule.enabled) return null;
  if (rule.toPath === pathname) return null;
  return rule.toPath;
}

/** آیا این قاعده را خود سیستم ساخته است؟ (برای نمایش نشان در پنل) */
export function isAutoSlugRedirect(note: string): boolean {
  return note.startsWith(NOTE_PREFIX);
}
