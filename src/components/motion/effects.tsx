"use client";

import { useEffect, useRef, useState } from "react";

/**
 * افکت‌های سراسری صفحه — نسخه ۳.۲
 *
 * قبلاً دو فایل/دو dynamic import جدا بودند (ScrollProgress + CursorDot) که
 * هر دو در layout سایت لود می‌شدند. چون هم‌زمان و هم‌مخاطب‌اند، در یک ماژول
 * جمع شده‌اند: یک chunk کمتر، همان رفتار.
 *
 * هر دو:
 *  • بدون کتابخانه و فقط با rAF + lerp
 *  • حلقه را وقتی به هدف رسید متوقف می‌کنند (باتری/CPU)
 *  • روی prefers-reduced-motion رندر نمی‌شوند
 */

/** نوار پیشرفت اسکرول — خط ۲ پیکسلی بالای صفحه (RTL: از راست پر می‌شود). */
export function ScrollProgress() {
  const [enabled, setEnabled] = useState(false);
  const barRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced) return;
    setEnabled(true);
  }, []);

  useEffect(() => {
    if (!enabled) return;
    let target = 0;
    let current = 0;
    let raf = 0;
    let running = false;

    const schedule = () => {
      if (running) return;
      running = true;
      raf = requestAnimationFrame(tick);
    };

    const onScroll = () => {
      const max = document.documentElement.scrollHeight - window.innerHeight;
      target = max > 0 ? Math.min(1, window.scrollY / max) : 0;
      schedule();
    };

    const tick = () => {
      current += (target - current) * 0.2;
      if (Math.abs(target - current) < 0.001) {
        current = target;
        if (barRef.current) barRef.current.style.transform = `scaleX(${current})`;
        running = false;
        return;
      }
      if (barRef.current) barRef.current.style.transform = `scaleX(${current})`;
      raf = requestAnimationFrame(tick);
    };

    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      cancelAnimationFrame(raf);
      running = false;
    };
  }, [enabled]);

  if (!enabled) return null;
  return <div ref={barRef} aria-hidden className="scroll-progress w-full" style={{ transform: "scaleX(0)" }} />;
}

/** کرسر سفارشی — نقطه‌ی نیلی + حلقه‌ی دنبال‌کننده، فقط روی pointer:fine. */
export function CursorDot() {
  const [enabled, setEnabled] = useState(false);
  const dotRef = useRef<HTMLDivElement>(null);
  const ringRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const fine = window.matchMedia("(pointer: fine)").matches;
    const reduced =
      window.matchMedia("(prefers-reduced-motion: reduce)").matches &&
      new URLSearchParams(window.location.search).get("motion") !== "1";
    if (!fine || reduced) return;
    setEnabled(true);
  }, []);

  useEffect(() => {
    if (!enabled) return;
    let mx = -100;
    let my = -100;
    let dotX = -100;
    let dotY = -100;
    let ringX = -100;
    let ringY = -100;
    let active = false;
    let raf = 0;
    let running = false;

    const schedule = () => {
      if (running) return;
      running = true;
      raf = requestAnimationFrame(tick);
    };

    const onMove = (e: MouseEvent) => {
      mx = e.clientX;
      my = e.clientY;
      const target = e.target as HTMLElement | null;
      active = Boolean(target?.closest("a, button, [role='button'], input, select, textarea, label"));
      schedule();
    };

    const tick = () => {
      dotX += (mx - dotX) * 0.9;
      dotY += (my - dotY) * 0.9;
      ringX += (mx - ringX) * 0.18;
      ringY += (my - ringY) * 0.18;
      if (dotRef.current) {
        dotRef.current.style.transform = `translate(${dotX}px, ${dotY}px)`;
        dotRef.current.style.opacity = active ? "1" : "0.8";
      }
      if (ringRef.current) {
        ringRef.current.style.transform = `translate(${ringX}px, ${ringY}px) scale(${active ? 1.5 : 1})`;
        ringRef.current.style.opacity = active ? "0.75" : "0.4";
      }
      const settled =
        Math.abs(mx - dotX) < 0.2 &&
        Math.abs(my - dotY) < 0.2 &&
        Math.abs(mx - ringX) < 0.2 &&
        Math.abs(my - ringY) < 0.2;
      if (settled) {
        running = false;
        return;
      }
      raf = requestAnimationFrame(tick);
    };

    window.addEventListener("mousemove", onMove, { passive: true });
    schedule();
    return () => {
      window.removeEventListener("mousemove", onMove);
      cancelAnimationFrame(raf);
      running = false;
    };
  }, [enabled]);

  if (!enabled) return null;

  return (
    <>
      <div ref={dotRef} aria-hidden className="cursor-dot" style={{ top: 0, left: 0 }} />
      <div ref={ringRef} aria-hidden className="cursor-ring" style={{ top: 0, left: 0 }} />
    </>
  );
}

/** یک dynamic import برای هر دو افکت. */
export default function PageEffects() {
  return (
    <>
      <ScrollProgress />
      <CursorDot />
    </>
  );
}
