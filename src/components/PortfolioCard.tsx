"use client";

import Link from "next/link";
import { useState } from "react";
import type { PortfolioKind } from "@/lib/portfolio-kinds";
import { PORTFOLIO_KIND_LABELS } from "@/lib/portfolio-kinds";
import { toFa } from "@/lib/format";
// نسخه ۲.۶ — رفع باگ گالری: کاور گرادیانی (مقادیر seed) در <img> می‌شکست
// نسخه ۳.۲ — رندر کاور به CoverMedia منتقل شد (یک منبع برای گرادیان/عکس)
import { CoverMedia, isGradientCover } from "@/components/CoverImage";

/**
 * کارت نمونه‌کار/ایده — نسخه ۲.۵:
 * - نسبت استاندارد ۱۶:۱۰ برای کاور (قبلاً h-44 ثابت بود؛ با متن‌های بلندتر
 *   باعث پرش لایه‌بندی می‌شد) + object-cover یکدست.
 * - badge تعداد عکس‌ها + hover preview مثل قبل.
 */
export default function PortfolioCard({
  item,
  gallery: galleryProp = [],
}: {
  item: {
    slug: string;
    title: string;
    summary: string;
    kind: string;
    coverImage: string;
    isFeatured: boolean;
  };
  /** گالری چندعکسی — برای badge تعداد عکس و hover preview */
  gallery?: { url: string; caption?: string }[];
}) {
  const gallery = galleryProp ?? [];
  // نسخه ۲.۶ — تعداد واقعی عکس‌ها: کاور گرادیانی عکس نیست؛ فقط گالری + کاور واقعی
  const photoCount = (isGradientCover(item.coverImage) ? 0 : 1) + gallery.length;
  const previewImages = gallery.slice(0, 4); // حداکثر ۴ پیش‌نمایش
  // پیش‌نمایش hover فقط روی عکس‌های واقعی معنا دارد (نه گرادیان)
  const realPreviewImages = isGradientCover(item.coverImage) ? [] : previewImages;
  const [previewIdx, setPreviewIdx] = useState(-1); // -1 = عکس اصلی

  const startPreview = () => {
    if (realPreviewImages.length === 0) return;
    setPreviewIdx(0);
  };
  const stopPreview = () => setPreviewIdx(-1);

  const previewUrl = (n: number) => realPreviewImages[n]?.url ?? item.coverImage;
  // نسخه ۲.۶ — تصویر فعال (عکس اصلی یا پیش‌نمایش hover) با پشتیبانی گرادیان
  const activeSrc = previewIdx >= 0 ? previewUrl(previewIdx) : item.coverImage;

  return (
    <article
      className="group card lt-lift overflow-hidden border border-[var(--border-subtle)] bg-[var(--bg-raised)]"
      onMouseEnter={startPreview}
      onMouseLeave={stopPreview}
    >
      <Link
        href={`/ideas/${item.slug}`}
        className="relative block aspect-[16/10] w-full overflow-hidden bg-[var(--surface-2)]"
      >
        {/* کاور واقعی یا گرادیان — CoverMedia هر دو را می‌شناسد و آدرس
            /uploads را مستقیم (بدون query optimizer) سرو می‌کند. */}
        <CoverMedia
          src={activeSrc}
          alt={item.title}
          width={960}
          className="img-zoom absolute inset-0 h-full w-full object-cover transition-opacity duration-300"
        />
        {/* نقاط پیش‌نمایش (فقط وقتی preview فعال است) */}
        {previewIdx >= 0 && realPreviewImages.length > 1 && (
          <span className="absolute bottom-2 left-1/2 flex -translate-x-1/2 gap-1">
            {previewImages.map((_, i) => (
              <span
                key={i}
                className={`h-1.5 w-1.5 rounded-full ${i === previewIdx ? "bg-white" : "bg-white/50"}`}
              />
            ))}
          </span>
        )}
        <span className="absolute right-3 top-3 rounded-sm bg-[var(--bg-raised)]/95 px-2 py-0.5 text-[10px] font-bold text-[var(--text-primary)]">
          {PORTFOLIO_KIND_LABELS[item.kind as PortfolioKind] ?? "پروژه"}
        </span>
        {item.isFeatured && (
          <span className="absolute right-3 top-10 rounded-sm bg-[var(--brand)] px-2 py-0.5 text-[10px] font-bold text-[var(--text-invert)]">
            منتخب
          </span>
        )}
        {/* badge تعداد عکس‌ها — نمایش چندعکسی بودن پروژه */}
        {photoCount > 0 && (
          <span className="absolute bottom-3 left-3 flex items-center gap-1 rounded-full bg-black/55 px-2 py-1 text-[10px] font-bold text-white backdrop-blur-sm">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <rect x="3" y="5" width="18" height="14" rx="2" />
              <circle cx="8.5" cy="10" r="1.5" />
              <path d="m21 15-5-5L5 21" />
            </svg>
            {photoCount === 1 ? "۱ عکس" : `${toFa(photoCount)} عکس`}
          </span>
        )}
      </Link>
      <div className="space-y-2.5 p-5">
        <div className="flex items-center justify-between gap-2">
          <Link href={`/ideas/${item.slug}`} className="u-link text-base font-bold text-[var(--text-primary)]">
            {item.title}
          </Link>
          <span
            aria-hidden
            className="material-symbols text-lg text-[var(--text-tertiary)] transition-transform duration-200 group-hover:-translate-x-1 group-hover:text-[var(--brand)]"
          >
            arrow_back
          </span>
        </div>
        <p className="line-clamp-2 min-h-10 text-xs leading-6 text-[var(--text-secondary)]">{item.summary}</p>
      </div>
    </article>
  );
}
