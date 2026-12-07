"use client";

import { useEffect, useState } from "react";
import Icon from "./Icon";

type Theme = "light" | "dark";

const STORAGE_KEY = "zenoxweb-theme";
/** کوکی تم — یک سال. با localStorage فرقش اینه که سرور هم می‌خواندش تا
 *  data-theme را در اولین رندر HTML روی <html> بگذارد؛ یعنی حتی مرورگرهایی
 *  که localStorage را محدود/پاک می‌کنند (حالت خصوصی، تنظیمات سخت‌گیرانه،
 *  پاک‌کردن خودکار site data و ...) تم‌شان با رفرش حفظ می‌شود. */
const THEME_COOKIE = "zenox_theme";

function persistTheme(theme: Theme) {
  try {
    window.localStorage.setItem(STORAGE_KEY, theme);
  } catch {
    /* localStorage در دسترس نیست (حالت خصوصی و ...) — کوکی کافی است */
  }
  // کوکی first-party؛ httpOnly لازم نیست (غیرحساس است) و جاوااسکریپت هم باید
  // بتواند بنویسد. sameSite=Lax + secure فقط روی HTTPS — الگوی همان کوکی سشن.
  document.cookie = `${THEME_COOKIE}=${theme}; path=/; max-age=${60 * 60 * 24 * 365}; samesite=lax${
    window.location.protocol === "https:" ? "; secure" : ""
  }`;
}

/**
 * دکمه‌ی تعویض روشن/تاریک. منطق پیش‌فرض (کوکی → localStorage → سیستم) در یک
 * اسکریپت inline در src/app/layout.tsx اجرا می‌شود تا فلاش نور لحظه‌ای موقع
 * لود صفحه رخ ندهد؛ این کامپوننت فقط state فعلی را از data-theme روی <html>
 * می‌خواند و با کلیک آن را toggle می‌کند (و در کوکی + localStorage ذخیره می‌کند).
 *
 * نسخه ۳.۱ — تغییر تم در مرورگرهای پشتیبان با View Transition بومی انجام
 * می‌شود (cross-fade کوتاه) و در بقیه دقیقاً مثل قبل کار می‌کند.
 */
export default function ThemeToggle({ className = "" }: { className?: string }) {
  // مقدار اولیه از خود DOM خوانده می‌شود (نه از localStorage مستقیم) چون تا
  // این لحظه data-theme از قبل توسط اسکریپت inline روی <html> ست شده است —
  // این‌جا فقط با آن هماهنگ می‌شویم، نه اینکه دوباره تصمیم بگیریم.
  const [theme, setTheme] = useState<Theme>("light");

  useEffect(() => {
    const current = document.documentElement.getAttribute("data-theme");
    setTheme(current === "dark" ? "dark" : "light");
  }, []);

  const toggle = () => {
    const next: Theme = theme === "dark" ? "light" : "dark";
    const apply = () => {
      document.documentElement.setAttribute("data-theme", next);
      persistTheme(next);
      setTheme(next);
    };
    // نسخه ۳.۱ — View Transition بومی برای عوض‌کردن تم: در مرورگرهایی که
    // `document.startViewTransition` دارند، تغییر تم با یک cross-fade کوتاه
    // (۲۴۰ms، در globals.css) انجام می‌شود — همان حس پولیش‌شده‌ای که چرخش
    // ناگهانی رنگ‌ها ندارد. در مرورگرهای قدیمی/بدون پشتیبانی و در
    // prefers-reduced-motion، بدون هیچ تفاوتی سریع اجرا می‌شود (fallback).
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const startViewTransition = (
      document as Document & {
        startViewTransition?: (cb: () => void) => { finished: Promise<void> };
      }
    ).startViewTransition?.bind(document);
    if (startViewTransition && !reduced) {
      try {
        startViewTransition(apply);
        return;
      } catch {
        // اگر مرورگر وسط کار خطا داد، مسیر معمولی زیر ادامه می‌دهد
      }
    }
    apply();
  };

  return (
    <button
      type="button"
      onClick={toggle}
      title={theme === "dark" ? "حالت روز" : "حالت شب"}
      className={`btn btn-ghost btn-nav-icon ${className}`}
    >
      {/* نام دسترس‌پذیر از متن sr-only می‌آید، نه aria-label: آیکون Material
          گلیفِ متنی «light_mode» را رندر می‌کند و Lighthouse آن را «متن دیده‌شده»
          می‌شمرد؛ اگر aria-label با آن یکی نباشد، WCAG 2.5.3 (Label in Name)
          رد می‌شد. آیکون aria-hidden است و متن واقعی برای صفحه‌خوان می‌ماند. */}
      <span className="sr-only">{theme === "dark" ? "روشن‌کردن حالت روز" : "فعال‌کردن حالت شب"}</span>
      <Icon src={theme === "dark" ? "light_mode" : "dark_mode"} size={18} />
    </button>
  );
}
