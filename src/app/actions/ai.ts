"use server";

import { requirePermission } from "@/lib/auth";
import { auditLogInBackground } from "@/lib/audit";
import { chatCompletion, isAiConfigured } from "@/lib/zai";
import { runDashboardInsight } from "@/lib/ai-insights";

/**
 * اکشن‌های هوش مصنوعی (نسخه ۲.۱) — همه فقط برای تیم:
 *  - generateBlogMetaAction: پیشنهاد متا برای مقاله وبلاگ (دکمه در فرم وبلاگ)
 *  - generatePortfolioMetaAction: پیشنهاد خلاصه/تگ برای نمونه‌کار
 *  - runDashboardInsightAction: اجرای دستی چک ۴ ساعته (ادمین/مالک)
 *
 * مدل سبک glm-5.3-flash برای پاسخ سریع استفاده می‌شود؛ اگر مالک بخواهد
 * کیفیت بالاتر داشته باشد، کافی است ZAI_INSIGHT_MODEL=glm-5.3 گذاشته شود.
 */

export type MetaSuggestion = {
  ok: boolean;
  error?: string;
  seoTitle?: string;
  metaDescription?: string;
  keywords?: string[];
  excerpt?: string;
};

function extractJson<T>(content: string): T | null {
  try {
    const match = content.match(/\{[\s\S]*\}/);
    if (!match) return null;
    return JSON.parse(match[0]) as T;
  } catch {
    return null;
  }
}

export async function generateBlogMetaAction(input: {
  title: string;
  content?: string;
}): Promise<MetaSuggestion> {
  await requirePermission("blog");
  const title = input.title?.trim();
  if (!title) return { ok: false, error: "برای پیشنهاد متا، اول عنوان را بنویسید." };
  if (!isAiConfigured()) {
    return { ok: false, error: "کلید هوش مصنوعی تنظیم نشده است — از فایل .env روی سرور تنظیم کنید (ZAI_API_KEYS یا QWEN_API_KEYS)." };
  }

  const res = await chatCompletion({
    temperature: 0.4,
    // مدل‌های GLM thinking هستند — سقف بالا تا جواب JSON بعد از reasoning جا شود
    maxTokens: 1200,
    messages: [
      {
        role: "system",
        content:
          "تو متخصص سئوی فارسی برای وبلاگ یک استودیوی طراحی سایت هستی. فقط JSON معتبر برگردان. فرمت: {\"seoTitle\": \"حداکثر ۶۰ کاراکتر، جذاب و حاوی کلمه کلیدی\", \"metaDescription\": \"حداکثر ۱۵۵ کاراکتر، توصیفی و موثر\", \"keywords\": [\"حدود ۶ کلمه/عبارت کلیدی\"], \"excerpt\": \"خلاصه ۲ جمله‌ای برای نمایش در لیست وبلاگ\"}",
      },
      {
        role: "user",
        content: `عنوان مقاله: ${title}\n${input.content ? `ابتدای محتوا: ${input.content.slice(0, 2500)}` : "(محتوایی هنوز نوشته نشده — بر اساس عنوان پیشنهاد بده)"}`,
      },
    ],
  });

  if (!res.ok) return { ok: false, error: res.error };
  const parsed = extractJson<{ seoTitle?: string; metaDescription?: string; keywords?: string[]; excerpt?: string }>(res.content);
  if (!parsed) return { ok: false, error: "پاسخ مدل معتبر نبود؛ دوباره تلاش کنید." };

  auditLogInBackground({
    action: "AI_META_GENERATED",
    entityType: "blog",
    entityId: title,
    details: { label: "تولید متای مقاله با هوش مصنوعی", title },
  });

  return {
    ok: true,
    seoTitle: parsed.seoTitle ?? "",
    metaDescription: parsed.metaDescription ?? "",
    keywords: Array.isArray(parsed.keywords) ? parsed.keywords.slice(0, 8) : [],
    excerpt: parsed.excerpt ?? "",
  };
}

export async function generatePortfolioMetaAction(input: {
  title: string;
  kind?: string;
  summary?: string;
  description?: string;
}): Promise<MetaSuggestion> {
  await requirePermission("templates");
  const title = input.title?.trim();
  if (!title) return { ok: false, error: "برای پیشنهاد متا، اول عنوان نمونه‌کار را بنویسید." };
  if (!isAiConfigured()) {
    return { ok: false, error: "کلید هوش مصنوعی تنظیم نشده است — از فایل .env روی سرور تنظیم کنید (ZAI_API_KEYS یا QWEN_API_KEYS)." };
  }

  const res = await chatCompletion({
    temperature: 0.4,
    maxTokens: 1000,
    messages: [
      {
        role: "system",
        content:
          "تو متخصص سئو و محتوای فارسی برای نمونه‌کارهای یک استودیوی طراحی سایت هستی. فقط JSON معتبر برگردان. فرمت: {\"summary\": \"خلاصه یک جمله‌ای جذاب حداکثر ۱۲۰ کاراکتر برای کارت نمونه‌کار\", \"metaDescription\": \"توضیح متا حداکثر ۱۵۵ کاراکتر برای صفحه نمونه‌کار\", \"keywords\": [\"تگ‌های کوتاه مناسب این پروژه\"]}",
      },
      {
        role: "user",
        content: `عنوان پروژه: ${title}\nنوع: ${input.kind ?? "WEBSITE"}\n${input.summary ? `توضیح فعلی: ${input.summary}\n` : ""}${input.description ? `شرح کامل: ${input.description.slice(0, 1500)}` : ""}`,
      },
    ],
  });

  if (!res.ok) return { ok: false, error: res.error };
  const parsed = extractJson<{ summary?: string; metaDescription?: string; keywords?: string[] }>(res.content);
  if (!parsed) return { ok: false, error: "پاسخ مدل معتبر نبود؛ دوباره تلاش کنید." };

  auditLogInBackground({
    action: "AI_META_GENERATED",
    entityType: "portfolio",
    entityId: title,
    details: { label: "تولید متای نمونه‌کار با هوش مصنوعی", title },
  });

  return {
    ok: true,
    seoTitle: parsed.summary ?? "",
    metaDescription: parsed.metaDescription ?? "",
    keywords: Array.isArray(parsed.keywords) ? parsed.keywords.slice(0, 8) : [],
  };
}

export type InsightRunResult = { ok: boolean; error?: string; summary?: string; recommendations?: string[] };

/** اجرای دستی چک هوشمند — فقط ادمین/مالک. */
export async function runDashboardInsightAction(): Promise<InsightRunResult> {
  // دسترسی: OWNER همیشه مجاز؛ ادمین با دسترسی «تسک‌ها/داشبورد» — ساده‌ترین
  // و امن‌ترین: همان requirePermission("orders") که داشبورد را می‌بیند.
  await requirePermission("orders");
  const result = await runDashboardInsight(process.env.ZAI_INSIGHT_MODEL || process.env.AI_INSIGHT_MODEL);
  if (!result.ok) return { ok: false, error: result.error };
  return { ok: true, summary: result.summary, recommendations: result.recommendations };
}
