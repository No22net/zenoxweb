import { desc, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { blogPosts } from "@/db/schema";
import { unstableCacheHourSafe } from "@/lib/isr-cache";

/**
 * نسخه ۲.۶ — فهرست مقالات با کش ISR ساعتی (سبک‌سازی: قبلاً بدون کش در هر
 * بازدید کوئری می‌زد). ستون‌های کامل لازم صفحه‌ی فهرست/کارت هستند.
 * نسخه ۲.۷ — fallback امن: حین build (بدون دیتابیس واقعی) یا خطای گذرای
 * runtime، به‌جای شکستن prerender صفحه‌ی /blog با فهرست خالی ادامه می‌دهیم؛
 * بازتولید ساعتی/پس از بوت (revalidate-public) داده‌ی واقعی را جایگزین می‌کند.
 */
export async function getPublishedPosts() {
  return unstableCacheHourSafe(
    "blog:published:list",
    () =>
      db
        .select()
        .from(blogPosts)
        .where(eq(blogPosts.isPublished, true))
        .orderBy(desc(blogPosts.publishedAt), desc(blogPosts.createdAt)),
    [],
  );
}

export async function getPostBySlug(slug: string) {
  const rows = await db.select().from(blogPosts).where(eq(blogPosts.slug, slug)).limit(1);
  return rows[0] ?? null;
}

/**
 * نرمال‌سازی متن برای جست‌وجوی فارسی — یک تابع، دو مصرف:
 *  ۱) روی عبارت کاربر (JavaScript)،
 *  ۲) روی ستون‌های دیتابیس (با همان زنجیره‌ی replace در SQL، تابع belowInSql).
 *
 * چرا لازم است: در متن فارسی «ی/ي»، «ک/ك»، «ۀ/ه» و نیم‌فاصله هر دو شکل نوشته
 * می‌شوند؛ بدون یکسان‌سازی، جست‌وجوی «سايت» هیچ نتیجه‌ای برای «سایت» نمی‌داد.
 * ارقام عربی هم به فارسی تبدیل می‌شوند تا جست‌وجوی «۱۴۰۴» و «1404» یکی باشد.
 */
export function normalizePersianSearch(input: string): string {
  return String(input ?? "")
    .replace(/[\u064A\u0649]/g, "\u06CC") // ي عربی → ی فارسی
    .replace(/\u0643/g, "\u06A9") // ك عربی → ک فارسی
    .replace(/\u06C0/g, "\u0647") // ۀ → ه
    .replace(/\u200C/g, " ") // نیم‌فاصله → فاصله
    .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660)) // ارقام عربی
    .replace(/[\u06F0-\u06F9]/g, (d) => String(d.charCodeAt(0) - 0x06f0)) // ارقام فارسی
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * جست‌وجوی هوشمند مقالات — نسخه ۳.۲.۲
 *
 * ── چرا SQL ساده کافی نبود ──────────────────────────────────────────────
 * نسخه‌ی قبلی فقط `ILIKE '%عبارت%'` روی تیتر/خلاصه/متن بود. نتیجه: یک غلط
 * املایی («سئوی سات» یا «next.js vs next js»)، یا فاصله/نقطه‌ی متفاوت در
 * اصطلاحات فنی، جست‌وجو را کاملاً خالی می‌کرد؛ حتی وقتی مقاله‌ی دقیقاً مرتبط
 * وجود داشت.
 *
 * ── الگوریتم ────────────────────────────────────────────────────────────
 *  ۱) نرمال‌سازی فارسی (ی/ك/ۀ/نیم‌فاصله/ارقام) + lowercase + یکسان‌سازی
 *     نقطه‌نویسی اصطلاحات فنی (next.js ↔ nextjs ↔ next js).
 *  ۲) توکن‌بندی عبارت و گسترش مترادف‌ها (سئو↔seo، سرعت↔performance، …).
 *  ۳) امتیازدهی وزن‌دار: تیتر ۸، برچسب‌ها ۵، خلاصه ۳، متن ۱ — با پاداش
 *     بزرگ برای تطبیق کل عبارت.
 *  ۴) اگر توکنی در یک فیلد نبود، با فاصله‌ی لِوِنشتاین/تری‌گرام («فازی»)
 *     تطبیق داده می‌شود؛ بنابراین «سات» به «سایت» و «سئوی» به «سئو» می‌رسد.
 *  ۵) اگر هیچ نتیجه‌ی مستقیمی نبود، نزدیک‌ترین مقالات (با آستانه‌ی فازی)
 *     به‌عنوان «نزدیک‌ترین بحث» برگردانده می‌شوند — نه یک صفحه‌ی خالی.
 *
 * چرا در JS و نه Postgres؟ تعداد مقالات منتشرشده‌ی یک وبلاگ آژانس کوچک است و
 * خواندن فقط یک برش ۸۰۰۰ کاراکتری از متن، از نصب pg_trgm و ایندکس سنگین
 * ساده‌تر و قابل‌انتقال‌تر است. اگر روزی حجم به هزاران مقاله رسید، همین
 * امتیازدهی را می‌توان با pg_trgm در دیتابیس بازنویسی کرد.
 */

export type BlogSearchHit = {
  id: string;
  slug: string;
  title: string;
  excerpt: string;
  coverImage: string | null;
  keywords: string[];
  authorName: string;
  publishedAt: Date | null;
  createdAt: Date;
  content: string;
};

export type BlogSearchResult = {
  posts: BlogSearchHit[];
  /** true یعنی نتیجه‌ی مستقیم نبود و نزدیک‌ترین‌ها نمایش داده می‌شوند */
  fuzzy: boolean;
  /** نزدیک‌ترین عنوان برای پیشنهاد «شاید منظورت این بود» */
  suggestion: string | null;
  /** عبارت نرمال‌شده‌ای که واقعاً جست‌وجو شد (برای نمایش/دیباگ) */
  normalized: string;
};

/** مترادف‌های فنی/فارسی — کلید نرمال‌شده، مقدار واژه‌های اضافه برای امتیازدهی. */
const SEARCH_SYNONYMS: Record<string, string[]> = {
  seo: ["seo", "سئو", "سرچ", "گوگل", "بهینه سازی", "بهینه‌سازی"],
  سئو: ["seo", "سئو", "گوگل", "بهینه سازی"],
  nextjs: ["nextjs", "next.js", "next js", "نکست"],
  next: ["nextjs", "next.js", "نکست"],
  react: ["react", "ری اکت", "ری‌اکت"],
  performance: ["performance", "سرعت", "کارایی", "پرفورمنس"],
  سرعت: ["performance", "سرعت", "کارایی", "سرعت سایت"],
  ui: ["ui", "رابط کاربری", "طراحی رابط"],
  ux: ["ux", "تجربه کاربری", "تجربه‌ی کاربری"],
  ecommerce: ["ecommerce", "فروشگاه", "فروشگاهی", "ای کامرس"],
  فروشگاه: ["ecommerce", "فروشگاه", "فروشگاهی"],
  امنیت: ["security", "امنیت", "امنیتی"],
  security: ["security", "امنیت", "امنیتی"],
  بکاپ: ["backup", "بکاپ", "پشتیبان", "پشتیبان‌گیری"],
  backup: ["backup", "بکاپ", "پشتیبان"],
  دیتابیس: ["database", "دیتابیس", "پایگاه داده"],
  database: ["database", "دیتابیس", "پایگاه داده"],
  وردپرس: ["wordpress", "وردپرس"],
  wordpress: ["wordpress", "وردپرس"],
  موبایل: ["mobile", "موبایل", "ریسپانسیو", "responsive"],
  responsive: ["responsive", "ریسپانسیو", "موبایل"],
};

/** یکسان‌سازی اصطلاحات فنی: next.js / next-js / next js → nextjs */
function normalizeTechnical(input: string): string {
  return input
    .toLowerCase()
    .replace(/[\u200c\u200d]/g, " ")
    .replace(/[._\-+/]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** توکن‌های معنادار + مترادف‌ها (حداکثر ۸ توکن برای جلوگیری از کوئری سنگین) */
function expandTokens(query: string): string[] {
  const base = normalizeTechnical(normalizePersianSearch(query));
  if (!base) return [];
  const raw = base.split(" ").filter((token) => token.length >= 2);
  const tokens = new Set<string>();
  for (const token of raw.slice(0, 8)) {
    tokens.add(token);
    for (const synonym of SEARCH_SYNONYMS[token] ?? []) {
      const normalized = normalizeTechnical(normalizePersianSearch(synonym));
      if (normalized) tokens.add(normalized);
    }
  }
  return [...tokens].slice(0, 24);
}

/** سه‌گرام‌های یک رشته (برای شباهت فازی) */
function trigrams(value: string): Set<string> {
  const padded = `  ${value}  `;
  const set = new Set<string>();
  for (let i = 0; i < padded.length - 2; i++) set.add(padded.slice(i, i + 3));
  return set;
}

function trigramSimilarity(a: string, b: string): number {
  if (!a || !b) return 0;
  const left = trigrams(a);
  const right = trigrams(b);
  if (left.size === 0 || right.size === 0) return 0;
  let shared = 0;
  for (const gram of left) if (right.has(gram)) shared++;
  return (2 * shared) / (left.size + right.size);
}

/** فاصله‌ی لِوِنشتاین با سقف — برای کلمات کوتاه سریع و قابل‌پیش‌بینی است. */
function editDistanceWithin(a: string, b: string, max: number): boolean {
  if (Math.abs(a.length - b.length) > max) return false;
  const rows = a.length + 1;
  const cols = b.length + 1;
  let previous = new Array<number>(cols);
  let current = new Array<number>(cols);
  for (let j = 0; j < cols; j++) previous[j] = j;
  for (let i = 1; i < rows; i++) {
    current[0] = i;
    let rowMin = current[0];
    for (let j = 1; j < cols; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      current[j] = Math.min(previous[j] + 1, current[j - 1] + 1, previous[j - 1] + cost);
      if (current[j] < rowMin) rowMin = current[j];
    }
    if (rowMin > max) return false;
    [previous, current] = [current, previous];
  }
  return previous[cols - 1] <= max;
}

/**
 * آیا این توکن با یکی از کلمات فیلد «فازی» جور است؟
 *
 * نسخه ۳.۲.۲ — مقایسه فقط کلمه‌به‌کلمه انجام می‌شود. قبلاً تری‌گرام روی کل
 * فیلد (تا ۸۰۰۰ کاراکتر متن) ساخته می‌شد؛ برای هر توکن × هر مقاله یعنی
 * میلیون‌ها عملیات در یک جست‌وجو — یک بردار کندسازی/DoS ساده با یک عبارت
 * طولانی. حالا سقف کلمه هم گذاشته شده تا هزینه ثابت بماند.
 */
function fuzzyTokenMatch(token: string, field: string): boolean {
  if (!field) return false;
  if (field.includes(token)) return true;
  // کلمات ۳ حرفی فارسی (مثل «سات» در برابر «سایت») یک ویرایش و کلمات ۶+
  // حرفی («فروشگه» در برابر «فروشگاهی») دو ویرایش فاصله را تحمل می‌کنند؛
  // وگرنه رایج‌ترین غلط‌های تایپی وبلاگ فارسی بی‌نتیجه می‌ماند.
  const maxDistance = token.length >= 6 ? 2 : token.length >= 3 ? 1 : 0;
  if (maxDistance === 0) return false;
  const words = field.split(" ").slice(0, 400);
  for (const word of words) {
    if (word.length < 2) continue;
    if (Math.abs(word.length - token.length) > maxDistance) continue;
    if (editDistanceWithin(token, word, maxDistance)) return true;
    // تری‌گرام فقط روی همان کلمه (اندازه کوچک و ثابت) برای جابه‌جایی حروف
    if (trigramSimilarity(token, word) >= 0.5) return true;
  }
  return false;
}

// وزن هر فیلد در امتیازدهی. تیتر مهم‌ترین است؛ برچسب‌ها راهنمای موضوع‌اند
// و متن کامل فقط برای پیدا‌شدنِ عمیق وزن کمی دارد.
const FIELD_WEIGHTS = { title: 8, keywords: 5, excerpt: 3, content: 1 } as const;

type Scored = { post: BlogSearchHit; score: number; direct: boolean };

/**
 * جست‌وجوی مقالات با تحمل غلط املایی. خروجی هیچ‌وقت throw نمی‌کند؛ خطای
 * دیتابیس → فهرست خالی (صفحه‌ی جست‌وجو نباید ۵۰۰ بدهد).
 */
export async function searchPosts(query: string, limit = 40): Promise<BlogSearchResult> {
  // سقف طول عبارت ورودی — عبارت چندکیلوبایتی نباید به توکن/تری‌گرام بزرگ
  // تبدیل شود. (کوئری دیتابیس پارامتری است؛ این فقط هزینه‌ی CPU را می‌بندد.)
  const normalizedQuery = normalizeTechnical(normalizePersianSearch(String(query ?? "").slice(0, 120)));
  const empty: BlogSearchResult = { posts: [], fuzzy: false, suggestion: null, normalized: normalizedQuery };
  if (normalizedQuery.length < 2) return empty;

  const rows = await db
    .select({
      id: blogPosts.id,
      slug: blogPosts.slug,
      title: blogPosts.title,
      excerpt: blogPosts.excerpt,
      coverImage: blogPosts.coverImage,
      keywords: blogPosts.keywords,
      authorName: blogPosts.authorName,
      publishedAt: blogPosts.publishedAt,
      createdAt: blogPosts.createdAt,
      // فقط برش اول متن: برای امتیازدهی موضوعی کافی است و حافظه/شبکه را
      // برای وبلاگ‌های بزرگ‌تر کنترل می‌کند.
      content: sql<string>`left(coalesce(${blogPosts.content}, ''), 8000)`,
    })
    .from(blogPosts)
    .where(eq(blogPosts.isPublished, true))
    .orderBy(desc(blogPosts.publishedAt), desc(blogPosts.createdAt))
    .limit(600)
    .catch(() => []);

  if (rows.length === 0) return empty;

  const tokens = expandTokens(query);
  const scored: Scored[] = [];

  for (const post of rows) {
    const fields = {
      title: normalizeTechnical(normalizePersianSearch(post.title)),
      keywords: normalizeTechnical(normalizePersianSearch((post.keywords ?? []).join(" "))),
      excerpt: normalizeTechnical(normalizePersianSearch(post.excerpt)),
      content: normalizeTechnical(normalizePersianSearch((post.content ?? "").slice(0, 8000))),
    };

    let score = 0;
    let direct = false;

    // پاداش بزرگ برای تطبیق کل عبارت (فاصله/نقطه‌نویسی نادیده گرفته می‌شود).
    if (fields.title.includes(normalizedQuery)) {
      score += 70;
      direct = true;
    }
    if (fields.keywords.includes(normalizedQuery)) {
      score += 45;
      direct = true;
    }
    if (fields.excerpt.includes(normalizedQuery)) {
      score += 30;
      direct = true;
    }
    if (fields.content.includes(normalizedQuery)) {
      score += 18;
      direct = true;
    }

    for (const token of tokens) {
      for (const [field, weight] of Object.entries(FIELD_WEIGHTS) as [keyof typeof FIELD_WEIGHTS, number][]) {
        const value = fields[field];
        if (!value) continue;
        if (value.includes(token)) {
          score += weight;
          if (field !== "content") direct = true;
        } else if (field !== "content" && fuzzyTokenMatch(token, value)) {
          // تطبیق فازی امتیاز کمتری از تطبیق دقیق می‌گیرد تا نتیجه‌ی درست
          // همیشه بالاتر از نتیجه‌ی «تقریباً شبیه» بماند. متن کامل عمداً از
          // تطبیق فازی کنار گذاشته شده (هزینه‌ی بالا، سود کم).
          score += weight * 0.55;
        }
      }
    }

    // آستانه‌ی ۲٫۵ (نه ۵): یک تطبیق فازی در تیتر/برچسب/خلاصه (وزن ۸/۵/۳ ×
    // ۰٫۵۵) باید بتواند مقاله را به بخش «نزدیک‌ترین بحث» برساند؛ با آستانه‌ی
    // قبلی، غلط املایی مثل «سئوی سات» یا «فروشگه» هیچ نتیجه‌ای نمی‌داد.
    // تطبیق‌های خیلی ضعیف (مثلاً فقط یک کلمه در متن) همچنان حذف می‌شوند.
    if (score >= 2.5) scored.push({ post, score, direct });
  }

  scored.sort((a, b) => b.score - a.score || (b.post.publishedAt?.getTime() ?? 0) - (a.post.publishedAt?.getTime() ?? 0));

  const directHits = scored.filter((entry) => entry.direct);
  if (directHits.length > 0) {
    return {
      posts: directHits.slice(0, limit).map((entry) => entry.post),
      fuzzy: false,
      suggestion: null,
      normalized: normalizedQuery,
    };
  }

  // هیچ نتیجه‌ی مستقیمی نبود → نزدیک‌ترین بحث‌ها (حداکثر ۵) با آستانه‌ی
  // فازی، به‌علاوه‌ی پیشنهاد عنوان بهترین نتیجه. این همان رفتاری است که
  // مالک خواست: «نزدیک‌ترین بحث را پیشنهاد بده»، نه صفحه‌ی خالی.
  const nearest = scored.slice(0, 5);
  if (nearest.length === 0) return empty;
  return {
    posts: nearest.map((entry) => entry.post),
    fuzzy: true,
    suggestion: nearest[0]?.post.title ?? null,
    normalized: normalizedQuery,
  };
}