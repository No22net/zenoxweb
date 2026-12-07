"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";

/**
 * ردیابی سبک بازدید (فاز ۴):
 * - هر مسیر عمومی یک POST به /api/track با مسیر + رفرر + شناسه‌ی بازدیدکننده
 * - شناسه‌ی بازدیدکننده: UUID تصادفی در localStorage + کوکی یک‌ساله zvx_v
 *   (بدون هیچ داده‌ی شخصی؛ فقط برای تفکیک بازدیدکننده‌ی یکتا و جدید/بازگشتی)
 * - پالس زنده: هر ۶۰ ثانیه یک beacon کوچک برای شمارنده‌ی «بازدیدکننده‌ی زنده»
 */
function getVisitorId(): string {
  try {
    let vid = localStorage.getItem("zvx_vid");
    if (!vid) {
      vid = crypto.randomUUID();
      localStorage.setItem("zvx_vid", vid);
    }
    document.cookie = `zvx_v=${encodeURIComponent(vid)}; path=/; max-age=31536000; samesite=lax`;
    return vid;
  } catch {
    return "";
  }
}

export default function VisitTracker() {
  const pathname = usePathname();

  useEffect(() => {
    if (!pathname) return;
    const vid = getVisitorId();
    const controller = new AbortController();
    fetch("/api/track", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ path: pathname, ref: document.referrer || undefined, vid }),
      signal: controller.signal,
    }).catch(() => undefined);
    return () => controller.abort();
  }, [pathname]);

  useEffect(() => {
    // فقط در صفحات عمومی (خارج از /admin) پالس زنده بفرست
    if (!pathname || pathname.startsWith("/admin")) return;
    const vid = getVisitorId();
    const send = () =>
      fetch("/api/track", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ path: pathname, vid, v: true }),
        keepalive: true,
      }).catch(() => undefined);
    send();
    const timer = setInterval(send, 60_000);
    return () => clearInterval(timer);
  }, [pathname]);

  return null;
}
