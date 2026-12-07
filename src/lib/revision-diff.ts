/**
 * توابع خالص نسخه‌های محتوا — بدون دیتابیس و بدون Next.
 *
 * چرا جدا از content-revisions؟ این توابع قاعده‌ی «چه چیزی بازگردانی شود» و
 * «چه چیزی در لاگ نمایش داده شود» را قفل می‌کنند و باید بدون اتصال دیتابیس
 * قابل تست باشند. لایه‌ی دیتابیس (content-revisions) همین‌ها را re-export
 * می‌کند تا بقیه‌ی کد فقط یک مسیر import بشناسد.
 */

export type ContentEntityType = "blog_post" | "portfolio";
export type RevisionAction = "save" | "publish" | "unpublish" | "restore";

/** ستون‌هایی که بازگردانی می‌تواند بنویسد (لیست سفید امنیتی). */
const RESTORABLE_FIELDS: Record<ContentEntityType, readonly string[]> = {
  blog_post: [
    "title",
    "slug",
    "blocks",
    "content",
    "excerpt",
    "coverImage",
    "seoTitle",
    "metaDescription",
    "keywords",
    "authorName",
    "isPublished",
    "publishedAt",
  ],
  portfolio: [
    "title",
    "slug",
    "kind",
    "categoryId",
    "summary",
    "description",
    "blocks",
    "coverImage",
    "images",
    "gallery",
    "clientName",
    "liveUrl",
    "domain",
    "serviceStartDate",
    "supportEndDate",
    "tags",
    "inspirationNote",
    "blogLink",
    "isPublished",
    "isFeatured",
    "sortOrder",
    "platform",
    "ecosystem",
  ],
};

/** ستون‌های تاریخ که از ISO string ذخیره‌شده باید به Date برگردند. */
const DATE_FIELDS: Record<ContentEntityType, readonly string[]> = {
  blog_post: ["publishedAt"],
  portfolio: ["serviceStartDate", "supportEndDate"],
};

/** برچسب فارسی فیلدها — هم برای diff تاریخچه و هم برای صفحه‌ی لاگ. */
export const REVISION_FIELD_LABELS: Record<string, string> = {
  title: "عنوان",
  slug: "اسلاگ",
  kind: "نوع خدمت",
  categoryId: "دسته‌بندی",
  summary: "خلاصه",
  description: "توضیح",
  blocks: "بلوک‌های محتوا",
  content: "متن مقاله",
  excerpt: "خلاصه‌ی مقاله",
  coverImage: "تصویر کاور",
  images: "گالری",
  gallery: "گالری با توضیح",
  seoTitle: "عنوان سئو",
  metaDescription: "توضیحات متا",
  keywords: "کلمات کلیدی",
  tags: "تگ‌ها",
  authorName: "نویسنده",
  clientName: "نام مشتری",
  liveUrl: "لینک زنده",
  domain: "دامنه",
  serviceStartDate: "شروع همکاری",
  supportEndDate: "پایان پشتیبانی",
  inspirationNote: "نکته‌ی ایده",
  blogLink: "لینک مقاله",
  isPublished: "وضعیت انتشار",
  isFeatured: "منتخب صفحه اصلی",
  platform: "زنوکس پلتفرم",
  ecosystem: "زنوکس اکوسیستم",
  sortOrder: "ترتیب نمایش",
  publishedAt: "تاریخ انتشار",
};

export const REVISION_ACTION_LABELS: Record<string, string> = {
  save: "ذخیره‌ی ویرایش",
  publish: "انتشار",
  unpublish: "خروج از انتشار",
  restore: "بازگردانی نسخه",
  delete: "حذف",
};

/** فیلدهای متادیتا که تغییرشان «ویرایش محتوا» نیست و در diff نمی‌آید. */
const IGNORED_DIFF_FIELDS = new Set([
  "id",
  "createdAt",
  "updatedAt",
  "pointsAwardedAt",
  "authorId",
  "uploadedById",
]);

export type RevisionSnapshot = Record<string, unknown>;

export type RevisionChange = {
  field: string;
  label: string;
  before: string;
  after: string;
};

/** ردیف دیتابیس (با Date و آرایه) → snapshot قابل‌ذخیره در jsonb. */
export function snapshotOf(row: Record<string, unknown>): RevisionSnapshot {
  const out: RevisionSnapshot = {};
  for (const [key, value] of Object.entries(row)) {
    out[key] = value instanceof Date ? value.toISOString() : value;
  }
  return out;
}

function clip(value: string, max = 160): string {
  const clean = value.replace(/\s+/g, " ").trim();
  return clean.length > max ? `${clean.slice(0, max - 1)}…` : clean;
}

/** نمایش خوانا از هر مقدار برای diff/لاگ (آرایه، آبجکت، بولین، تاریخ). */
export function textOfValue(value: unknown): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "boolean") return value ? "بله" : "خیر";
  if (value instanceof Date) return value.toISOString();
  if (Array.isArray(value)) {
    return value
      .map((item) => (typeof item === "string" ? item : JSON.stringify(item)))
      .filter(Boolean)
      .join("، ");
  }
  if (typeof value === "object") return JSON.stringify(value);
  return String(value);
}

/**
 * تفاوت دو snapshot به‌صورت فیلدهای خوانا. فقط فیلدهای شناخته‌شده و
 * غیرمتادیتا برمی‌گردند تا لاگ پر از نویز فنی نشود.
 */
export function diffSnapshots(
  before: RevisionSnapshot | null | undefined,
  after: RevisionSnapshot,
): RevisionChange[] {
  const changes: RevisionChange[] = [];
  const keys = new Set([...Object.keys(before ?? {}), ...Object.keys(after)]);
  for (const field of keys) {
    if (IGNORED_DIFF_FIELDS.has(field)) continue;
    const label = REVISION_FIELD_LABELS[field];
    if (!label) continue;
    const beforeText = textOfValue(before?.[field]);
    const afterText = textOfValue(after[field]);
    if (beforeText === afterText) continue;
    changes.push({ field, label, before: clip(beforeText), after: clip(afterText) });
  }
  return changes.slice(0, 40);
}

/** مقادیر امن برای بازگردانی — فقط لیست سفید و تاریخ‌های اعتبارسنجی‌شده. */
export function restorableValues(
  entityType: ContentEntityType,
  snapshot: RevisionSnapshot,
): Record<string, unknown> {
  const values: Record<string, unknown> = {};
  for (const field of RESTORABLE_FIELDS[entityType]) {
    if (!(field in snapshot)) continue;
    values[field] = snapshot[field];
  }
  for (const field of DATE_FIELDS[entityType]) {
    if (!(field in values)) continue;
    const raw = values[field];
    if (typeof raw === "string" && raw.trim()) {
      const parsed = new Date(raw);
      values[field] = Number.isNaN(parsed.getTime()) ? null : parsed;
    } else {
      values[field] = null;
    }
  }
  return values;
}

/** خلاصه‌ی متنی تغییرات برای نمایش در فهرست تاریخچه. */
export function summarizeChanges(changes: readonly RevisionChange[]): string {
  if (changes.length === 0) return "بدون تغییر در فیلدهای محتوایی";
  return changes.map((change) => change.label).join("، ");
}
