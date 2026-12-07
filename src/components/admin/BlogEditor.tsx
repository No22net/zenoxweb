"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  BLOG_BLOCK_CATALOG,
  BLOG_BLOCK_GROUPS,
  blocksToPlainText,
  createEmptyBlogBlock,
  parseBlogBlocks,
  type BlogBlock,
  type BlogBlockType,
  type BlogGalleryImage,
} from "@/lib/blog-blocks";
import RichTextField from "@/components/admin/RichTextField";
import { INLINE_SYNTAX_HINTS } from "@/lib/blog-inline";
import { STATIC_INTERNAL_LINKS, type InternalLinkSuggestion } from "@/lib/internal-links";

/**
 * نسخه ۲.۱۰ — ویرایشگر ماژولار مقاله (بلوکی).
 *
 * هر «بلوک» یک کارت مستقل است. شانزده نوع بلوک در اختیار نویسنده است: متن،
 * تیتر، لیست، نقل‌قول، جمع‌بندی، عکس، عکس‌کنارمتن، گالری، ویدیو، نکته/هشدار،
 * مراحل، جدول، قطعه‌کد، پرسش متداول، دکمه‌ی اقدام و جداکننده. نوار ابزار
 * بر اساس کاری که هر بلوک می‌کند گروه‌بندی شده (متن / رسانه / ساختار) تا با
 * این تعداد، افزودن بلوک در یک نگاه ممکن باشد.
 *
 * بلوک‌ها را می‌توان افزود، جابه‌جا کرد (کشیدن با ماوس یا دکمه‌های بالا/پایین
 * که روی موبایل هم کار می‌کنند)، کپی کرد، حذف کرد و نوعش را عوض کرد.
 *
 * خروجی نهایی به‌صورت یک input مخفی با نام `blocks` (JSON) داخل همان فرم
 * ارسال می‌شود؛ یعنی قرارداد فعلی server action دست‌نخورده می‌ماند.
 *
 * آپلود عکس: مستقیم با /api/upload (همان مسیر و همان بهینه‌سازی WebP بقیه‌ی
 * پنل) — عکس بین متن‌ها فقط یک URL است، نه فایل داخل فرم.
 *
 * ── نسخه ۲.۹.۱ — ذخیره‌محور ──
 * مقاله‌ی بلند را کسی یک‌نفسی نمی‌نویسد؛ پس ویرایشگر سه محافظ دارد:
 *  ۱) پیش‌نویس خودکار محلی: هر تغییر با تاخیر کوتاه در localStorage ذخیره
 *     می‌شود؛ اگر تب بسته/مرورگر کرش کند، دفعه‌ی بعد قابل بازیابی است.
 *  ۲) بنر بازیابی: اگر پیش‌نویس محلی با نسخه‌ی سرور فرق داشته باشد، بالای
 *     ویرایشگر پیشنهاد بازیابی/دور ریختن می‌آید (هیچ‌وقت خودکار جایگزین نمی‌کند).
 *  ۳) هشدار ترک صفحه: با تغییرات ذخیر‌نشده، مرورگر قبل از بستن هشدار می‌دهد.
 *
 * «ذخیره‌شده» این‌جا یعنی «در سرور ذخیره شده باشد»: پیش‌نویس محلی فقط تور
 * ایمنی است و هیچ‌وقت به‌جای دکمه‌ی ذخیره عمل نمی‌کند.
 */

/** کلید پیش‌نویس محلی، جدا برای هر مقاله */
const DRAFT_PREFIX = "zenox:blog-draft:";

/* ------------------------------- انتخاب عکس ------------------------------- */

function ImageField({
  url,
  onChange,
  onRemove,
  label,
  compact = false,
}: {
  url: string;
  onChange: (url: string) => void;
  onRemove: () => void;
  label?: string;
  compact?: boolean;
}) {
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const upload = useCallback(
    async (file: File | undefined) => {
      if (!file) return;
      setError(null);
      if (!file.type.startsWith("image/")) {
        setError("فقط فایل تصویری مجاز است.");
        return;
      }
      setUploading(true);
      try {
        const fd = new FormData();
        fd.append("file", file);
        const res = await fetch("/api/upload", { method: "POST", body: fd });
        const data = (await res.json()) as { url?: string; error?: string };
        if (!res.ok || !data.url) {
          setError(data.error ?? "آپلود ناموفق بود.");
          return;
        }
        onChange(data.url);
      } catch {
        setError("خطا در ارتباط با سرور هنگام آپلود.");
      } finally {
        setUploading(false);
      }
    },
    [onChange],
  );

  return (
    <div className="space-y-2">
      {label && <label className="label">{label}</label>}
      <div className="flex flex-wrap items-start gap-3">
        {url ? (
          // eslint-disable-next-line @next/next/no-img-element -- پیش‌نمایش تصویر آپلودشده
          <img
            src={url}
            alt=""
            className={`${compact ? "h-16 w-24" : "h-24 w-36"} shrink-0 rounded-lg border border-[var(--border-subtle)] object-cover`}
          />
        ) : (
          <div
            className={`${compact ? "h-16 w-24" : "h-24 w-36"} grid shrink-0 place-items-center rounded-lg border-2 border-dashed border-[var(--input-border)] text-[var(--text-tertiary)]`}
          >
            <span className="material-symbols text-xl" aria-hidden>
              image
            </span>
          </div>
        )}

        <div className="flex flex-1 flex-col gap-2">
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => inputRef.current?.click()}
              disabled={uploading}
              className="btn btn-ghost text-[11px] disabled:opacity-50"
            >
              <span className="material-symbols text-sm" aria-hidden>
                upload
              </span>
              {uploading ? "در حال آپلود..." : url ? "تغییر عکس" : "آپلود عکس"}
            </button>
            {url && (
              <button type="button" onClick={onRemove} className="btn btn-ghost text-[11px] text-rose-600">
                حذف عکس
              </button>
            )}
          </div>
          <input
            dir="ltr"
            className="input text-[11px]"
            placeholder="یا آدرس عکس را بچسبانید (https://…)"
            value={url}
            onChange={(e) => onChange(e.target.value)}
          />
        </div>
      </div>
      <input
        ref={inputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/gif"
        className="hidden"
        onChange={(e) => {
          void upload(e.target.files?.[0]);
          e.target.value = "";
        }}
      />
      {error && <p className="text-[11px] text-rose-600">{error}</p>}
    </div>
  );
}

/* ------------------------------- فیلدهای هر بلوک ------------------------------- */

function blockLabel(type: BlogBlockType): string {
  return BLOG_BLOCK_CATALOG.find((c) => c.type === type)?.label ?? type;
}
function blockIcon(type: BlogBlockType): string {
  return BLOG_BLOCK_CATALOG.find((c) => c.type === type)?.icon ?? "notes";
}

/**
 * تغییر نوع یک بلوک بدون از دست دادن متن‌هایی که معنی‌شان حفظ می‌شود
 * (مثلاً پاراگراف ↔ تیتر ↔ نقل‌قول ↔ لیست). عکس/گالری/ویدیو/دکمه هم اگر
 * از قبل پر باشند تلاش می‌کنیم همان مقدار را نگه داریم.
 */
/**
 * متنِ قابل‌حفظِ یک بلوک — وقتی نویسنده «نوع» بلوک را عوض می‌کند، آنچه معنی
 * مشترک دارد (متن، آیتم‌ها، کپشن) از دست نمی‌رود. یک switch تخت این‌جا از
 * زنجیره‌ی ternary قبلی خواناتر است و با ۱۶ نوع بلوک هم قابل‌نگهداری می‌ماند.
 */
function blockAsText(block: BlogBlock): string {
  switch (block.type) {
    case "text":
    case "heading":
    case "quote":
      return block.text;
    case "callout":
      return [block.title, block.text].filter((s) => s.trim()).join("\n");
    case "list":
    case "keyPoints":
      return block.items.join("\n");
    case "checklist":
      // فقط متن آیتم‌ها منتقل می‌شود؛ تیک‌ها مخصوص همین بلوک‌اند.
      return [block.title, block.note, ...block.items.map((i) => i.text)]
        .filter((s) => s.trim())
        .join("\n");
    case "steps":
      return block.items.map((s) => [s.title, s.text].filter(Boolean).join(" — ")).join("\n");
    case "faq":
      return block.items.map((f) => [f.q, f.a].filter(Boolean).join("\n")).join("\n\n");
    case "table":
      return [...block.headers, ...block.rows.flat()].filter(Boolean).join(" | ");
    case "code":
      return block.code;
    case "imageText":
      return [block.heading, block.text].filter((s) => s.trim()).join("\n");
    case "cta":
      return block.text;
    case "image":
      return block.caption;
    case "gallery":
      return block.images.map((i) => i.caption).filter(Boolean).join("\n");
    case "video":
      return block.title;
    default:
      return "";
  }
}

function convertBlock(block: BlogBlock, type: BlogBlockType): BlogBlock {
  if (block.type === type) return block;
  const fresh = createEmptyBlogBlock(type) as BlogBlock;
  const asText = blockAsText(block);
  const lines = asText.split("\n").map((l) => l.trim()).filter(Boolean);
  const [firstLine = "", ...restLines] = lines;

  switch (fresh.type) {
    case "text":
      return { ...fresh, text: asText };
    case "heading":
      return { ...fresh, text: asText };
    case "quote":
      return { ...fresh, text: asText };
    case "callout":
      return { ...fresh, text: asText };
    case "list":
      return { ...fresh, items: lines.length ? lines : [""] };
    case "keyPoints":
      return { ...fresh, items: lines.length ? lines : [""] };
    case "checklist":
      return {
        ...fresh,
        items: lines.length
          ? lines.map((t) => ({ text: t, checked: false, marks: [true, false] }))
          : [{ text: "", checked: false, marks: [true, false] }],
      };
    case "steps":
      return { ...fresh, items: lines.length ? lines.map((t) => ({ title: t, text: "" })) : [{ title: "", text: "" }] };
    case "faq":
      return {
        ...fresh,
        items: firstLine ? [{ q: firstLine, a: restLines.join("\n") }] : [{ q: "", a: "" }],
      };
    case "code":
      return { ...fresh, code: asText };
    case "imageText":
      return { ...fresh, text: asText };
    case "cta":
      return { ...fresh, text: asText };
    default:
      return fresh;
  }
}

function BlockFields({
  block,
  update,
  suggestions,
}: {
  block: BlogBlock;
  update: (patch: Partial<BlogBlock>) => void;
  suggestions: InternalLinkSuggestion[];
}) {
  switch (block.type) {
    case "text":
      return (
        <RichTextField
          value={block.text}
          onChange={(text) => update({ text } as Partial<BlogBlock>)}
          placeholder="متن پاراگراف… (هر Enter یک پاراگراف تازه)"
          minHeightClass="min-h-28"
          suggestions={suggestions}
          ariaLabel="متن پاراگراف"
        />
      );

    case "heading":
      return (
        <div className="grid gap-2 @2xl:grid-cols-[1fr_auto]">
          <RichTextField
            value={block.text}
            onChange={(text) => update({ text } as Partial<BlogBlock>)}
            multiline={false}
            placeholder="تیتر بخش…"
            suggestions={suggestions}
            ariaLabel="تیتر بخش"
          />
          <select
            className="input text-xs"
            value={block.level}
            onChange={(e) => update({ level: Number(e.target.value) === 3 ? 3 : 2 } as Partial<BlogBlock>)}
          >
            <option value={2}>تیتر بزرگ (H2)</option>
            <option value={3}>تیتر کوچک (H3)</option>
          </select>
        </div>
      );

    case "list":
      return (
        <div className="space-y-2">
          <select
            className="input w-40 text-xs"
            value={block.style}
            onChange={(e) => update({ style: e.target.value === "number" ? "number" : "bullet" } as Partial<BlogBlock>)}
          >
            <option value="bullet">لیست نقطه‌ای</option>
            <option value="number">لیست شماره‌دار</option>
          </select>
          {block.items.map((item, i) => (
            <div key={i} className="flex items-center gap-2">
              <span className="w-5 shrink-0 text-center text-[11px] text-[var(--text-tertiary)]">
                {block.style === "number" ? `${i + 1}.` : "•"}
              </span>
              <div className="flex-1">
                <RichTextField
                  value={item}
                  onChange={(next) =>
                    update({ items: block.items.map((it, idx) => (idx === i ? next : it)) } as Partial<BlogBlock>)
                  }
                  multiline={false}
                  compact
                  placeholder={`آیتم ${i + 1}`}
                  suggestions={suggestions}
                  ariaLabel={`آیتم ${i + 1}`}
                />
              </div>
              <button
                type="button"
                className="text-[var(--text-tertiary)] hover:text-rose-600"
                title="حذف این آیتم"
                onClick={() =>
                  update({ items: block.items.filter((_, idx) => idx !== i) } as Partial<BlogBlock>)
                }
              >
                <span className="material-symbols text-lg" aria-hidden>
                  close
                </span>
              </button>
            </div>
          ))}
          <button
            type="button"
            className="btn btn-ghost text-[11px]"
            onClick={() => update({ items: [...block.items, ""] } as Partial<BlogBlock>)}
          >
            + آیتم تازه
          </button>
        </div>
      );

    case "quote":
      return (
        <div className="space-y-2">
          <RichTextField
            value={block.text}
            onChange={(text) => update({ text } as Partial<BlogBlock>)}
            placeholder="جمله‌ی برجسته…"
            minHeightClass="min-h-20"
            suggestions={suggestions}
            ariaLabel="متن نقل‌قول"
          />
          <input
            className="input text-xs"
            placeholder="منبع (اختیاری) — مثلاً نام کارشناس"
            value={block.source}
            onChange={(e) => update({ source: e.target.value } as Partial<BlogBlock>)}
          />
        </div>
      );

    case "image":
      return (
        <div className="space-y-3">
          <ImageField
            url={block.url}
            onChange={(url) => update({ url } as Partial<BlogBlock>)}
            onRemove={() => update({ url: "" } as Partial<BlogBlock>)}
          />
          {block.url && (
            <div className="grid gap-2 @2xl:grid-cols-2">
              <input
                className="input text-xs"
                placeholder="کپشن عکس (زیر عکس نمایش داده می‌شود)"
                value={block.caption}
                onChange={(e) => update({ caption: e.target.value } as Partial<BlogBlock>)}
              />
              <input
                className="input text-xs"
                placeholder="متن جایگزین (alt) برای سئو"
                value={block.alt}
                onChange={(e) => update({ alt: e.target.value } as Partial<BlogBlock>)}
              />
              <select
                className="input text-xs @2xl:col-span-2"
                value={block.size}
                onChange={(e) =>
                  update({ size: e.target.value as "small" | "medium" | "full" } as Partial<BlogBlock>)
                }
              >
                <option value="full">عرض کامل</option>
                <option value="medium">عرض متوسط (وسط‌چین)</option>
                <option value="small">عرض کوچک (وسط‌چین)</option>
              </select>
            </div>
          )}
        </div>
      );

    case "gallery":
      return (
        <div className="space-y-3">
          {block.images.map((img, i) => (
            <div key={i} className="rounded-lg border border-[var(--border-subtle)] p-3">
              <div className="mb-2 flex items-center justify-between">
                <span className="text-[11px] font-bold text-[var(--text-secondary)]">عکس {i + 1}</span>
                <button
                  type="button"
                  className="text-[11px] text-rose-600"
                  onClick={() =>
                    update({ images: block.images.filter((_, idx) => idx !== i) } as Partial<BlogBlock>)
                  }
                >
                  حذف
                </button>
              </div>
              <ImageField
                url={img.url}
                compact
                onChange={(url) =>
                  update({
                    images: block.images.map((it, idx) => (idx === i ? { ...it, url } : it)),
                  } as Partial<BlogBlock>)
                }
                onRemove={() =>
                  update({
                    images: block.images.map((it, idx) => (idx === i ? { ...it, url: "" } : it)),
                  } as Partial<BlogBlock>)
                }
              />
              <input
                className="input mt-2 text-xs"
                placeholder="کپشن این عکس"
                value={img.caption}
                onChange={(e) =>
                  update({
                    images: block.images.map((it, idx) => (idx === i ? { ...it, caption: e.target.value } : it)),
                  } as Partial<BlogBlock>)
                }
              />
            </div>
          ))}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              className="btn btn-ghost text-[11px]"
              onClick={() =>
                update({
                  images: [...block.images, { url: "", caption: "" } as BlogGalleryImage],
                } as Partial<BlogBlock>)
              }
            >
              + عکس تازه به گالری
            </button>
            <select
              className="input w-40 text-xs"
              value={block.columns}
              onChange={(e) => update({ columns: Number(e.target.value) === 3 ? 3 : 2 } as Partial<BlogBlock>)}
            >
              <option value={2}>۲ عکس در هر ردیف</option>
              <option value={3}>۳ عکس در هر ردیف</option>
            </select>
          </div>
        </div>
      );

    case "video":
      return (
        <div className="space-y-2">
          <input
            dir="ltr"
            className="input text-xs"
            placeholder="https://www.youtube.com/watch?v=… یا https://www.aparat.com/v/…"
            value={block.url}
            onChange={(e) => update({ url: e.target.value } as Partial<BlogBlock>)}
          />
          <input
            className="input text-xs"
            placeholder="عنوان ویدیو (اختیاری)"
            value={block.title}
            onChange={(e) => update({ title: e.target.value } as Partial<BlogBlock>)}
          />
          <p className="text-[11px] text-[var(--text-tertiary)]">
            لینک یوتیوب و آپارات خودکار به پخش‌کننده تبدیل می‌شود؛ بقیه‌ی لینک‌ها به دکمه‌ی «تماشا».
          </p>
        </div>
      );

    case "cta":
      return (
        <div className="space-y-2">
          <RichTextField
            value={block.text}
            onChange={(text) => update({ text } as Partial<BlogBlock>)}
            multiline={false}
            placeholder="متن بالای دکمه — مثلاً «سایتی شبیه این می‌خواهی؟»"
            suggestions={suggestions}
            ariaLabel="متن دکمه‌ی اقدام"
          />
          <div className="grid gap-2 @2xl:grid-cols-2">
            <input
              className="input text-xs"
              placeholder="متن دکمه — مثلاً «مشاوره رایگان»"
              value={block.buttonLabel}
              onChange={(e) => update({ buttonLabel: e.target.value } as Partial<BlogBlock>)}
            />
            <input
              dir="ltr"
              className="input text-xs"
              placeholder="/consultation"
              value={block.buttonHref}
              onChange={(e) => update({ buttonHref: e.target.value } as Partial<BlogBlock>)}
            />
          </div>
        </div>
      );

    case "divider":
      return <p className="text-[11px] text-[var(--text-tertiary)]">یک خط جداکننده‌ی نازک بین بخش‌ها.</p>;

    /* ---- نسخه ۲.۹.۱ — فیلدهای هفت بلوک تازه ---- */

    case "callout":
      return (
        <div className="space-y-2">
          <select
            className="input w-48 text-xs"
            value={block.tone}
            onChange={(e) =>
              update({ tone: e.target.value as "info" | "tip" | "warning" } as Partial<BlogBlock>)
            }
          >
            <option value="info">توضیح (خنثی)</option>
            <option value="tip">نکته (رنگ برند)</option>
            <option value="warning">هشدار (قرمز)</option>
          </select>
          <RichTextField
            value={block.title}
            onChange={(title) => update({ title } as Partial<BlogBlock>)}
            multiline={false}
            compact
            placeholder="عنوان کوتاه — مثلاً «نکته‌ی سئو» (اختیاری)"
            suggestions={suggestions}
            ariaLabel="عنوان نکته"
          />
          <RichTextField
            value={block.text}
            onChange={(text) => update({ text } as Partial<BlogBlock>)}
            placeholder="متن نکته یا هشدار…"
            minHeightClass="min-h-20"
            suggestions={suggestions}
            ariaLabel="متن نکته"
          />
        </div>
      );

    case "keyPoints":
      return (
        <div className="space-y-2">
          <input
            className="input text-sm font-bold"
            placeholder="عنوان قاب — مثلاً «جمع‌بندی»"
            value={block.title}
            onChange={(e) => update({ title: e.target.value } as Partial<BlogBlock>)}
          />
          {block.items.map((item, i) => (
            <div key={i} className="flex items-center gap-2">
              <span className="material-symbols w-5 shrink-0 text-center text-sm text-[var(--brand)]" aria-hidden>
                done
              </span>
              <div className="flex-1">
                <RichTextField
                  value={item}
                  onChange={(next) =>
                    update({ items: block.items.map((it, idx) => (idx === i ? next : it)) } as Partial<BlogBlock>)
                  }
                  multiline={false}
                  compact
                  placeholder={`نکته ${i + 1}`}
                  suggestions={suggestions}
                  ariaLabel={`نکته ${i + 1}`}
                />
              </div>
              <button
                type="button"
                className="text-[var(--text-tertiary)] hover:text-rose-600"
                title="حذف این نکته"
                onClick={() => update({ items: block.items.filter((_, idx) => idx !== i) } as Partial<BlogBlock>)}
              >
                <span className="material-symbols text-lg" aria-hidden>
                  close
                </span>
              </button>
            </div>
          ))}
          <button
            type="button"
            className="btn btn-ghost text-[11px]"
            onClick={() => update({ items: [...block.items, ""] } as Partial<BlogBlock>)}
          >
            + نکته تازه
          </button>
        </div>
      );

    case "checklist":
      return (
        <div className="space-y-3">
          {/* دو حالت از یک بلوک: فهرست تیک‌زدنی، یا جدول مقایسه‌ی دو گزینه
              با ✓/✗ — نویسنده همین‌جا انتخاب می‌کند. */}
          <div className="flex flex-wrap items-center gap-2">
            {([
              ["check", "تیک‌زدنی"],
              ["compare", "مقایسه‌ای (✓/✗)"],
            ] as const).map(([value, label]) => (
              <button
                key={value}
                type="button"
                aria-pressed={block.variant === value}
                className={`btn text-[11px] ${block.variant === value ? "btn-primary" : "btn-ghost"}`}
                onClick={() => update({ variant: value } as Partial<BlogBlock>)}
              >
                {label}
              </button>
            ))}
          </div>
          <input
            className="input text-sm font-bold"
            placeholder="عنوان چک‌لیست — مثلاً «چک‌لیست قبل از انتشار سایت»"
            value={block.title}
            onChange={(e) => update({ title: e.target.value } as Partial<BlogBlock>)}
          />
          <input
            className="input text-xs"
            placeholder="توضیح کوتاه زیر عنوان (اختیاری)"
            value={block.note}
            onChange={(e) => update({ note: e.target.value } as Partial<BlogBlock>)}
          />
          {block.variant === "compare" ? (
            // برچسب دو ستون مقایسه — مثلاً «سایت اختصاصی» و «سایت‌ساز آماده».
            <div className="grid gap-2 sm:grid-cols-2">
              {[0, 1].map((ci) => (
                <input
                  key={ci}
                  className="input text-xs"
                  placeholder={ci === 0 ? "عنوان ستون اول (مثلاً سایت اختصاصی)" : "عنوان ستون دوم (مثلاً سایت‌ساز آماده)"}
                  value={block.options[ci] ?? ""}
                  onChange={(e) => {
                    const next = [block.options[0] ?? "", block.options[1] ?? ""];
                    next[ci] = e.target.value;
                    update({ options: next } as Partial<BlogBlock>);
                  }}
                />
              ))}
            </div>
          ) : (
            // چیدمان: موبایل همیشه یک‌ستونه است؛ این انتخاب فقط دسکتاپ را
            // تغییر می‌دهد، پس پیش‌فرض یک‌ستونه امن‌تر است.
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[11px] text-[var(--text-tertiary)]">چیدمان دسکتاپ:</span>
              {[1, 2].map((n) => (
                <button
                  key={n}
                  type="button"
                  aria-pressed={block.columns === n}
                  className={`btn text-[11px] ${block.columns === n ? "btn-primary" : "btn-ghost"}`}
                  onClick={() => update({ columns: n === 2 ? 2 : 1 } as Partial<BlogBlock>)}
                >
                  {n === 1 ? "یک ستونه" : "دو ستونه"}
                </button>
              ))}
            </div>
          )}
          {block.items.map((item, i) => (
            <div
              key={i}
              className="flex items-start gap-2 rounded-lg border border-[var(--border-subtle)] p-2"
            >
              {block.variant === "compare" ? (
                // برای هر مورد: در ستون اول ✓ یا ✗، در ستون دوم ✓ یا ✗
                <div className="mt-1 flex shrink-0 flex-col gap-1">
                  {[0, 1].map((ci) => (
                    <div key={ci} className="flex items-center gap-1">
                      <span className="w-4 text-[10px] text-[var(--text-tertiary)]">{ci === 0 ? "۱" : "۲"}</span>
                      {[true, false].map((ok) => {
                        const active = (item.marks[ci] === true) === ok;
                        return (
                          <button
                            key={String(ok)}
                            type="button"
                            aria-pressed={active}
                            title={ok ? "دارد (✓)" : "ندارد (✗)"}
                            className={`grid h-6 w-6 place-items-center rounded-md border text-[13px] transition ${
                              active
                                ? ok
                                  ? "border-[var(--brand)] bg-[var(--brand-soft)] text-[var(--brand)]"
                                  : "border-rose-500/60 bg-rose-500/10 text-rose-500"
                                : "border-[var(--border-subtle)] text-[var(--text-tertiary)]"
                            }`}
                            onClick={() =>
                              update({
                                items: block.items.map((it, idx) => {
                                  if (idx !== i) return it;
                                  const marks = [it.marks[0] === true, it.marks[1] === true];
                                  marks[ci] = ok;
                                  return { ...it, marks };
                                }),
                              } as Partial<BlogBlock>)
                            }
                          >
                            <span className="material-symbols text-[14px]" aria-hidden>
                              {ok ? "check" : "close"}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  ))}
                </div>
              ) : (
                // وضعیت اولیه‌ی تیک — نویسنده همان‌جوری که می‌خواهد مقاله
                // منتشر شود تعیین می‌کند؛ خواننده بعداً می‌تواند عوضش کند.
                <label
                  className="mt-2 flex shrink-0 cursor-pointer items-center gap-1.5 text-[11px] text-[var(--text-secondary)]"
                  title="این مورد از ابتدا تیک‌خورده نمایش داده شود"
                >
                  <input
                    type="checkbox"
                    className="h-4 w-4 accent-[var(--brand)]"
                    checked={item.checked}
                    onChange={(e) =>
                      update({
                        items: block.items.map((it, idx) =>
                          idx === i ? { ...it, checked: e.target.checked } : it,
                        ),
                      } as Partial<BlogBlock>)
                    }
                  />
                  تیک
                </label>
              )}
              <div className="min-w-0 flex-1">
                <RichTextField
                  value={item.text}
                  onChange={(text) =>
                    update({
                      items: block.items.map((it, idx) => (idx === i ? { ...it, text } : it)),
                    } as Partial<BlogBlock>)
                  }
                  multiline={false}
                  compact
                  placeholder={`مورد ${i + 1}`}
                  suggestions={suggestions}
                  ariaLabel={`مورد ${i + 1} چک‌لیست`}
                />
              </div>
              <button
                type="button"
                className="mt-2 text-[var(--text-tertiary)] hover:text-rose-600"
                title="حذف این مورد"
                onClick={() =>
                  update({ items: block.items.filter((_, idx) => idx !== i) } as Partial<BlogBlock>)
                }
              >
                <span className="material-symbols text-lg" aria-hidden>
                  close
                </span>
              </button>
            </div>
          ))}
          <button
            type="button"
            className="btn btn-ghost text-[11px]"
            onClick={() =>
              update({
                items: [...block.items, { text: "", checked: false, marks: [true, false] }],
              } as Partial<BlogBlock>)
            }
          >
            + مورد تازه
          </button>
        </div>
      );

    case "steps":
      return (
        <div className="space-y-3">
          {block.items.map((step, i) => (
            <div key={i} className="rounded-lg border border-[var(--border-subtle)] p-3">
              <div className="mb-2 flex items-center justify-between">
                <span className="text-[11px] font-bold text-[var(--text-secondary)]">مرحله {i + 1}</span>
                <button
                  type="button"
                  className="text-[11px] text-rose-600"
                  onClick={() => update({ items: block.items.filter((_, idx) => idx !== i) } as Partial<BlogBlock>)}
                >
                  حذف
                </button>
              </div>
              <div className="space-y-2">
                <input
                  className="input text-sm font-bold"
                  placeholder="عنوان مرحله"
                  value={step.title}
                  onChange={(e) =>
                    update({
                      items: block.items.map((it, idx) => (idx === i ? { ...it, title: e.target.value } : it)),
                    } as Partial<BlogBlock>)
                  }
                />
                <RichTextField
                  value={step.text}
                  onChange={(text) =>
                    update({
                      items: block.items.map((it, idx) => (idx === i ? { ...it, text } : it)),
                    } as Partial<BlogBlock>)
                  }
                  placeholder="توضیح این مرحله (اختیاری)"
                  minHeightClass="min-h-16"
                  suggestions={suggestions}
                  ariaLabel={`توضیح مرحله ${i + 1}`}
                />
              </div>
            </div>
          ))}
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className="btn btn-ghost text-[11px]"
              onClick={() => update({ items: [...block.items, { title: "", text: "" }] } as Partial<BlogBlock>)}
            >
              + مرحله تازه
            </button>
            <button
              type="button"
              className="btn btn-ghost text-[11px]"
              onClick={() => {
                const last = block.items[block.items.length - 1];
                update({
                  items: [...block.items, { title: last?.title ?? "", text: last?.text ?? "" }],
                } as Partial<BlogBlock>);
              }}
              title="همان مرحله‌ی قبلی را کپی کن"
            >
              تکرار مرحله‌ی قبلی
            </button>
          </div>
        </div>
      );

    case "table": {
      const columnCount = Math.max(block.headers.length, ...block.rows.map((r) => r.length), 1);
      const setCell = (rowIndex: number, colIndex: number, value: string) =>
        update({
          rows: block.rows.map((row, r) => {
            if (r !== rowIndex) return row;
            const next = Array.from({ length: columnCount }, (_, c) => row[c] ?? "");
            next[colIndex] = value;
            return next;
          }),
        } as Partial<BlogBlock>);
      return (
        <div className="space-y-3">
          <input
            className="input text-xs"
            placeholder="کپشن جدول (اختیاری)"
            value={block.caption}
            onChange={(e) => update({ caption: e.target.value } as Partial<BlogBlock>)}
          />

          <div className="space-y-1">
            <p className="text-[11px] font-bold text-[var(--text-tertiary)]">سرستون‌ها</p>
            <div
              className="grid gap-2"
              style={{ gridTemplateColumns: `repeat(${columnCount}, minmax(0, 1fr))` }}
            >
              {Array.from({ length: columnCount }, (_, c) => (
                <input
                  key={c}
                  className="input border-[var(--brand)] text-xs font-bold"
                  placeholder={`ستون ${c + 1}`}
                  value={block.headers[c] ?? ""}
                  onChange={(e) =>
                    update({
                      headers: Array.from({ length: columnCount }, (_, idx) =>
                        idx === c ? e.target.value : block.headers[idx] ?? "",
                      ),
                    } as Partial<BlogBlock>)
                  }
                />
              ))}
            </div>
          </div>

          <p className="text-[11px] font-bold text-[var(--text-tertiary)]">ردیف‌ها</p>

          {block.rows.map((row, r) => (
            <div key={r} className="flex items-start gap-2">
              <span className="mt-2 w-5 shrink-0 text-center text-[11px] text-[var(--text-tertiary)]">{r + 1}</span>
              <div className="grid flex-1 gap-2" style={{ gridTemplateColumns: `repeat(${columnCount}, minmax(0, 1fr))` }}>
                {Array.from({ length: columnCount }, (_, c) => (
                  <input
                    key={c}
                    className="input text-xs"
                    placeholder={`ستون ${c + 1}`}
                    value={row[c] ?? ""}
                    onChange={(e) => setCell(r, c, e.target.value)}
                  />
                ))}
              </div>
              <button
                type="button"
                className="mt-1 text-[var(--text-tertiary)] hover:text-rose-600"
                title="حذف این ردیف"
                onClick={() => update({ rows: block.rows.filter((_, idx) => idx !== r) } as Partial<BlogBlock>)}
              >
                <span className="material-symbols text-lg" aria-hidden>
                  close
                </span>
              </button>
            </div>
          ))}

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className="btn btn-ghost text-[11px]"
              onClick={() =>
                update({ rows: [...block.rows, Array.from({ length: columnCount }, () => "")] } as Partial<BlogBlock>)
              }
            >
              + ردیف تازه
            </button>
            <button
              type="button"
              className="btn btn-ghost text-[11px]"
              onClick={() =>
                update({
                  headers: [...block.headers, ""],
                  rows: block.rows.map((row) => [...row, ""]),
                } as Partial<BlogBlock>)
              }
            >
              + یک ستون بیشتر
            </button>
            {columnCount > 2 && (
              <button
                type="button"
                className="btn btn-ghost text-[11px]"
                onClick={() =>
                  update({
                    headers: block.headers.slice(0, -1),
                    rows: block.rows.map((row) => row.slice(0, -1)),
                  } as Partial<BlogBlock>)
                }
              >
                − کم‌کردن یک ستون
              </button>
            )}
          </div>
          <p className="text-[11px] text-[var(--text-tertiary)]">
            ردیف‌ها از چپ به راست پُر می‌شوند؛ فضای خالیِ آخر را جدول خودش نادیده می‌گیرد.
          </p>
        </div>
      );
    }

    case "code":
      return (
        <div className="space-y-2">
          <div className="grid gap-2 @2xl:grid-cols-2">
            <input
              className="input text-xs"
              placeholder="عنوان قطعه‌کد (اختیاری)"
              value={block.title}
              onChange={(e) => update({ title: e.target.value } as Partial<BlogBlock>)}
            />
            <input
              dir="ltr"
              className="input text-xs"
              placeholder="زبان — مثلاً tsx یا bash"
              value={block.language}
              onChange={(e) => update({ language: e.target.value } as Partial<BlogBlock>)}
            />
          </div>
          <textarea
            dir="ltr"
            className="input min-h-32 font-mono text-[11.5px] leading-6"
            placeholder="// کد را این‌جا بچسبانید"
            value={block.code}
            onChange={(e) => update({ code: e.target.value } as Partial<BlogBlock>)}
          />
        </div>
      );

    case "faq":
      return (
        <div className="space-y-3">
          {block.items.map((item, i) => (
            <div key={i} className="rounded-lg border border-[var(--border-subtle)] p-3">
              <div className="mb-2 flex items-center justify-between">
                <span className="text-[11px] font-bold text-[var(--text-secondary)]">پرسش {i + 1}</span>
                <button
                  type="button"
                  className="text-[11px] text-rose-600"
                  onClick={() => update({ items: block.items.filter((_, idx) => idx !== i) } as Partial<BlogBlock>)}
                >
                  حذف
                </button>
              </div>
              <div className="space-y-2">
                <RichTextField
                  value={item.q}
                  onChange={(q) =>
                    update({
                      items: block.items.map((it, idx) => (idx === i ? { ...it, q } : it)),
                    } as Partial<BlogBlock>)
                  }
                  multiline={false}
                  compact
                  placeholder="پرسش"
                  suggestions={suggestions}
                  ariaLabel={`پرسش ${i + 1}`}
                />
                <RichTextField
                  value={item.a}
                  onChange={(a) =>
                    update({
                      items: block.items.map((it, idx) => (idx === i ? { ...it, a } : it)),
                    } as Partial<BlogBlock>)
                  }
                  placeholder="پاسخ"
                  minHeightClass="min-h-16"
                  suggestions={suggestions}
                  ariaLabel={`پاسخ ${i + 1}`}
                />
              </div>
            </div>
          ))}
          <button
            type="button"
            className="btn btn-ghost text-[11px]"
            onClick={() => update({ items: [...block.items, { q: "", a: "" }] } as Partial<BlogBlock>)}
          >
            + پرسش تازه
          </button>
          <p className="text-[11px] text-[var(--text-tertiary)]">
            پرسش و پاسخ روی سایت به‌صورت بازشوی بدون‌جاوااسکریپت نمایش داده می‌شود و برای گوگل هم خوانا است.
          </p>
        </div>
      );

    case "imageText":
      return (
        <div className="space-y-3">
          <ImageField
            url={block.url}
            onChange={(url) => update({ url } as Partial<BlogBlock>)}
            onRemove={() => update({ url: "" } as Partial<BlogBlock>)}
          />
          <div className="grid gap-2 @2xl:grid-cols-2">
            <input
              className="input text-xs"
              placeholder="کپشن عکس (اختیاری)"
              value={block.caption}
              onChange={(e) => update({ caption: e.target.value } as Partial<BlogBlock>)}
            />
            <input
              className="input text-xs"
              placeholder="متن جایگزین (alt) برای سئو"
              value={block.alt}
              onChange={(e) => update({ alt: e.target.value } as Partial<BlogBlock>)}
            />
            <select
              className="input text-xs @2xl:col-span-2"
              value={block.side}
              onChange={(e) => update({ side: e.target.value === "end" ? "end" : "start" } as Partial<BlogBlock>)}
            >
              <option value="start">عکس سمت راست، متن سمت چپ</option>
              <option value="end">عکس سمت چپ، متن سمت راست</option>
            </select>
          </div>
          <RichTextField
            value={block.heading}
            onChange={(heading) => update({ heading } as Partial<BlogBlock>)}
            multiline={false}
            placeholder="تیتر کنار عکس (اختیاری)"
            suggestions={suggestions}
            ariaLabel="تیتر کنار عکس"
          />
          <RichTextField
            value={block.text}
            onChange={(text) => update({ text } as Partial<BlogBlock>)}
            placeholder="متن کنار عکس… (هر Enter یک پاراگراف تازه)"
            minHeightClass="min-h-24"
            suggestions={suggestions}
            ariaLabel="متن کنار عکس"
          />
        </div>
      );

    default:
      return null;
  }
}

/* --------------------------------- ویرایشگر --------------------------------- */

export default function BlogEditor({
  name = "blocks",
  initial,
  onChange,
  storageKey,
  linkSuggestions,
}: {
  /** نام input مخفی که JSON بلوک‌ها در آن می‌نشیند (همان چیزی که اکشن می‌خواند) */
  name?: string;
  initial: BlogBlock[];
  /**
   * هر تغییر بلوک‌ها را هم به والد خبر می‌دهد — پیش‌نمایش زنده‌ی کنار فرم از
   * همین راه هم‌گام می‌شود (تک‌منبعِ حقیقت همان state این‌جاست).
   */
  onChange?: (blocks: BlogBlock[]) => void;
  /**
   * شناسه‌ی یکتای این مقاله برای پیش‌نویس محلی (مثلاً `post-<id>` یا `new`).
   * اگر داده نشود، ذخیره‌ی خودکار محلی کاملاً خاموش است.
   */
  storageKey?: string;
  /**
   * لینک‌های پیشنهادی برای دیالوگ «درج لینک» — صفحه‌های ثابت سایت + مقالات
   * منتشرشده. از صفحه‌ی سروری می‌آید؛ اگر نباشد، فهرست صفحه‌های ثابت کافی است.
   */
  linkSuggestions?: InternalLinkSuggestion[];
}) {
  const [blocks, setBlocks] = useState<BlogBlock[]>(() => parseBlogBlocks(initial));
  const suggestions = linkSuggestions?.length ? linkSuggestions : STATIC_INTERNAL_LINKS;
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [overIndex, setOverIndex] = useState<number | null>(null);
  /** پیش‌نویس محلی که با نسخه‌ی سرور فرق دارد (منتظر تصمیم کاربر) */
  const [pendingDraft, setPendingDraft] = useState<{ blocks: BlogBlock[]; at: string } | null>(null);
  /** زمان آخرین ذخیره‌ی خودکار محلی — برای وضعیت نوار ابزار */
  const [draftSavedAt, setDraftSavedAt] = useState<string | null>(null);

  /** نمای اولیه‌ی سرور — مبنای تشخیص «تغییر ذخیر‌نشده» */
  const initialJson = useMemo(() => JSON.stringify(parseBlogBlocks(initial)), [initial]);
  const dirty = JSON.stringify(blocks) !== initialJson;
  /**
   * خبر دادن تغییرات به والد (پیش‌نمایش زنده) بعد از کامل‌شدن به‌روزرسانی
   * state — داخل effect، نه داخل آپدیت‌ر؛ هرگز setState در حین رندر
   * کامپوننت دیگری صدا زده نمی‌شود.
   */
  useEffect(() => {
    onChange?.(blocks);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- onChange عمداً در وابستگی‌ها نیست (هویت پایدار از والد)
  }, [blocks]);

  /**
   * یک‌بار در mount: آیا پیش‌نویس محلیِ متفاوتی از نسخه‌ی سرور وجود دارد؟
   * اگر پیش‌نویس با نسخه‌ی سرور یکی باشد یعنی ذخیره شده است و دور ریخته
   * می‌شود؛ پس این کلید در localStorage بی‌دلیل بزرگ نمی‌شود.
   */
  useEffect(() => {
    if (!storageKey) return;
    try {
      const raw = window.localStorage.getItem(DRAFT_PREFIX + storageKey);
      if (!raw) return;
      const parsed = JSON.parse(raw) as { blocks?: unknown; at?: string };
      const stored = parseBlogBlocks(parsed.blocks);
      if (JSON.stringify(stored) === initialJson) {
        window.localStorage.removeItem(DRAFT_PREFIX + storageKey);
        return;
      }
      if (stored.length > 0) setPendingDraft({ blocks: stored, at: parsed.at ?? "" });
    } catch {
      // localStorage در دسترس نیست (حالت خصوصی/تنظیمات مرورگر) — بی‌صدا رد شو
    }
  }, [storageKey, initialJson]);

  /** ذخیره‌ی خودکار محلی با تاخیر کوتاه — فقط تور ایمنی، نه ذخیره‌ی سرور */
  useEffect(() => {
    if (!storageKey) return;
    const timer = setTimeout(() => {
      try {
        if (!dirty) {
          window.localStorage.removeItem(DRAFT_PREFIX + storageKey);
          setDraftSavedAt(null);
          return;
        }
        const at = new Date().toISOString();
        window.localStorage.setItem(DRAFT_PREFIX + storageKey, JSON.stringify({ blocks, at }));
        setDraftSavedAt(at);
      } catch {
        // حجم پر یا حالت خصوصی — ویرایش جریان عادی خود را دارد
      }
    }, 800);
    return () => clearTimeout(timer);
  }, [blocks, dirty, storageKey]);

  /** هشدار مرورگر قبل از بستن تب با تغییرات ذخیر‌نشده */
  useEffect(() => {
    if (!dirty) return;
    const guard = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      // برای مرورگرهای قدیمی‌تر — مقدار بازگشتی نمایش داده نمی‌شود
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", guard);
    return () => window.removeEventListener("beforeunload", guard);
  }, [dirty]);

  /** تنها مسیر تغییر بلوک‌ها — state و پیش‌نمایش همیشه با هم به‌روز می‌شوند */
  const apply = useCallback((updater: (prev: BlogBlock[]) => BlogBlock[]) => {
    setBlocks((prev) => updater(prev));
  }, []);

  const patch = useCallback(
    (id: string, changes: Partial<BlogBlock>) => {
      apply((prev) => prev.map((b) => (b.id === id ? ({ ...b, ...changes } as BlogBlock) : b)));
    },
    [apply],
  );

  const add = useCallback(
    (type: BlogBlockType, at?: number) => {
      apply((prev) => {
        const block = createEmptyBlogBlock(type);
        const next = [...prev];
        next.splice(at ?? prev.length, 0, block);
        return next;
      });
    },
    [apply],
  );

  const move = useCallback(
    (from: number, to: number) => {
      apply((prev) => {
        if (to < 0 || to >= prev.length || from === to) return prev;
        const next = [...prev];
        const [item] = next.splice(from, 1);
        next.splice(to, 0, item);
        return next;
      });
    },
    [apply],
  );

  const remove = useCallback(
    (id: string) => {
      apply((prev) => prev.filter((b) => b.id !== id));
    },
    [apply],
  );

  const duplicate = useCallback(
    (id: string) => {
      apply((prev) => {
        const index = prev.findIndex((b) => b.id === id);
        if (index < 0) return prev;
        const copy = JSON.parse(JSON.stringify(prev[index])) as BlogBlock;
        copy.id = createEmptyBlogBlock("text").id;
        const next = [...prev];
        next.splice(index + 1, 0, copy);
        return next;
      });
    },
    [apply],
  );

  const changeType = useCallback(
    (id: string, type: BlogBlockType) => {
      apply((prev) => prev.map((b) => (b.id === id ? convertBlock(b, type) : b)));
    },
    [apply],
  );

  const isEmpty = blocks.length === 0;

  return (
    <div className="space-y-3">
      {/* نوار ابزار افزودن بلوک — همیشه بالای فهرست */}
      <div className="glass card space-y-3 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-[var(--text-primary)]">بلوک‌های مقاله</h3>
            <p className="mt-0.5 text-[11px] text-[var(--text-tertiary)]">
              هر بخش مقاله یک بلوک است؛ با کشیدن یا دکمه‌های ▲▼ جای‌شان را عوض کنید. ترتیب بلوک‌ها دقیقاً ترتیب مقاله روی سایت است.
            </p>
          </div>
          <div className="flex items-center gap-2">
            {/* وضعیت ذخیره — «ذخیره‌شده» یعنی در سرور؛ پیش‌نویس محلی تور ایمنی است */}
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[10px] font-bold ${
                dirty ? "bg-[var(--brand-soft)] text-[var(--brand-ink)]" : "bg-[var(--glass-soft-bg)] text-[var(--text-tertiary)]"
              }`}
              title={
                dirty
                  ? "برای ثبت روی سرور، دکمه‌ی ذخیره‌ی پایین فرم را بزنید"
                  : "هیچ تغییری نسبت به نسخه‌ی ذخیره‌شده وجود ندارد"
              }
            >
              <span aria-hidden className={`h-1.5 w-1.5 rounded-full ${dirty ? "bg-[var(--brand)]" : "bg-[var(--text-tertiary)]"}`} />
              {dirty ? "تغییرات ذخیره‌نشده" : "بدون تغییر"}
            </span>
            <span className="rounded-full bg-[var(--glass-soft-bg)] px-2.5 py-1 text-[11px] font-bold text-[var(--text-secondary)]">
              {blocks.length} بلوک
            </span>
          </div>
        </div>

        {/* نسخه ۳.۳ — راهنمای متن درون‌خطی: فیلدهایی که نوار ابزار دارند
            خودکفا هستند، ولی نویسنده باید بداند نشانگرها چه شکلی‌اند —
            مخصوصاً چون در همه‌ی فیلدها (هر جا نوار ابزار نباشد) هم کار می‌کنند. */}
        <details className="rounded-lg border border-[var(--border-subtle)] px-3 py-2">
          <summary className="cursor-pointer list-none text-[11px] font-bold text-[var(--text-secondary)] [&::-webkit-details-marker]:hidden">
            قالب‌بندی داخل متن — بولد، مورب، هایلایت، کد و لینک روی چند کلمه
            <span className="material-symbols ms-1 align-middle text-sm text-[var(--text-tertiary)]" aria-hidden>
              expand_more
            </span>
          </summary>
          <div className="mt-2 flex flex-wrap gap-2">
            {INLINE_SYNTAX_HINTS.map((hint) => (
              <span
                key={hint.label}
                className="rounded-md border border-[var(--border-subtle)] bg-[var(--surface-2)] px-2 py-1 text-[10px] text-[var(--text-secondary)]"
                title={hint.hint ? `میان‌بر: ${hint.hint}` : undefined}
              >
                <span className="font-bold text-[var(--text-primary)]">{hint.label}:</span>{" "}
                <code dir="ltr" className="font-mono text-[10px] text-[var(--text-tertiary)]">
                  {hint.sample}
                </code>
              </span>
            ))}
            <span className="w-full text-[10px] leading-5 text-[var(--text-tertiary)]">
              متن را داخل فیلد انتخاب کنید و B / I / لینک را بزنید؛ همان نشانگرها خودکار گذاشته می‌شوند.
            </span>
          </div>
        </details>

        {pendingDraft && (
          <div className="space-y-2 rounded-lg border border-[var(--brand)] bg-[var(--brand-soft)] p-3">
            <p className="text-[12px] font-bold text-[var(--brand-ink)]">
              یک پیش‌نویس ذخیره‌نشده از همین مقاله در این مرورگر پیدا شد.
            </p>
            <p className="text-[11px] text-[var(--text-secondary)]">
              {pendingDraft.at ? `آخرین تغییر: ${new Date(pendingDraft.at).toLocaleString("fa-IR")}` : "بدون تاریخ"} — تا
              وقتی خودتان بازیابی نکنید، چیزی جایگزین نمی‌شود.
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                className="btn btn-primary text-[11px]"
                onClick={() => {
                  setBlocks(pendingDraft.blocks);
                  setPendingDraft(null);
                }}
              >
                بازیابی پیش‌نویس
              </button>
              <button
                type="button"
                className="btn btn-ghost text-[11px]"
                onClick={() => {
                  try {
                    window.localStorage.removeItem(DRAFT_PREFIX + storageKey);
                  } catch {
                    // بی‌صدا — حذف پیش‌نویس نباید چیزی را بشکند
                  }
                  setPendingDraft(null);
                }}
              >
                دور ریختن پیش‌نویس
              </button>
            </div>
          </div>
        )}
        {/* نوار ابزار گروه‌بندی‌شده — با ۱۶ نوع بلوک، یک ردیف تخت اسکن‌شدنی نیست */}
        <div className="space-y-2">
          {BLOG_BLOCK_GROUPS.map((group) => (
            <div key={group.title} className="flex flex-wrap items-center gap-2">
              <span className="w-20 shrink-0 text-[10px] font-bold text-[var(--text-tertiary)]">
                {group.title}
              </span>
              {group.types.map((type) => {
                const c = BLOG_BLOCK_CATALOG.find((x) => x.type === type);
                if (!c) return null;
                return (
                  <button
                    key={c.type}
                    type="button"
                    title={c.hint}
                    onClick={() => add(c.type)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] px-2.5 py-1.5 text-[11px] font-bold text-[var(--text-secondary)] transition hover:border-[var(--brand)] hover:text-[var(--brand)]"
                  >
                    <span className="material-symbols text-sm" aria-hidden>
                      {c.icon}
                    </span>
                    {c.label}
                  </button>
                );
              })}
            </div>
          ))}
        </div>
      </div>

      {isEmpty && (
        <div className="glass card border-2 border-dashed border-[var(--input-border)] p-8 text-center">
          <span className="material-symbols text-3xl text-[var(--text-tertiary)]" aria-hidden>
            edit_note
          </span>
          <p className="mt-2 text-sm font-bold text-[var(--text-primary)]">هنوز بلوکی اضافه نشده</p>
          <p className="mx-auto mt-1 max-w-md text-[11px] leading-6 text-[var(--text-tertiary)]">
            یک شروع خوب: «پاراگراف» مقدمه، بعد «جمع‌بندی» برای نکته‌های اصلی، بعد «تیتر» بخش اول،
            سپس متن و تصویر و در صورت نیاز «جدول»، «مراحل» یا «پرسش متداول».
          </p>
        </div>
      )}

      <div className="space-y-3">
        {blocks.map((block, index) => {
          const isCollapsed = collapsed[block.id] ?? false;
          const isDragging = dragIndex === index;
          const isDropTarget = overIndex === index && dragIndex !== null && dragIndex !== index;
          return (
            <div
              key={block.id}
              draggable
              onDragStart={() => setDragIndex(index)}
              onDragEnd={() => {
                setDragIndex(null);
                setOverIndex(null);
              }}
              onDragOver={(e) => {
                e.preventDefault();
                setOverIndex(index);
              }}
              onDrop={(e) => {
                e.preventDefault();
                if (dragIndex !== null) move(dragIndex, index);
                setDragIndex(null);
                setOverIndex(null);
              }}
              className={`glass card transition ${
                isDragging ? "opacity-50" : ""
              } ${isDropTarget ? "ring-2 ring-[var(--brand)]" : ""}`}
            >
              <div className="flex flex-wrap items-center gap-2 border-b border-[var(--border-subtle)] p-3">
                <span
                  className="material-symbols cursor-grab text-lg text-[var(--text-tertiary)]"
                  title="برای جابه‌جایی بکشید"
                  aria-hidden
                >
                  drag_indicator
                </span>
                <span className="material-symbols text-lg text-[var(--brand)]" aria-hidden>
                  {blockIcon(block.type)}
                </span>
                <span className="text-xs font-bold text-[var(--text-primary)]">
                  {index + 1}. {blockLabel(block.type)}
                </span>

                <select
                  className="input ms-1 w-36 py-1 text-[11px]"
                  value={block.type}
                  onChange={(e) => changeType(block.id, e.target.value as BlogBlockType)}
                  title="تغییر نوع این بلوک"
                >
                  {BLOG_BLOCK_CATALOG.map((c) => (
                    <option key={c.type} value={c.type}>
                      {c.label}
                    </option>
                  ))}
                </select>

                <div className="ms-auto flex items-center gap-1">
                  <button
                    type="button"
                    title="بالا"
                    disabled={index === 0}
                    onClick={() => move(index, index - 1)}
                    className="grid h-7 w-7 place-items-center rounded-md text-[var(--text-secondary)] transition hover:bg-[var(--surface-hover)] disabled:opacity-30"
                  >
                    <span className="material-symbols text-base" aria-hidden>
                      arrow_upward
                    </span>
                  </button>
                  <button
                    type="button"
                    title="پایین"
                    disabled={index === blocks.length - 1}
                    onClick={() => move(index, index + 1)}
                    className="grid h-7 w-7 place-items-center rounded-md text-[var(--text-secondary)] transition hover:bg-[var(--surface-hover)] disabled:opacity-30"
                  >
                    <span className="material-symbols text-base" aria-hidden>
                      arrow_downward
                    </span>
                  </button>
                  <button
                    type="button"
                    title="کپی این بلوک"
                    onClick={() => duplicate(block.id)}
                    className="grid h-7 w-7 place-items-center rounded-md text-[var(--text-secondary)] transition hover:bg-[var(--surface-hover)]"
                  >
                    <span className="material-symbols text-base" aria-hidden>
                      content_copy
                    </span>
                  </button>
                  <button
                    type="button"
                    title={isCollapsed ? "باز کردن" : "جمع کردن"}
                    onClick={() => setCollapsed((prev) => ({ ...prev, [block.id]: !isCollapsed }))}
                    className="grid h-7 w-7 place-items-center rounded-md text-[var(--text-secondary)] transition hover:bg-[var(--surface-hover)]"
                  >
                    <span className="material-symbols text-base" aria-hidden>
                      {isCollapsed ? "expand_more" : "expand_less"}
                    </span>
                  </button>
                  <button
                    type="button"
                    title="حذف بلوک"
                    onClick={() => remove(block.id)}
                    className="grid h-7 w-7 place-items-center rounded-md text-rose-600 transition hover:bg-rose-50 dark:hover:bg-rose-500/10"
                  >
                    <span className="material-symbols text-base" aria-hidden>
                      delete
                    </span>
                  </button>
                </div>
              </div>

              {!isCollapsed && (
                <div className="space-y-3 p-3">
                  <BlockFields
                    block={block}
                    update={(changes) => patch(block.id, changes)}
                    suggestions={suggestions}
                  />
                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={() => add(block.type, index + 1)}
                      className="text-[11px] font-bold text-[var(--brand)] hover:underline"
                    >
                      + همین بلوک، زیرش
                    </button>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {draftSavedAt && dirty && (
        <p className="text-[10px] text-[var(--text-tertiary)]">
          پیش‌نویس محلی ذخیره شد ({new Date(draftSavedAt).toLocaleTimeString("fa-IR")}) — برای ثبت روی سایت،
          دکمه‌ی ذخیره را بزنید.
        </p>
      )}

      {/* مقدار ارسالی به سرور — همان قرارداد قبلی فرم (input مخفی) */}
      <input type="hidden" name={name} value={JSON.stringify(blocks)} />

      {/* متن ساده‌ی مشتق‌شده — پیشنهاد هوشمند متا و هر ابزار متنی دیگر از آن
          می‌خواند. از همان تابع سرور استفاده می‌شود تا متن پنل و متن ذخیره‌شده
          هرگز دو چیز متفاوت نباشند. */}
      <input type="hidden" name="content" value={blocksToPlainText(blocks)} />
    </div>
  );
}
