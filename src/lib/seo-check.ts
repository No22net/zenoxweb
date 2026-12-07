import {
  auditSeoRows,
  effectiveMetaDescription,
  effectiveMetaTitle,
  type SeoAuditField,
  type SeoAuditKind,
  type SeoAuditRow,
  type SeoAuditSeverity,
} from "./seo-health";

/**
 * بررسی سئوی «یک محتوا» پیش از انتشار — موتور خالص.
 *
 * چرا از seo-health استفاده می‌شود و قواعد تکرار نمی‌شوند؟ چون مالک باید همان
 * نتیجه‌ای را ببیند که در گزارش سلامت کل سایت می‌بیند؛ دو نسخه از قواعد یعنی
 * دو عدد متفاوت برای یک مقاله.
 *
 * چیزی که این‌جا اضافه می‌شود فقط قواعدِ یک آیتمِ تازه است: طول محتوا، متن
 * خالی و کلمه‌ی کلیدی غایب. تشخیص تکراری با پاس‌دادن ردیف‌های دیگر به
 * auditSeoRows انجام می‌شود (همان منطق پنل).
 */

export type ContentSeoInput = {
  kind: SeoAuditKind;
  id: string;
  title: string;
  slug: string;
  metaTitle: string;
  metaDescription: string;
  description: string;
  coverImage: string;
  tags: string[];
  categoryName: string;
  keywords?: string[];
  /** متن کامل محتوا برای شمارش کلمه و بررسی کلمه‌ی کلیدی */
  bodyText?: string;
};

export type ContentSeoIssue = {
  code: string;
  field: SeoAuditField | "content" | "keyword";
  severity: SeoAuditSeverity;
  message: string;
};

export type ContentSeoVerdict = {
  score: number;
  grade: "ok" | "improve" | "bad";
  issues: ContentSeoIssue[];
  errors: ContentSeoIssue[];
  warnings: ContentSeoIssue[];
  notes: ContentSeoIssue[];
  /** انتشار باید با تأیید صریح (ثبت در لاگ) انجام شود */
  blocked: boolean;
  wordCount: number;
};

/** حداقل امتیاز برای انتشار بدون تأیید. */
export const PUBLISH_MIN_SCORE = 50;
/** حداقل تعداد کلمه برای اینکه گوگل محتوا را «نازک» نداند. */
export const MIN_CONTENT_WORDS = 300;export function countWords(text: string): number {
  return (text || "").trim().split(/\s+/).filter(Boolean).length;
}

/** ورودی محتوا → ردیف استاندارد موتور سلامت سئو. */
export function contentSeoRow(input: ContentSeoInput): SeoAuditRow {
  const path = input.kind === "post" ? `/blog/${input.slug}` : `/ideas/${input.slug}`;
  return {
    id: input.id || "draft",
    kind: input.kind,
    title: input.title,
    slug: input.slug,
    path,
    editHref: input.kind === "post" ? `/admin/blog/${input.id}` : `/admin/templates?edit=${input.id}`,
    metaTitle: input.metaTitle,
    metaDescription: input.metaDescription,
    description: input.description,
    coverImage: input.coverImage,
    tags: input.tags.filter(Boolean),
    categoryName: input.categoryName,
    updatedAt: null,
  };
}

function normalizeForKeyword(value: string): string {
  return (value || "")
    .replace(/[\u200c\s]+/g, " ")
    .replace(/[،,.;؛!?؟"'«»()]/g, "")
    .trim()
    .toLowerCase();
}

/**
 * بررسی کامل یک محتوا. `others` ردیف‌های دیگر همان نوع است تا عنوان/توضیح
 * تکراری هم شناسایی شود.
 */
export function checkContentSeo(
  input: ContentSeoInput,
  others: readonly SeoAuditRow[] = [],
): ContentSeoVerdict {
  const row = contentSeoRow(input);
  const { items } = auditSeoRows([row, ...others.filter((other) => other.id !== row.id)]);
  const base = items[0];
  const issues: ContentSeoIssue[] = [...base.issues];

  const body = input.bodyText ?? "";
  const wordCount = countWords(body);

  /* ----------------------------- متن محتوا ----------------------------- */
  if (!body.trim()) {
    issues.push({
      code: "content-empty",
      field: "content",
      severity: "error",
      message: "متن محتوا خالی است؛ صفحه‌ی منتشرشده هیچ محتوایی برای ایندکس ندارد.",
    });
  } else if (wordCount < MIN_CONTENT_WORDS) {
    issues.push({
      code: "content-thin",
      field: "content",
      severity: "warn",
      message: `محتوا ${wordCount} کلمه است؛ گوگل محتوای زیر ۳۰۰ کلمه را کم‌عمق می‌داند.`,
    });
  }

  /* --------------------------- کلمه‌ی کلیدی --------------------------- */
  const keywords = (input.keywords ?? []).map((keyword) => keyword.trim()).filter(Boolean);
  if (keywords.length > 0) {
    const titleText = normalizeForKeyword(effectiveMetaTitle(row));
    const bodyText = normalizeForKeyword(`${body} ${effectiveMetaDescription(row)}`);
    if (!keywords.some((keyword) => titleText.includes(normalizeForKeyword(keyword)))) {
      issues.push({
        code: "keyword-missing-title",
        field: "keyword",
        severity: "info",
        message: "هیچ‌کدام از کلمات کلیدی در عنوان متا نیست؛ عنوان مهم‌ترین جای کلمه‌ی کلیدی است.",
      });
    }
    if (!keywords.some((keyword) => bodyText.includes(normalizeForKeyword(keyword)))) {
      issues.push({
        code: "keyword-missing-body",
        field: "keyword",
        severity: "warn",
        message: "هیچ‌کدام از کلمات کلیدی در متن یا توضیح متا تکرار نشده؛ ربط صفحه و جستجو مبهم می‌شود.",
      });
    }
  }

  return {
    score: base.score,
    grade: base.grade,
    issues,
    errors: issues.filter((issue) => issue.severity === "error"),
    warnings: issues.filter((issue) => issue.severity === "warn"),
    notes: issues.filter((issue) => issue.severity === "info"),
    blocked: issues.some((issue) => issue.severity === "error") || base.score < PUBLISH_MIN_SCORE,
    wordCount,
  };
}
