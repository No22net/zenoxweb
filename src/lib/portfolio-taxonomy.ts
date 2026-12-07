/**
 * دسته‌بندی نمونه‌کارها + قواعد تگ خودکار
 *
 * چرا یک فایل جدا و کاملاً خالص؟
 *  - هم لایه‌ی دیتابیس (schema.ts فقط *تایپ* می‌گیرد) و هم کامپوننت‌های کلاینتی
 *    پنل بدون کشیدن کد سرور از آن استفاده می‌کنند.
 *  - دسته‌ها و قواعد تگ در `site_settings` (jsonb) ذخیره می‌شوند، نه در جدول
 *    جدا: یک فهرست کوچکِ مالک‌محور است و باید فوراً روی همه‌ی نمونه‌کارهای
 *    قبلی اثر بگذارد — همان مدل «ماژولار» که برای سئوی صفحات استفاده شد.
 *
 * مدل ذهنی:
 *  - «دسته» فقط یک برچسب پایدار (id) روی هر نمونه‌کار است؛ اسم قابل‌تغییر است
 *    و چون نمونه‌کار به id وصل است، تغییر نام هیچ آیتمی را از دست نمی‌دهد.
 *  - «قاعده‌ی تگ» یک قالب است: قبل + نام دسته + بعد. تگ‌ها در لحظه‌ی نمایش
 *    ساخته می‌شوند؛ بنابراین تغییر قاعده خودکار روی همه‌ی نمونه‌کارهای قبلی
 *    هم اعمال می‌شود و نیازی به بازنویسی دیتابیس نیست.
 *  - تگ‌های دستی هر آیتم دست‌نخورده می‌مانند و با تگ‌های خودکار ادغام می‌شوند.
 */

import type { PortfolioKind } from "./portfolio-kinds";

export type PortfolioCategory = {
  /** شناسه‌ی پایدار — نمونه‌کارها به همین وصل می‌شوند */
  id: string;
  /** نام نمایشی، مثلاً «سایت رزومه» */
  name: string;
  /** اسلاگ آدرس عمومی `/ideas/category/<slug>` */
  slug: string;
  /** نوع خدمت مرتبط؛ خالی = بدون محدودیت */
  kind: PortfolioKind | "";
  /** توضیح کوتاه برای صفحه‌ی دسته و متای آن */
  description: string;
  /** عنوان متای اختصاصی آرشیو این دسته؛ خالی = عنوان خودکار */
  metaTitle: string;
  /** توضیح متای اختصاصی آرشیو این دسته؛ خالی = description/متن خودکار */
  metaDescription: string;
  enabled: boolean;
  sortOrder: number;
};

export type PortfolioTagRule = {
  id: string;
  /** بخش قبل از نام دسته، مثلاً «طراحی» */
  before: string;
  /** بخش بعد از نام دسته، مثلاً «اختصاصی» */
  after: string;
  enabled: boolean;
};

export const PORTFOLIO_CATEGORIES_MAX = 60;
export const PORTFOLIO_TAG_RULES_MAX = 12;
export const PORTFOLIO_TAGS_MAX = 24;

/**
 * قواعد پیش‌فرض تگ خودکار.
 *
 * برای دسته‌ی «سایت رزومه» خروجی می‌شود:
 *   «طراحی سایت رزومه»، «طراحی سایت رزومه اختصاصی»
 * (قاعده‌ی سوم که فقط «اختصاصی» را اضافه می‌کند پیش‌فرض خاموش است تا عبارت‌های
 *  بسیار شبیه هم ساخته نشوند؛ مالک می‌تواند روشنش کند.)
 */
export const DEFAULT_PORTFOLIO_TAG_RULES: PortfolioTagRule[] = [
  { id: "rule-design", before: "طراحی", after: "", enabled: true },
  { id: "rule-design-exclusive", before: "طراحی", after: "اختصاصی", enabled: true },
  { id: "rule-exclusive", before: "", after: "اختصاصی", enabled: false },
];

/** دسته‌های پیشنهادی — با یک کلیک در پنل اضافه می‌شوند (نه به‌صورت خودکار). */
export const SUGGESTED_PORTFOLIO_CATEGORIES: {
  name: string;
  kind: PortfolioKind | "";
  description: string;
}[] = [
  { name: "سایت رزومه", kind: "WEBSITE", description: "نمونه‌کارهای طراحی سایت رزومه‌ی شخصی و حرفه‌ای." },
  { name: "سایت شرکتی", kind: "WEBSITE", description: "نمونه‌کارهای طراحی سایت شرکتی و معرفی خدمات." },
  { name: "فروشگاه اینترنتی", kind: "WEBSITE", description: "نمونه‌کارهای طراحی فروشگاه اینترنتی و سبد خرید." },
  { name: "سایت شخصی", kind: "WEBSITE", description: "نمونه‌کارهای سایت شخصی، پورتفولیو و وبلاگ شخصی." },
  { name: "ربات تلگرام", kind: "TELEGRAM_BOT", description: "نمونه‌کارهای ربات تلگرامی فروش، پشتیبانی و اطلاع‌رسانی." },
  { name: "طراحی لوگو", kind: "LOGO", description: "نمونه‌کارهای طراحی لوگو و هویت بصری برند." },
  { name: "طراحی بنر", kind: "BANNER", description: "نمونه‌کارهای طراحی بنر، کاور و کمپین تبلیغاتی." },
  { name: "اتوماسیون کسب‌وکار", kind: "AUTOMATION", description: "نمونه‌کارهای اتوماسیون فرآیندها و اتصال ابزارها." },
];

/**
 * اسلاگ دسته از نام فارسی؛ حروف فارسی/عربی، لاتین، عدد و خط تیره نگه داشته
 * می‌شوند (فارسی در URL معتبر و خواناست). خروجی همیشه غیرخالی است.
 */
export function slugifyCategory(input: string, fallback = "category"): string {
  const value = (input || "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, "-")
    .replace(/[^\w\-\u0600-\u06FF]/g, "")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 80);
  return value || fallback;
}

function asText(value: unknown, max: number): string {
  return typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, max) : "";
}

const KINDS = new Set<string>(["WEBSITE", "LOGO", "BANNER", "GROWTH", "AUTOMATION", "TELEGRAM_BOT"]);

/** پارسر مقاوم دسته‌ها — ورودی خراب/تکراری بی‌صدا حذف می‌شود. */
export function parsePortfolioCategories(value: unknown): PortfolioCategory[] {
  let raw: unknown = value;
  if (typeof value === "string") {
    try {
      raw = JSON.parse(value);
    } catch {
      return [];
    }
  }
  if (!Array.isArray(raw)) return [];

  const seenIds = new Set<string>();
  const seenSlugs = new Set<string>();
  const out: PortfolioCategory[] = [];
  for (const [index, row] of raw.entries()) {
    if (!row || typeof row !== "object" || Array.isArray(row)) continue;
    const r = row as Record<string, unknown>;
    const name = asText(r.name, 60);
    if (!name) continue;
    const id = asText(r.id, 80) || `cat-${index}`;
    if (seenIds.has(id)) continue;
    let slug = slugifyCategory(asText(r.slug, 80) || name, `category-${index + 1}`);
    // اسلاگ تکراری = دو آدرس عمومی برای یک چیز؛ پس پسوند عددی می‌گیرد.
    if (seenSlugs.has(slug)) slug = `${slug}-${index + 1}`;
    seenIds.add(id);
    seenSlugs.add(slug);
    out.push({
      id,
      name,
      slug,
      kind: typeof r.kind === "string" && KINDS.has(r.kind) ? (r.kind as PortfolioKind) : "",
      description: asText(r.description, 300),
      metaTitle: asText(r.metaTitle, 70),
      metaDescription: asText(r.metaDescription, 200),
      enabled: r.enabled !== false,
      sortOrder: Number.isFinite(Number(r.sortOrder)) ? Math.trunc(Number(r.sortOrder)) : index,
    });
    if (out.length >= PORTFOLIO_CATEGORIES_MAX) break;
  }
  return out.sort((a, b) => a.sortOrder - b.sortOrder);
}

/**
 * پارسر قواعد تگ.
 *
 * آرایه‌ی خالی/نامعتبر (از جمله ستون تازه‌ی خالی) = قواعد پیش‌فرض؛ چون نبود
 * قاعده یعنی «هیچ تگ خودکاری ساخته نشود»، ولی مالک انتظار دارد همان قواعدی که
 * در پنل می‌بیند فعال باشند. برای خاموش‌کردن، هر قاعده سوییچ جدا دارد.
 */
export function parsePortfolioTagRules(value: unknown): PortfolioTagRule[] {
  let raw: unknown = value;
  if (typeof value === "string") {
    try {
      raw = JSON.parse(value);
    } catch {
      return [...DEFAULT_PORTFOLIO_TAG_RULES];
    }
  }
  if (!Array.isArray(raw) || raw.length === 0) return [...DEFAULT_PORTFOLIO_TAG_RULES];

  const seen = new Set<string>();
  const out: PortfolioTagRule[] = [];
  for (const [index, row] of raw.entries()) {
    if (!row || typeof row !== "object" || Array.isArray(row)) continue;
    const r = row as Record<string, unknown>;
    const id = asText(r.id, 80) || `tag-rule-${index}`;
    if (seen.has(id)) continue;
    seen.add(id);
    out.push({
      id,
      before: asText(r.before, 40),
      after: asText(r.after, 40),
      enabled: r.enabled !== false,
    });
    if (out.length >= PORTFOLIO_TAG_RULES_MAX) break;
  }
  return out.length > 0 ? out : [...DEFAULT_PORTFOLIO_TAG_RULES];
}

/** تگ‌های خودکار یک دسته از روی قواعد فعال. */
export function automaticTags(categoryName: string, rules: readonly PortfolioTagRule[]): string[] {
  const name = (categoryName || "").trim();
  if (!name) return [];
  const out: string[] = [];
  for (const rule of rules) {
    if (!rule.enabled) continue;
    const before = rule.before.trim();
    const after = rule.after.trim();
    // قبل و بعد هر دو خالی = خود نام دسته (به‌تنهایی تگ بی‌ارزشی است؛ رد می‌شود).
    if (!before && !after) continue;
    const parts = [before, name, after].filter(Boolean);
    const tag = parts.join(" ").replace(/\s+/g, " ").trim();
    if (tag && tag !== name && !out.includes(tag)) out.push(tag);
  }
  return out;
}

/**
 * تگ‌های نهایی یک نمونه‌کار = تگ‌های دستی + تگ‌های خودکار دسته.
 * ترتیب: دستی‌ها اول (انتخاب مالک)، بعد خودکارها؛ تکراری‌ها حذف می‌شوند.
 */
export function resolvePortfolioTags(
  manualTags: readonly string[] | undefined,
  categoryName: string,
  rules: readonly PortfolioTagRule[],
): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const tag of [...(manualTags ?? []), ...automaticTags(categoryName, rules)]) {
    const clean = (tag || "").replace(/\s+/g, " ").trim();
    if (!clean || seen.has(clean)) continue;
    seen.add(clean);
    out.push(clean);
    if (out.length >= PORTFOLIO_TAGS_MAX) break;
  }
  return out;
}

/** نام دسته از id؛ id ناشناخته/خالی → رشته‌ی خالی. */
export function categoryNameById(
  categories: readonly PortfolioCategory[],
  id: string | null | undefined,
): string {
  if (!id) return "";
  return categories.find((category) => category.id === id)?.name ?? "";
}

/** دسته‌ی فعال و قابل‌نمایش عمومی (برای صفحه‌ی آرشیو و سایتمپ). */
export function publicCategories(categories: readonly PortfolioCategory[]): PortfolioCategory[] {
  return categories.filter((category) => category.enabled && category.slug);
}
