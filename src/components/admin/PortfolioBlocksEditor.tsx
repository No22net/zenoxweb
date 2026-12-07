"use client";

import { useState } from "react";
import type { PortfolioBlock } from "@/lib/portfolio-blocks";
import {
  PORTFOLIO_BLOCKS_MAX,
  blocksFromDescription,
} from "@/lib/portfolio-blocks";
import PortfolioBlocks from "@/components/PortfolioBlocks";

let idCounter = 0;
function createId(): string {
  idCounter += 1;
  return `pb-${Date.now().toString(36)}-${idCounter}`;
}

const TYPE_LABELS: Record<PortfolioBlock["type"], string> = {
  heading: "تیتر",
  text: "متن",
  list: "لیست",
  quote: "نقل‌قول",
};

/**
 * ادیتور سبک بلوک‌های توضیحات نمونه‌کار — نسخه‌ی جایگزین textarea «توضیح
 * کامل». مقدار نهایی به‌صورت JSON در یک input مخفی (`name`) می‌رود و اکشن
 * سرور همان را با `parsePortfolioBlocks` دوباره اعتبارسنجی می‌کند؛ هیچ اعتمادی
 * به JSON کلاینت نیست.
 *
 * مهاجرت نرم: اگر نمونه‌کار بلوک ندارد ولی متن قدیمی دارد، همان متن به بلوک
 * متن تبدیل و نمایش داده می‌شود؛ اولین ذخیره بلوک‌ها را ثبت می‌کند.
 * پیش‌نمایش با همان کامپوننت صفحه‌ی عمومی رندر می‌شود تا استایل دو جا یکی بماند.
 */
export default function PortfolioBlocksEditor({
  name,
  initial,
  description,
}: {
  name: string;
  initial: PortfolioBlock[];
  description: string;
}) {
  const [blocks, setBlocks] = useState<PortfolioBlock[]>(() =>
    initial.length > 0 ? initial : blocksFromDescription(description),
  );

  const patch = (id: string, next: Record<string, unknown>) => {
    setBlocks((prev) =>
      prev.map((block) => (block.id === id ? ({ ...block, ...next } as PortfolioBlock) : block)),
    );
  };

  const add = (type: PortfolioBlock["type"]) => {
    if (blocks.length >= PORTFOLIO_BLOCKS_MAX) return;
    const id = createId();
    if (type === "heading") setBlocks((prev) => [...prev, { id, type: "heading", text: "", level: 2 }]);
    else if (type === "list") setBlocks((prev) => [...prev, { id, type: "list", style: "bullet", items: [""] }]);
    else if (type === "quote") setBlocks((prev) => [...prev, { id, type: "quote", text: "", source: "" }]);
    else setBlocks((prev) => [...prev, { id, type: "text", text: "" }]);
  };

  const remove = (id: string) => setBlocks((prev) => prev.filter((block) => block.id !== id));

  const move = (id: string, direction: -1 | 1) => {
    setBlocks((prev) => {
      const index = prev.findIndex((block) => block.id === id);
      const target = index + direction;
      if (index < 0 || target < 0 || target >= prev.length) return prev;
      const next = [...prev];
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
  };

  return (
    <div className="space-y-3">
      <input type="hidden" name={name} value={JSON.stringify(blocks)} />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <label className="label !mb-0">توضیح کامل — ماژولار</label>
          <p className="text-[10px] leading-5 text-[var(--text-tertiary)]">
            بلوک اضافه کنید تا توضیح نمونه‌کار تیتر پررنگ، لیست و نقل‌قول داشته باشد. متن ساده‌ی
            همین بلوک‌ها برای سئو و پیشنهاد هوشمند استفاده می‌شود.
          </p>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {(Object.keys(TYPE_LABELS) as PortfolioBlock["type"][]).map((type) => (
            <button
              key={type}
              type="button"
              onClick={() => add(type)}
              disabled={blocks.length >= PORTFOLIO_BLOCKS_MAX}
              className="rounded-lg bg-[var(--glass-soft-bg)] px-2.5 py-1 text-[11px] font-bold text-[var(--text-secondary)] transition hover:bg-[var(--surface-hover)] disabled:opacity-40"
            >
              + {TYPE_LABELS[type]}
            </button>
          ))}
        </div>
      </div>

      <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-raised)] p-4">
        <p className="mb-3 text-[10px] font-black text-[var(--text-tertiary)]">
          پیش‌نمایش در صفحه‌ی نمونه‌کار
        </p>
        {blocks.length > 0 ? (
          <PortfolioBlocks blocks={blocks} />
        ) : (
          <p className="text-[11px] text-[var(--text-tertiary)]">
            هنوز بلوکی نیست؛ از دکمه‌های بالا اضافه کنید.
          </p>
        )}
      </div>

      {blocks.map((block, index) => (
        <div
          key={block.id}
          className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-raised)]/60 p-3"
        >
          <div className="mb-2 flex items-center justify-between gap-2">
            <span className="text-[11px] font-black text-[var(--brand)]">
              {TYPE_LABELS[block.type]}
            </span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => move(block.id, -1)}
                disabled={index === 0}
                aria-label="جابه‌جایی به بالا"
                className="rounded-md px-1.5 py-0.5 text-[11px] font-bold text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] disabled:opacity-30"
              >
                ↑
              </button>
              <button
                type="button"
                onClick={() => move(block.id, 1)}
                disabled={index === blocks.length - 1}
                aria-label="جابه‌جایی به پایین"
                className="rounded-md px-1.5 py-0.5 text-[11px] font-bold text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] disabled:opacity-30"
              >
                ↓
              </button>
              <button
                type="button"
                onClick={() => remove(block.id)}
                className="rounded-md px-1.5 py-0.5 text-[11px] font-bold text-rose-600 hover:bg-rose-500/10"
              >
                حذف
              </button>
            </div>
          </div>

          {block.type === "heading" && (
            <div className="grid gap-2 @2xl:grid-cols-[minmax(0,1fr)_7rem]">
              <input
                className="input"
                dir="auto"
                value={block.text}
                maxLength={160}
                placeholder="مثلاً: چالش پروژه"
                onChange={(event) => patch(block.id, { text: event.target.value })}
              />
              <select
                className="input"
                value={block.level}
                onChange={(event) => patch(block.id, { level: Number(event.target.value) === 3 ? 3 : 2 })}
              >
                <option value={2}>تیتر بزرگ</option>
                <option value={3}>تیتر کوچک</option>
              </select>
            </div>
          )}

          {block.type === "text" && (
            <textarea
              className="input min-h-24 text-xs leading-6"
              dir="auto"
              value={block.text}
              maxLength={4000}
              placeholder="یک پاراگراف توضیح..."
              onChange={(event) => patch(block.id, { text: event.target.value })}
            />
          )}

          {block.type === "list" && (
            <div className="space-y-2">
              <select
                className="input !w-auto"
                value={block.style}
                onChange={(event) =>
                  patch(block.id, { style: event.target.value === "number" ? "number" : "bullet" })
                }
              >
                <option value="bullet">لیست نقطه‌ای</option>
                <option value="number">لیست شماره‌دار</option>
              </select>
              <textarea
                className="input min-h-24 text-xs leading-6"
                dir="auto"
                value={block.items.join("\n")}
                placeholder={"هر خط یک مورد\nمورد دوم"}
                onChange={(event) =>
                  patch(block.id, {
                    // خطوط عمداً همان‌طور که تایپ می‌شوند (با خط خالی انتهایی)
                    // نگه داشته می‌شوند تا Enter خط تازه بسازد. trim و حذف
                    // خط خالی فقط موقع ذخیره در parsePortfolioBlocks انجام
                    // می‌شود؛ قبلاً فیلتر در onChange باعث می‌شد Enter بلافاصله
                    // حذف شود و آیتم دوم قابل‌نوشتن نباشد.
                    items: event.target.value.split(String.fromCharCode(10)).slice(0, 12),
                  })
                }
              />
              <p className="text-[10px] text-[var(--text-tertiary)]">هر خط یک مورد.</p>
            </div>
          )}

          {block.type === "quote" && (
            <div className="space-y-2">
              <textarea
                className="input min-h-20 text-xs leading-6"
                dir="auto"
                value={block.text}
                maxLength={4000}
                placeholder="متن نقل‌قول..."
                onChange={(event) => patch(block.id, { text: event.target.value })}
              />
              <input
                className="input"
                dir="auto"
                value={block.source}
                maxLength={120}
                placeholder="منبع یا نام گوینده (اختیاری)"
                onChange={(event) => patch(block.id, { source: event.target.value })}
              />
            </div>
          )}
        </div>
      ))}
    </div>
  );
}
