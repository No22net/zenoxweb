import Link from "next/link";
import { faDate, toFa } from "@/lib/format";
import { parseBlogBlocks, blogReadingMinutes } from "@/lib/blog-blocks";
import { CoverMedia } from "@/components/CoverImage";

/**
 * فهرست وبلاگ — «دفترِ تاریخ‌دار» به‌جای شبکه‌ی کارت‌ها.
 *
 * چرا این ساختار: وبلاگ یک آژانس وب، ارزشش در آرشیوش است. خانه‌ی کارت‌های
 * هم‌اندازه (سه ستون، یک شعاع، یک سایه) هر مقاله را هم‌وزن نشان می‌دهد و
 * چیزی درباره‌ی تازگی، طول یا ترتیب نمی‌گوید. این‌جا ترتیب **واقعاً** اطلاعات
 * است، پس همان نمایش داده می‌شود:
 *
 *   • جدیدترین مقاله یک «گستره» می‌گیرد: کاور در یک ستون، تیتر درشت و خلاصه
 *     در ستون دیگر — تصمیم سردبیر برای مهم‌ترین مطلب.
 *   • بقیه یک «دفتر» هستند: هر ردیف با تاریخش شروع می‌شود (ارقام جدولی،
 *     هم‌تراز عمودی) و با بندانگشتی تمام می‌شود.
 *
 * تاریخ به‌جای شماره‌ی ۰۱/۰۲/۰۳ به‌عنوان نشانگر ابتدای ردیف آمده: مقالات یک
 * «آرشیو زمانی»‌اند نه یک «فرایند مرحله‌ای»، پس شماره‌گذاری این‌جا معنا نداشت.
 *
 * همان کامپوننت‌ها در نتیجه‌ی جست‌وجو هم استفاده می‌شوند؛ در آن حالت عبارت
 * جست‌وجو با `<mark>` برجسته می‌شود تا معلوم باشد چرا این نتیجه آمده.
 */

type IndexPost = {
  id: string;
  slug: string;
  title: string;
  excerpt: string;
  coverImage: string | null;
  keywords: string[];
  authorName: string;
  publishedAt: Date | null;
  createdAt: Date;
  /** بلوک‌های ماژولار — فقط برای محاسبه‌ی زمان مطالعه */
  blocks?: unknown;
  content?: string;
};

/* --------------------------------- جست‌وجو --------------------------------- */

/**
 * برجسته‌سازی عبارت جست‌وجو بدون HTML خام: متن به قطعه‌های «مطابق/نامطابق»
 * شکسته می‌شود و هر قطعه‌ی مطابق در <mark> می‌نشیند. اگرچه این‌جا گروه
 * تگ‌محور نیست، اما متن کاربر هرگز به‌صورت HTML تفسیر نمی‌شود.
 */
function splitMatches(text: string, term: string): { text: string; hit: boolean }[] {
  const needle = term.trim();
  if (!needle) return [{ text, hit: false }];
  const pattern = new RegExp(needle.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "gi");
  const parts: { text: string; hit: boolean }[] = [];
  let last = 0;
  let match = pattern.exec(text);
  while (match) {
    const start = match.index;
    if (start > last) parts.push({ text: text.slice(last, start), hit: false });
    parts.push({ text: match[0], hit: true });
    last = start + match[0].length;
    // محافظت از حلقه‌ی بی‌پایان روی تطبیق خالی
    if (match[0].length === 0) pattern.lastIndex += 1;
    match = pattern.exec(text);
  }
  if (last < text.length) parts.push({ text: text.slice(last), hit: false });
  return parts;
}

function Highlight({ text, term }: { text: string; term?: string }) {
  if (!term?.trim()) return <>{text}</>;
  return (
    <>
      {splitMatches(text, term).map((part, i) =>
        part.hit ? (
          <mark key={i} className="rounded-sm bg-[var(--brand-soft)] px-0.5 text-[var(--brand-ink)]">
            {part.text}
          </mark>
        ) : (
          <span key={i}>{part.text}</span>
        ),
      )}
    </>
  );
}

/* ---------------------------------- متادیتا ---------------------------------- */

/** متادیتای یک مقاله: تاریخ، زمان تقریبی مطالعه و نویسنده */
function PostMeta({ post, className = "" }: { post: IndexPost; className?: string }) {
  const minutes = blogReadingMinutes(parseBlogBlocks(post.blocks), post.content ?? "");
  return (
    <p className={`flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-[var(--text-tertiary)] ${className}`}>
      <span className="stat-number">{faDate(post.publishedAt ?? post.createdAt)}</span>
      <span aria-hidden className="h-3 w-px bg-[var(--border-subtle)]" />
      <span>{toFa(minutes)} دقیقه مطالعه</span>
      {post.authorName.trim() && (
        <>
          <span aria-hidden className="h-3 w-px bg-[var(--border-subtle)]" />
          <span>{post.authorName}</span>
        </>
      )}
    </p>
  );
}

function Tags({ keywords, limit = 3 }: { keywords: string[]; limit?: number }) {
  if (keywords.length === 0) return null;
  return (
    <ul className="flex flex-wrap gap-x-3 gap-y-1.5">
      {keywords.slice(0, limit).map((k) => (
        <li key={k} className="text-[11px] font-medium text-[var(--text-secondary)]">
          #{k}
        </li>
      ))}
    </ul>
  );
}

/* ---------------------------------- گستره ---------------------------------- */

/**
 * مقاله‌ی شاخص — گستره‌ی بالای فهرست.
 *
 * اگر مقاله کاور نداشته باشد، چیدمان تک‌ستونی می‌شود: یک جعبه‌ی خط‌چینِ
 * خالی به‌اندازه‌ی نصف صفحه، فقط «جای خالیِ تصویر» را نشان می‌دهد و چیزی به
 * مخاطب نمی‌گوید. وقتی تصویری نیست، متن خودش تمام عرض را می‌گیرد.
 */
export function BlogLead({ post }: { post: IndexPost }) {
  const hasCover = Boolean(post.coverImage);
  return (
    <article
      className={`grid gap-6 border-b border-[var(--border-subtle)] pb-8 ${
        hasCover ? "md:grid-cols-[1.1fr_1fr] md:items-center md:gap-8" : ""
      }`}
    >
      {/* نسخه ۳.۶ — در موبایل عکس *قبل از* تیتر می‌آید (order-1) تا تصویر
          مقاله‌ی شاخص بعد از دکمه‌ی «خواندن مقاله» تنها نماند؛ از md به بالا
          همان چیدمان دوستونی قبلی با عکس در ستون آخر حفظ می‌شود. */}
      <div className={`space-y-4 ${hasCover ? "order-2 md:order-none" : "max-w-[72ch]"}`}>
        <PostMeta post={post} />
        <h2 className="display text-2xl leading-[1.45] text-[var(--text-primary)] md:text-4xl md:leading-[1.35]">
          <Link href={`/blog/${post.slug}`} className="u-link">
            {post.title}
          </Link>
        </h2>
        {post.excerpt.trim() && (
          <p className="max-w-[60ch] text-sm leading-8 text-[var(--text-secondary)]">{post.excerpt}</p>
        )}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <Tags keywords={post.keywords} />
          <Link href={`/blog/${post.slug}`} className="btn btn-ghost text-xs">
            <span className="material-symbols text-base text-[var(--brand)]" aria-hidden>
              arrow_back
            </span>
            خواندن مقاله
          </Link>
        </div>
      </div>

      {hasCover && post.coverImage && (
        <Link
          href={`/blog/${post.slug}`}
          className="group order-1 block w-full overflow-hidden rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-2)] md:order-last"
          tabIndex={-1}
          aria-hidden
        >
          {/* نسخه ۳.۶ — قاب ۴:۳ با object-contain: کناره‌های عکس‌های ۳:۲ و
              ۱.۹:۱ دیگر بریده نمی‌شود؛ کاور گرادیانی هم با CoverMedia به
              یک بلوک رنگی تبدیل می‌شود، نه <img> شکسته. */}
          <CoverMedia
            src={post.coverImage}
            alt={post.title}
            eager
            fit="contain"
            className="img-zoom block aspect-[4/3] w-full object-contain"
          />
        </Link>
      )}
    </article>
  );
}

/* ---------------------------------- ردیف دفتر ---------------------------------- */

/**
 * یک ردیف دفتر — تاریخ، تیتر و خلاصه، بندانگشتی.
 *
 * چیدمان دو حالت دارد و روی موبایل عمداً ساده‌تر می‌شود:
 *  • موبایل: بندانگشتی گوشه‌ی بالا (کنار تیتر)، و متادیتا زیر خلاصه.
 *  • از `sm` به بالا: سه ستون [تاریخ | متن | بندانگشتی] — همان دفترِ خوانا.
 */
export function BlogRow({ post, highlight }: { post: IndexPost; highlight?: string }) {
  return (
    <article className="group grid grid-cols-[1fr_auto] items-start gap-x-4 gap-y-2 py-6 sm:grid-cols-[6.5rem_1fr_auto] sm:gap-x-5">
      <PostMeta
        post={post}
        className="order-2 col-span-2 sm:order-none sm:col-span-1 sm:flex-col sm:items-start sm:gap-1.5"
      />

      <div className="order-1 col-span-1 space-y-2 sm:col-start-2">
        <h3 className="display text-base leading-8 text-[var(--text-primary)] md:text-lg">
          <Link href={`/blog/${post.slug}`} className="u-link">
            <Highlight text={post.title} term={highlight} />
          </Link>
        </h3>
        {post.excerpt.trim() && (
          <p className="line-clamp-2 max-w-[65ch] text-[13px] leading-7 text-[var(--text-secondary)]">
            <Highlight text={post.excerpt} term={highlight} />
          </p>
        )}
        <Tags keywords={post.keywords} />
      </div>

      {post.coverImage ? (
        <Link
          href={`/blog/${post.slug}`}
          className="order-3 col-start-2 row-start-1 block h-16 w-24 shrink-0 overflow-hidden rounded-md border border-[var(--border-subtle)] bg-[var(--surface-2)] sm:col-start-3 sm:row-auto sm:h-20 sm:w-32"
          tabIndex={-1}
          aria-hidden
        >
          {/* object-contain در بندانگشتی: کل تصویر دیده می‌شود، نه یک تکه‌ی
              وسطِ آن. پس‌زمینه‌ی سطح، نوارهای اختیاری دو طرف را «قاب عکس»
              نشان می‌دهد نه جای خالی. */}
          <CoverMedia
            src={post.coverImage}
            alt={post.title}
            priority="low"
            fit="contain"
            className="img-zoom h-full w-full"
          />
        </Link>
      ) : null}
    </article>
  );
}

/** دفترِ مقالات — ردیف‌ها با خط مویی از هم جدا می‌شوند */
export function BlogRegister({ posts, highlight }: { posts: IndexPost[]; highlight?: string }) {
  return (
    <div className="divide-y divide-[var(--border-subtle)]">
      {posts.map((post) => (
        <BlogRow key={post.id} post={post} highlight={highlight} />
      ))}
    </div>
  );
}
