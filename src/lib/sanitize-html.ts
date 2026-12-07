/**
 * پاک‌سازی حداقلی HTML قابل‌ویرایش توسط مالک — نسخه ۳.۲.۲
 *
 * دو فیلد تنظیمات عمداً HTML خام می‌پذیرند: `logoHtml` (لوگوی سفارشی، مثلاً
 * SVG) و `enamadHtml` (کد نماد اعتماد). این‌ها با dangerouslySetInnerHTML در
 * همه‌ی صفحات رندر می‌شوند؛ اگر یک نشست ادمین/مالکِ آلوده یا مقدار واردشده از
 * بک‌آپ مخرب `<iframe>`/`onerror` داشته باشد، به XSS سراسری تبدیل می‌شود.
 *
 * این تابع یک allow-list کامل HTML نیست (کتابخانه‌ی sanitiser به پروژه اضافه
 * نمی‌کنیم)؛ اما بردارهای اجرای اسکریپت در HTML را می‌بندد:
 *   • حذف <iframe>، <object>، <embed>، <base>، <meta>، <link>
 *   • حذف تمام صفات رویداد (onerror/onload/onclick/…)
 *   • حذف srcdoc/formaction و پروتکل javascript:
 *   • <script> به‌طور پیش‌فرض حذف می‌شود. برای کد رسمی اینماد که گاهی خودش
 *     اسکریپت دارد، با `allowScripts: true` بلوک‌های اسکریپت دست‌نخورده
 *     نگه داشته می‌شوند (فقط OWNER می‌تواند این فیلد را ذخیره کند).
 *
 * خروجی همیشه رشته است؛ ورودی خالی → رشته‌ی خالی.
 */
export function sanitizeOwnerHtml(
  input: unknown,
  { allowScripts = false }: { allowScripts?: boolean } = {},
): string {
  const html = typeof input === "string" ? input : "";
  if (!html) return "";

  // بلوک‌های اسکریپت را جدا می‌کنیم تا پاک‌سازی صفات، کد داخلشان را خراب نکند.
  const scripts: string[] = [];
  const withoutScripts = html.replace(
    /<script\b[^>]*>[\s\S]*?<\/script\s*>/gi,
    (block) => {
      if (allowScripts) scripts.push(block);
      return "";
    },
  );

  let safe = withoutScripts
    // تگ‌های جاسازی که می‌توانند محتوای اجراشدنی/فرم جعل کنند
    .replace(/<\s*(iframe|object|embed|base|meta|link)\b[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi, "")
    .replace(/<\s*(iframe|object|embed|base|meta|link)\b[^>]*\/?\s*>/gi, "")
    // صفات رویداد
    .replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, "")
    // صفاتی که کد اجرا یا فرم جعل می‌کنند
    .replace(/\s(srcdoc|formaction)\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, "")
    // پروتکل javascript: در href/src
    .replace(/(\b(?:href|src|xlink:href)\s*=\s*["']?)\s*(?:java|vb)script\s*:/gi, "$1#");

  if (scripts.length > 0) safe += scripts.join("");
  return safe;
}

/**
 * نسخه ۴.۰.۱ — آماده‌سازی کد نماد اعتماد برای نمایش.
 *
 * کد رسمی enamad.ir معمولاً یک `<a><img alt=""></a>` است: لینک هیچ نام
 * دسترس‌پذیری ندارد (Lighthouse: link-name و «accessibility tree is not
 * well-formed») و تصویر `loading=lazy` ندارد. در لود اول، همین تصویر از سرور
 * اینماد درخواست می‌شد و در سنجش واقعی تا ۳٬۶۶۵ms باز می‌ماند: رویداد `load`
 * را به ۴ ثانیه می‌برد و به‌عنوان «Browser error» در کنسول ثبت می‌شد.
 *
 * برخلاف نسخه‌ی قبلی که فقط **اولین** `<a>/<img>` را با regex ساده اصلاح
 * می‌کرد، این‌جا کل تگ بازِ هر لینک/تصویر بازنویسی می‌شود تا صفات چندخطی،
 * چند تصویر و چند لینک هم پوشش داده شوند و هیچ صفت موجودی از بین نرود.
 *
 * خروجی همیشه رشته است؛ ورودی خالی → رشته‌ی خالی.
 */
export function prepareSealHtml(input: unknown): string {
  const html = typeof input === "string" ? input : "";
  if (!html) return "";

  return html
    .replace(/<a\b[^>]*>/gi, (tag) => {
      let out = tag;
      // لینک اینماد فقط تصویر دارد؛ متن جایگزین تصویر خالی است، پس نام
      // دسترس‌پذیر باید صریح باشد. اگر مالک خودش aria-label گذاشته باشد
      // دست نمی‌زنیم.
      if (!/\baria-label\s*=/i.test(out)) {
        out = out.replace(/^<a\b/i, '<a aria-label="نماد اعتماد الکترونیکی"');
      }
      // target=_blank بدون rel، opener را باز می‌گذارد (و Lighthouse هم
      // اشاره‌ای به آن می‌کند). referrerpolicy خود اینماد دست‌نخورده می‌ماند.
      if (!/\brel\s*=/i.test(out) && /\btarget\s*=\s*['"]_blank['"]/i.test(out)) {
        out = out.replace(/^<a\b/i, '<a rel="noopener"');
      }
      return out;
    })
    .replace(/<img\b[^>]*>/gi, (tag) => {
      let out = tag;
      // زیر فولد است: هیچ دلیلی برای درخواست در مسیر لود اول و رقابت با LCP
      // وجود ندارد. عرض/ارتفاع هم در قاب ۱۲۵×۱۳۶ ثابت می‌ماند (CLS صفر).
      if (!/\bloading\s*=/i.test(out)) out = out.replace(/^<img\b/i, '<img loading="lazy"');
      if (!/\bdecoding\s*=/i.test(out)) out = out.replace(/^<img\b/i, '<img decoding="async"');
      if (!/\bwidth\s*=/i.test(out)) out = out.replace(/^<img\b/i, '<img width="125"');
      if (!/\bheight\s*=/i.test(out)) out = out.replace(/^<img\b/i, '<img height="136"');
      return out;
    });
}
