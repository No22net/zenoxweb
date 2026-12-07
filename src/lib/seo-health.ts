/**
 * گزارش خودکار سلامت سئو — نمونه‌کارها و مقالات
 *
 * چرا یک فایل خالص و جدا؟
 *  - همان قواعد باید هم در پنل (سرور) و هم بدون I/O قابل بازبینی باشد؛ اگر
 *    منطق داخل کامپوننت بنشیند، تست و تغییرش سخت می‌شود.
 *  - منابعِ گزارش دقیقاً همان چیزهایی‌اند که گوگل می‌بیند: عنوان متا، توضیح
 *    متا، تصویر پیش‌نمایش و تگ‌ها. عمداً هیچ معیار ساختگی‌ای (بک‌لینک، دامنه
 *    قدیمی، …) اضافه نشده چون از دیتابیس قابل‌سنجش نیست.
 *
 * نکته‌ی مهم درباره‌ی «عنوان»: نمونه‌کار ستون seoTitle ندارد و صفحه‌اش عنوان
 * خودش را از `title` می‌سازد؛ مقاله اما seoTitle جدا دارد. بنابراین گزارش با
 * «عنوان متای مؤثر» کار می‌کند: seoTitle اگر پر باشد، وگرنه title.
 */

import { toFa } from "./format";

export type SeoAuditSeverity = "error" | "warn" | "info";
export type SeoAuditField = "title" | "description" | "cover" | "tags" | "category" | "slug";
export type SeoAuditKind = "portfolio" | "post";

export type SeoAuditIssue = {
  code: string;
  field: SeoAuditField;
  severity: SeoAuditSeverity;
  message: string;
};

/** ورودی خام هر آیتم — ساخته‌شده در صفحه‌ی ادمین از دیتابیس. */
export type SeoAuditRow = {
  id: string;
  kind: SeoAuditKind;
  title: string;
  slug: string;
  /** مسیر عمومی قابل‌ایندکس، مثلاً «/ideas/foo» */
  path: string;
  /** لینک فرم ویرایش همان آیتم در پنل */
  editHref: string;
  /** عنوان متای اختصاصی (مقاله) — خالی برای نمونه‌کار */
  metaTitle: string;
  /** توضیح متای اختصاصی (مقاله) */
  metaDescription: string;
  /** خلاصه/متن پشتیبان توضیح متا */
  description: string;
  coverImage: string;
  tags: string[];
  categoryName: string;
  updatedAt: Date | null;
};

export type SeoAuditItem = SeoAuditRow & {
  issues: SeoAuditIssue[];
  score: number;
  grade: "ok" | "improve" | "bad";
};

export type SeoAuditSummary = {
  total: number;
  clean: number;
  improve: number;
  bad: number;
  errors: number;
  warnings: number;
  notes: number;
  averageScore: number;
  byField: Record<SeoAuditField, number>;
  byKind: { portfolio: number; post: number };
  problemPortfolio: number;
  problemPost: number;
};

const WEIGHT: Record<SeoAuditSeverity, number> = { error: 22, warn: 9, info: 3 };

function cleanText(value: string | null | undefined): string {
  return (value || "").replace(/\s+/g, " ").trim();
}

/**
 * عنوان متای مؤثر — همان چیزی که در <title> می‌نشیند.
 *
 * ترتیب: عنوان اختصاصی → عنوان آیتم. مقدار فقط-فاصله «خالی» حساب می‌شود؛
 * وگرنه یک seoTitle ذخیره‌شده به‌صورت "   " عنوان صفحه را کامل خالی می‌کرد.
 */
export function effectiveMetaTitle(row: Pick<SeoAuditRow, "metaTitle" | "title">): string {
  return cleanText(row.metaTitle) || cleanText(row.title);
}

/** توضیح متای مؤثر — metaDescription اگر پر باشد، وگرنه خلاصه/متن. */
export function effectiveMetaDescription(
  row: Pick<SeoAuditRow, "metaDescription" | "description">,
): string {
  return cleanText(row.metaDescription) || cleanText(row.description);
}

/**
 * کاور گرادیان یعنی «تصویر واقعی نداریم»؛ پیش‌نمایش لینک همان کارت برند
 * می‌شود. این تابع عمداً از کامپوننت CoverImage جدا است تا lib بدون وابستگی
 * به React قابل استفاده در سرور بماند.
 */
export function isGradientImage(value: string): boolean {
  return /gradient\s*\(/i.test(value || "");
}

function normalize(value: string): string {
  return (value || "")
    .replace(/[\s\u200c]+/g, " ")
    .replace(/[،,.;؛!?؟"'«»]/g, "")
    .trim()
    .toLowerCase();
}

/** تعداد تکرار هر عنوان/توضیح در کل مجموعه (برای تشخیص محتوای تکراری). */
function buildDuplicates(values: string[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const value of values) {
    const key = normalize(value);
    if (key.length < 8) continue;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return counts;
}

/**
 * گزارش کامل: هر آیتم + خلاصه‌ی عددی قابل‌نمایش در بالای پنل.
 * خالص و بدون I/O؛ ورودی همان ردیف‌های دیتابیس است.
 */
export function auditSeoRows(rows: readonly SeoAuditRow[]): {
  items: SeoAuditItem[];
  summary: SeoAuditSummary;
} {
  const titleCounts = buildDuplicates(rows.map((row) => effectiveMetaTitle(row)));
  const descriptionCounts = buildDuplicates(rows.map((row) => effectiveMetaDescription(row)));

  const items: SeoAuditItem[] = rows.map((row) => {
    const issues: SeoAuditIssue[] = [];
    const metaTitle = effectiveMetaTitle(row);
    const description = effectiveMetaDescription(row);
    const titleKey = normalize(metaTitle);
    const descriptionKey = normalize(description);

    /* ----------------------------- عنوان ----------------------------- */
    if (!metaTitle) {
      issues.push({
        code: "title-missing",
        field: "title",
        severity: "error",
        message: "عنوان خالی است؛ گوگل عنوانی برای نمایش ندارد.",
      });
    } else {
      if (metaTitle.length > 60) {
        issues.push({
          code: "title-long",
          field: "title",
          severity: "warn",
          message: `عنوان متا ${toFa(metaTitle.length)} کاراکتر است؛ بعد از ۶۰ کاراکتر در نتایج گوگل بریده می‌شود.`,
        });
      }
      if (metaTitle.length < 20) {
        issues.push({
          code: "title-short",
          field: "title",
          severity: "warn",
          message: `عنوان متا فقط ${toFa(metaTitle.length)} کاراکتر است؛ جای کلمه‌ی کلیدی بیشتری دارد.`,
        });
      }
      if (titleKey && (titleCounts.get(titleKey) ?? 0) > 1) {
        issues.push({
          code: "title-duplicate",
          field: "title",
          severity: "warn",
          message: "عنوان متا با آیتم دیگری یکسان است؛ گوگل یکی را به‌جای دیگری نشان می‌دهد.",
        });
      }
    }

    // نمونه‌کار ستون seoTitle ندارد؛ پرنبودنش ایراد نیست و گزارش نمی‌شود.
    if (row.kind === "post" && !row.metaTitle.trim()) {
      issues.push({
        code: "title-default",
        field: "title",
        severity: "info",
        message: "عنوان متای اختصاصی ندارد؛ عنوان مقاله استفاده می‌شود.",
      });
    }

    /* ----------------------------- توضیح ----------------------------- */
    if (!description) {
      issues.push({
        code: "description-missing",
        field: "description",
        severity: "error",
        message: "توضیح متا ندارد؛ گوگل خودش یک تکه از متن را انتخاب می‌کند.",
      });
    } else {
      if (description.length < 100) {
        issues.push({
          code: "description-short",
          field: "description",
          severity: "warn",
          message: `توضیح متا ${toFa(description.length)} کاراکتر است؛ بینگ زیر ۱۰۰ کاراکتر را کوتاه می‌داند.`,
        });
      }
      if (description.length > 160) {
        issues.push({
          code: "description-long",
          field: "description",
          severity: "warn",
          message: `توضیح متا ${toFa(description.length)} کاراکتر است؛ بعد از ۱۶۰ کاراکتر بریده می‌شود.`,
        });
      }
      if (descriptionKey && (descriptionCounts.get(descriptionKey) ?? 0) > 1) {
        issues.push({
          code: "description-duplicate",
          field: "description",
          severity: "warn",
          message: "توضیح متا با آیتم دیگری یکسان است؛ محتوای تکراری اعتبار صفحه را کم می‌کند.",
        });
      }
    }

    if (row.kind === "post" && !row.metaDescription.trim()) {
      issues.push({
        code: "description-default",
        field: "description",
        severity: "info",
        message: "توضیح متای اختصاصی ندارد؛ از خلاصه‌ی مقاله ساخته می‌شود.",
      });
    }

    /* ------------------------------ کاور ----------------------------- */
    if (!row.coverImage.trim()) {
      issues.push({
        code: "cover-missing",
        field: "cover",
        severity: "warn",
        message: "کاور تصویری ندارد؛ در گوگل و پیام‌رسان‌ها کارت برند نمایش داده می‌شود.",
      });
    } else if (isGradientImage(row.coverImage)) {
      issues.push({
        code: "cover-gradient",
        field: "cover",
        severity: "info",
        message: "کاور یک گرادیان CSS است، نه عکس؛ پیش‌نمایش لینک کارت برند می‌شود.",
      });
    }

    /* ------------------------------ تگ‌ها ---------------------------- */
    const tags = row.tags.filter((tag) => tag.trim());
    if (tags.length === 0) {
      issues.push({
        code: "tags-missing",
        field: "tags",
        severity: "warn",
        message: "هیچ تگی ندارد؛ برای جستجوهای مرتبط شانس ایندکس کمتری دارد.",
      });
    } else if (tags.length === 1) {
      issues.push({
        code: "tags-few",
        field: "tags",
        severity: "info",
        message: "فقط یک تگ دارد؛ دو تا چهار تگ مرتبط بهتر است.",
      });
    }
    const normalizedTags = tags.map(normalize);
    if (new Set(normalizedTags).size !== normalizedTags.length) {
      issues.push({
        code: "tags-duplicate",
        field: "tags",
        severity: "info",
        message: "تگ تکراری دارد.",
      });
    }

    /* ----------------------------- دسته ----------------------------- */
    if (row.kind === "portfolio" && !row.categoryName.trim()) {
      issues.push({
        code: "category-missing",
        field: "category",
        severity: "warn",
        message: "دسته ندارد؛ در هیچ آرشیو دسته‌ای دیده نمی‌شود.",
      });
    }

    /* ------------------------------ مسیر ----------------------------- */
    if (!row.slug.trim()) {
      issues.push({
        code: "slug-missing",
        field: "slug",
        severity: "error",
        message: "اسلاگ ندارد؛ آدرس عمومی صفحه ساخته نمی‌شود.",
      });
    } else if (row.slug.length > 90) {
      issues.push({
        code: "slug-long",
        field: "slug",
        severity: "info",
        message: "اسلاگ بلند است؛ آدرس کوتاه‌تر خواناتر و قابل‌اعتمادتر است.",
      });
    }

    const penalty = issues.reduce((sum, issue) => sum + WEIGHT[issue.severity], 0);
    const score = Math.max(0, Math.min(100, 100 - penalty));
    const grade = score >= 85 ? "ok" : score >= 60 ? "improve" : "bad";
    return { ...row, issues, score, grade };
  });

  const byField: Record<SeoAuditField, number> = {
    title: 0,
    description: 0,
    cover: 0,
    tags: 0,
    category: 0,
    slug: 0,
  };
  for (const item of items) {
    for (const field of new Set(item.issues.map((issue) => issue.field))) byField[field] += 1;
  }

  const flat = items.flatMap((item) => item.issues);
  const problem = items.filter((item) => item.grade !== "ok");

  const summary: SeoAuditSummary = {
    total: items.length,
    clean: items.filter((item) => item.grade === "ok").length,
    improve: items.filter((item) => item.grade === "improve").length,
    bad: items.filter((item) => item.grade === "bad").length,
    errors: flat.filter((issue) => issue.severity === "error").length,
    warnings: flat.filter((issue) => issue.severity === "warn").length,
    notes: flat.filter((issue) => issue.severity === "info").length,
    averageScore:
      items.length > 0
        ? Math.round(items.reduce((sum, item) => sum + item.score, 0) / items.length)
        : 0,
    byField,
    byKind: {
      portfolio: items.filter((item) => item.kind === "portfolio").length,
      post: items.filter((item) => item.kind === "post").length,
    },
    problemPortfolio: problem.filter((item) => item.kind === "portfolio").length,
    problemPost: problem.filter((item) => item.kind === "post").length,
  };

  return { items, summary };
}
