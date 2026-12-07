"use client";

import { useEffect, useRef, useState } from "react";
import { toFa } from "@/lib/format";

/**
 * نسخه ۲.۶ — فرمت عدد انیمیشن با ارقام فارسی (قاعده‌ی مالک: همه‌ی اعداد سایت
 * فارسی باشند). جداکننده‌ی هزارگان هم به جداکننده‌ی فارسی (٬) تبدیل می‌شود.
 */
function faFormat(value: number, decimals: number): string {
  const formatted = new Intl.NumberFormat("en-US", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(value);
  return toFa(formatted).replace(/,/g, "٬");
}

/**
 * شمارش نرم اعداد — نسخه ۲.۳ بدون کتابخانه‌ی motion.
 *
 * قبلاً با useInView + useSpring از motion/react کار می‌کرد؛ الان فقط از
 * IntersectionObserver مرورگر و requestAnimationFrame استفاده می‌کند —
 * همان حس شمارش نرم با چند ده خط، بدون هیچ وابستگی.
 *
 * متن ورودی معمولاً از توابع toman()/num() این پروژه می‌آید که اعداد را با
 * جداکننده‌ی هزارگان فرمت می‌کنند؛ الگو هم کاما و هم اعشار را جزو عدد می‌گیرد.
 */
export function AnimatedCounter({ text }: { text: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [started, setStarted] = useState(false);

  const match = text.match(/(-?[\d,]*\d(?:\.\d+)?)/);
  const rawNumber = match ? match[1] : null;
  const target = rawNumber ? parseFloat(rawNumber.replace(/,/g, "")) : null;
  const hasDecimal = rawNumber?.includes(".") ?? false;
  const decimals = hasDecimal ? (rawNumber!.split(".")[1]?.length ?? 0) : 0;
  const prefix = match ? text.slice(0, match.index) : "";
  const suffix = match ? text.slice((match.index ?? 0) + match[0].length) : "";

  // شروع شمارش وقتی عدد وارد viewport می‌شود — فقط یک‌بار
  useEffect(() => {
    if (started || target === null) return;
    const el = ref.current;
    if (!el) return;
    if (typeof IntersectionObserver === "undefined") {
      setStarted(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          observer.disconnect();
          setStarted(true);
        }
      },
      { rootMargin: "-40px" },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [started, target]);

  // انیمیشن شمارش از ۰ تا هدف — با rAF، بدون spring
  useEffect(() => {
    if (!started || target === null || !ref.current) return;
    const reduced =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches &&
      new URLSearchParams(window.location.search).get("motion") !== "1";
    if (reduced) return;

    const duration = 1400;
    const startTime = performance.now();
    let raf = 0;
    const tick = (now: number) => {
      const progress = Math.min(1, (now - startTime) / duration);
      // easeOutCubic — پایان نرم
      const eased = 1 - Math.pow(1 - progress, 3);
      const value = target * eased;
      const formatted = faFormat(value, decimals);
      if (ref.current) ref.current.textContent = `${prefix}${formatted}${suffix}`;
      if (progress < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [started, target, decimals, prefix, suffix]);

  return (
    <span ref={ref}>
      {/* خروجی همیشه یک شکل رندر می‌شود (متن نهایی) تا mismatch هیدریشن رخ ندهد */}
      {text}
    </span>
  );
}
