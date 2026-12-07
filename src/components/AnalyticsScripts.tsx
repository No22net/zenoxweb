"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";

import { GTM_ID, isTrackingExcluded } from "@/lib/tracking";

/**
 * بارگذاری GTM روی صفحات عمومی — بدون تگ مستقیم Clarity.
 *
 * چرا کلاینتی و نه داخل HTML سرور؟
 *  - پوسته‌ی عمومی با ISR/CDN کش می‌شود؛ اسکریپت اضافه در HTML کش‌شده یعنی
 *    هر تغییر تنظیمات تا انقضای کش دیده نمی‌شود.
 *  - مسیرهای حساس (/admin، /account، پرداخت و …) CSP سخت‌گیرانه با nonce
 *    دارند؛ GTM در آن‌ها با تگ‌های inline خودش بلاک می‌شد. این‌جا قبل از
 *    تزریق، مسیر بررسی می‌شود و اصلاً سوار نمی‌شود.
 *
 * Clarity از داخل همین کانتینر GTM نصب می‌شود. پیش از روشن‌شدن GTM، فیلدهای
 * حساس با data-clarity-mask علامت می‌خورند تا وقتی تگ Clarity اجرا شد،
 * مقدار رمز/ایمیل/تلفن/آدرس در recording ثبت نشود.
 */

const SENSITIVE_SELECTOR = [
  'input[type="password"]',
  'input[type="email"]',
  'input[type="tel"]',
  'input[name*="phone" i]',
  'input[name*="mobile" i]',
  'input[name*="email" i]',
  'input[name*="name" i]',
  'input[name*="national" i]',
  'input[name*="card" i]',
  'input[name*="postal" i]',
  'textarea[name*="message" i]',
  'textarea[name*="address" i]',
  'textarea[name*="description" i]',
  '[contenteditable="true"]',
].join(",");

/** علامت‌گذاری فیلدهای حساس برای Clarity — بدون وابستگی به لودشدن Clarity. */
function maskSensitiveFields(): void {
  document.querySelectorAll<HTMLElement>(SENSITIVE_SELECTOR).forEach((element) => {
    element.setAttribute("data-clarity-mask", "true");
  });
}

export default function AnalyticsScripts() {
  const pathname = usePathname();

  useEffect(() => {
    // فقط production؛ اجرای محلی نباید آمار واقعی را آلوده کند.
    if (process.env.NODE_ENV !== "production") return;
    if (!GTM_ID) return;
    if (!pathname || isTrackingExcluded(pathname)) return;

    // اول ماسک، بعد GTM: تگ Clarity داخل GTM ممکن است بلافاصله اجرا شود.
    maskSensitiveFields();

    let cancelled = false;
    let idleId: number | undefined;
    let timeoutId: number | undefined;

    const inject = () => {
      if (cancelled) return;
      // مسیر ممکن است بین زمان‌بندی و اجرا عوض شده باشد (ناوبری کلاینتی).
      if (isTrackingExcluded(window.location.pathname)) return;
      if (document.querySelector('script[data-zenox-gtm="1"]')) return;

      const holder = window as unknown as { dataLayer?: unknown[] };
      holder.dataLayer = holder.dataLayer || [];
      holder.dataLayer.push({ "gtm.start": Date.now(), event: "gtm.js" });

      const script = document.createElement("script");
      script.async = true;
      script.src = `https://www.googletagmanager.com/gtm.js?id=${encodeURIComponent(GTM_ID)}`;
      script.dataset.zenoxGtm = "1";
      document.head.appendChild(script);
    };

    const schedule = () => {
      if (cancelled) return;
      if (typeof window.requestIdleCallback === "function") {
        idleId = window.requestIdleCallback(inject, { timeout: 2500 });
      } else {
        timeoutId = window.setTimeout(inject, 1200);
      }
    };

    // GTM/Clarity بعد از load و در زمان بیکاری سوار می‌شوند؛ این دو اسکریپت
    // سنگین‌ترین بخش JS خارجی هستند و نباید با LCP/TBT رقابت کنند.
    if (document.readyState === "complete") {
      schedule();
    } else {
      const onLoad = () => schedule();
      window.addEventListener("load", onLoad, { once: true });
      return () => {
        cancelled = true;
        window.removeEventListener("load", onLoad);
        if (idleId !== undefined && typeof window.cancelIdleCallback === "function") window.cancelIdleCallback(idleId);
        if (timeoutId !== undefined) window.clearTimeout(timeoutId);
      };
    }

    return () => {
      cancelled = true;
      if (idleId !== undefined && typeof window.cancelIdleCallback === "function") window.cancelIdleCallback(idleId);
      if (timeoutId !== undefined) window.clearTimeout(timeoutId);
    };
  }, [pathname]);

  return null;
}
