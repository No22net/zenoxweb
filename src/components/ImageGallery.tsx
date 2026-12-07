"use client";

import { useState } from "react";
import Lightbox from "@/components/Lightbox";

export type GalleryImage = { url: string; caption?: string };

/**
 * گالری تصاویر محصول/نمونه‌کار — نسخه ۲.۵.
 * - گرید بندانگشتی با نسبت استاندارد ۴:۳ (یکدست و بدون پرش لایه‌بندی)
 * - لایت‌باکس مشترک سایت (src/components/Lightbox.tsx): زوم همیشه وسط صفحه،
 *   چرخ موس/پینچ/دابل‌کلیک/درگ، سوایپ و کیبورد — یک موتور واحد برای کل سایت.
 */
export default function ImageGallery({
  images,
  alt,
}: {
  images: (string | GalleryImage)[];
  alt: string;
}) {
  const normalized: GalleryImage[] = images.map((img) =>
    typeof img === "string" ? { url: img, caption: "" } : { url: img.url, caption: img.caption ?? "" },
  );
  const [openIndex, setOpenIndex] = useState<number | null>(null);

  if (normalized.length === 0) return null;

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-bold text-[var(--text-primary)]">گالری تصاویر</h2>
        <span className="text-[10px] text-[var(--text-tertiary)]">
          برای بزرگ‌نمایی روی عکس کلیک کنید — زوم با چرخ موس/پینچ و جابه‌جایی با درگ
        </span>
      </div>

      {/* گرید بندانگشتی — نسبت ۴:۳ ثابت */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {normalized.map((img, index) => (
          <figure
            key={img.url + index}
            className="group relative cursor-zoom-in overflow-hidden rounded-xl ring-1 ring-black/5"
            onClick={() => setOpenIndex(index)}
          >
            {/* eslint-disable-next-line @next/next/no-img-element -- گالری با تعداد متغیر URL آپلودشده */}
            <img
              src={img.url}
              alt={img.caption ? `${alt} — ${img.caption}` : `${alt} — تصویر ${index + 1}`}
              className="img-zoom aspect-[4/3] w-full object-cover transition-opacity hover:opacity-90"
              loading="lazy"
            />
            {/* نشانگر بزرگ‌نمایی هنگام hover */}
            <span className="pointer-events-none absolute inset-0 grid place-items-center bg-black/0 opacity-0 transition group-hover:bg-black/25 group-hover:opacity-100">
              <span className="grid h-9 w-9 place-items-center rounded-full bg-white/90 text-gray-900 shadow">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                  <circle cx="11" cy="11" r="7" />
                  <line x1="21" y1="21" x2="16.5" y2="16.5" />
                  <line x1="11" y1="8" x2="11" y2="14" />
                  <line x1="8" y1="11" x2="14" y2="11" />
                </svg>
              </span>
              {img.caption && (
                <span className="absolute bottom-0 w-full truncate bg-gradient-to-t from-black/70 to-transparent px-2 pb-1.5 pt-4 text-[10px] text-white">
                  {img.caption}
                </span>
              )}
            </span>
          </figure>
        ))}
      </div>

      {openIndex !== null && (
        <Lightbox
          images={normalized}
          index={openIndex}
          onClose={() => setOpenIndex(null)}
          onNavigate={(i) => setOpenIndex(i)}
        />
      )}
    </div>
  );
}
