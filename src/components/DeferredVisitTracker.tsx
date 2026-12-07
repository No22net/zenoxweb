"use client";

import { useEffect, useState } from "react";
import dynamic from "next/dynamic";

// نسخه ۳.۵ — ردیاب بازدید به‌جای mount در اولین هیدریشن، بعد از `load` و در
// زمان بیکاری مرورگر سوار می‌شود. دو درخواست POST آن (بازدید + پالس زنده) با
// تصویر LCP و فونت‌های اولیه رقابت نمی‌کنند. رفتار ردیابی عوض نشده؛ فقط
// چند صد میلی‌ثانیه دیرتر اجرا می‌شود.
const VisitTracker = dynamic(() => import("@/components/VisitTracker"), { ssr: false });

export default function DeferredVisitTracker() {
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const mount = () => {
      const run = () => {
        if (!cancelled) setReady(true);
      };
      if (typeof window.requestIdleCallback === "function") {
        window.requestIdleCallback(run, { timeout: 2500 });
      } else {
        window.setTimeout(run, 400);
      }
    };
    if (document.readyState === "complete") mount();
    else window.addEventListener("load", mount, { once: true });
    return () => {
      cancelled = true;
      window.removeEventListener("load", mount);
    };
  }, []);

  return ready ? <VisitTracker /> : null;
}
