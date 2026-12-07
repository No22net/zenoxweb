"use client";

import { useCallback, useEffect, useRef, useState } from "react";

export type LightboxImage = { url: string; caption?: string };

/**
 * لایت‌باکس مشترک سایت — نسخه ۲.۵.
 *
 * تصمیم مالک: «وقتی فرد زوم کرد عکس وسط صفحه نمایش داده بشه، نه اینکه نصفش
 * بپره». این موتور واحد جایگزین دو پیاده‌سازی تکراری قبلی (ImageGallery و
 * HeroGallery) شد و دو تضمین مهم دارد:
 *  ۱) تصویر همیشه با flex center در وسط ویوپورت رندر می‌شود (fixed inset-0) —
 *     زوم از مرکز تصویر اعمال می‌شود، پس وسط تصویر وسط صفحه می‌ماند.
 *  ۲) درگ با clamp محدود می‌شود تا تصویر هرگز کامل از صفحه بیرون نپرد؛ حداقل
 *     نیمی از تصویر همیشه در دید است.
 *
 * امکانات: زوم چرخ موس/پینچ/دابل‌کلیک، درگ، ناوبری با دکمه/کیبورد/سوایپ،
 * قفل اسکرول پس‌زمینه، شمارنده و کپشن.
 */
export default function Lightbox({
  images,
  index,
  onClose,
  onNavigate,
}: {
  images: LightboxImage[];
  /** ایندکس تصویر فعال (کنترل‌شده از والد) */
  index: number;
  onClose: () => void;
  /** ناوبری کنترل‌شده — والد ایندکس جدید را ست می‌کند */
  onNavigate: (nextIndex: number) => void;
}) {
  const total = images.length;
  const current = images[index] ?? images[0];

  const showPrev = useCallback(() => onNavigate((index - 1 + total) % total), [index, total, onNavigate]);
  const showNext = useCallback(() => onNavigate((index + 1) % total), [index, total, onNavigate]);

  /* --------------------------- موتور زوم --------------------------- */
  const [scale, setScale] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const dragState = useRef<{ startX: number; startY: number; baseX: number; baseY: number } | null>(null);
  const pinchState = useRef<{ baseDist: number; baseScale: number } | null>(null);
  const swipeState = useRef<{ startX: number } | null>(null);
  const [dragging, setDragging] = useState(false);

  const reset = useCallback(() => {
    setScale(1);
    setOffset({ x: 0, y: 0 });
  }, []);

  // با تغییر تصویر، زوم/جابه‌جایی ریست شود
  useEffect(() => {
    reset();
  }, [index, reset]);

  // جلوگیری از زوم صفحه‌ی مرورگر + قفل اسکرول پس‌زمینه + کیبورد
  useEffect(() => {
    const prevent = (e: Event) => e.preventDefault();
    document.addEventListener("gesturestart", prevent as EventListener);
    document.addEventListener("wheel", prevent, { passive: false });
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
      if (e.key === "ArrowLeft") showNext(); // در RTL چپ = بعدی
      if (e.key === "ArrowRight") showPrev();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("gesturestart", prevent as EventListener);
      document.removeEventListener("wheel", prevent);
      window.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = prevOverflow;
    };
  }, [onClose, showNext, showPrev]);

  const zoomAt = (deltaY: number) => {
    setScale((s) => {
      const next = Math.min(6, Math.max(1, s * (deltaY < 0 ? 1.2 : 1 / 1.2)));
      if (next === 1) setOffset({ x: 0, y: 0 });
      return next;
    });
  };

  /** نگه داشتن تصویر داخل صفحه — حداکثر جابه‌جایی نصف ویوپورت */
  const clampOffset = (x: number, y: number) => ({
    x: Math.min(window.innerWidth / 2, Math.max(-window.innerWidth / 2, x)),
    y: Math.min(window.innerHeight / 2, Math.max(-window.innerHeight / 2, y)),
  });

  const touchDist = (t: { [k: number]: { clientX: number; clientY: number } }) =>
    Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);

  const onTouchStart = (e: React.TouchEvent) => {
    if (e.touches.length === 2) {
      pinchState.current = { baseDist: touchDist(e.touches), baseScale: scale };
      swipeState.current = null;
    } else if (e.touches.length === 1 && scale === 1 && total > 1) {
      swipeState.current = { startX: e.touches[0].clientX };
    }
  };
  const onTouchMove = (e: React.TouchEvent) => {
    if (e.touches.length === 2 && pinchState.current) {
      const next = Math.min(6, Math.max(1, (touchDist(e.touches) / pinchState.current.baseDist) * pinchState.current.baseScale));
      setScale(next);
      if (next === 1) setOffset({ x: 0, y: 0 });
    }
  };
  const onTouchEnd = (e: React.TouchEvent) => {
    if (e.touches.length < 2) pinchState.current = null;
    // سوایپ افقی برای ناوبری (فقط در زوم ۱)
    if (swipeState.current && scale === 1 && total > 1) {
      const endX = e.changedTouches[0]?.clientX ?? swipeState.current.startX;
      const dx = endX - swipeState.current.startX;
      if (Math.abs(dx) > 48) {
        if (dx < 0) showNext(); // در RTL سوایپ به چپ = بعدی
        else showPrev();
      }
      swipeState.current = null;
    }
  };

  const onPointerDown = (e: React.PointerEvent) => {
    (e.target as Element).setPointerCapture?.(e.pointerId);
    dragState.current = { startX: e.clientX, startY: e.clientY, baseX: offset.x, baseY: offset.y };
    setDragging(true);
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const st = dragState.current;
    if (!st) return;
    if (scale > 1) {
      setOffset(clampOffset(st.baseX + (e.clientX - st.startX), st.baseY + (e.clientY - st.startY)));
    }
  };
  const onPointerUp = () => {
    dragState.current = null;
    setDragging(false);
  };

  if (!current) return null;

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-black/92"
      onClick={(e) => {
        if (e.target === e.currentTarget && scale === 1) onClose();
      }}
      onWheel={(e) => zoomAt(e.deltaY)}
      onTouchStart={onTouchStart}
      onTouchMove={onTouchMove}
      onTouchEnd={onTouchEnd}
      role="dialog"
      aria-modal="true"
      aria-label="نمایش تصویر در اندازه‌ی کامل"
      style={{ touchAction: "none" }}
    >
      {/* دکمه‌ی بستن */}
      <button
        onClick={onClose}
        aria-label="بستن"
        className="absolute top-4 left-4 z-10 grid h-10 w-10 place-items-center rounded-full bg-white/10 text-white backdrop-blur transition hover:bg-white/20"
      >
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
          <line x1="18" y1="6" x2="6" y2="18" />
          <line x1="6" y1="6" x2="18" y2="18" />
        </svg>
      </button>

      {/* دکمه‌های ناوبری */}
      {total > 1 && (
        <>
          <button
            onClick={(e) => {
              e.stopPropagation();
              showPrev();
            }}
            aria-label="تصویر قبلی"
            className="absolute right-2 top-1/2 z-10 grid h-11 w-11 -translate-y-1/2 place-items-center rounded-full bg-white/10 text-white backdrop-blur transition hover:bg-white/20 sm:right-6"
          >
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
              <polyline points="9 18 15 12 9 6" />
            </svg>
          </button>
          <button
            onClick={(e) => {
              e.stopPropagation();
              showNext();
            }}
            aria-label="تصویر بعدی"
            className="absolute left-2 top-1/2 z-10 grid h-11 w-11 -translate-y-1/2 place-items-center rounded-full bg-white/10 text-white backdrop-blur transition hover:bg-white/20 sm:left-6"
          >
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
              <polyline points="15 18 9 12 15 6" />
            </svg>
          </button>
        </>
      )}

      {/* تصویر — همیشه وسط ویوپورت (flex center + transform-origin مرکز) */}
      <figure className="m-auto flex max-h-full flex-col items-center p-4" onClick={(e) => e.stopPropagation()}>
        <div className="overflow-hidden rounded-xl" style={{ maxWidth: "92vw" }}>
          {/* eslint-disable-next-line @next/next/no-img-element -- عکس آپلودی با ابعاد متغیر؛ next/image بدون ابعاد صریح مناسب لایت‌باکس نیست */}
          <img
            src={current.url}
            alt={current.caption || "تصویر"}
            draggable={false}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={onPointerUp}
            onDoubleClick={() => (scale === 1 ? setScale(2.5) : reset())}
            className={`max-h-[78vh] max-w-[92vw] select-none object-contain shadow-2xl transition-transform duration-150 ${
              dragging ? "cursor-grabbing" : scale > 1 ? "cursor-grab" : "cursor-zoom-in"
            }`}
            style={{
              transform: `translate(${offset.x}px, ${offset.y}px) scale(${scale})`,
              transition: dragging ? "none" : undefined,
            }}
          />
        </div>
        <figcaption className="mt-3 flex w-full flex-wrap items-center justify-between gap-2">
          {total > 1 && (
            <span className="rounded-full bg-white/10 px-3 py-1 text-xs font-bold text-white">
              {index + 1} / {total}
            </span>
          )}
          {current.caption && <span className="truncate text-xs text-white/85">{current.caption}</span>}
        </figcaption>
        <p className="mt-1.5 text-[11px] text-white/60">
          زوم: چرخ موس / پینچ / دابل‌کلیک — جابه‌جایی: درگ — بازگشت: دابل‌کلیک
        </p>
      </figure>
    </div>
  );
}
