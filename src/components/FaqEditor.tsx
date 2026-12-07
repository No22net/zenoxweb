"use client";

import { useState } from "react";
import type { FaqItem } from "@/lib/settings";
import { saveFaqAction } from "@/app/actions/admin";
import FeedbackForm from "@/components/admin/FeedbackForm";

export default function FaqEditor({ items }: { items: FaqItem[] }) {
  const [rows, setRows] = useState<FaqItem[]>(
    items.length > 0 ? items : [{ id: "", question: "", answer: "" }],
  );

  const updateRow = (index: number, patch: Partial<FaqItem>) => {
    setRows((prev) => prev.map((r, i) => (i === index ? { ...r, ...patch } : r)));
  };

  const addRow = () => setRows((prev) => [...prev, { id: "", question: "", answer: "" }]);
  const removeRow = (index: number) => setRows((prev) => prev.filter((_, i) => i !== index));
  const moveRow = (index: number, dir: -1 | 1) => {
    setRows((prev) => {
      const target = index + dir;
      if (target < 0 || target >= prev.length) return prev;
      const next = prev.slice();
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
  };

  return (
    <FeedbackForm action={saveFaqAction} label="ذخیره سوالات متداول" className="glass card space-y-4 p-6">
      <input type="hidden" name="rowCount" value={rows.length} />
      <div>
        <h2 className="text-sm font-bold text-[var(--text-primary)]">سوالات متداول (FAQ)</h2>
        <p className="mt-1 text-[11px] text-[var(--text-tertiary)]">
          این سوالات در بخش «سوالات متداول» سایت (تبی که با ورود به وبلاگ به‌صورت پیش‌فرض باز
          می‌شود) نمایش داده می‌شوند. ترتیب همین‌جا، همان ترتیب نمایش در سایت است.
        </p>
      </div>

      <div className="space-y-3">
        {rows.map((row, i) => (
          <div key={i} className="space-y-2 rounded-xl bg-[var(--bg-raised)]/60 p-3">
            <input type="hidden" name={`id_${i}`} value={row.id} />
            <div className="flex items-start gap-2">
              <div className="flex-1 space-y-2">
                <input
                  name={`question_${i}`}
                  className="input"
                  placeholder="سوال، مثلا: هزینه دیپلوی چقدر است؟"
                  value={row.question}
                  onChange={(e) => updateRow(i, { question: e.target.value })}
                />
                <textarea
                  name={`answer_${i}`}
                  className="input min-h-20"
                  placeholder="پاسخ..."
                  value={row.answer}
                  onChange={(e) => updateRow(i, { answer: e.target.value })}
                />
              </div>
              <div className="flex flex-col gap-1">
                <button
                  type="button"
                  onClick={() => moveRow(i, -1)}
                  disabled={i === 0}
                  className="rounded-lg bg-[var(--surface-2)] px-2 py-1 text-xs font-bold text-[var(--text-secondary)] disabled:opacity-30"
                  aria-label="جابه‌جایی به بالا"
                >
                  ▲
                </button>
                <button
                  type="button"
                  onClick={() => moveRow(i, 1)}
                  disabled={i === rows.length - 1}
                  className="rounded-lg bg-[var(--surface-2)] px-2 py-1 text-xs font-bold text-[var(--text-secondary)] disabled:opacity-30"
                  aria-label="جابه‌جایی به پایین"
                >
                  ▼
                </button>
                <button
                  type="button"
                  onClick={() => removeRow(i)}
                  className="rounded-lg bg-[var(--surface-2)] px-2 py-1 text-xs font-bold text-rose-600"
                >
                  حذف
                </button>
              </div>
            </div>
          </div>
        ))}
        {rows.length === 0 && (
          <p className="text-xs text-[var(--text-tertiary)]">هنوز سوالی اضافه نشده است.</p>
        )}
      </div>

      <div className="flex gap-2">
        <button type="button" onClick={addRow} className="btn btn-ghost">
          + افزودن سوال
        </button>
        <button type="submit" className="btn btn-primary">
          ذخیره سوالات متداول
        </button>
      </div>
    </FeedbackForm>
  );
}
