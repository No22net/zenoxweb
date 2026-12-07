"use client";

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";

/**
 * صفحات این پروژه Server Component هستند و مستقیم از دیتابیس می‌خوانند —
 * یعنی هر بار صفحه باز/رفرش/navigate شود داده‌ی تازه می‌آید («سرور همیشه
 * پویاست»)، اما اگر کاربر همان صفحه را باز نگه‌دارد (مثلا لیست سفارش‌ها) و
 * یک سفارش جدید بیاید، بدون این کامپوننت چیزی خودکار تغییر نمی‌کند.
 *
 * این کامپوننت هر `intervalMs` میلی‌ثانیه یک‌بار `router.refresh()` را صدا
 * می‌زند — که فقط داده‌ی سرور را دوباره می‌خواند و DOM را diff می‌کند
 * (نه یک reload کامل صفحه)، پس اسکرول، فوکوس فیلدهای فرم، و state کلاینتی
 * (مثل باز/بسته بودن یک منو) از دست نمی‌رود.
 *
 * فقط وقتی تب مرورگر در پیش‌زمینه و فعال است رفرش می‌کند (با
 * document.visibilityState) — تا وقتی کاربر روی این تب نیست یا کامپیوتر در
 * حالت خواب است، درخواست اضافه به سرور زده نمی‌شود.
 */
export default function LivePoller({ intervalMs = 15_000 }: { intervalMs?: number }) {
  const router = useRouter();
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    const tick = () => {
      if (document.visibilityState === "visible") {
        router.refresh();
      }
    };

    intervalRef.current = setInterval(tick, intervalMs);

    // وقتی کاربر به این تب برمی‌گردد (مثلا بعد از سوییچ به تب دیگر)، بلافاصله
    // یک رفرش فوری بزن تا داده معطل تیک بعدی نماند.
    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") router.refresh();
    };
    document.addEventListener("visibilitychange", onVisibilityChange);

    return () => {
      if (intervalRef.current) clearInterval(intervalRef.current);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [router, intervalMs]);

  return null;
}
