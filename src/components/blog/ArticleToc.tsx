"use client";

import { useEffect, useRef, useState } from "react";
import type { BlogHeadingAnchor } from "@/lib/blog-blocks";
import { toFa } from "@/lib/format";

/**
 * ریل فهرست مطالب در حاشیه‌ی مقاله (فقط دسکتاپ).
 *
 * فهرست خودکار از بلوک‌های «تیتر» که ادمین در ویرایشگر چیده است ساخته می‌شود.
 * این ریل «حاشیه‌ی مقاله» است: بخش فعال را هم‌زمان با اسکرول نشان می‌دهد.
 *
 * ── نسخه ۳.۳ — پوشش کامل مقاله‌های بلند ──
 * قبلاً فهرست در `blogHeadingAnchors` روی ۲۴ تیتر قطع می‌شد و ریل هم ارتفاع
 * محدودی نداشت؛ نتیجه این بود که مقاله‌ی بلند، ادامه‌ی خودش را در فهرست
 * نداشت و فهرست بلند از پایین صفحه بیرون می‌زد. حالا:
 *  - سقف تیترها در lib/blog-blocks.ts برداشته شد (۲۰۰ = نگهبان داده‌ی خراب)،
 *  - خودِ ریل یک ناحیه‌ی اسکرول‌دار کوتاه‌تر از viewport است (کلاس `toc-rail`)،
 *  - آیتم فعال خودکار داخل همان ناحیه دیده می‌شود (بدون تکان‌دادن صفحه)،
 *  - شمارنده‌ی «بخش ۳ از ۱۸» اندازه‌ی فهرست را نشان می‌دهد.
 *
 * قواعد فنی (هم‌سو با بقیه‌ی موشن سایت):
 *  - ردیابی بخش فعال با IntersectionObserver است، نه scroll listener؛ هر
 *    اسکرول یک رندر React نمی‌سازد.
 *  - خودِ ریل یک <nav> ایستاست: بدون جاوااسکریپت هم فهرست و لینک‌ها کامل
 *    کار می‌کنند؛ تنها چیزی که JS اضافه می‌کند برجسته‌شدن بخش فعال است.
 *  - نمایش/پنهان‌شدن بریک‌پوینت روی والد (aside) انجام می‌شود، نه این‌جا.
 *  - نسخه‌ی موبایل ArticleTocInline است (سروری، بدون JS).
 */
export default function ArticleToc({
  items,
  label = "در این مقاله",
}: {
  items: BlogHeadingAnchor[];
  label?: string;
}) {
  const [active, setActive] = useState<string>(items[0]?.id ?? "");
  const railRef = useRef<HTMLDivElement | null>(null);
  /** وابستگی پایدار: آرایه‌ی props در هر رندر والد هویت تازه می‌گیرد */
  const key = items.map((i) => i.id).join(",");

  useEffect(() => {
    if (!key) return;
    const nodes = key
      .split(",")
      .map((id) => document.getElementById(id))
      .filter((n): n is HTMLElement => Boolean(n));
    if (nodes.length === 0) return;
    if (!("IntersectionObserver" in window)) return;

    const visible = new Map<string, number>();
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const el = entry.target as HTMLElement;
          if (entry.isIntersecting) visible.set(el.id, entry.intersectionRatio);
          else visible.delete(el.id);
        }
        let best = "";
        let bestRatio = -1;
        for (const [id, ratio] of visible) {
          if (ratio > bestRatio) {
            bestRatio = ratio;
            best = id;
          }
        }
        if (best) setActive((prev) => (prev === best ? prev : best));
      },
      // نوار باریکی در میانه‌ی صفحه: تیتری فعال است که در این نوار باشد.
      { rootMargin: "-25% 0px -60% 0px", threshold: [0, 0.25, 0.5, 1] },
    );

    for (const node of nodes) observer.observe(node);
    return () => {
      observer.disconnect();
    };
  }, [key]);

  /**
   * نگه‌داشتن آیتم فعال داخل ناحیه‌ی اسکرولِ ریل.
   * عمداً `scrollIntoView` استفاده نمی‌شود: آن تابع می‌تواند صفحه را هم
   * جابه‌جا کند و خواننده وسط مقاله «پرش» می‌بیند. این‌جا فقط scrollTop خودِ
   * ریل تغییر می‌کند و اگر فهرست کوتاه باشد هیچ کاری انجام نمی‌شود.
   */
  useEffect(() => {
    const rail = railRef.current;
    if (!rail || !active) return;
    if (rail.scrollHeight <= rail.clientHeight + 4) return;
    const item = rail.querySelector<HTMLElement>(`[data-toc-id="${active}"]`);
    if (!item) return;
    const top = item.offsetTop;
    const bottom = top + item.offsetHeight;
    const padding = 16;
    const smooth =
      typeof window.matchMedia === "function" &&
      !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const behavior: ScrollBehavior = smooth ? "smooth" : "auto";
    if (top < rail.scrollTop + padding) {
      rail.scrollTo({ top: Math.max(0, top - padding), behavior });
    } else if (bottom > rail.scrollTop + rail.clientHeight - padding) {
      rail.scrollTo({ top: bottom - rail.clientHeight + padding, behavior });
    }
  }, [active]);

  if (items.length < 2) return null;

  const activeIndex = items.findIndex((item) => item.id === active);

  return (
    <nav
      ref={railRef}
      aria-label="فهرست مطالب"
      className="toc-rail sticky top-24 mt-2 max-h-[calc(100vh-8rem)] overflow-y-auto overscroll-contain border-r border-[var(--border-subtle)] pr-4"
    >
      <p className="mb-1 text-[11px] font-bold text-[var(--text-tertiary)]">{label}</p>
      <p className="mb-3 text-[10px] text-[var(--text-tertiary)]">
        {items.length > 1 && activeIndex >= 0
          ? `بخش ${toFa(activeIndex + 1)} از ${toFa(items.length)}`
          : `${toFa(items.length)} بخش`}
      </p>
      <ul className="space-y-2.5 pb-3">
        {items.map((item) => (
          <li key={item.id} className={item.level === 3 ? "pr-4" : ""}>
            <a
              href={`#${item.id}`}
              data-toc-id={item.id}
              aria-current={active === item.id ? "true" : undefined}
              className={`block text-[12px] leading-6 transition-colors ${
                active === item.id
                  ? "font-bold text-[var(--brand)]"
                  : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              }`}
            >
              {item.text}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}
