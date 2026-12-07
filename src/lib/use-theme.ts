"use client";

import { useEffect, useState } from "react";

/**
 * برای اکثر کامپوننت‌ها کلاس‌های dark: کافی است. اما کتابخانه‌هایی مثل
 * Recharts رنگ را از طریق props جاوااسکریپتی (stroke, fill) می‌گیرند، نه
 * کلاس CSS — این‌ها باید واقعاً بدانند تم فعلی چیست. این هوک همان
 * data-theme روی <html> را می‌خواند (همان attribute ای که ThemeToggle و
 * اسکریپت ضدفلاش در layout.tsx تنظیم می‌کنند) و با MutationObserver به
 * تغییرات لحظه‌ای toggle هم گوش می‌دهد.
 */
export function useTheme(): "light" | "dark" {
  const [theme, setTheme] = useState<"light" | "dark">("light");

  useEffect(() => {
    const read = () => (document.documentElement.getAttribute("data-theme") === "dark" ? "dark" : "light");
    setTheme(read());

    const observer = new MutationObserver(() => setTheme(read()));
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    return () => observer.disconnect();
  }, []);

  return theme;
}
