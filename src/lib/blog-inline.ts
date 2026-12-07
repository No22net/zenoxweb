/**
 * نسخه ۳.۳ — متن درون‌خطی مقاله.
 *
 * تا نسخه‌ی قبل، هر رشته‌ی متن مقاله فقط متن ساده بود؛ یعنی نمی‌شد داخل یک
 * پاراگراف چند کلمه را بولد کرد یا روی چند کلمه لینک گذاشت. حالا یک گرامر
 * «مارک‌داون سبک» داریم که سه مصرف‌کننده‌ی یکسان دارد:
 *
 *   ۱) ویرایشگر پنل (نوار ابزار روی انتخاب متن، همان نشانگرها را می‌نویسد)
 *   ۲) رندرکننده‌ی مشترک مقاله (پنل پیش‌نمایش + صفحه‌ی عمومی)
 *   ۳) متن ساده‌ی مشتق‌شده (خلاصه، جست‌وجو، سئو، فهرست مطالب)
 *
 * گرامر:
 *   **بولد**   *مورب*   ==هایلایت==   `کد`   [متن](آدرس)
 *
 * چرا مارک‌داون و نه HTML؟ چون:
 *  - داده در همان ستون jsonb فعلی می‌ماند (بدون مهاجرت محتوا)،
 *  - مقالات قدیمی که هیچ نشانگری ندارند عیناً مثل قبل رندر می‌شوند،
 *  - خطر XSS صفر است (رندر به عنصرهای React انجام می‌شود، نه
 *    dangerouslySetInnerHTML)،
 *  - ستون `content` (جست‌وجو/سئو/پیشنهاد متا) با `stripInline` تمیز می‌ماند.
 *
 * این فایل «خالص» است: نه React، نه دیتابیس — تا هم کلاینت و هم سرور از
 * همان یک منبع تغذیه شوند و رفتار سه‌جا هرگز از هم جدا نشود.
 */

/** ژرفای بیشینه‌ی تودرتویی — نگهبان در برابر ورودی بیمارگونه (مثل ۵۰۰ ستاره) */
const MAX_NESTING = 3;

export type InlineNode =
  | { type: "text"; value: string }
  | { type: "bold"; children: InlineNode[] }
  | { type: "italic"; children: InlineNode[] }
  | { type: "highlight"; children: InlineNode[] }
  | { type: "code"; value: string }
  | { type: "link"; href: string; children: InlineNode[] };

/**
 * آدرس مجاز برای لینک درون‌خطی.
 *
 * فقط مسیر داخلی (`/…`)، نشانه‌ی صفحه (`#…`)، `http(s)`، `mailto:` و `tel:`
 * پذیرفته می‌شوند. عمداً `//host` (پروتکل-نسبی) و هر طرح دیگری (مثل
 * `javascript:`) رد می‌شود — همان سیاست `safeCopyHref`/`safeMediaUrl` پروژه.
 */
export function safeInlineHref(raw: string): string {
  const href = String(raw ?? "").trim();
  if (!href) return "";
  if (href.startsWith("//")) return "";
  if (href.startsWith("/") || href.startsWith("#")) return href;
  if (/^https?:\/\/[^\s]+$/i.test(href)) return href;
  if (/^mailto:[^\s@]+@[^\s@]+$/i.test(href)) return href;
  if (/^tel:\+?[\d\s()-]{3,}$/i.test(href)) return href;
  return "";
}

/** آیا این متن اصلاً نشانگری دارد؟ (برای نمایش راهنما یا تشخیص پیش‌نمایش) */
export function hasInlineMarkup(text: string): boolean {
  const value = String(text ?? "");
  return /\*\*|\*|==|`|\[[^\]]+\]\(/.test(value);
}

/** پیدا کردن نشانگر بسته — با دو محافظ: فاصله‌ی چسبیده و ستاره‌ی دوتایی */
function findClosingMarker(text: string, from: number, marker: string): number {
  let idx = text.indexOf(marker, from);
  while (idx !== -1) {
    const before = text[idx - 1] ?? "";
    const after = text[idx + marker.length] ?? "";
    // نشانگر بسته نباید به فاصله چسبیده باشد: «** متن **» بولد نیست
    const beforeOk = Boolean(before) && !/\s/.test(before);
    if (marker === "*") {
      // ستاره‌ی تکی نباید بخشی از یک جفت «**» باشد
      if (beforeOk && before !== "*" && after !== "*") return idx;
    } else if (marker === "**") {
      if (beforeOk && before !== "*") return idx;
    } else if (beforeOk) {
      return idx;
    }
    idx = text.indexOf(marker, idx + 1);
  }
  return -1;
}

/** [متن](آدرس) — از ابتدای رشته‌ی داده‌شده */
function matchLink(text: string, at: number): { label: string; href: string; end: number } | null {
  if (text[at] !== "[") return null;
  const closeBracket = text.indexOf("]", at + 1);
  if (closeBracket <= at + 1) return null;
  if (text[closeBracket + 1] !== "(") return null;
  const closeParen = text.indexOf(")", closeBracket + 2);
  if (closeParen <= closeBracket + 2) return null;
  const label = text.slice(at + 1, closeBracket);
  const href = safeInlineHref(text.slice(closeBracket + 2, closeParen));
  if (!label.trim() || !href) return null;
  // پرانتز اضافه در برچسب مجاز نیست؛ اگر بود، لینک تفسیر نمی‌شود
  if (label.includes("\n")) return null;
  return { label, href, end: closeParen + 1 };
}

/**
 * تجزیه‌ی متن به توکن‌ها.
 *
 * اصل رفتاری: هر نشانگرِ ناقص (باز بدون بسته، چسبیده به فاصله، یا خالی)
 * **متن ساده** می‌ماند. یعنی خراب‌شدن یک جفت نشانگر، بقیه‌ی پاراگراف را
 * به‌هم نمی‌ریزد و چیزی از متن نویسنده گم نمی‌شود.
 */
export function parseInline(input: string, depth = 0): InlineNode[] {
  const text = String(input ?? "");
  if (!text) return [];

  const out: InlineNode[] = [];
  let buffer = "";
  const flush = () => {
    if (buffer) {
      out.push({ type: "text", value: buffer });
      buffer = "";
    }
  };

  let i = 0;
  while (i < text.length) {
    const ch = text[i];

    // فرار با بک‌اسلش: \* و \` و \[ به‌صورت حرف خام نمایش داده می‌شوند
    if (ch === "\\" && i + 1 < text.length && /[*`=[\]()~\\]/.test(text[i + 1])) {
      buffer += text[i + 1];
      i += 2;
      continue;
    }

    // کد درون‌خطی — تنها نشانگری که داخلش هیچ چیز تجزیه نمی‌شود
    if (ch === "`") {
      const end = text.indexOf("`", i + 1);
      if (end > i + 1) {
        const value = text.slice(i + 1, end);
        if (value.trim()) {
          flush();
          out.push({ type: "code", value });
          i = end + 1;
          continue;
        }
      }
    }

    // هایلایت
    if (ch === "=" && text.startsWith("==", i)) {
      const end = findClosingMarker(text, i + 2, "==");
      if (end > i + 2 && depth < MAX_NESTING) {
        const inner = text.slice(i + 2, end);
        if (inner.trim()) {
          flush();
          out.push({ type: "highlight", children: parseInline(inner, depth + 1) });
          i = end + 2;
          continue;
        }
      }
    }

    // بولد و مورب
    if (ch === "*") {
      const isBold = text.startsWith("**", i);
      const marker = isBold ? "**" : "*";
      const start = i + marker.length;
      const firstChar = text[start] ?? "";
      if (firstChar && !/\s/.test(firstChar) && depth < MAX_NESTING) {
        const end = findClosingMarker(text, start, marker);
        if (end > start) {
          const inner = text.slice(start, end);
          if (inner.trim()) {
            flush();
            out.push({
              type: isBold ? "bold" : "italic",
              children: parseInline(inner, depth + 1),
            });
            i = end + marker.length;
            continue;
          }
        }
      }
    }

    // لینک
    if (ch === "[") {
      const link = matchLink(text, i);
      if (link && depth < MAX_NESTING) {
        flush();
        out.push({ type: "link", href: link.href, children: parseInline(link.label, depth + 1) });
        i = link.end;
        continue;
      }
    }

    buffer += ch;
    i += 1;
  }

  flush();
  return out;
}

/** متن ساده‌ی یک درخت توکن — برای ستون content، خلاصه، جست‌وجو و سئو */
export function inlineNodesToPlainText(nodes: InlineNode[]): string {
  let out = "";
  for (const node of nodes) {
    if (node.type === "text") out += node.value;
    else if (node.type === "code") out += node.value;
    else out += inlineNodesToPlainText(node.children);
  }
  return out;
}

/**
 * حذف نشانگرها از یک رشته.
 *
 * در داده‌ی بدون نشانگر، خروجی دقیقاً همان ورودی است؛ پس مقالات قدیمی
 * هیچ تغییری نمی‌بینند.
 */
export function stripInline(input: string): string {
  const text = String(input ?? "");
  if (!text) return "";
  if (!hasInlineMarkup(text) && !text.includes("\\")) return text;
  return inlineNodesToPlainText(parseInline(text));
}

/**
 * راهنمای کوتاه گرامر — منبع واحد راهنمای ویرایشگر (پنل).
 * به‌صورت آرایه نگه داشته می‌شود تا UI بتواند چیپ‌های جدا بسازد.
 */
export const INLINE_SYNTAX_HINTS: { label: string; sample: string; hint: string }[] = [
  { label: "بولد", sample: "**مهم‌ترین نکته**", hint: "Ctrl+B" },
  { label: "مورب", sample: "*تأکید ملایم*", hint: "Ctrl+I" },
  { label: "هایلایت", sample: "==عبارت کلیدی==", hint: "" },
  { label: "کد", sample: "`npm run build`", hint: "" },
  { label: "لینک", sample: "[مشاهده‌ی خدمات](/services)", hint: "Ctrl+K" },
];
