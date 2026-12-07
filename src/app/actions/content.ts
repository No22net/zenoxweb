"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { db } from "@/db";
import { blogPosts, portfolioItems } from "@/db/schema";
import { requirePermission } from "@/lib/auth";
import { auditLogInBackground } from "@/lib/audit";
import { signalFailure, signalSuccess, type ActionResult } from "@/lib/action-signals";
import { getSettings } from "@/lib/settings";
import { blocksToPlainText, parseBlogBlocks } from "@/lib/blog-blocks";
import {
  categoryNameById,
  parsePortfolioCategories,
  parsePortfolioTagRules,
  resolvePortfolioTags,
} from "@/lib/portfolio-taxonomy";
import { checkContentSeo, type ContentSeoInput, type ContentSeoVerdict } from "@/lib/seo-check";
import {
  diffSnapshots,
  getRevision,
  recordRevision,
  restorableValues,
  snapshotOf,
  type ContentEntityType,
} from "@/lib/content-revisions";
import { indexNowUrl, submitIndexNow } from "@/lib/indexnow";

/**
 * اکشن‌های مشترک «بررسی سئوی پیش از انتشار» و «بازگردانی نسخه».
 *
 * امنیت:
 *  - بررسی سئو فقط می‌خواند و هیچ چیزی ذخیره نمی‌کند؛ با این حال همان مجوز
 *    بخش وبلاگ/نمونه‌کار را می‌خواهد تا داده‌ی پیش‌نویس‌ها به بیرون درز نکند.
 *  - بازگردانی مجوز همان بخش را می‌خواهد و فقط از لیست سفید ستون‌ها
 *    (restorableValues) می‌نویسد؛ snapshot ورودی کاربر نیست، ولی حتی اگر
 *    دستکاری شده باشد نمی‌تواند ستون‌های حساس را عوض کند.
 */

const str = (fd: FormData, key: string) => String(fd.get(key) ?? "").trim();

function splitTags(raw: string): string[] {
  return raw
    .split(/[,\n،]/)
    .map((tag) => tag.trim())
    .filter(Boolean);
}

async function loadOtherRows(
  kind: "post" | "portfolio",
  excludeId: string,
): Promise<import("@/lib/seo-health").SeoAuditRow[]> {
  try {
    if (kind === "post") {
      const rows = await db
        .select({
          id: blogPosts.id,
          title: blogPosts.title,
          slug: blogPosts.slug,
          excerpt: blogPosts.excerpt,
          coverImage: blogPosts.coverImage,
          keywords: blogPosts.keywords,
          seoTitle: blogPosts.seoTitle,
          metaDescription: blogPosts.metaDescription,
        })
        .from(blogPosts);
      return rows
        .filter((row) => row.id !== excludeId)
        .map((row) => ({
          id: row.id,
          kind: "post" as const,
          title: row.title,
          slug: row.slug,
          path: `/blog/${row.slug}`,
          editHref: `/admin/blog/${row.id}`,
          metaTitle: row.seoTitle,
          metaDescription: row.metaDescription,
          description: row.excerpt,
          coverImage: row.coverImage,
          tags: row.keywords,
          categoryName: "",
          updatedAt: null,
        }));
    }

    const [settings, rows] = await Promise.all([
      getSettings().catch(() => null),
      db
        .select({
          id: portfolioItems.id,
          title: portfolioItems.title,
          slug: portfolioItems.slug,
          summary: portfolioItems.summary,
          description: portfolioItems.description,
          coverImage: portfolioItems.coverImage,
          tags: portfolioItems.tags,
          categoryId: portfolioItems.categoryId,
        })
        .from(portfolioItems),
    ]);
    const categories = parsePortfolioCategories(settings?.portfolioCategories).filter(
      (category) => category.enabled,
    );
    const tagRules = parsePortfolioTagRules(settings?.portfolioTagRules);
    return rows
      .filter((row) => row.id !== excludeId)
      .map((row) => {
        const categoryName = categoryNameById(categories, row.categoryId);
        return {
          id: row.id,
          kind: "portfolio" as const,
          title: row.title,
          slug: row.slug,
          path: `/ideas/${row.slug}`,
          editHref: `/admin/templates?edit=${row.id}`,
          metaTitle: "",
          metaDescription: "",
          description: row.summary || row.description,
          coverImage: row.coverImage,
          tags: resolvePortfolioTags(row.tags, categoryName, tagRules),
          categoryName,
          updatedAt: null,
        };
      });
  } catch (error) {
    // شکست خواندن ردیف‌های دیگر نباید بررسی سئو را کامل از کار بیندازد؛
    // فقط تشخیص تکراری در این اجرا انجام نمی‌شود.
    console.error("[content] failed to load comparison rows", error);
    return [];
  }
}

/** ورودی بررسی را از همان FormData واقعی فرم می‌سازد (بدون ذخیره‌ی چیزی). */
async function buildInput(formData: FormData): Promise<ContentSeoInput | null> {
  const kindRaw = str(formData, "seoKind");
  const kind: "post" | "portfolio" | null =
    kindRaw === "post" || kindRaw === "portfolio"
      ? kindRaw
      : formData.has("seoTitle")
        ? "post"
        : formData.has("summary")
          ? "portfolio"
          : null;
  if (!kind) return null;

  const id = str(formData, "id");
  const title = str(formData, "title");
  const slug = str(formData, "slug");

  if (kind === "post") {
    const blocks = parseBlogBlocks(formData.get("blocks"));
    const bodyText = blocks.length > 0 ? blocksToPlainText(blocks) : String(formData.get("content") ?? "");
    return {
      kind,
      id,
      title,
      slug,
      metaTitle: str(formData, "seoTitle"),
      metaDescription: str(formData, "metaDescription"),
      description: str(formData, "excerpt") || bodyText.slice(0, 180),
      coverImage: str(formData, "coverImage"),
      tags: splitTags(str(formData, "keywords")),
      categoryName: "",
      keywords: splitTags(str(formData, "keywords")),
      bodyText: bodyText || str(formData, "excerpt"),
    };
  }

  const settings = await getSettings().catch(() => null);
  const categories = parsePortfolioCategories(settings?.portfolioCategories).filter(
    (category) => category.enabled,
  );
  const categoryId = str(formData, "categoryId").slice(0, 80);
  return {
    kind,
    id,
    title,
    slug,
    metaTitle: "",
    metaDescription: "",
    description: str(formData, "summary") || str(formData, "description"),
    coverImage: str(formData, "coverImage"),
    tags: splitTags(str(formData, "tags")),
    categoryName: categoryNameById(categories, categoryId),
    bodyText: `${str(formData, "description")} ${str(formData, "summary")}`,
  };
}

/** نتیجه‌ی قابل‌برگشت به کلاینت؛ ساختار ثابت و سریالایزپذیر. */
export type SeoCheckResult =
  | { ok: true; verdict: ContentSeoVerdict }
  | { ok: false; error: string };

/** بررسی سئو بدون هیچ نوشتنی — برای دکمه‌ی «بررسی قبل از انتشار». */
export async function checkContentSeoAction(formData: FormData): Promise<SeoCheckResult> {
  try {
    const input = await buildInput(formData);
    if (!input) return { ok: false, error: "نوع محتوا تشخیص داده نشد." };
    await requirePermission(input.kind === "post" ? "blog" : "templates");
    if (!input.title.trim()) {
      return { ok: false, error: "اول عنوان را بنویسید تا بررسی معنا داشته باشد." };
    }
    const others = await loadOtherRows(input.kind, input.id);
    return { ok: true, verdict: checkContentSeo(input, others) };
  } catch (error) {
    console.error("[content] seo check failed", error);
    return { ok: false, error: "بررسی سئو انجام نشد؛ دوباره تلاش کنید." };
  }
}

/**
 * بررسی سئوی مقادیر نهایی در خودِ اکشن ذخیره (گیت انتشار).
 * سایر اکشن‌ها از همین تابع استفاده می‌کنند تا قاعده‌ی دکمه و قاعده‌ی سرور
 * هرگز از هم جدا نشوند.
 */
export async function getPublishVerdict(params: {
  kind: "post" | "portfolio";
  id: string;
  input: ContentSeoInput;
}): Promise<ContentSeoVerdict> {
  const others = await loadOtherRows(params.kind, params.id);
  return checkContentSeo(params.input, others);
}

/**
 * بازگردانی یک نسخه. تاریخچه حذف نمی‌شود؛ خودِ بازگردانی هم یک نسخه‌ی تازه
 * ثبت می‌کند تا «برگشت از برگشت» هم ممکن باشد.
 */
export async function restoreContentRevisionAction(formData: FormData): Promise<ActionResult> {
  try {
    const revision = await getRevision(str(formData, "revisionId"));
    if (!revision) return signalFailure("نسخه پیدا نشد.");
    const entityType: ContentEntityType =
      revision.entityType === "portfolio" ? "portfolio" : "blog_post";
    const staff = await requirePermission(entityType === "blog_post" ? "blog" : "templates");
    const values = restorableValues(entityType, revision.snapshot);
    values.updatedAt = new Date();

    if (entityType === "blog_post") {
      const current = (
        await db.select().from(blogPosts).where(eq(blogPosts.id, revision.entityId)).limit(1)
      )[0];
      if (!current) return signalFailure("مقاله پیدا نشد (شاید حذف شده باشد).");
      await db.update(blogPosts).set(values as never).where(eq(blogPosts.id, current.id));
      const restored = snapshotOf({ ...current, ...values });
      await recordRevision({
        entityType,
        entityId: current.id,
        action: "restore",
        title: current.title,
        summary: "بازگردانی به نسخه‌ی قبلی",
        snapshot: restored,
        actorId: staff.id,
        actorName: staff.name,
      });
      auditLogInBackground({
        actorId: staff.id,
        actorName: staff.name,
        action: "BLOG_RESTORED",
        entityType,
        entityId: current.id,
        details: {
          label: "بازگردانی نسخه‌ی مقاله",
          title: current.title,
          restoredFrom: revision.id,
          changed: diffSnapshots(snapshotOf(current), restored),
        },
      });
      const nextSlug = typeof values.slug === "string" && values.slug ? values.slug : current.slug;
      revalidatePath("/admin/blog");
      revalidatePath("/blog");
      revalidatePath(`/blog/${current.slug}`);
      if (nextSlug !== current.slug) revalidatePath(`/blog/${nextSlug}`);
      if (values.isPublished === true) {
        after(() => submitIndexNow([indexNowUrl(`/blog/${nextSlug}`), indexNowUrl("/blog")]));
      }
      return signalSuccess("نسخه‌ی قبلی مقاله بازگردانی شد.");
    }

    const current = (
      await db.select().from(portfolioItems).where(eq(portfolioItems.id, revision.entityId)).limit(1)
    )[0];
    if (!current) return signalFailure("نمونه‌کار پیدا نشد (شاید حذف شده باشد).");
    await db.update(portfolioItems).set(values as never).where(eq(portfolioItems.id, current.id));
    const restored = snapshotOf({ ...current, ...values });
    await recordRevision({
      entityType,
      entityId: current.id,
      action: "restore",
      title: current.title,
      summary: "بازگردانی به نسخه‌ی قبلی",
      snapshot: restored,
      actorId: staff.id,
      actorName: staff.name,
    });
    auditLogInBackground({
      actorId: staff.id,
      actorName: staff.name,
      action: "PORTFOLIO_RESTORED",
      entityType,
      entityId: current.id,
      details: {
        label: "بازگردانی نسخه‌ی نمونه‌کار",
        title: current.title,
        restoredFrom: revision.id,
        changed: diffSnapshots(snapshotOf(current), restored),
      },
    });
    const nextSlug =
      typeof values.slug === "string" && values.slug ? values.slug : current.slug;
    revalidatePath("/admin/templates");
    revalidatePath("/ideas");
    revalidatePath("/ideas/category/[slug]", "page");
    revalidatePath(`/ideas/${current.slug}`);
    if (nextSlug !== current.slug) revalidatePath(`/ideas/${nextSlug}`);
    revalidatePath("/");
    revalidatePath("/platform");
    if (values.isPublished === true) {
      after(() => submitIndexNow([indexNowUrl(`/ideas/${nextSlug}`), indexNowUrl("/ideas")]));
    }
    return signalSuccess("نسخه‌ی قبلی نمونه‌کار بازگردانی شد.");
  } catch (error) {
    console.error("[content] restore failed", error);
    return signalFailure("بازگردانی انجام نشد؛ دوباره تلاش کنید.");
  }
}
