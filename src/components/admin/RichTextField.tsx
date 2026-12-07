"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { safeInlineHref } from "@/lib/blog-inline";
import type { InternalLinkSuggestion } from "@/lib/internal-links";

/**
 * فیلد متنی با نوار ابزار «متن درون‌خطی» — نسخه ۳.۳.
 *
 * نیاز اصلی مالک: داخل یک پاراگراف، چند کلمه بولد شود یا روی چند کلمه لینک
 * بیفتد. چون ذخیره‌ی محتوا مارک‌داون سبک است (src/lib/blog-inline.ts)، این
 * فیلد فقط نشانگرها را دور «انتخاب کاربر» می‌گذارد:
 *
 *   انتخاب «سرعت سایت» + کلیک B ⇒ **سرعت سایت**
 *
 * قواعدی که رعایت شده‌اند:
 *  - بدون انتخاب، جفت نشانگر درج و «متن نمونه» انتخاب می‌شود تا تایپ جایگزینش شود.
 *  - کلیک دوباره روی همان دکمه، نشانگرهای اطراف انتخاب را برمی‌دارد (بدون `****`).
 *  - میان‌برهای آشنای Ctrl/Cmd+B، I و K.
 *  - لینک: دیالوگ کوچک با فهرست «لینک‌های پیشنهادی» (صفحه‌های سایت + مقاله‌ها)
 *    تا آدرس دستی حفظ نشود؛ آدرس با `safeInlineHref` اعتبارسنجی می‌شود.
 *  - مقدار همیشه از والد می‌آید (controlled) تا پیش‌نویس خودکار و ذخیره‌ی
 *    بلوک‌ها مثل بقیه‌ی فیلدها کار کند.
 */

type FieldProps = {
  value: string;
  onChange: (value: string) => void;
  /** متن چندخطی (پاراگراف) یا یک‌خطی (تیتر/سلول جدول/برچسب دکمه) */
  multiline?: boolean;
  placeholder?: string;
  /** لینک‌های پیشنهادی برای دیالوگ لینک */
  suggestions?: InternalLinkSuggestion[];
  /** کلاس ارتفاع برای حالت چندخطی */
  minHeightClass?: string;
  /** برای فیلدهای بسیار کوچک (سلول جدول) نوار ابزار جمع‌وجور می‌شود */
  compact?: boolean;
  ariaLabel?: string;
};

const PLACEHOLDER_TEXT = "متن";

/** پاک کردن نشانگرهای اطراف انتخاب — برای «خاموش‌کردن» یک قالب */
function unwrapSelection(value: string, start: number, end: number, marker: string): string | null {
  if (end <= start) return null;
  const before = value.slice(0, start);
  const after = value.slice(end);
  if (!before.endsWith(marker) || !after.startsWith(marker)) return null;
  return before.slice(0, before.length - marker.length) + value.slice(start, end) + after.slice(marker.length);
}

export default function RichTextField({
  value,
  onChange,
  multiline = true,
  placeholder,
  suggestions = [],
  minHeightClass = "min-h-28",
  compact = false,
  ariaLabel,
}: FieldProps) {
  const fieldRef = useRef<HTMLTextAreaElement | HTMLInputElement | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);
  const linkButtonRef = useRef<HTMLButtonElement | null>(null);
  const [linkOpen, setLinkOpen] = useState(false);
  const [linkUrl, setLinkUrl] = useState("");
  const [linkLabel, setLinkLabel] = useState("");
  const [linkQuery, setLinkQuery] = useState("");
  const [linkError, setLinkError] = useState("");
  const popoverId = useId();

  /**
   * آخرین بازه‌ی انتخاب‌شده.
   *
   * لازم است چون بعد از باز شدن دیالوگ لینک، فوکوس روی فیلد آدرس می‌رود و
   * `selectionStart` فیلد متنی دیگر قابل‌اعتماد نیست؛ در همان لحظه باید بدانیم
   * نویسنده کدام کلمه‌ها را انتخاب کرده بود.
   */
  const lastRange = useRef<{ start: number; end: number } | null>(null);

  const captureSelection = useCallback((el: HTMLTextAreaElement | HTMLInputElement) => {
    lastRange.current = { start: el.selectionStart ?? 0, end: el.selectionEnd ?? 0 };
  }, []);

  /** فوکوس و انتخاب بازه — بعد از رندر شدن مقدار تازه */
  const restoreSelection = useCallback((start: number, end: number) => {
    requestAnimationFrame(() => {
      const el = fieldRef.current;
      if (!el) return;
      el.focus();
      el.setSelectionRange(start, end);
      lastRange.current = { start, end };
    });
  }, []);

  /** بازه‌ی فعال — اگر انتخاب خالی بود، متن نمونه درج و انتخاب می‌شود */
  const selectedRange = useCallback(() => {
    const el = fieldRef.current;
    if (!el) return null;
    // هنوز هیچ تعاملی با فیلد نشده: اول فوکوس بده، بعد دکمه دوباره زده شود
    if (document.activeElement !== el && !lastRange.current) {
      el.focus();
      return null;
    }
    if (document.activeElement === el) captureSelection(el);
    const value = el.value;
    const start = Math.min(lastRange.current?.start ?? value.length, value.length);
    const end = Math.min(Math.max(lastRange.current?.end ?? start, start), value.length);
    return { start, end, value };
  }, [captureSelection]);

  const toggleWrap = useCallback(
    (marker: string) => {
      const range = selectedRange();
      if (!range) return;
      const { start, end, value: current } = range;

      const unwrapped = unwrapSelection(current, start, end, marker);
      if (unwrapped !== null) {
        const nextStart = start - marker.length;
        const nextEnd = end - marker.length;
        onChange(unwrapped);
        restoreSelection(nextStart, nextEnd);
        return;
      }

      const hasSelection = end > start;
      const inner = hasSelection ? current.slice(start, end) : PLACEHOLDER_TEXT;
      const next = current.slice(0, start) + marker + inner + marker + current.slice(end);
      onChange(next);

      if (hasSelection) {
        const caret = start + marker.length + inner.length + marker.length;
        restoreSelection(caret, caret);
      } else {
        const from = start + marker.length;
        restoreSelection(from, from + inner.length);
      }
    },
    [onChange, restoreSelection, selectedRange],
  );

  const openLinkDialog = useCallback(() => {
    const range = selectedRange();
    if (!range) return;
    setLinkError("");
    setLinkUrl("");
    setLinkQuery("");
    setLinkLabel(range.end > range.start ? range.value.slice(range.start, range.end) : "");
    setLinkOpen(true);
  }, [selectedRange]);

  const closeLinkDialog = useCallback(() => {
    setLinkOpen(false);
    setLinkError("");
    linkButtonRef.current?.focus();
  }, []);

  const applyLink = useCallback(
    (rawHref?: string) => {
      const range = selectedRange();
      if (!range) return;
      const href = safeInlineHref(rawHref ?? linkUrl);
      if (!href) {
        setLinkError("آدرس معتبر نیست — مسیر داخلی مثل /services یا لینک https کامل بگذارید.");
        return;
      }
      const { start, end, value: current } = range;
      const label = (linkLabel.trim() || current.slice(start, end).trim() || PLACEHOLDER_TEXT).replace(
        /\n/g,
        " ",
      );
      const next = `${current.slice(0, start)}[${label}](${href})${current.slice(end)}`;
      onChange(next);
      setLinkOpen(false);
      setLinkError("");
      const caret = start + label.length + href.length + 4;
      restoreSelection(caret, caret);
    },
    [linkLabel, linkUrl, onChange, restoreSelection, selectedRange],
  );

  // بستن دیالوگ لینک با Escape یا کلیک بیرون
  useEffect(() => {
    if (!linkOpen) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") closeLinkDialog();
    }
    function onPointerDown(event: MouseEvent) {
      const target = event.target as Node;
      if (popoverRef.current?.contains(target)) return;
      if (linkButtonRef.current?.contains(target)) return;
      setLinkOpen(false);
    }
    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("mousedown", onPointerDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("mousedown", onPointerDown);
    };
  }, [linkOpen, closeLinkDialog]);

  const onKeyDown = (event: React.KeyboardEvent<HTMLTextAreaElement | HTMLInputElement>) => {
    const withModifier = event.metaKey || event.ctrlKey;
    if (!withModifier) return;
    const key = event.key.toLowerCase();
    if (key === "b") {
      event.preventDefault();
      toggleWrap("**");
    } else if (key === "i") {
      event.preventDefault();
      toggleWrap("*");
    } else if (key === "k") {
      event.preventDefault();
      openLinkDialog();
    }
  };

  const filteredSuggestions = (() => {
    const query = linkQuery.trim().toLowerCase();
    const list = query
      ? suggestions.filter(
          (item) => item.label.toLowerCase().includes(query) || item.href.toLowerCase().includes(query),
        )
      : suggestions;
    return list.slice(0, 6);
  })();

  const toolbarButton =
    "grid h-7 w-7 place-items-center rounded-md text-[var(--text-secondary)] transition hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]";

  return (
    <div className="space-y-1.5">
      <div className="flex items-center gap-0.5">
        <button
          type="button"
          onClick={() => toggleWrap("**")}
          className={`${toolbarButton} font-bold`}
          title="بولد (Ctrl+B)"
          aria-label="بولد"
        >
          B
        </button>
        <button
          type="button"
          onClick={() => toggleWrap("*")}
          className={`${toolbarButton} italic`}
          title="مورب (Ctrl+I)"
          aria-label="مورب"
        >
          I
        </button>
        <button
          type="button"
          onClick={() => toggleWrap("==")}
          className={toolbarButton}
          title="هایلایت"
          aria-label="هایلایت"
        >
          <span
            className="flex h-4 w-4 items-center justify-center rounded-[3px] bg-[var(--brand-soft)] text-[10px] font-bold text-[var(--brand-ink)]"
            aria-hidden
          >
            H
          </span>
        </button>
        <button
          type="button"
          onClick={() => toggleWrap("`")}
          className={toolbarButton}
          title="کد درون‌خطی"
          aria-label="کد درون‌خطی"
        >
          <span className="material-symbols text-base" aria-hidden>
            data_object
          </span>
        </button>
        <button
          ref={linkButtonRef}
          type="button"
          onClick={openLinkDialog}
          aria-expanded={linkOpen}
          aria-controls={linkOpen ? popoverId : undefined}
          className={toolbarButton}
          title="لینک (Ctrl+K)"
          aria-label="درج لینک"
        >
          <span className="material-symbols text-base" aria-hidden>
            link
          </span>
        </button>
        {!compact && (
          <span className="ms-auto hidden text-[10px] text-[var(--text-tertiary)] sm:block">
            متن را انتخاب کنید، بعد B یا لینک
          </span>
        )}
      </div>

      {linkOpen && (
        <div
          ref={popoverRef}
          id={popoverId}
          className="relative z-20 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-raised)] p-3 shadow-sm"
          role="dialog"
          aria-label="درج لینک"
        >
          <div className="space-y-2">
            <div>
              <label className="label text-[10px]">متن لینک</label>
              <input
                className="input text-xs"
                value={linkLabel}
                onChange={(e) => setLinkLabel(e.target.value)}
                placeholder="مثلاً خدمات طراحی سایت"
              />
            </div>
            <div>
              <label className="label text-[10px]">آدرس</label>
              <input
                dir="ltr"
                className="input text-xs"
                value={linkUrl}
                onChange={(e) => {
                  setLinkUrl(e.target.value);
                  setLinkError("");
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    applyLink();
                  }
                }}
                placeholder="/services یا https://…"
              />
            </div>

            {suggestions.length > 0 && (
              <div className="space-y-1.5">
                <label className="label text-[10px]">لینک داخلی پیشنهادی</label>
                <input
                  className="input text-[11px]"
                  value={linkQuery}
                  onChange={(e) => setLinkQuery(e.target.value)}
                  placeholder="جست‌وجو در صفحه‌ها و مقاله‌ها…"
                />
                <ul className="max-h-40 space-y-0.5 overflow-y-auto">
                  {filteredSuggestions.map((item) => (
                    <li key={item.href}>
                      <button
                        type="button"
                        onClick={() => applyLink(item.href)}
                        className="flex w-full items-center justify-between gap-2 rounded-md px-2 py-1.5 text-right text-[11px] text-[var(--text-secondary)] transition hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]"
                      >
                        <span className="truncate">{item.label}</span>
                        <span dir="ltr" className="shrink-0 font-mono text-[10px] text-[var(--text-tertiary)]">
                          {item.href}
                        </span>
                      </button>
                    </li>
                  ))}
                  {filteredSuggestions.length === 0 && (
                    <li className="px-2 py-1 text-[11px] text-[var(--text-tertiary)]">موردی پیدا نشد.</li>
                  )}
                </ul>
              </div>
            )}

            {linkError && <p className="text-[11px] text-rose-600">{linkError}</p>}

            <div className="flex items-center justify-end gap-2 pt-1">
              <button type="button" onClick={closeLinkDialog} className="btn btn-ghost text-[11px]">
                انصراف
              </button>
              <button type="button" onClick={() => applyLink()} className="btn btn-primary text-[11px]">
                درج لینک
              </button>
            </div>
          </div>
        </div>
      )}

      {multiline ? (
        <textarea
          ref={(node) => {
            fieldRef.current = node;
          }}
          className={`input ${minHeightClass} text-sm leading-7`}
          placeholder={placeholder}
          aria-label={ariaLabel}
          value={value}
          onChange={(e) => {
            onChange(e.target.value);
            captureSelection(e.target);
          }}
          onSelect={(e) => captureSelection(e.currentTarget)}
          onFocus={(e) => captureSelection(e.currentTarget)}
          onClick={(e) => captureSelection(e.currentTarget)}
          onKeyDown={onKeyDown}
        />
      ) : (
        <input
          ref={(node) => {
            fieldRef.current = node;
          }}
          className="input text-sm"
          placeholder={placeholder}
          aria-label={ariaLabel}
          value={value}
          onChange={(e) => {
            onChange(e.target.value);
            captureSelection(e.target);
          }}
          onSelect={(e) => captureSelection(e.currentTarget)}
          onFocus={(e) => captureSelection(e.currentTarget)}
          onClick={(e) => captureSelection(e.currentTarget)}
          onKeyDown={onKeyDown}
        />
      )}
    </div>
  );
}
