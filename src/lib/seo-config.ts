/**
 * پیکربندی فنی سئو — نسخه ۳.۳
 *
 * چرا یک فایل جدا و کاملاً خالص؟
 *  - هم لایه‌ی دیتابیس (schema.ts فقط *تایپ* می‌گیرد) و هم کامپوننت‌های
 *    کلاینتی پنل بدون کشیدن کد سرور از آن استفاده می‌کنند.
 *  - همه‌ی ورودی‌های کاربر (نام فایل، محتوای فایل، مسیر robots و کلید
 *    IndexNow) این‌جا اعتبارسنجی می‌شوند؛ اکشن‌ها فقط نتیجه‌ی همین توابع را
 *    ذخیره می‌کنند. هیچ مسیر دیگری منطق اعتبارسنجی را تکرار نمی‌کند.
 *
 * نکته‌ی امنیتی: نام فایل تأیید عمداً به `[A-Za-z0-9._-]` محدود است و
 * اسلش/بک‌اسلش را می‌گیرد؛ وگرنه یک نام مثل `../.env` می‌توانست از ریشه
 * بیرون بزند. محتوای فایل هم سقف دارد تا یک متن چندمگابایتی در jsonb
 * site_settings ذخیره نشود.
 */

export type SeoVerificationFile = {
  id: string;
  /** نام دقیق فایل در ریشه‌ی دامنه، مثلاً `BingSiteAuth.xml` */
  name: string;
  /** محتوای خام فایل (برای Google HTML و Bing XML) */
  content: string;
};

export type SeoRobotsRules = {
  /** بستن کل سایت (با تأیید در UI) — برای حالت «تعمیرات/پیش‌از‌انتشار» */
  blockAll: boolean;
  extraAllow: string[];
  extraDisallow: string[];
};

export const SEO_FILE_NAME_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,79}\.(txt|html|xml)$/i;
export const SEO_FILE_CONTENT_MAX = 8000;
export const SEO_VERIFICATION_FILES_MAX = 20;
export const SEO_ROBOTS_PATHS_MAX = 50;

/**
 * قواعد ثابت robots.txt — تنها منبع این فهرست.
 *
 * پنل فقط می‌تواند قاعده اضافه کند یا کل سایت را ببندد؛ این‌ها هرگز حذف
 * نمی‌شوند تا یک تایپ اشتباه، پنل/API/جریان پرداخت را برای خزنده باز نکند.
 */
/**
 * این دور — `/ideas` صریحاً Allow شد و `Disallow: /id` به `/id/` تغییر کرد.
 *
 * چرا؟ robots تطبیق prefixی دارد: `Disallow: /id` با `/ideas` هم match می‌شد و
 * چون از `Allow: /` طولانی‌تر بود، برنده می‌شد — یعنی کل بخش نمونه‌کارها برای
 * گوگل مسدود می‌شد (همان «Blocked by robots.txt» و «Indexed, though blocked»
 * در Search Console). `/id/authorize` و بقیه‌ی مسیرهای Zenox ID همچنان بسته‌اند
 * و Allow صریح `/ideas` هم به‌عنوان لایه‌ی دوم نگه داشته شده است.
 */
export const ROBOTS_BASE_ALLOW = ["/", "/ideas", "/api/brand/", "/api/media/", "/uploads/"];

/**
 * ربات‌های آموزش/فاین‌تیون مدل — عمداً بسته‌اند.
 *
 * چرا فقط این‌ها؟ چون هدف «همه‌ی ربات‌های جستجو و پاسخ هوش مصنوعی مجاز،
 * آموزش مدل بسته» است. گروه `User-agent: *` همه‌ی خزنده‌های جستجو (از جمله
 * ربات‌های تازه‌ی AI) را باز می‌گذارد؛ این فهرست فقط ربات‌هایی است که
 * مستندات سازنده‌شان صریحاً آموزش/فاین‌تیون را وظیفه‌ی آن‌ها اعلام می‌کند.
 * Google-Extended یک توکن محصولی است (نه خزنده‌ی جدا) و فقط آموزش/گراندینگ
 * Gemini را کنترل می‌کند؛ Googlebot (جستجو و AI Overviews) از گروه * باز است.
 */
export const ROBOTS_AI_TRAINING_BOTS = [
  "GPTBot",
  "ClaudeBot",
  "Google-Extended",
  "Applebot-Extended",
  "CCBot",
  "Bytespider",
  "meta-externalagent",
];

/**
 * سیگنال مشترک استفاده — پیش‌نویس IETF و Cloudflare Content Signals.
 * `search` و `ai-input` (پاسخ‌های مبتنی بر محتوا) باز، `ai-train` بسته.
 * این خط برای خزنده‌هایی است که Content-Signal را می‌شناسند؛ برای بقیه،
 * Disallow صریح ربات‌های آموزش در `defaultRobotsText` اعمال می‌شود.
 */
export const ROBOTS_CONTENT_SIGNAL = "search=yes, ai-input=yes, ai-train=no";

export const ROBOTS_BASE_DISALLOW = [
  "/admin",
  "/account",
  "/api",
  "/support",
  "/pay",
  "/contract",
  "/payment",
  "/verify",
  "/complete-phone",
  "/auth",
  // این دور — مرز مسیر: `/id` بدون اسلش، `/ideas` را هم مسدود می‌کرد.
  "/id/",
  // مسیر داخلی Cloudflare برای پنهان‌سازی ایمیل؛ صفحه‌ی واقعی نیست و
  // خزشش فقط ۴۰۴ تولید می‌کرد (GSC: /cdn-cgi/l/email-protection).
  "/cdn-cgi/",
  // /cart عمداً این‌جا نیست: این مسیر حالا ۳۰۸ به /consultation است و باید
  // برای گوگل قابل‌خزش بماند تا ریدایرکت دائمی را ببیند و ارزش لینک منتقل شود.
  // فونت و اسکریپت آنالیتیکس صفحه نیستند؛ خزش آن‌ها فقط بودجه‌ی خزنده را
  // هدر می‌داد و در Search Console «Crawled - currently not indexed» می‌شدند.
  "/fonts/",
  "/ga-init.js",
];

/**
 * کلید IndexNow قدیمی که پیش از نسخه ۳.۳ در کد و در `public/<key>.txt` بود.
 * فقط برای سازگاری عقب‌رو نگه داشته شده: اگر پنل کلید تازه نداشته باشد همین
 * استفاده می‌شود و فایل عمومی‌اش از قبل در دسترس است.
 */
export const LEGACY_INDEXNOW_KEY = "87888eb8f7ee38bcbbaccc2571de041c";

/** کلید IndexNow: ۸ تا ۱۲۸ کاراکتر از حروف/عدد/خط‌تیره (طبق مستندات رسمی). */
const INDEXNOW_KEY_RE = /^[A-Za-z0-9-]{8,128}$/;

export function isValidIndexNowKey(value: unknown): value is string {
  return typeof value === "string" && INDEXNOW_KEY_RE.test(value.trim());
}

/** کلید معتبر را برمی‌گرداند؛ هر ورودی نامعتبر → رشته‌ی خالی. */
export function normalizeIndexNowKey(value: unknown): string {
  const raw = typeof value === "string" ? value.trim() : "";
  return INDEXNOW_KEY_RE.test(raw) ? raw : "";
}

/**
 * ساخت کلید تصادفی ۳۲ کاراکتری (hex). از Web Crypto استفاده می‌کند و در
 * نبودش به Math.random برمی‌گردد — کلید راز امنیتی نیست و فقط مالکیت دامنه
 * را ثابت می‌کند، پس fallback ضعیف هم ریسک واقعی ندارد.
 */
export function generateIndexNowKey(): string {
  try {
    const bytes = new Uint8Array(16);
    if (typeof crypto !== "undefined" && "getRandomValues" in crypto) {
      crypto.getRandomValues(bytes);
      return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
    }
  } catch {
    // ادامه به fallback
  }
  let out = "";
  for (let i = 0; i < 32; i += 1) out += Math.floor(Math.random() * 16).toString(16);
  return out;
}

/**
 * نام فایل تأیید را نرمال می‌کند: اگر کاربر مسیر کامل/PowerShell paste کند،
 * فقط بخش آخر نگه داشته می‌شود؛ نام غیرمجاز → رشته‌ی خالی.
 */
export function normalizeVerificationFileName(raw: unknown): string {
  if (typeof raw !== "string") return "";
  const base = raw.trim().split(/[\\/]/).pop() ?? "";
  const name = base.replace(/\s+/g, "");
  return SEO_FILE_NAME_RE.test(name) ? name : "";
}

/** پسوند فایل → Content-Type صحیح (بدون آن، مرورگر فایل تأیید را دانلود می‌کند). */
export function contentTypeForSeoFile(name: string): string {
  if (/\.html?$/i.test(name)) return "text/html; charset=utf-8";
  if (/\.xml$/i.test(name)) return "application/xml; charset=utf-8";
  return "text/plain; charset=utf-8";
}

/** پارسر مقاوم فایل‌های تأیید — داده‌ی ناقص/تکراری/بزرگ بی‌صدا حذف می‌شود. */
export function parseVerificationFiles(value: unknown): SeoVerificationFile[] {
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
  const out: SeoVerificationFile[] = [];
  for (const [index, row] of raw.entries()) {
    if (!row || typeof row !== "object" || Array.isArray(row)) continue;
    const r = row as Record<string, unknown>;
    const name = normalizeVerificationFileName(r.name);
    const content = typeof r.content === "string" ? r.content.trim().slice(0, SEO_FILE_CONTENT_MAX) : "";
    if (!name || !content || seen.has(name.toLowerCase())) continue;
    seen.add(name.toLowerCase());
    const id = typeof r.id === "string" && r.id ? r.id.slice(0, 80) : `vf-${index}`;
    out.push({ id, name, content });
    if (out.length >= SEO_VERIFICATION_FILES_MAX) break;
  }
  return out;
}

/**
 * مسیرهای robots: فقط مسیر داخلی، بدون فاصله/کاراکتر کنترل/گیومه.
 * ستاره و دلار (الگوی robots) مجازند، چون بخشی از سینتکس رسمی‌اند.
 */
function asRobotsPathList(value: unknown): string[] {
  const items = Array.isArray(value)
    ? value
    : typeof value === "string"
      ? value.split(/\r?\n/)
      : [];
  const out: string[] = [];
  for (const item of items) {
    if (typeof item !== "string") continue;
    const path = item.trim();
    if (!path.startsWith("/") || path.length > 200) continue;
    if (/[\s<>"'`\\]/.test(path)) continue;
    if (!out.includes(path)) out.push(path);
    if (out.length >= SEO_ROBOTS_PATHS_MAX) break;
  }
  return out;
}

export function parseRobotsRules(value: unknown): SeoRobotsRules {
  let raw: unknown = value;
  if (typeof value === "string") {
    try {
      raw = JSON.parse(value);
    } catch {
      return { blockAll: false, extraAllow: [], extraDisallow: [] };
    }
  }
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return { blockAll: false, extraAllow: [], extraDisallow: [] };
  }
  const r = raw as Record<string, unknown>;
  return {
    blockAll: r.blockAll === true,
    extraAllow: asRobotsPathList(r.extraAllow),
    extraDisallow: asRobotsPathList(r.extraDisallow),
  };
}/* ------------------------------ robots.txt ------------------------------ */

/** سقف متن robots — یک فایل متنی چندمگابایتی هیچ ارزش سئویی ندارد. */
export const SEO_ROBOTS_TEXT_MAX = 20000;

/**
 * متن پیش‌فرض robots.txt از روی قواعد پایه + قواعد اضافی مالک.
 *
 * همان خروجی‌ای که تا امروز سرو می‌شد؛ حالا فقط «نقطه‌ی شروع» ادیتور متن کامل
 * است. قواعد حساس (پنل/API/پرداخت/احراز هویت) در همین مقدار پیش‌فرض می‌آیند،
 * ولی مالک می‌تواند هر خطی را تغییر دهد — چون خواسته‌ی صریح مالک، کنترل کامل
 * فایل است و robots.txt مرز امنیتی نیست (پنل‌ها با احراز هویت محافظت می‌شوند).
 */
export function defaultRobotsText(base: string, rules: SeoRobotsRules): string {
  if (rules.blockAll) {
    return `User-agent: *\nDisallow: /\n\nSitemap: ${base}/sitemap.xml\n`;
  }
  const allow = Array.from(new Set([...ROBOTS_BASE_ALLOW, ...rules.extraAllow]));
  const disallow = Array.from(new Set([...ROBOTS_BASE_DISALLOW, ...rules.extraDisallow]));
  return [
    "# ==========================================",
    "# ZeNOxWeb — robots.txt",
    "# Search + AI answer engines: allowed / AI training: blocked",
    `# ${base}`,
    "# ==========================================",
    "",
    "# 1) همه‌ی خزنده‌های جستجو (Googlebot، Bingbot، Applebot و ربات‌های تازه‌ی",
    "#    جستجوی هوش مصنوعی) مجاز هستند؛ هیچ ربات جستجویی را Disallow نکنید.",
    "#    ربات‌های آموزش مدل در انتها بسته‌اند.",
    "User-agent: *",
    `Content-Signal: ${ROBOTS_CONTENT_SIGNAL}`,
    ...allow.map((path) => `Allow: ${path}`),
    ...disallow.map((path) => `Disallow: ${path}`),
    "",
    "# 2) ربات‌های آموزش/فاین‌تیون مدل — بسته",
    ...ROBOTS_AI_TRAINING_BOTS.map((bot) => `User-agent: ${bot}`),
    "Disallow: /",
    "",
    "# 3) سیگنال مشترک «آموزش ممنوع» برای خزنده‌هایی که این توکن را می‌فهمند",
    "User-agent: __usage_ai-training",
    "Disallow: /",
    "",
    `Sitemap: ${base}/sitemap.xml`,
    "",
  ].join("\n");
}

/**
 * نرمال‌سازی متن robots: پایان خط یونیکس، حذف کاراکترهای کنترلی، سقف طول.
 * هیچ محتوایی حذف نمی‌شود (مالک کنترل کامل دارد)؛ فقط ورودی خراب امن می‌شود.
 */
export function normalizeRobotsText(value: unknown): string {
  if (typeof value !== "string") return "";
  return value
    .replace(/\r\n?/g, "\n")
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "")
    .slice(0, SEO_ROBOTS_TEXT_MAX)
    .trimEnd();
}

/**
 * خروجی نهایی robots.txt.
 *
 *  - blockAll (سوییچ اضطراری) بر همه‌چیز اولویت دارد و متن خام را نادیده می‌گیرد.
 *  - اگر متن خام وجود داشته باشد، عیناً همان سرو می‌شود؛ فقط اگر خط `Sitemap:`
 *    نداشته باشد یک خط اضافه می‌شود تا سایتمپ هرگز از دست نرود.
 *  - در حالت پیش‌فرض، متن از قواعد ساخته می‌شود.
 */
export function buildRobotsTxt(raw: unknown, rules: SeoRobotsRules, base: string): string {
  if (rules.blockAll) return defaultRobotsText(base, rules);
  const custom = normalizeRobotsText(raw);
  const body = custom || defaultRobotsText(base, rules);
  const hasSitemap = /^[ \t]*sitemap[ \t]*:/im.test(body);
  const withSitemap = hasSitemap ? body : `${body}\n\nSitemap: ${base}/sitemap.xml`;
  return `${withSitemap.trimEnd()}\n`;
}
