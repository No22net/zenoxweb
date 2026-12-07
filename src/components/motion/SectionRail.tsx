"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";

/**
 * ریل موییِ سکشن‌ها — نسخه‌ی ۲.۸.
 *
 * یک خط عمودی مویی کنار صفحه که با اسکرول روشن می‌شود و نشان می‌دهد الان در کدام
 * سکشنی. هم‌زبان با هویت ادیتوریال سایت (خطوط مویی، شماره‌ی فارسیِ سکشن‌ها).
 *
 * قواعد فنی:
 *  - کاملاً سمت کلاینت ولی با یک IntersectionObserver ساده؛ هیچ state برای
 *    موقعیت اسکرول نگه نمی‌داریم (فقط «کدام سکشن فعال است») تا هر scroll event
 *    باعث رندر مجدد نشود.
 *  - اگر JS اجرا نشود هیچ اتفاقی نمی‌افتد: ریل خودش در حالت پنهان رندر می‌شود
 *    و فقط با کلاس `rail-ready` (که همین کامپوننت بعد از mount اضافه می‌کند)
 *    ظاهر می‌شود — یعنی بدون JS ریلی وجود ندارد، نه ریلِ خراب.
 *  - `position: fixed` است پس هیچ اثری روی CLS ندارد.
 *  - در prefers-reduced-motion انیمیشن نرفت‌وبرگشتی ندارد.
 */
export default function SectionRail() {
  const [labels, setLabels] = useState<string[]>([]);
  const [active, setActive] = useState(0);

  useEffect(() => {
    const nodes = Array.from(document.querySelectorAll<HTMLElement>("[data-rail]"));
    if (nodes.length < 2) return;
    setLabels(nodes.map((n) => n.dataset.rail ?? ""));

    // توضیح: عمداً از IntersectionObserver استفاده می‌شود نه scroll listener،
    // چون scroll listener با passive هم روی گوشی هزینه‌ی فریم دارد.
    const visible = new Map<number, number>();
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const idx = nodes.indexOf(entry.target as HTMLElement);
          if (idx < 0) continue;
          if (entry.isIntersecting) visible.set(idx, entry.intersectionRatio);
          else visible.delete(idx);
        }
        // فعال‌ترین سکشنِ قابل‌مشاهده؛ اگر هیچ‌کدام نبود (بین دو سکشن) آخرینِ
        // پایین‌تر انتخاب می‌شود تا ریل هیچ‌وقت خالی نماند.
        let best = -1;
        let bestRatio = -1;
        for (const [idx, ratio] of visible) {
          if (ratio > bestRatio) {
            bestRatio = ratio;
            best = idx;
          }
        }
        if (best < 0) best = 0;
        setActive((prev) => (prev === best ? prev : best));
      },
      { rootMargin: "-45% 0px -45% 0px", threshold: [0, 0.25, 0.5, 1] },
    );

    for (const node of nodes) observer.observe(node);
    document.documentElement.classList.add("rail-ready");
    return () => {
      observer.disconnect();
      document.documentElement.classList.remove("rail-ready");
    };
  }, []);

  if (labels.length < 2) return null;

  // نکته‌ی مهم چیدمان: این ریل `position: fixed` است و داخل <main class="pt-fade">
  // رندر می‌شود. انیمیشن pt-fade با fill-mode "both" مقدار transform را نگه می‌دارد،
  // و هر transformِ ناته‌-none روی یک والد، آن را containing block فرزندان fixed
  // می‌کند — یعنی ریل به‌جای گوشه‌ی صفحه، داخل کادر main می‌افتاد. پورتال به body
  // این وابستگی را کلاً حذف می‌کند.
  if (typeof document === "undefined") return null;

  return createPortal(
    <nav className="section-rail" aria-hidden="true">
      <span className="section-rail-line" />
      {labels.map((label, i) => (
        <span
          key={`${label}-${i}`}
          className={`section-rail-dot${i === active ? " is-active" : ""}`}
          data-label={label}
        />
      ))}
    </nav>,
    document.body,
  );
}