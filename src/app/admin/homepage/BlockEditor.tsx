"use client";

import { useState } from "react";
import type { HomeBlock } from "@/lib/settings";
import { HOME_STAT_TOKENS } from "@/lib/home-stat-tokens";
import { saveHomepageBlocksAction } from "@/app/actions/admin";
import FeedbackForm from "@/components/admin/FeedbackForm";

export default function BlockEditor({ initial }: { initial: HomeBlock[] }) {
  const [blocks, setBlocks] = useState<HomeBlock[]>(initial);

  const patch = (id: string, changes: Partial<HomeBlock>) =>
    setBlocks((prev) => prev.map((b) => (b.id === id ? { ...b, ...changes } : b)));

  const patchItem = (blockId: string, index: number, changes: Partial<HomeBlock["items"][number]>) =>
    setBlocks((prev) =>
      prev.map((b) =>
        b.id === blockId
          ? { ...b, items: b.items.map((it, i) => (i === index ? { ...it, ...changes } : it)) }
          : b,
      ),
    );

  const addItem = (blockId: string) =>
    setBlocks((prev) =>
      prev.map((b) =>
        b.id === blockId ? { ...b, items: [...b.items, { title: "", text: "", icon: "" }] } : b,
      ),
    );

  const removeItem = (blockId: string, index: number) =>
    setBlocks((prev) =>
      prev.map((b) => (b.id === blockId ? { ...b, items: b.items.filter((_, i) => i !== index) } : b)),
    );

  const addBlock = () =>
    setBlocks((prev) => [
      ...prev,
      {
        id: `block-${Date.now()}`,
        type: "richtext",
        title: "بخش جدید",
        subtitle: "",
        visible: true,
        order: prev.length + 1,
        items: [],
      },
    ]);

  const removeBlock = (id: string) => setBlocks((prev) => prev.filter((b) => b.id !== id));

  return (
    <FeedbackForm action={saveHomepageBlocksAction} label="ذخیره صفحه اصلی" className="space-y-4">
      <input type="hidden" name="blocks" value={JSON.stringify(blocks)} />

      {blocks
        .slice()
        .sort((a, b) => a.order - b.order)
        .map((block) => (
          <section key={block.id} className="glass card space-y-3 p-6">
            <div className="grid gap-3 @2xl:grid-cols-2 @4xl:grid-cols-4">
              <div>
                <label className="label">عنوان بخش</label>
                <input
                  className="input"
                  value={block.title}
                  onChange={(e) => patch(block.id, { title: e.target.value })}
                />
              </div>
              <div className="@4xl:col-span-2">
                <label className="label">زیرعنوان</label>
                <input
                  className="input"
                  value={block.subtitle}
                  onChange={(e) => patch(block.id, { subtitle: e.target.value })}
                />
              </div>
              <div className="grid grid-cols-3 items-end gap-2">
                <div>
                  <label className="label">ترتیب</label>
                  <input
                    className="input"
                    value={block.order}
                    onChange={(e) => patch(block.id, { order: Number(e.target.value) || 0 })}
                  />
                </div>
                <label className="flex items-center gap-1 pb-2 text-xs">
                  <input
                    type="checkbox"
                    checked={block.visible}
                    onChange={(e) => patch(block.id, { visible: e.target.checked })}
                  />
                  نمایش
                </label>
                <button
                  type="button"
                  onClick={() => removeBlock(block.id)}
                  className="btn btn-ghost text-rose-600 !px-2 text-xs"
                >
                  حذف
                </button>
              </div>
            </div>

            <div>
              <label className="label">نوع بخش</label>
              <select
                className="input max-w-48"
                value={block.type}
                onChange={(e) => patch(block.id, { type: e.target.value as HomeBlock["type"] })}
              >
                <option value="steps">مراحل کار</option>
                <option value="featured">نمونه‌کارهای برتر</option>
                <option value="stats">آمار و اعتمادسازی</option>
                <option value="richtext">کارت‌های متنی</option>
              </select>
            </div>

            {block.type === "stats" && (
              <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--brand-soft)] p-3 text-[11px] leading-6">
                <p className="font-bold text-[var(--text-primary)]">آمار واقعی از دیتابیس:</p>
                <p className="mt-1 text-[var(--text-secondary)]">
                  توکن را در «عنوان» یا «متن» آیتم بنویسید؛ سرور عدد واقعی همان سرور را جایگزین می‌کند. برای نمایش کاملاً
                  واقعی هیچ عددی کنار توکن نگذارید (آفست دستی فقط برای سازگاری با محتوای قبلی پذیرفته می‌شود):
                </p>
                <ul className="mt-1.5 space-y-1">
                  {HOME_STAT_TOKENS.map((t) => (
                    <li key={t.token} dir="ltr" className="font-mono">
                      <code className="rounded bg-[var(--surface-2)] px-1.5 py-0.5 font-mono">{"{{"}{t.token}{"}}"}</code>
                      <span className="ms-2 font-sans" dir="rtl">{t.label}</span>
                      <span className="ms-2 font-sans text-[var(--text-tertiary)]" dir="rtl">مثلاً: «{t.example}»</span>
                    </li>
                  ))}
                </ul>
                <p className="mt-1.5 text-[var(--text-tertiary)]">
                  اعداد با ارقام فارسی و انیمیشن شمارش نمایش داده می‌شوند و بعد از هر تغییر در دیتابیس (تا حداکثر یک ساعت،
                  یا بلافاصله بعد از ذخیره در پنل) به‌روز می‌شوند.
                </p>
              </div>
 )}

            {block.type !== "featured" && (
              <div className="space-y-2">
                <p className="text-xs font-bold text-[var(--text-primary)]">آیتم‌ها</p>
                {block.items.map((item, i) => (
                  <div key={i} className="grid gap-2 @4xl:grid-cols-[80px_1fr_2fr_70px]">
                    <input
                      className="input"
                      value={item.icon ?? ""}
                      onChange={(e) => patchItem(block.id, i, { icon: e.target.value })}
                      placeholder="rocket_launch"
                      title="نام آیکون از fonts.google.com/icons — مثلا rocket_launch"
                    />
                    <input
                      className="input"
                      value={item.title}
                      onChange={(e) => patchItem(block.id, i, { title: e.target.value })}
                      placeholder="عنوان"
                    />
                    <input
                      className="input"
                      value={item.text}
                      onChange={(e) => patchItem(block.id, i, { text: e.target.value })}
                      placeholder="متن"
                    />
                    <button
                      type="button"
                      onClick={() => removeItem(block.id, i)}
                      className="btn btn-ghost text-rose-600 text-xs"
                    >
                      حذف
                    </button>
                  </div>
                ))}
                <button type="button" onClick={() => addItem(block.id)} className="btn btn-ghost text-xs">
                  + افزودن آیتم
                </button>
              </div>
            )}
          </section>
        ))}

      <div className="flex gap-2">
        <button type="button" onClick={addBlock} className="btn btn-ghost">
          + بخش جدید
        </button>
        <button type="submit" className="btn btn-primary">
          ذخیره صفحه اصلی
        </button>
      </div>
    </FeedbackForm>
  );
}
