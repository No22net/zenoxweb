/**
 * ریدایرکت‌های سئو — نسخه ۳.۳
 *
 * این ماژول کاملاً خالص است (بدون دیتابیس) تا هم schema فقط تایپ بگیرد، هم
 * ویرایشگر کلاینتی پنل بدون کشیدن کد سرور از آن استفاده کند. اعتبارسنجی
 * مسیرها همه این‌جا متمرکز است و اکشن فقط نتیجه‌ی همین پارسر را ذخیره می‌کند.
 *
 * چرا ریدایرکت از پنل مهم است؟ با تغییر اسلاگ مقاله/نمونه‌کار یا حذف یک صفحه،
 * لینک‌های قدیمی ۴۰۴ می‌شوند و اعتبارشان از بین می‌رود. یک ۳۰۱ درست، همان
 * اعتبار را به مقصد جدید منتقل می‌کند (همان چیزی که Search Console به‌عنوان
 * «Page with redirect» نشان می‌دهد).
 */

export type SeoRedirectRule = {
  id: string;
  /** مسیر قدیمی، همیشه با `/` شروع می‌شود؛ query/hash حذف می‌شوند. */
  fromPath: string;
  /** مسیر جدید داخلی یا URL کامل http/https. */
  toPath: string;
  statusCode: number;
  enabled: boolean;
  note: string;
};

export const SEO_REDIRECT_MAX = 200;

/** فقط کدهای معنادار برای سئو؛ 303/305/306 عمداً پذیرفته نمی‌شوند. */
export const SEO_REDIRECT_STATUS_CODES = [301, 302, 307, 308] as const;
const STATUS_SET = new Set<number>(SEO_REDIRECT_STATUS_CODES);

export const SEO_REDIRECT_STATUSES: { code: (typeof SEO_REDIRECT_STATUS_CODES)[number]; label: string }[] = [
  { code: 301, label: "۳۰۱ — دائمی (پیشنهادی برای سئو)" },
  { code: 308, label: "۳۰۸ — دائمی با حفظ متد درخواست" },
  { code: 302, label: "۳۰۲ — موقت (اعتبار لینک منتقل نمی‌شود)" },
  { code: 307, label: "۳۰۷ — موقت با حفظ متد درخواست" },
];

/** مسیر مبدأ: مسیر داخلی، بدون query/hash، بدون اسلش پایانی (به‌جز ریشه). */
export function normalizeRedirectFrom(value: unknown): string {
  if (typeof value !== "string") return "";
  let path = value.trim();
  if (!path) return "";
  if (!path.startsWith("/")) path = `/${path}`;
  path = path.split("#")[0].split("?")[0];
  if (path.length > 200) return "";
  if (/[\s<>"'`\\]/.test(path)) return "";
  if (path.length > 1) path = path.replace(/\/+$/, "");
  return path || "";
}

/** مقصد: مسیر داخلی یا http/https کامل. هر پروتکل دیگری رد می‌شود. */
export function normalizeRedirectTo(value: unknown): string {
  if (typeof value !== "string") return "";
  const raw = value.trim();
  if (!raw) return "";
  if (/^https?:\/\//i.test(raw)) {
    try {
      return new URL(raw).toString().slice(0, 500);
    } catch {
      return "";
    }
  }
  if (!raw.startsWith("/") || raw.startsWith("//")) return "";
  if (/[\s<>"'`\\]/.test(raw)) return "";
  return raw.slice(0, 500);
}

/**
 * پارسر مقاوم ریدایرکت‌ها. ردیف نامعتبر، تکراری یا «خودبه‌خود» بی‌صدا حذف
 * می‌شود تا ذخیره‌ی یک ردیف خراب، کل جدول را خراب نکند.
 */
export function parseSeoRedirects(value: unknown): SeoRedirectRule[] {
  let raw: unknown = value;
  if (typeof value === "string") {
    try {
      raw = JSON.parse(value);
    } catch {
      return [];
    }
  }
  if (!Array.isArray(raw)) return [];

  const seen = new Set<string>();
  const out: SeoRedirectRule[] = [];

  for (const [index, row] of raw.entries()) {
    if (!row || typeof row !== "object" || Array.isArray(row)) continue;
    const r = row as Record<string, unknown>;
    const fromPath = normalizeRedirectFrom(r.fromPath);
    const toPath = normalizeRedirectTo(r.toPath);
    if (!fromPath || !toPath) continue;
    // ریدایرکت به خودش یعنی حلقه‌ی بی‌پایان — همیشه رد می‌شود.
    if (fromPath === toPath) continue;
    if (seen.has(fromPath)) continue;
    seen.add(fromPath);

    const requested = Number(r.statusCode);
    const statusCode = STATUS_SET.has(requested) ? requested : 301;
    const id = typeof r.id === "string" && r.id ? r.id.slice(0, 80) : `rd-${index}`;
    const note = typeof r.note === "string" ? r.note.trim().slice(0, 160) : "";

    out.push({ id, fromPath, toPath, statusCode, enabled: r.enabled !== false, note });
    if (out.length >= SEO_REDIRECT_MAX) break;
  }

  return out;
}
