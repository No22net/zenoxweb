"use client";

import { useMemo, useState } from "react";

import { toFa } from "@/lib/format";
import {
  SEO_INTENTS,
  SEO_PAGES,
  SEO_PAGE_KEYWORD_DEFAULTS,
  SEO_PRIORITIES,
  type SeoKeywordIntent,
  type SeoKeywordPriority,
  type SeoKeywordTarget,
  type SeoPageKey,
} from "@/lib/seo-pages";

/**
 * نقشه‌ی جستجو (عبارت → صفحه) — بازطراحی «پر کن، بعد تأیید کن»
 *
 * مشکل نسخه‌ی قبلی: دکمه‌ی «+ افزودن یک ردیف خالی» یک ردیف کاملاً خالی می‌ساخت
 * که مالک باید دستی پر می‌کرد؛ روی موبایل هم چند select خالی کنار هم گم‌کننده
 * بود. حالا:
 *  - اول بخش (صفحه) را انتخاب می‌کنی — چیپ هر صفحه شمار کلماتش را نشان می‌دهد؛
 *  - عبارت را در یک جعبه می‌نویسی و Enter می‌زنی؛ همان لحظه **کامل** (با نیت و
 *    اولویت پیش‌فرض همان بخش) ثبت می‌شود. هیچ ردیف خالی‌ای ساخته نمی‌شود.
 *  - هر عبارت به‌صورت چیپ/ردیف کوتاه با حذف فوری و تغییر نیت/اولویت/صفحه.
 *
 * ذخیره با server action انجام می‌شود و کل وضعیت در یک فیلد JSON مخفی می‌رود؛
 * سرور دوباره با parseKeywordTargets اعتبارسنجی می‌کند.
 */

function uid(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) return crypto.randomUUID();
  return `kw-${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
}

const INTENT_LABEL = new Map(SEO_INTENTS.map((item) => [item.key, item.label]));
const PRIORITY_LABEL = new Map(SEO_PRIORITIES.map((item) => [item.key, item.label]));
const PRIORITY_TONE: Record<SeoKeywordPriority, string> = {
  high: "bg-emerald-100 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300",
  medium: "bg-amber-100 text-amber-700 dark:bg-amber-500/10 dark:text-amber-300",
  low: "bg-[var(--surface-2)] text-[var(--text-tertiary)]",
};

export default function SeoKeywordMap({ targets: initialTargets }: { targets: SeoKeywordTarget[] }) {
  const [targets, setTargets] = useState<SeoKeywordTarget[]>(initialTargets);
  // "all" = نمای همه‌ی بخش‌ها؛ پیش‌فرض اولین صفحه‌ی تبلیغاتی (خدمات).
  const [active, setActive] = useState<SeoPageKey | "all">("services");
  const [query, setQuery] = useState("");
  const [bulkText, setBulkText] = useState("");
  const [intent, setIntent] = useState<SeoKeywordIntent>("commercial");
  const [priority, setPriority] = useState<SeoKeywordPriority>("high");
  const [flash, setFlash] = useState("");

  const pageCounts = useMemo(() => {
    const counts = new Map<SeoPageKey, number>();
    for (const target of targets) counts.set(target.page, (counts.get(target.page) ?? 0) + 1);
    return counts;
  }, [targets]);

  const duplicates = useMemo(() => {
    const byQuery = new Map<string, Set<SeoPageKey>>();
    for (const target of targets) {
      const key = target.query.trim().toLowerCase();
      if (!key) continue;
      const set = byQuery.get(key) ?? new Set<SeoPageKey>();
      set.add(target.page);
      byQuery.set(key, set);
    }
    return Array.from(byQuery.entries())
      .filter(([, pages]) => pages.size > 1)
      .map(([key]) => key);
  }, [targets]);

  const shown = active === "all" ? targets : targets.filter((target) => target.page === active);
  const activeLabel =
    active === "all" ? "همه‌ی بخش‌ها" : SEO_PAGES.find((page) => page.key === active)?.label ?? "";

  function selectPage(key: SeoPageKey) {
    setActive(key);
    const defaults = SEO_PAGE_KEYWORD_DEFAULTS[key];
    setIntent(defaults?.intent ?? "commercial");
    setPriority(defaults?.priority ?? "medium");
    setFlash("");
  }

  /** افزودن عبارتِ نوشته‌شده — تابع مشترک Enter و دکمه. */
  function addQuery(raw: string, page: SeoPageKey, intentValue = intent, priorityValue = priority) {
    const value = raw.replace(/\s+/g, " ").trim();
    if (!value) return false;
    const exists = targets.some(
      (target) => target.page === page && target.query.trim().toLowerCase() === value.toLowerCase(),
    );
    if (exists) {
      setFlash(`«${value}» از قبل برای این بخش ثبت شده است.`);
      return false;
    }
    setTargets((prev) => [
      ...prev,
      { id: uid(), query: value, page, intent: intentValue, priority: priorityValue, notes: "" },
    ]);
    setFlash(`«${value}» به ${SEO_PAGES.find((item) => item.key === page)?.label ?? page} اضافه شد.`);
    return true;
  }

  function addFromInput() {
    if (addQuery(query, active === "all" ? "services" : active)) setQuery("");
  }

  function addBulk() {
    if (active === "all") return;
    const lines = bulkText
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean)
      .slice(0, 50);
    if (lines.length === 0) return;
    setTargets((prev) => {
      const seen = new Set(prev.map((target) => `${target.page}::${target.query.trim().toLowerCase()}`));
      const added: SeoKeywordTarget[] = [];
      for (const line of lines) {
        const clean = line.replace(/\s+/g, " ").trim();
        const key = `${active}::${clean.toLowerCase()}`;
        if (seen.has(key)) continue;
        seen.add(key);
        added.push({ id: uid(), query: clean, page: active, intent, priority, notes: "" });
      }
      return [...prev, ...added];
    });
    setBulkText("");
    setFlash(`${toFa(lines.length)} خط بررسی شد و عبارت‌های تازه اضافه شدند.`);
  }

  function updateTarget(id: string, patch: Partial<SeoKeywordTarget>) {
    setTargets((prev) => prev.map((target) => (target.id === id ? { ...target, ...patch } : target)));
  }

  function removeTarget(id: string) {
    setTargets((prev) => prev.filter((target) => target.id !== id));
  }

  return (
    <div className="@container space-y-4">
      {/* ── سربرگ + شمارش بخش‌ها ──────────────────────────────────────── */}
      <div className="glass card p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold text-[var(--text-primary)]">
              نقشه‌ی جستجو — هر بخش، کلمات خودش
            </h2>
            <p className="mt-1 max-w-2xl text-[11px] leading-6 text-[var(--text-tertiary)]">
              بخش را انتخاب کن، عبارت را بنویس و Enter بزن؛ همان لحظه با نیت و اولویت کامل ثبت می‌شود.
              این عبارت‌ها خودکار به کلیدواژه‌های متای همان صفحه اضافه می‌شوند؛ ذخیره‌ی متای صفحات هم کلیدواژه‌های دستی را به همین نقشه اضافه می‌کند.
            </p>
          </div>
          <span className="rounded-full bg-[var(--brand-soft)] px-3 py-1 text-[11px] font-bold text-[var(--brand)]">
            {toFa(targets.length)} هدف در {toFa(pageCounts.size)} بخش
          </span>
        </div>

        <div className="mt-4 flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => setActive("all")}
            className={`rounded-full px-2.5 py-1 text-[10px] font-bold transition ${
              active === "all"
                ? "brand-gradient text-[var(--text-invert)]"
                : "bg-[var(--surface-2)] text-[var(--text-secondary)] hover:bg-[var(--surface-hover)]"
            }`}
          >
            همه‌ی بخش‌ها
          </button>
          {SEO_PAGES.map((page) => {
            const count = pageCounts.get(page.key) ?? 0;
            const selected = active === page.key;
            return (
              <button
                key={page.key}
                type="button"
                onClick={() => selectPage(page.key)}
                className={`rounded-full px-2.5 py-1 text-[10px] font-bold transition ${
                  selected
                    ? "brand-gradient text-[var(--text-invert)]"
                    : count > 0
                      ? "bg-emerald-100 text-emerald-700 hover:bg-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-300"
                      : "bg-[var(--surface-2)] text-[var(--text-tertiary)] hover:bg-[var(--surface-hover)]"
                }`}
              >
                {page.label}: {toFa(count)}
              </button>
            );
          })}
        </div>

        {duplicates.length > 0 && (
          <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-[11px] leading-5 text-amber-800 dark:bg-amber-500/10 dark:text-amber-300">
            <span className="font-bold">هشدار رقابت داخلی:</span> این عبارت‌ها به بیش از یک بخش وصل
            شده‌اند و صفحات را با هم رقابتی می‌کنند: {duplicates.join("، ")}
          </p>
        )}
      </div>

      {/* ── افزودن سریع (همیشه برای یک بخش مشخص) ─────────────────────── */}
      {active !== "all" && (
        <div className="glass card space-y-3 p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-xs font-black text-[var(--text-secondary)]">
              افزودن به «{activeLabel}»
            </h3>
            <span className="text-[10px] text-[var(--text-tertiary)]">
              Enter = افزودن، بدون ردیف خالی
            </span>
          </div>

          {/* عمداً <form> نیست: این بخش داخل فرم ذخیره‌ی FeedbackForm رندر
              می‌شود و فرم تودرتو باعث می‌شد مرورگر فرم بیرونی را ببندد و
              فیلد JSON نقشه ارسال نشود. Enter و دکمه، هر دو addFromInput را
              صدا می‌زنند. */}
          <div className="grid gap-2 @3xl:grid-cols-[1.6fr_1fr_0.8fr_auto]">
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  addFromInput();
                }
              }}
              className="input text-xs"
              placeholder="مثلاً: طراحی سایت رزومه"
              aria-label="عبارت جستجوی تازه"
            />
            <select
              value={intent}
              onChange={(event) => setIntent(event.target.value as SeoKeywordIntent)}
              className="input text-xs"
              aria-label="نیت جستجو"
            >
              {SEO_INTENTS.map((item) => (
                <option key={item.key} value={item.key}>
                  {item.label}
                </option>
              ))}
            </select>
            <select
              value={priority}
              onChange={(event) => setPriority(event.target.value as SeoKeywordPriority)}
              className="input text-xs"
              aria-label="اولویت"
            >
              {SEO_PRIORITIES.map((item) => (
                <option key={item.key} value={item.key}>
                  اولویت: {item.label}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={addFromInput}
              disabled={!query.trim()}
              className="btn btn-primary px-4 py-2 text-xs disabled:opacity-50"
            >
              افزودن
            </button>
          </div>

          <details className="rounded-xl border border-[var(--border-subtle)] p-3">
            <summary className="cursor-pointer text-[11px] font-bold text-[var(--text-secondary)]">
              افزودن دسته‌ای (paste چند خط)
            </summary>
            <textarea
              value={bulkText}
              onChange={(event) => setBulkText(event.target.value)}
              className="input mt-2 min-h-20 text-xs"
              placeholder={"هر عبارت در یک خط:\nطراحی سایت رزومه\nسایت رزومه حرفه‌ای"}
            />
            <button
              type="button"
              onClick={addBulk}
              disabled={!bulkText.trim()}
              className="btn btn-ghost mt-2 px-3 py-2 text-xs disabled:opacity-50"
            >
              افزودن همه به «{activeLabel}»
            </button>
          </details>

          {flash && (
            <p className="rounded-lg bg-emerald-50 px-3 py-2 text-[11px] text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300">
              {flash}
            </p>
          )}
        </div>
      )}

      {/* ── فهرست عبارت‌ها ──────────────────────────────────────────── */}
      <div className="glass card space-y-2 p-4">
        {shown.length === 0 ? (
          <p className="rounded-lg border border-dashed border-[var(--border-strong)] px-4 py-6 text-center text-xs text-[var(--text-tertiary)]">
            {active === "all"
              ? "هنوز هیچ عبارتی ثبت نشده. یک بخش انتخاب کن و اولین عبارت را بنویس."
              : `برای «${activeLabel}» هنوز عبارتی ثبت نشده است.`}
          </p>
        ) : (
          shown.map((target) => (
            <div
              key={target.id}
              className="grid gap-2 rounded-xl border border-[var(--border-subtle)] p-3 @4xl:grid-cols-[1.5fr_1fr_1fr_0.7fr_auto]"
            >
              <input
                value={target.query}
                onChange={(event) => updateTarget(target.id, { query: event.target.value })}
                className="input text-xs"
                placeholder="عبارت جستجو"
                aria-label="عبارت جستجو"
              />
              <select
                value={target.page}
                onChange={(event) => updateTarget(target.id, { page: event.target.value as SeoPageKey })}
                className="input text-xs"
                aria-label="بخش مقصد"
              >
                {SEO_PAGES.map((page) => (
                  <option key={page.key} value={page.key}>
                    {page.label}
                  </option>
                ))}
              </select>
              <select
                value={target.intent}
                onChange={(event) => updateTarget(target.id, { intent: event.target.value as SeoKeywordIntent })}
                className="input text-xs"
                aria-label="نیت جستجو"
              >
                {SEO_INTENTS.map((item) => (
                  <option key={item.key} value={item.key}>
                    {INTENT_LABEL.get(item.key)}
                  </option>
                ))}
              </select>
              <select
                value={target.priority}
                onChange={(event) => updateTarget(target.id, { priority: event.target.value as SeoKeywordPriority })}
                className={`input text-xs font-bold ${PRIORITY_TONE[target.priority]}`}
                aria-label="اولویت"
              >
                {SEO_PRIORITIES.map((item) => (
                  <option key={item.key} value={item.key}>
                    {PRIORITY_LABEL.get(item.key)}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => removeTarget(target.id)}
                className="rounded-lg px-2 py-1 text-[11px] font-bold text-rose-600 transition hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-500/10"
                aria-label={`حذف «${target.query}»`}
              >
                حذف
              </button>
              <input
                value={target.notes}
                onChange={(event) => updateTarget(target.id, { notes: event.target.value })}
                className="input text-[11px] @4xl:col-span-5"
                placeholder="یادداشت (اختیاری) — مثلاً رقیب اصلی یا صفحه‌ی محتوایی مرتبط"
                aria-label="یادداشت"
              />
            </div>
          ))
        )}
      </div>

      {/* JSON نهایی برای server action — تنها فیلد مخفی فرم */}
      <input type="hidden" name="seoKeywordMap" value={JSON.stringify(targets)} readOnly />
    </div>
  );
}
