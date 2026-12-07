"use client";

import { useState } from "react";
import Lightbox from "@/components/Lightbox";
// نسخه ۲.۶ — رفع باگ گالری: کاور گرادیانی در <img> می‌شکست
import { gradientStyle, isGradientCover } from "@/components/CoverImage";

export type HeroImageItem = { url: string; caption?: string };

/**
 * عکس اصلی (hero) صفحه‌ی جزئیات نمونه‌کار — نسخه ۲.۵.
 * - نسبت استاندارد ۱۶:۱۰ برای عکس اصلی (استاندارد و بدون پرش لایه‌بندی)
 * - کلیک → لایت‌باکس مشترک سایت (زوم همیشه وسط صفحه)
 * - بندانگشتی‌های عکس اصلی + گالری زیر آن برای سوئیچ سریع
 */
export default function HeroGallery({
  hero,
  gallery,
  alt,
}: {
  hero: string;
  gallery: HeroImageItem[];
  alt: string;
}) {
  // نسخه ۲.۶ — اگر کاور گرادیان CSS باشد، در لیست لایت‌باکس نمی‌آید (نمی‌تواند
  // در <img> رندر شود)؛ گرادیان فقط به‌صورت پس‌زمینه‌ی قاب نمایش داده می‌شود.
  const hasGradientHero = isGradientCover(hero);
  const items: HeroImageItem[] = hasGradientHero ? [...gallery] : [{ url: hero, caption: "" }, ...gallery];
  const [active, setActive] = useState(0);
  const [open, setOpen] = useState(false);

  const current = items[active] ?? (hasGradientHero ? null : items[0]);

  return (
    <div className="relative">
      {/* عکس اصلی — نسبت ۱۶:۱۰ ثابت، قابل کلیک برای لایت‌باکس.
          نسخه ۲.۶: کاور گرادیانی به‌صورت background قاب رندر می‌شود و دکمه
          لایت‌باکس فقط وقتی عکس واقعی وجود دارد فعال است. */}
      <button
        type="button"
        onClick={() => (current ? setOpen(true) : undefined)}
        className="group relative block aspect-[16/10] w-full overflow-hidden rounded-2xl bg-[var(--surface-2)]"
        style={current ? undefined : gradientStyle(hero) ?? undefined}
        aria-label={current ? "بزرگ‌نمایی عکس اصلی" : "پیش‌نمایش گرادیانی — گالری خالی است"}
      >
        {current ? (
          <>
            {/* eslint-disable-next-line @next/next/no-img-element -- عکس آپلودی با ابعاد متغیر، ناسازگار با next/image بدون remotePatterns */}
            <img
              src={current.url}
              alt={current.caption ? `${alt} — ${current.caption}` : alt}
              className="img-zoom h-full w-full object-cover"
            />
            {/* نشانگر بزرگ‌نمایی */}
            <span className="pointer-events-none absolute inset-0 grid place-items-center bg-black/0 opacity-0 transition group-hover:bg-black/20 group-hover:opacity-100">
              <span className="grid h-11 w-11 place-items-center rounded-full bg-white/90 text-gray-900 shadow-lg">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                  <circle cx="11" cy="11" r="7" />
                  <line x1="21" y1="21" x2="16.5" y2="16.5" />
                  <line x1="11" y1="8" x2="11" y2="14" />
                  <line x1="8" y1="11" x2="14" y2="11" />
                </svg>
              </span>
            </span>
            {current.caption && (
              <span className="absolute bottom-0 w-full bg-gradient-to-t from-black/60 to-transparent px-4 pb-3 pt-8 text-right text-xs text-white">
                {current.caption}
              </span>
            )}
          </>
        ) : (
          <span className="absolute inset-0 grid place-items-center text-[11px] text-[var(--text-tertiary)]">
            بدون تصویر کاور
          </span>
        )}
      </button>
      {/* بندانگشتی‌ها: عکس اصلی + گالری */}
      {items.length > 1 && (
        <div className="flex gap-2 overflow-x-auto p-3" style={{ scrollbarWidth: "thin" }}>
          {items.map((it, i) => (
            <button
              key={it.url + i}
              type="button"
              onClick={() => setActive(i)}
              className={`relative h-16 w-24 shrink-0 overflow-hidden rounded-lg ring-2 transition ${
                i === active ? "ring-[var(--brand)]" : "ring-transparent hover:ring-[var(--border-strong)]"
              }`}
              aria-label={`نمایش تصویر ${i + 1}`}
            >
              {/* eslint-disable-next-line @next/next/no-img-element -- گالری با تعداد متغیر URL آپلودشده */}
              <img
                src={it.url}
                alt={it.caption ? `${alt} — ${it.caption}` : `${alt} — تصویر ${i + 1}`}
                className="h-full w-full object-cover"
                loading="lazy"
              />
            </button>
          ))}
        </div>
      )}

      {/* لایت‌باکس مشترک — زوم همیشه وسط صفحه */}
      {open && (
        <Lightbox
          images={items}
          index={active}
          onClose={() => setOpen(false)}
          onNavigate={(i) => setActive(i)}
        />
      )}
    </div>
  );
}
