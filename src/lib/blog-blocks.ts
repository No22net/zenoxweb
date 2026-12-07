/**
 * نسخه ۲.۱۰ — محتوای ماژولار وبلاگ (بلوک‌ها).
 *
 * قبلاً محتوای هر مقاله یک رشته‌ی متنی بود که «هر خط = یک پاراگراف» تفسیر
 * می‌شد؛ یعنی نه می‌شد بین متن‌ها عکس گذاشت، نه تیتر/لیست/نقل‌قول/ویدیو داشت.
 * حالا هر مقاله یک آرایه از «بلوک» است که در ستون jsonb ذخیره می‌شود:
 *
 *   متن • تیتر • لیست • نقل‌قول • عکس • گالری • ویدیو • دکمه‌ی اقدام • جداکننده
 *
 * این فایل عمداً «خالص» است (بدون React و بدون دیتابیس): هم اکشن سرور
 * (اعتبارسنجی/ذخیره)، هم ویرایشگر کلاینتی (پیش‌نمایش زنده) و هم رندر صفحه‌ی
 * عمومی از همین یک منبع تغذیه می‌شوند — یعنی رفتار سه‌جا هیچ‌وقت از هم جدا نمی‌شود.
 *
 * سازگاری با گذشته: مقالات قدیمی `blocks` خالی دارند و همان رندر متنی قبلی
 * («هر خط یک پاراگراف») برایشان اجرا می‌شود؛ به‌محض اولین ویرایش در ویرایشگر
 * جدید، متن قدیمی به بلوک‌های متن تبدیل می‌شود و ذخیره می‌گردد.
 */

import { stripInline } from "./blog-inline";
import { safeNavigationUrl } from "./urls";

export type BlogImageBlockSize = "small" | "medium" | "full";

export type BlogGalleryImage = { url: string; caption: string };

/** لحن کالوت (نکته/هشدار) — رنگ‌ها از توکن‌های موجود سایت می‌آیند، نه رنگ برند تازه */
export type BlogCalloutTone = "info" | "tip" | "warning";

/** یک مرحله در بلوک «مراحل» — محتوا واقعاً یک ترتیب است، پس شماره‌گذاری معنا دارد */
export type BlogStep = { title: string; text: string };

/** یک پرسش در بلوک «پرسش‌های متداول» (با <details> بومی، بدون جاوااسکریپت) */
export type BlogFaqItem = { q: string; a: string };

/**
 * یک مورد چک‌لیست — نسخه ۳.۶
 *
 * `checked` وضعیت **اولیه‌ی** آیتم است که نویسنده در پنل تعیین می‌کند (مثلاً
 * «SSL فعال است» را از قبل تیک‌خورده می‌گذارد). خواننده هم می‌تواند در صفحه‌ی
 * مقاله هر آیتم را تیک بزند یا بردارد؛ چون چک‌باکس بومی است، بدون هیچ
 * جاوااسکریپتی و با کیبورد کار می‌کند. وضعیت خواننده ذخیره نمی‌شود.
 */
export type BlogChecklistItem = {
  text: string;
  /** حالت «تیک‌زدنی»: وضعیت اولیه‌ای که نویسنده تعیین می‌کند (خواننده آزاد است). */
  checked: boolean;
  /** حالت «مقایسه‌ای»: وضعیت این مورد در ستون اول و دوم (true = ✓، false = ✗). */
  marks: boolean[];
};

export type BlogBlock =
  | { id: string; type: "text"; text: string }
  | { id: string; type: "heading"; text: string; level: 2 | 3 }
  | { id: string; type: "list"; style: "bullet" | "number"; items: string[] }
  | { id: string; type: "quote"; text: string; source: string }
  | { id: string; type: "image"; url: string; alt: string; caption: string; size: BlogImageBlockSize }
  | { id: string; type: "gallery"; images: BlogGalleryImage[]; columns: 2 | 3 }
  | { id: string; type: "video"; url: string; title: string }
  | { id: string; type: "cta"; text: string; buttonLabel: string; buttonHref: string }
  | { id: string; type: "divider" }
  /* ---- نسخه ۲.۹.۱ — بلوک‌های ماژولار تازه برای نوشتن مقاله‌ی کامل ---- */
  | { id: string; type: "callout"; tone: BlogCalloutTone; title: string; text: string }
  | { id: string; type: "steps"; items: BlogStep[] }
  | { id: string; type: "table"; caption: string; headers: string[]; rows: string[][] }
  | { id: string; type: "code"; language: string; title: string; code: string }
  | { id: string; type: "keyPoints"; title: string; items: string[] }
  | { id: string; type: "faq"; items: BlogFaqItem[] }
  /* ---- نسخه ۳.۶ — چک‌لیست: نویسنده می‌سازد و وضعیت تیک اولیه را می‌دهد ---- */
  | {
      id: string;
      type: "checklist";
      /**
       * "check"   → فهرست تیک‌زدنی (خواننده می‌تواند تیک بزند)
       * "compare"  → جدول مقایسه‌ی دو گزینه با ✓/✗ (فقط خواندن)
       */
      variant: "check" | "compare";
      title: string;
      /** توضیح یک‌خطی زیر عنوان (اختیاری) */
      note: string;
      /** یک یا دو ستون در دسکتاپ (فقط حالت تیک‌زدنی)؛ موبایل همیشه یک ستون */
      columns: 1 | 2;
      /** برچسب دو ستون مقایسه (اختیاری؛ اگر خالی باشد سر ستون چاپ نمی‌شود) */
      options: string[];
      items: BlogChecklistItem[];
    }
  | {
      id: string;
      type: "imageText";
      url: string;
      alt: string;
      caption: string;
      /** سمت عکس در چیدمان دوستونی (start = سمت شروع خط در RTL) */
      side: "start" | "end";
      heading: string;
      text: string;
    };

export type BlogBlockType = BlogBlock["type"];

/** کاتالوگ بلوک‌ها برای دکمه‌های «افزودن بلوک» در ویرایشگر — منبع واحد UI */
export const BLOG_BLOCK_CATALOG: {
  type: BlogBlockType;
  label: string;
  icon: string;
  hint: string;
}[] = [
  { type: "text", label: "پاراگراف", icon: "notes", hint: "متن ساده؛ هر Enter یک پاراگراف تازه" },
  { type: "heading", label: "تیتر", icon: "title", hint: "تیتر میانی مقاله (سطح ۲ یا ۳)" },
  { type: "image", label: "عکس", icon: "image", hint: "عکس با کپشن، هرجای مقاله" },
  { type: "gallery", label: "گالری", icon: "photo_library", hint: "چند عکس در یک شبکه" },
  { type: "list", label: "لیست", icon: "format_list_bulleted", hint: "لیست نقطه‌ای یا شماره‌دار" },
  { type: "quote", label: "نقل‌قول", icon: "format_quote", hint: "جمله‌ی برجسته با منبع اختیاری" },
  { type: "video", label: "ویدیو", icon: "smart_display", hint: "لینک یوتیوب یا آپارات" },
  { type: "cta", label: "دکمه‌ی اقدام", icon: "ads_click", hint: "متن + دکمه (مثلاً «مشاوره رایگان»)" },
  { type: "divider", label: "جداکننده", icon: "horizontal_rule", hint: "خط جداکننده بین بخش‌ها" },
  { type: "callout", label: "نکته و هشدار", icon: "bolt", hint: "قاب برجسته برای نکته، ترفند یا هشدار" },
  { type: "steps", label: "مراحل", icon: "checklist", hint: "فرایند مرحله‌به‌مرحله (واقعاً ترتیبی)" },
  { type: "table", label: "جدول", icon: "grid_view", hint: "جدول با سرستون و ردیف" },
  { type: "code", label: "قطعه‌کد", icon: "code", hint: "کد با انتخاب زبان و عنوان" },
  { type: "keyPoints", label: "جمع‌بندی", icon: "done", hint: "چند نکته‌ی کلیدی در یک قاب" },
  { type: "checklist", label: "چک‌لیست", icon: "checklist", hint: "موارد قابل تیک، با وضعیت اولیه‌ی دلخواه" },
  { type: "faq", label: "پرسش متداول", icon: "support_agent", hint: "پرسش و پاسخ بازشو (بدون جاوااسکریپت)" },
  { type: "imageText", label: "عکس کنار متن", icon: "photo_library", hint: "عکس در یک ستون و متن در ستون دیگر" },
];

/**
 * دسته‌بندی کاتالوگ برای نوار ابزار ویرایشگر — با ۱۶ نوع بلوک، یک ردیف تخت
 * دکمه دیگر قابل‌اسکن نیست؛ این گروه‌بندی دقیقاً همان ترتیبی است که یک نویسنده
 * در ذهنش دارد: اول متن، بعد رسانه، بعد چیزهایی که ساختار می‌سازند.
 */
export const BLOG_BLOCK_GROUPS: { title: string; types: BlogBlockType[] }[] = [
  { title: "متن", types: ["text", "heading", "list", "quote", "keyPoints"] },
  { title: "رسانه", types: ["image", "imageText", "gallery", "video"] },
  { title: "ساختار و تعامل", types: ["callout", "steps", "checklist", "table", "code", "faq", "cta", "divider"] },
];

let seq = 0;
/** شناسه‌ی محلی بلوک — فقط برای کلید React و جابه‌جایی در ویرایشگر (به سرور می‌رود ولی معنایی ندارد) */
export function newBlogBlockId(): string {
  seq += 1;
  return `b${Date.now().toString(36)}${seq.toString(36)}`;
}

/** بلوک تازه‌ی خالی از هر نوع — با مقادیر پیش‌فرض قابل‌ویرایش */
export function createEmptyBlogBlock(type: BlogBlockType): BlogBlock {
  const id = newBlogBlockId();
  switch (type) {
    case "heading":
      return { id, type: "heading", text: "", level: 2 };
    case "list":
      return { id, type: "list", style: "bullet", items: [""] };
    case "quote":
      return { id, type: "quote", text: "", source: "" };
    case "image":
      return { id, type: "image", url: "", alt: "", caption: "", size: "full" };
    case "gallery":
      return { id, type: "gallery", images: [], columns: 2 };
    case "video":
      return { id, type: "video", url: "", title: "" };
    case "cta":
      return { id, type: "cta", text: "", buttonLabel: "", buttonHref: "" };
    case "divider":
      return { id, type: "divider" };
    case "callout":
      return { id, type: "callout", tone: "info", title: "", text: "" };
    case "steps":
      return { id, type: "steps", items: [{ title: "", text: "" }] };
    case "table":
      return { id, type: "table", caption: "", headers: ["", ""], rows: [["", ""]] };
    case "code":
      return { id, type: "code", language: "", title: "", code: "" };
    case "keyPoints":
      return { id, type: "keyPoints", title: "جمع‌بندی", items: [""] };
    case "checklist":
      return {
        id,
        type: "checklist",
        variant: "check",
        title: "",
        note: "",
        columns: 1,
        options: ["", ""],
        items: [{ text: "", checked: false, marks: [true, false] }],
      };
    case "faq":
      return { id, type: "faq", items: [{ q: "", a: "" }] };
    case "imageText":
      return { id, type: "imageText", url: "", alt: "", caption: "", side: "start", heading: "", text: "" };
    case "text":
    default:
      return { id, type: "text", text: "" };
  }
}

const str = (v: unknown, fallback = ""): string => (typeof v === "string" ? v : fallback);

/** آدرس تصویر/لینک مجاز: مسیر آپلود سرور یا http(s) — بقیه دور ریخته می‌شود */
export function safeMediaUrl(value: unknown): string {
  const url = str(value).trim();
  if (!url) return "";
  if (url.startsWith("/")) return url;
  if (/^https?:\/\//i.test(url)) return url;
  if (url.startsWith("data:")) return url; // پیش‌نمایش آپلود (هیچ‌وقت ذخیره نمی‌شود)
  return "";
}

function parseInt2(v: unknown, allowed: number[], fallback: number): number {
  const n = Number(v);
  return allowed.includes(n) ? n : fallback;
}

/**
 * پارسر مقاوم بلوک‌ها: هر ساختار ناشناخته/خراب حذف می‌شود و هرگز throw نمی‌کند.
 * این تابع هم روی داده‌ی فرم (اکشن سرور) و هم روی داده‌ی دیتابیس (صفحه‌ی
 * عمومی) صدا زده می‌شود؛ پس هیچ‌وقت اجازه نمی‌دهیم یک بلوک ناقص صفحه را بشکند.
 */
export function parseBlogBlocks(value: unknown): BlogBlock[] {
  let raw: unknown = value;
  if (typeof raw === "string") {
    try {
      raw = JSON.parse(raw);
    } catch {
      return [];
    }
  }
  if (!Array.isArray(raw)) return [];
  const out: BlogBlock[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const row = item as Record<string, unknown>;
    const type = str(row.type);
    const id = str(row.id) || newBlogBlockId();
    switch (type) {
      case "text": {
        const text = str(row.text);
        if (text.trim()) out.push({ id, type: "text", text });
        break;
      }
      case "heading": {
        const text = str(row.text);
        if (text.trim()) out.push({ id, type: "heading", text, level: parseInt2(row.level, [2, 3], 2) as 2 | 3 });
        break;
      }
      case "list": {
        const items = Array.isArray(row.items)
          ? row.items.map((i) => str(i).trim()).filter(Boolean)
          : str(row.items)
              .split("\n")
              .map((s) => s.trim())
              .filter(Boolean);
        if (items.length) {
          out.push({ id, type: "list", style: row.style === "number" ? "number" : "bullet", items });
        }
        break;
      }
      case "quote": {
        const text = str(row.text);
        if (text.trim()) out.push({ id, type: "quote", text, source: str(row.source) });
        break;
      }
      case "image": {
        const url = safeMediaUrl(row.url);
        if (url && !url.startsWith("data:")) {
          out.push({
            id,
            type: "image",
            url,
            alt: str(row.alt),
            caption: str(row.caption),
            size: (["small", "medium", "full"] as const).includes(row.size as BlogImageBlockSize)
              ? (row.size as BlogImageBlockSize)
              : "full",
          });
        }
        break;
      }
      case "gallery": {
        const images = Array.isArray(row.images)
          ? row.images
              .map((img) => {
                const entry = (img ?? {}) as Record<string, unknown>;
                return { url: safeMediaUrl(entry.url), caption: str(entry.caption) };
              })
              .filter((img) => img.url && !img.url.startsWith("data:"))
          : [];
        if (images.length) {
          out.push({ id, type: "gallery", images, columns: parseInt2(row.columns, [2, 3], 2) as 2 | 3 });
        }
        break;
      }
      case "video": {
        const url = str(row.url).trim();
        if (url) out.push({ id, type: "video", url, title: str(row.title) });
        break;
      }
      case "cta": {
        const text = str(row.text);
        const buttonLabel = str(row.buttonLabel);
        // نسخه ۳.۲.۲ — مقصد دکمه‌ی CTA فقط مسیر داخلی/http(s)؛ هر چیز دیگری
        // (از جمله javascript:) دور ریخته می‌شود.
        const buttonHref = safeNavigationUrl(row.buttonHref);
        if (text.trim() || buttonLabel.trim()) out.push({ id, type: "cta", text, buttonLabel, buttonHref });
        break;
      }
      case "divider":
        out.push({ id, type: "divider" });
        break;
      case "callout": {
        const text = str(row.text);
        const title = str(row.title);
        if (text.trim() || title.trim()) {
          const tone = row.tone === "tip" || row.tone === "warning" ? row.tone : "info";
          out.push({ id, type: "callout", tone, title, text });
        }
        break;
      }
      case "steps": {
        const items = Array.isArray(row.items)
          ? row.items
              .map((it) => {
                const entry = (it ?? {}) as Record<string, unknown>;
                return { title: str(entry.title), text: str(entry.text) };
              })
              .filter((it) => it.title.trim() || it.text.trim())
          : [];
        if (items.length) out.push({ id, type: "steps", items });
        break;
      }
      case "table": {
        const headers = Array.isArray(row.headers) ? row.headers.map((h) => str(h)) : [];
        const rows = Array.isArray(row.rows)
          ? row.rows.map((r) => (Array.isArray(r) ? r.map((c) => str(c)) : []))
          : [];
        // جدولِ بی‌سرستون هم قابل‌نمایش است؛ اما جدولِ کاملاً خالی دور ریخته می‌شود.
        const hasCell = headers.some((h) => h.trim()) || rows.some((r) => r.some((c) => c.trim()));
        if (hasCell) out.push({ id, type: "table", caption: str(row.caption), headers, rows });
        break;
      }
      case "code": {
        const code = str(row.code);
        if (code.trim()) {
          out.push({ id, type: "code", language: str(row.language), title: str(row.title), code });
        }
        break;
      }
      case "keyPoints": {
        const items = Array.isArray(row.items)
          ? row.items.map((i) => str(i).trim()).filter(Boolean)
          : str(row.items)
              .split("\n")
              .map((s) => s.trim())
              .filter(Boolean);
        if (items.length) out.push({ id, type: "keyPoints", title: str(row.title), items });
        break;
      }
      case "faq": {
        const items = Array.isArray(row.items)
          ? row.items
              .map((it) => {
                const entry = (it ?? {}) as Record<string, unknown>;
                return { q: str(entry.q), a: str(entry.a) };
              })
              .filter((it) => it.q.trim() && it.a.trim())
          : [];
        if (items.length) out.push({ id, type: "faq", items });
        break;
      }
      case "checklist": {
        // هم شکل شیئی ({text, checked, marks}) و هم رشته‌ی ساده پذیرفته می‌شود
        // تا داده‌ی دستی/قدیمی هم صفحه را نشکند. آیتم خالی حذف و سقف ۳۰ می‌شود.
        const rawItems = Array.isArray(row.items) ? row.items : [];
        const items = rawItems
          .map((it) => {
            if (typeof it === "string") return { text: it.trim(), checked: false, marks: [false, false] };
            const entry = (it ?? {}) as Record<string, unknown>;
            const rawMarks = Array.isArray(entry.marks) ? entry.marks : [];
            return {
              text: str(entry.text).trim(),
              checked: entry.checked === true,
              marks: [rawMarks[0] === true, rawMarks[1] === true],
            };
          })
          .filter((it) => it.text.length > 0)
          .slice(0, 30);
        const title = str(row.title);
        const note = str(row.note);
        const rawOptions = Array.isArray(row.options) ? row.options : [];
        const options = [str(rawOptions[0]), str(rawOptions[1])];
        if (items.length || title.trim()) {
          out.push({
            id,
            type: "checklist",
            variant: row.variant === "compare" ? "compare" : "check",
            title,
            note,
            columns: parseInt2(row.columns, [1, 2], 1) as 1 | 2,
            options,
            items,
          });
        }
        break;
      }
      case "imageText": {
        const url = safeMediaUrl(row.url);
        const text = str(row.text);
        // عکس و متن هر دو لازم‌اند؛ بلوک نیمه‌خالی رندر نمی‌شود.
        if (url && !url.startsWith("data:") && text.trim()) {
          out.push({
            id,
            type: "imageText",
            url,
            alt: str(row.alt),
            caption: str(row.caption),
            side: row.side === "end" ? "end" : "start",
            heading: str(row.heading),
            text,
          });
        }
        break;
      }
      default:
        break;
    }
  }
  return out;
}

/**
 * تبدیل بلوک‌ها به متن ساده — برای:
 *  ۱) ستون `content` (سازگاری با هر جای دیگری که فقط متن می‌خواهد)،
 *  ۲) پیشنهاد هوشمند متا (AiMetaButton محتوا را می‌خواند)،
 *  ۳) ساخت خودکار «خلاصه» وقتی ادمین خلاصه ننوشته است.
 */
export function blocksToPlainText(blocks: BlogBlock[]): string {
  const lines: string[] = [];
  for (const b of blocks) {
    switch (b.type) {
      case "text":
      case "heading":
      case "quote":
        lines.push(b.text.trim());
        break;
      case "list":
        lines.push(...b.items.map((i) => `• ${i}`));
        break;
      case "image":
        if (b.caption.trim()) lines.push(b.caption.trim());
        break;
      case "gallery":
        lines.push(...b.images.map((i) => i.caption.trim()).filter(Boolean));
        break;
      case "video":
        if (b.title.trim()) lines.push(b.title.trim());
        break;
      case "cta":
        lines.push([b.text.trim(), b.buttonLabel.trim()].filter(Boolean).join(" "));
        break;
      case "callout":
        lines.push([b.title.trim(), b.text.trim()].filter(Boolean).join(" — "));
        break;
      case "steps":
        lines.push(...b.items.map((it, i) => `${i + 1}. ${[it.title.trim(), it.text.trim()].filter(Boolean).join(" — ")}`));
        break;
      case "table":
        // سرستون‌ها + ردیف‌ها به متن ساده — برای جست‌وجو و پیشنهاد متا
        lines.push([...b.headers, ...b.rows.flat()].map((c) => c.trim()).filter(Boolean).join(" | "));
        break;
      case "code":
        lines.push([b.title.trim(), b.code.trim()].filter(Boolean).join("\n"));
        break;
      case "keyPoints":
        lines.push(...b.items.map((i) => `• ${i.trim()}`));
        break;
      case "checklist":
        // تیک/بی‌تیک در متن ساده نمی‌آید — این متن برای جست‌وجو، خلاصه و
        // پیشنهاد متاست و نشانه‌ی ✓/☐ آنجا فقط نویز است.
        lines.push(...[b.title.trim(), b.note.trim()].filter(Boolean));
        lines.push(...b.items.map((i) => `• ${i.text.trim()}`));
        break;
      case "faq":
        lines.push(...b.items.flatMap((it) => [it.q.trim(), it.a.trim()]));
        break;
      case "imageText":
        lines.push([b.heading.trim(), b.text.trim()].filter(Boolean).join("\n"));
        break;
      case "divider":
        break;
    }
  }
  // نسخه ۳.۳ — نشانگرهای متن درون‌خطی (**بولد**، ==هایلایت==، [لینک](…))
  // باید از متن ساده حذف شوند؛ وگرنه خلاصه/توضیح متا/ایندکس جست‌وجو ستاره
  // و کروشه‌ی خام نشان می‌دهند. در متنی که نشانگر ندارد، خروجی یکسان است.
  return lines.filter(Boolean).map(stripInline).join("\n\n");
}

/** خلاصه‌ی خودکار از بلوک‌ها (حداکثر ~۱۸۰ کاراکتر، بریده‌شده روی مرز کلمه) */
export function autoExcerptFromBlocks(blocks: BlogBlock[], max = 180): string {
  const text = blocksToPlainText(blocks).replace(/\s+/g, " ").trim();
  if (text.length <= max) return text;
  const cut = text.slice(0, max);
  const lastSpace = cut.lastIndexOf(" ");
  return `${(lastSpace > 60 ? cut.slice(0, lastSpace) : cut).trim()}…`;
}

/**
 * تبدیل متن قدیمی (هر خط یک پاراگراف) به بلوک — هنگام اولین ویرایش مقاله‌ی
 * قدیمی در ویرایشگر جدید صدا زده می‌شود تا ادمین متن قبلی‌اش را از دست ندهد.
 */
export function legacyBlocksFromContent(content: string): BlogBlock[] {
  return String(content ?? "")
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => ({ id: newBlogBlockId(), type: "text" as const, text: line }));
}

/** شمارش بلوک‌ها برای نمایش در فهرست ادمین */
export function blockSummary(blocks: BlogBlock[]): string {
  if (blocks.length === 0) return "بدون بلوک";
  const labels = new Map(BLOG_BLOCK_CATALOG.map((c) => [c.type, c.label]));
  const counts = new Map<BlogBlockType, number>();
  for (const b of blocks) counts.set(b.type, (counts.get(b.type) ?? 0) + 1);
  return [...counts.entries()].map(([type, n]) => `${labels.get(type) ?? type} ×${n}`).join(" • ");
}

export type VideoEmbed =
  | { kind: "iframe"; embedUrl: string; provider: "youtube" | "aparat" }
  | { kind: "link"; href: string }
  | null;

/**
 * تشخیص ویدیو: لینک یوتیوب (watch/shorts/youtu.be) و آپارات (‏/v/HASH) به
 * نسخه‌ی embed تبدیل می‌شوند؛ هر لینک دیگری به‌صورت دکمه‌ی «تماشا» نمایش داده
 * می‌شود (بدون iframe ناشناخته — امن و بدون شکنندگی).
 */
export function resolveVideoEmbed(rawUrl: string): VideoEmbed {
  const url = rawUrl.trim();
  if (!url) return null;

  const youtube =
    url.match(/(?:youtube\.com\/watch\?(?:.*&)?v=|youtube\.com\/shorts\/|youtube\.com\/embed\/|youtu\.be\/)([\w-]{6,})/i);
  if (youtube?.[1]) {
    return { kind: "iframe", provider: "youtube", embedUrl: `https://www.youtube.com/embed/${youtube[1]}` };
  }

  const aparat = url.match(/aparat\.com\/v\/([\w-]+)/i);
  if (aparat?.[1]) {
    return {
      kind: "iframe",
      provider: "aparat",
      embedUrl: `https://www.aparat.com/video/video/embed/videohash/${aparat[1]}/vt/frame`,
    };
  }

  if (/^https?:\/\//i.test(url)) return { kind: "link", href: url };
  return null;
}

/* -----------------------------------------------------------------------------
   ابزارهای مشتق‌شده — همه «خالص» و از همین یک منبع، تا صفحه‌ی عمومی و
   پیش‌نمایش پنل هیچ‌وقت دو جواب متفاوت نگیرند.
----------------------------------------------------------------------------- */

/** یک سرآیند در فهرست مطالب مقاله */
export type BlogHeadingAnchor = { id: string; text: string; level: 2 | 3 };

/**
 * فهرست مطالب خودکار از بلوک‌های «تیتر».
 *
 * **نسخه ۳.۳ — سقف برداشته شد.** سقف قبلی ۲۴ تیتر بود؛ هر مقاله‌ی بلندتر از
 * آن، ادامه‌ی مقاله را در فهرست نداشت (باگ گزارش‌شده‌ی مالک). مقدار پیش‌فرض
 * ۲۰۰ است: عملاً بی‌سقف برای یک مقاله‌ی واقعی، اما یک نگهبان در برابر داده‌ی
 * خراب/تولیدشده‌ی ماشینی باقی می‌ماند.
 *
 * شناسه‌ی هر سرآیند ترتیبی است (`h-1`, `h-2` …) نه برگرفته از متن: اسلاگ فارسی
 * اگر percent-encode شود، لینک‌های نشانه‌دار شکننده و زشت می‌شوند. چون هم
 * رندرکننده‌ی مقاله و هم این تابع روی «همان آرایه‌ی بلوک‌ها به همان ترتیب»
 * اجرا می‌شوند، نتیجه همیشه یکی است — مقاله‌های بدون بلوک هم فهرست خالی می‌گیرند.
 */
export function blogHeadingAnchors(blocks: BlogBlock[], max = 200): BlogHeadingAnchor[] {
  const out: BlogHeadingAnchor[] = [];
  let n = 0;
  for (const b of blocks) {
    if (b.type !== "heading") continue;
    n += 1;
    if (out.length >= max) break;
    // نسخه ۳.۳ — تیتر می‌تواند بولد/لینک داشته باشد؛ فهرست مطالب باید متن
    // تمیز را نشان بدهد، نه نشانگرهای خام.
    out.push({ id: `h-${n}`, text: stripInline(b.text.trim()), level: b.level });
  }
  return out;
}/**
 * زمان تقریبی مطالعه بر حسب دقیقه — از متن ساده‌ی بلوک‌ها (یا متن قدیمی).
 * سرعت مطالعه‌ی فارسی حدود ۲۰۰ کلمه در دقیقه در نظر گرفته شده و دست‌کم ۱
 * دقیقه برمی‌گردد تا هیچ مقاله‌ای «۰ دقیقه» نشان ندهد.
 */
export function blogReadingMinutes(blocks: BlogBlock[], content = ""): number {
  const text = blocks.length > 0 ? blocksToPlainText(blocks) : String(content ?? "");
  const words = text.trim().split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.round(words / 200));
}

/** پرسش‌های متداول مقاله — برای ساخت JSON-LD نوع FAQPage در صفحه‌ی عمومی */
export function collectFaqItems(blocks: BlogBlock[]): BlogFaqItem[] {
  return blocks.filter((b) => b.type === "faq").flatMap((b) => (b.type === "faq" ? b.items : []));
}
