/**
 * تطبیق پیشوند مسیر با مرز — رفع باگ `/id` و `/ideas`
 *
 * چرا این فایل؟ سه جای پروژه پیشوندها را با `pathname.startsWith("/id")`
 * چک می‌کردند. نتیجه این بود که `/ideas` و همه‌ی زیرمسیرهایش «خصوصی»
 * تشخیص داده می‌شدند:
 *   • در `src/proxy.ts` باعث می‌شد کل بخش نمونه‌کار `private, no-store`
 *     بگیرد و از کش ISR/CDN محروم شود.
 *   • در robots پیش‌فرض، `Disallow: /id` کل `/ideas/*` را مسدود می‌کرد.
 *
 * قاعده: پیشوند فقط وقتی منطبق است که مسیر **دقیقاً** همان باشد یا بعد از آن
 * یک `/` بیاید. یعنی `/id` با `/id/authorize` منطبق است ولی با `/ideas` نه.
 * اسلش پایانی در خود پیشوند نادیده گرفته می‌شود (`/api/` ≡ `/api`).
 */
export function matchesPathPrefix(pathname: string, prefix: string): boolean {
  if (!prefix) return false;
  const base = prefix.length > 1 && prefix.endsWith("/") ? prefix.replace(/\/+$/, "") : prefix;
  if (base === "/") return pathname.startsWith("/");
  return pathname === base || pathname.startsWith(`${base}/`);
}

/** آیا مسیر با حداقل یکی از پیشوندها منطبق است؟ */
export function matchesAnyPathPrefix(pathname: string, prefixes: readonly string[]): boolean {
  return prefixes.some((prefix) => matchesPathPrefix(pathname, prefix));
}
