"use client";

import { useMemo, useState } from "react";

import { toFa } from "@/lib/format";

/**
 * ادیتور متن کامل robots.txt
 *
 * نسخه‌ی قبلی فقط می‌توانست قاعده «اضافه» کند و خطوط پایه قابل‌حذف نبودند.
 * حالا کل فایل یک متن است: هر User-agent، هر Allow/Disallow، Crawl-delay و
 * دستور سفارشی. دکمه‌ی «بازنویسی با پیش‌فرض» همان خروجی استاندارد را برمی‌گرداند.
 *
 * چرا کلاینتی؟ شمارنده‌ی خط و هشدارهای زنده (مثل بستن کل سایت) فقط با تایپ
 * مالک معنا دارند و باید قبل از ذخیره دیده شوند.
 */
export default function RobotsTextEditor({
  defaultValue,
  defaultText,
}: {
  /** متنی که همین حالا سرو می‌شود (ذخیره‌شده یا پیش‌فرض) */
  defaultValue: string;
  /** خروجی استاندارد از قواعد پایه — برای دکمه‌ی بازیابی */
  defaultText: string;
}) {
  const [text, setText] = useState(defaultValue);

  const stats = useMemo(() => {
    const lines = text.split("\n").filter((line) => line.trim()).length;
    const blockedAll =
      /^\s*disallow:\s*\/\s*$/im.test(text) && !/^\s*allow:\s*\/\s*$/im.test(text);
    const hasSitemap = /^\s*sitemap\s*:/im.test(text);
    return { lines, blockedAll, hasSitemap };
  }, [text]);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label className="label mb-0" htmlFor="robotsText">
          متن کامل robots.txt
        </label>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setText(defaultText)}
            className="btn btn-ghost px-3 py-1.5 text-[11px]"
          >
            بازنویسی با پیش‌فرض
          </button>
          <button
            type="button"
            onClick={() => setText("")}
            className="rounded-lg px-2 py-1.5 text-[11px] font-bold text-[var(--text-tertiary)] hover:bg-[var(--surface-hover)]"
          >
            خالی‌کردن
          </button>
        </div>
      </div>

      <textarea
        id="robotsText"
        value={text}
        onChange={(event) => setText(event.target.value)}
        spellCheck={false}
        dir="ltr"
        className="input min-h-72 font-mono text-[11px] leading-6"
        placeholder={defaultText}
        aria-describedby="robotsTextHint"
      />

      <div id="robotsTextHint" className="flex flex-wrap items-center gap-2 text-[10px]">
        <span className="rounded-full bg-[var(--surface-2)] px-2 py-0.5 font-bold text-[var(--text-tertiary)]">
          {toFa(stats.lines)} خط
        </span>
        <span
          className={`rounded-full px-2 py-0.5 font-bold ${
            stats.hasSitemap
              ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300"
              : "bg-amber-100 text-amber-700 dark:bg-amber-500/10 dark:text-amber-300"
          }`}
        >
          {stats.hasSitemap ? "Sitemap ثبت شده" : "بدون Sitemap (خودکار اضافه می‌شود)"}
        </span>
        {stats.blockedAll && (
          <span className="rounded-full bg-rose-100 px-2 py-0.5 font-bold text-rose-700 dark:bg-rose-500/10 dark:text-rose-300">
            هشدار: در این متن کل سایت بسته شده است
          </span>
        )}
      </div>

      <p className="text-[11px] leading-6 text-[var(--text-tertiary)]">
        نوشتن <span dir="ltr" className="font-mono">/admin</span> در Disallow امنیت ایجاد نمی‌کند —
        پنل با احراز هویت محافظت می‌شود؛ robots.txt فقط راهنمای خزنده است. اگر خالی بگذاری، همان
        متن استاندارد تولید می‌شود.
      </p>

      {/* تنها فیلد مخفی فرم — سرور دوباره نرمال‌سازی می‌کند */}
      <input type="hidden" name="robotsText" value={text} readOnly />
    </div>
  );
}
