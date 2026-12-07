/**
 * فرم جست‌وجوی مقالات — یک فرم GET ساده، بدون جاوااسکریپت.
 *
 * چرا بدون JS: با ارسال معمولی فرم، آدرس نتیجه‌ی جست‌وجو یک نشانی واقعی
 * (`/blog/search?q=...`) می‌شود که قابل اشتراک‌گذاری، بوک‌مارک و بازگشت با
 * دکمه‌ی مرورگر است. همچنین روی موبایل ضعیف یا با JS خاموش هم کار می‌کند.
 */
export default function BlogSearchForm({
  defaultValue = "",
  autoFocus = false,
  className = "",
}: {
  defaultValue?: string;
  autoFocus?: boolean;
  className?: string;
}) {
  return (
    <form action="/blog/search" method="get" role="search" className={`flex flex-wrap gap-2 ${className}`}>
      <label htmlFor="blog-search" className="sr-only">
        جست‌وجو در مقالات
      </label>
      <div className="relative min-w-0 flex-1">
        <span
          className="material-symbols pointer-events-none absolute inset-y-0 right-3 grid place-items-center text-base text-[var(--text-tertiary)]"
          aria-hidden
        >
          search
        </span>
        <input
          id="blog-search"
          type="search"
          name="q"
          defaultValue={defaultValue}
          autoFocus={autoFocus}
          enterKeyHint="search"
          placeholder="جست‌وجو در مقالات — مثلاً «سئو» یا «فروشگاه»"
          className="input input-icon-start h-11 w-full text-sm"
        />
      </div>
      <button type="submit" className="btn btn-primary h-11 text-xs">
        جست‌وجو
      </button>
    </form>
  );
}
