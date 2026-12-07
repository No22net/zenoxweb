"use client";

import { useMemo, useState } from "react";

import { toFa } from "@/lib/format";
import { PORTFOLIO_KINDS, PORTFOLIO_KIND_LABELS, type PortfolioKind } from "@/lib/portfolio-kinds";
import {
  DEFAULT_PORTFOLIO_TAG_RULES,
  SUGGESTED_PORTFOLIO_CATEGORIES,
  automaticTags,
  slugifyCategory,
  type PortfolioCategory,
  type PortfolioTagRule,
} from "@/lib/portfolio-taxonomy";

/**
 * مدیریت دسته‌بندی نمونه‌کارها + قواعد تگ خودکار
 *
 * چرا اینجا (بخش سئو) و نه تنظیمات؟ چون خروجی هر دو مستقیم در متای نمونه‌کارها
 * و آرشیو دسته‌ها می‌نشیند؛ مالک باید همان‌جا ببیند چه چیزی به گوگل می‌رود.
 *
 * نکته‌ی مهم مدل داده: تگ‌ها ذخیره نمی‌شوند — در لحظه‌ی نمایش از «قبل + نام
 * دسته + بعد» ساخته می‌شوند. پس تغییر قاعده، بدون هیچ مهاجرتی روی همه‌ی
 * نمونه‌کارهای قبلی هم اعمال می‌شود (همان «ماژولار» که خواسته شد).
 * تگ‌های دستی هر آیتم جدا می‌مانند و ادغام می‌شوند.
 */

function uid(prefix: string): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) return `${prefix}-${crypto.randomUUID()}`;
  return `${prefix}-${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
}

export default function SeoPortfolioTaxonomy({
  categories: initialCategories,
  rules: initialRules,
  counts,
  uncategorized,
  totalItems,
}: {
  categories: PortfolioCategory[];
  rules: PortfolioTagRule[];
  /** تعداد نمونه‌کار منتشرشده‌ی هر دسته (id → count) */
  counts: Record<string, number>;
  /** نمونه‌کارهای منتشرشده‌ای که هنوز دسته ندارند */
  uncategorized: number;
  totalItems: number;
}) {
  const [categories, setCategories] = useState<PortfolioCategory[]>(initialCategories);
  const [rules, setRules] = useState<PortfolioTagRule[]>(initialRules);
  const [name, setName] = useState("");
  const [kind, setKind] = useState<PortfolioKind | "">("WEBSITE");
  const [description, setDescription] = useState("");
  const previewName = categories[0]?.name ?? "سایت رزومه";

  const generatedPreview = useMemo(
    () => automaticTags(previewName, rules),
    [previewName, rules],
  );

  function addCategory() {
    const clean = name.replace(/\s+/g, " ").trim();
    if (!clean) return;
    if (categories.some((category) => category.name === clean)) return;
    const id = uid("cat");
    setCategories((prev) => [
      ...prev,
      {
        id,
        name: clean,
        slug: slugifyCategory(clean, id),
        kind,
        description: description.replace(/\s+/g, " ").trim().slice(0, 300),
        metaTitle: "",
        metaDescription: "",
        enabled: true,
        sortOrder: prev.length,
      },
    ]);
    setName("");
    setDescription("");
  }

  function addSuggestions() {
    setCategories((prev) => {
      const existing = new Set(prev.map((category) => category.name));
      const added = SUGGESTED_PORTFOLIO_CATEGORIES.filter((item) => !existing.has(item.name)).map(
        (item, index) => {
          const id = uid("cat");
          return {
            id,
            name: item.name,
            slug: slugifyCategory(item.name, id),
            kind: item.kind,
            description: item.description,
            metaTitle: "",
            metaDescription: "",
            enabled: true,
            sortOrder: prev.length + index,
          } satisfies PortfolioCategory;
        },
      );
      return [...prev, ...added];
    });
  }

  function updateCategory(id: string, patch: Partial<PortfolioCategory>) {
    setCategories((prev) =>
      prev.map((category) => {
        if (category.id !== id) return category;
        const next = { ...category, ...patch };
        // اگر نام عوض شد و اسلاگ دستی نبود، اسلاگ هم‌گام می‌شود تا آدرس دسته
        // بی‌ربط به نام جدید نماند. اسلاگ دستی مالک دست‌نخورده می‌ماند.
        if (patch.name !== undefined && (!category.slug || category.slug === slugifyCategory(category.name, category.id))) {
          next.slug = slugifyCategory(next.name, category.id);
        }
        return next;
      }),
    );
  }

  function moveCategory(id: string, delta: number) {
    setCategories((prev) => {
      const index = prev.findIndex((category) => category.id === id);
      const target = index + delta;
      if (index < 0 || target < 0 || target >= prev.length) return prev;
      const next = [...prev];
      [next[index], next[target]] = [next[target], next[index]];
      return next.map((category, order) => ({ ...category, sortOrder: order }));
    });
  }

  const missingCategories = SUGGESTED_PORTFOLIO_CATEGORIES.filter(
    (item) => !categories.some((category) => category.name === item.name),
  ).length;

  return (
    <div className="@container space-y-4">
      {/* ── سربرگ ───────────────────────────────────────────────────── */}
      <div className="glass card p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold text-[var(--text-primary)]">دسته‌بندی نمونه‌کارها</h2>
            <p className="mt-1 max-w-3xl text-[11px] leading-6 text-[var(--text-tertiary)]">
              هر نمونه‌کار یک دسته دارد (مثل «سایت رزومه» یا «ربات تلگرام») و هر دسته یک آرشیو
              ایندکس‌پذیر در <span dir="ltr" className="font-mono">/ideas/category/…</span> می‌گیرد.
              تگ‌های خودکار از قالب «قبل + نام دسته + بعد» ساخته می‌شوند و تغییرشان فوراً روی همه‌ی
              نمونه‌کارهای قبلی هم اعمال می‌شود.
            </p>
          </div>
          <div className="flex flex-col items-end gap-1 text-[11px]">
            <span className="rounded-full bg-[var(--brand-soft)] px-3 py-1 font-bold text-[var(--brand)]">
              {toFa(categories.length)} دسته · {toFa(totalItems)} نمونه‌کار
            </span>
            {uncategorized > 0 && (
              <span className="rounded-full bg-amber-100 px-3 py-1 font-bold text-amber-700 dark:bg-amber-500/10 dark:text-amber-300">
                {toFa(uncategorized)} نمونه‌کار بدون دسته
              </span>
            )}
          </div>
        </div>
      </div>

      {/* ── افزودن دسته ─────────────────────────────────────────────── */}
      <div className="glass card space-y-3 p-5">
        <h3 className="text-xs font-black text-[var(--text-secondary)]">دسته‌ی تازه</h3>
        {/* این بخش داخل فرم ذخیره‌ی FeedbackForm است؛ <form> تودرتو
            باعث می‌شد فرم بیرونی بسته شود و JSON دسته‌ها ارسال نشود. */}
        <div className="grid gap-2 @3xl:grid-cols-[1fr_0.8fr_1.4fr_auto]">
          <input
            value={name}
            onChange={(event) => setName(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                addCategory();
              }
            }}
            className="input text-xs"
            placeholder="نام دسته — مثلاً سایت رزومه"
            aria-label="نام دسته‌ی تازه"
          />
          <select
            value={kind}
            onChange={(event) => setKind(event.target.value as PortfolioKind | "")}
            className="input text-xs"
            aria-label="نوع خدمت دسته"
          >
            <option value="">بدون نوع مشخص</option>
            {PORTFOLIO_KINDS.map((item) => (
              <option key={item} value={item}>
                {PORTFOLIO_KIND_LABELS[item]}
              </option>
            ))}
          </select>
          <input
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            className="input text-xs"
            placeholder="توضیح کوتاه برای صفحه‌ی دسته (اختیاری)"
            aria-label="توضیح دسته"
          />
          <button
            type="button"
            onClick={addCategory}
            disabled={!name.trim()}
            className="btn btn-primary px-4 py-2 text-xs disabled:opacity-50"
          >
            افزودن دسته
          </button>
        </div>
        {missingCategories > 0 && (
          <button
            type="button"
            onClick={addSuggestions}
            className="btn btn-ghost px-3 py-2 text-[11px]"
          >
            + افزودن {toFa(missingCategories)} دسته‌ی پیشنهادی (سایت رزومه، شرکتی، فروشگاهی، ربات تلگرام…)
          </button>
        )}
      </div>

      {/* ── فهرست دسته‌ها ──────────────────────────────────────────── */}
      <div className="glass card space-y-2 p-4">
        {categories.length === 0 ? (
          <p className="rounded-lg border border-dashed border-[var(--border-strong)] px-4 py-6 text-center text-xs text-[var(--text-tertiary)]">
            هنوز دسته‌ای نداری. از دکمه‌ی دسته‌های پیشنهادی شروع کن تا آرشیو دسته‌ها در گوگل ساخته شود.
          </p>
        ) : (
          categories.map((category, index) => {
            const count = counts[category.id] ?? 0;
            return (
              <div key={category.id} className="space-y-2 rounded-xl border border-[var(--border-subtle)] p-3">
                <div className="grid gap-2 @4xl:grid-cols-[1.1fr_0.9fr_1.3fr_0.8fr_auto]">
                <input
                  value={category.name}
                  onChange={(event) => updateCategory(category.id, { name: event.target.value })}
                  className="input text-xs font-bold"
                  aria-label={`نام دسته ${index + 1}`}
                />
                <div className="flex items-center gap-1">
                  <span dir="ltr" className="shrink-0 text-[10px] text-[var(--text-tertiary)]">
                    /ideas/category/
                  </span>
                  <input
                    value={category.slug}
                    onChange={(event) =>
                      updateCategory(category.id, { slug: slugifyCategory(event.target.value, category.id) })
                    }
                    className="input text-xs"
                    dir="ltr"
                    aria-label="اسلاگ دسته"
                  />
                </div>
                <input
                  value={category.description}
                  onChange={(event) => updateCategory(category.id, { description: event.target.value })}
                  className="input text-xs"
                  placeholder="توضیح کوتاه (برای متای صفحه‌ی دسته)"
                  aria-label="توضیح دسته"
                />
                <div className="flex items-center gap-2">
                  <select
                    value={category.kind}
                    onChange={(event) =>
                      updateCategory(category.id, { kind: event.target.value as PortfolioKind | "" })
                    }
                    className="input text-[11px]"
                    aria-label="نوع خدمت"
                  >
                    <option value="">بدون نوع</option>
                    {PORTFOLIO_KINDS.map((item) => (
                      <option key={item} value={item}>
                        {PORTFOLIO_KIND_LABELS[item]}
                      </option>
                    ))}
                  </select>
                  <span
                    className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                      count > 0
                        ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300"
                        : "bg-amber-100 text-amber-700 dark:bg-amber-500/10 dark:text-amber-300"
                    }`}
                    title="نمونه‌کار منتشرشده در این دسته"
                  >
                    {toFa(count)}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => moveCategory(category.id, -1)}
                    className="rounded-lg px-1.5 py-1 text-[10px] text-[var(--text-tertiary)] hover:bg-[var(--surface-hover)]"
                    aria-label="جابه‌جایی به بالا"
                  >
                    ↑
                  </button>
                  <button
                    type="button"
                    onClick={() => moveCategory(category.id, 1)}
                    className="rounded-lg px-1.5 py-1 text-[10px] text-[var(--text-tertiary)] hover:bg-[var(--surface-hover)]"
                    aria-label="جابه‌جایی به پایین"
                  >
                    ↓
                  </button>
                  <label className="flex items-center gap-1 text-[10px] font-bold text-[var(--text-secondary)]">
                    <input
                      type="checkbox"
                      checked={category.enabled}
                      onChange={(event) => updateCategory(category.id, { enabled: event.target.checked })}
                    />
                    فعال
                  </label>
                  <button
                    type="button"
                    onClick={() => setCategories((prev) => prev.filter((item) => item.id !== category.id))}
                    className="rounded-lg px-2 py-1 text-[10px] font-bold text-rose-600 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-500/10"
                  >
                    حذف
                  </button>
                </div>
                </div>

                {/* متای اختصاصی آرشیو همین دسته — عیناً در <title> و
                    <meta name="description"> صفحه‌ی /ideas/category/… می‌نشیند.
                    خالی گذاشتن یعنی همان عنوان/توضیح خودکار قبلی. */}
                <div className="grid gap-2 border-t border-dashed border-[var(--border-subtle)] pt-2 @4xl:grid-cols-2">
                  <input
                    value={category.metaTitle}
                    onChange={(event) => updateCategory(category.id, { metaTitle: event.target.value })}
                    className="input text-xs"
                    placeholder="عنوان متای اختصاصی دسته (خالی = خودکار)"
                    aria-label="عنوان متای دسته"
                    maxLength={70}
                  />
                  <input
                    value={category.metaDescription}
                    onChange={(event) =>
                      updateCategory(category.id, { metaDescription: event.target.value })
                    }
                    className="input text-xs"
                    placeholder="توضیح متای اختصاصی دسته (خالی = توضیح بالا)"
                    aria-label="توضیح متای دسته"
                    maxLength={200}
                  />
                </div>
              </div>
            );
          })
        )}
        <p className="text-[10px] leading-5 text-[var(--text-tertiary)]">
          حذف یک دسته، نمونه‌کارها را حذف نمی‌کند؛ فقط آن‌ها «بدون دسته» می‌شوند. دسته‌ی خاموش یا
          خالی در سایت‌مپ نمی‌آید.
        </p>
      </div>

      {/* ── قواعد تگ ───────────────────────────────────────────────── */}
      <div className="glass card space-y-3 p-5">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h3 className="text-xs font-black text-[var(--text-secondary)]">قواعد تگ خودکار</h3>
            <p className="mt-1 max-w-2xl text-[11px] leading-6 text-[var(--text-tertiary)]">
              هر قاعده = «قبل + نام دسته + بعد». اگر خالی بگذاری، نام دسته در وسط می‌آید. تگ‌های
              دستی هر نمونه‌کار هم دست‌نخورده می‌مانند.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setRules([...DEFAULT_PORTFOLIO_TAG_RULES])}
            className="btn btn-ghost px-3 py-1.5 text-[11px]"
          >
            بازگرداندن قواعد پیش‌فرض
          </button>
        </div>

        <div className="space-y-2">
          {rules.map((rule, index) => (
            <div
              key={rule.id}
              className="grid items-center gap-2 rounded-xl border border-[var(--border-subtle)] p-3 @3xl:grid-cols-[1fr_1fr_1.6fr_auto]"
            >
              <input
                value={rule.before}
                onChange={(event) =>
                  setRules((prev) => prev.map((item) => (item.id === rule.id ? { ...item, before: event.target.value } : item)))
                }
                className="input text-xs"
                placeholder="قبل — مثلاً طراحی"
                aria-label={`متن قبل از نام دسته در قاعده ${index + 1}`}
              />
              <input
                value={rule.after}
                onChange={(event) =>
                  setRules((prev) => prev.map((item) => (item.id === rule.id ? { ...item, after: event.target.value } : item)))
                }
                className="input text-xs"
                placeholder="بعد — مثلاً اختصاصی"
                aria-label={`متن بعد از نام دسته در قاعده ${index + 1}`}
              />
              <p className="truncate rounded-lg bg-[var(--glass-soft-bg)] px-2 py-1.5 text-[11px] font-bold text-[var(--brand)]">
                {[rule.before.trim(), previewName, rule.after.trim()].filter(Boolean).join(" ")}
              </p>
              <div className="flex items-center gap-1.5">
                <label className="flex items-center gap-1 text-[10px] font-bold text-[var(--text-secondary)]">
                  <input
                    type="checkbox"
                    checked={rule.enabled}
                    onChange={(event) =>
                      setRules((prev) =>
                        prev.map((item) => (item.id === rule.id ? { ...item, enabled: event.target.checked } : item)),
                      )
                    }
                  />
                  فعال
                </label>
                <button
                  type="button"
                  onClick={() => setRules((prev) => prev.filter((item) => item.id !== rule.id))}
                  className="rounded-lg px-2 py-1 text-[10px] font-bold text-rose-600 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-500/10"
                >
                  حذف
                </button>
              </div>
            </div>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setRules((prev) => [...prev, { id: uid("rule"), before: "", after: "", enabled: true }])}
            className="btn btn-ghost px-3 py-2 text-[11px]"
          >
            + قاعده‌ی تازه
          </button>
          <button
            type="button"
            onClick={() => setRules([])}
            className="rounded-lg px-2 py-1 text-[10px] font-bold text-rose-600 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-500/10"
          >
            حذف همه‌ی قواعد
          </button>
          <span className="text-[10px] text-[var(--text-tertiary)]">
            اگر همه‌ی قواعد حذف شوند، قواعد پیش‌فرض برمی‌گردند.
          </span>
        </div>

        <div className="rounded-xl border border-[var(--border-subtle)] p-3">
          <p className="text-[10px] font-bold text-[var(--text-tertiary)]">
            پیش‌نمایش تگ‌های «{previewName}»
          </p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {generatedPreview.length > 0 ? (
              generatedPreview.map((tag) => (
                <span
                  key={tag}
                  className="rounded-full bg-[var(--brand-soft)] px-2 py-0.5 text-[10px] font-bold text-[var(--brand)]"
                >
                  {tag}
                </span>
              ))
            ) : (
              <span className="text-[11px] text-[var(--text-tertiary)]">
                هیچ قاعده‌ی فعالی تگ نمی‌سازد.
              </span>
            )}
          </div>
        </div>
      </div>

      {/* JSON نهایی برای server action — تنها فیلدهای مخفی فرم */}
      <input type="hidden" name="portfolioCategoriesJson" value={JSON.stringify(categories)} readOnly />
      <input type="hidden" name="portfolioTagRulesJson" value={JSON.stringify(rules)} readOnly />
    </div>
  );
}
