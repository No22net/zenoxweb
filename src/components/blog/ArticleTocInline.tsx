import type { BlogHeadingAnchor } from "@/lib/blog-blocks";
import { toFa } from "@/lib/format";

/**
 * فهرست مطالب درون‌متنی (موبایل و تبلت) — یک بازشوی بومی <details>.
 *
 * این نسخه هیچ جاوااسکریپتی لازم ندارد: نه state، نه observer. به همین دلیل
 * یک کامپوننت سروری است و در باندل کلاینت هیچ سهمی ندارد. نسخه‌ی دسکتاپ
 * (ریل چسبان حاشیه) در ArticleToc است و بخش فعال را برجسته می‌کند.
 *
 * نسخه ۳.۳ — برای مقاله‌های بلند: تعداد بخش‌ها در خلاصه نشان داده می‌شود و
 * لیست داخل یک قاب اسکرول‌دار (حداکثر ۶۰٪ ارتفاع صفحه) می‌نشیند تا باز شدن
 * فهرست ۴۰ تیتری، خودِ مقاله را از دید خارج نکند.
 *
 * خودِ فهرست لینک نشانه‌دار است، پس روی مرورگرهای قدیمی یا با JS خاموش هم
 * دقیقاً کار می‌کند.
 */
export default function ArticleTocInline({
  items,
  label = "در این مقاله",
}: {
  items: BlogHeadingAnchor[];
  label?: string;
}) {
  if (items.length < 2) return null;

  return (
    <details className="rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-2)] px-4 py-3 lg:hidden">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-3 text-[12px] font-bold text-[var(--text-primary)] [&::-webkit-details-marker]:hidden">
        <span className="flex items-center gap-2">
          {label}
          <span className="rounded-full border border-[var(--border-subtle)] px-2 py-0.5 text-[10px] font-bold text-[var(--text-tertiary)]">
            {toFa(items.length)} بخش
          </span>
        </span>
        <span className="material-symbols text-base text-[var(--text-tertiary)]" aria-hidden>
          expand_more
        </span>
      </summary>
      <ul className="toc-rail mt-3 max-h-[60vh] space-y-2.5 overflow-y-auto overscroll-contain pb-1">
        {items.map((item) => (
          <li key={item.id} className={item.level === 3 ? "pr-4" : ""}>
            <a
              href={`#${item.id}`}
              className="block text-[12px] leading-6 text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            >
              {item.text}
            </a>
          </li>
        ))}
      </ul>
    </details>
  );
}
