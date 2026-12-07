"use client";

import { useState } from "react";
import type { ComparisonTable } from "@/lib/settings";
import { saveComparisonTableAction } from "@/app/actions/admin";
import FeedbackForm from "@/components/admin/FeedbackForm";

type Row = { feature: string; us: boolean | string; others: boolean | string };

/** یک سلول: یا تیک/ضربدر (boolean) یا متن دلخواه (مثلا "محدود") */
function Cell({
  name,
  value,
  onChange,
}: {
  name: string;
  value: boolean | string;
  onChange: (v: boolean | string) => void;
}) {
  const isCustomText = typeof value === "string";
  return (
    <div className="flex items-center gap-2">
      <select
        className="input !w-24"
        value={isCustomText ? "custom" : value ? "true" : "false"}
        onChange={(e) => {
          if (e.target.value === "custom") onChange("");
          else onChange(e.target.value === "true");
        }}
      >
        <option value="true">تیک</option>
        <option value="false">ضربدر</option>
        <option value="custom">متن دلخواه</option>
      </select>
      {isCustomText && (
        <input
          className="input"
          placeholder="مثلا: محدود"
          value={value}
          onChange={(e) => onChange(e.target.value)}
        />
      )}
      {/* مقدار واقعی که به سرور ارسال می‌شود */}
      <input type="hidden" name={name} value={isCustomText ? value : String(value)} />
    </div>
  );
}

export default function ComparisonTableEditor({ table }: { table: ComparisonTable }) {
  const [rows, setRows] = useState<Row[]>(
    table.rows.length > 0 ? table.rows : [{ feature: "", us: true, others: false }],
  );

  const updateRow = (index: number, patch: Partial<Row>) => {
    setRows((prev) => prev.map((r, i) => (i === index ? { ...r, ...patch } : r)));
  };

  const addRow = () => setRows((prev) => [...prev, { feature: "", us: true, others: false }]);
  const removeRow = (index: number) => setRows((prev) => prev.filter((_, i) => i !== index));

  return (
    <FeedbackForm action={saveComparisonTableAction} label="ذخیره جدول مقایسه" className="glass card space-y-4 p-6">
      <input type="hidden" name="rowCount" value={rows.length} />
      <h2 className="text-sm font-bold text-[var(--text-primary)]">
        بخش مقایسه (سایت‌ساز ما در برابر رقبا) — صفحه اصلی
      </h2>

      <label className="flex items-center gap-2 text-xs">
        <input type="checkbox" name="visible" defaultChecked={table.visible} />
        نمایش این بخش در صفحه اصلی
      </label>

      <div className="grid gap-3 @4xl:grid-cols-2">
        <div>
          <label className="label">عنوان بخش</label>
          <input name="title" className="input" defaultValue={table.title} />
        </div>
        <div>
          <label className="label">زیرتیتر</label>
          <input name="subtitle" className="input" defaultValue={table.subtitle} />
        </div>
        <div>
          <label className="label">عنوان ستون ما</label>
          <input name="ourLabel" className="input" defaultValue={table.ourLabel} />
        </div>
        <div>
          <label className="label">عنوان ستون رقبا</label>
          <input name="othersLabel" className="input" defaultValue={table.othersLabel} />
        </div>
      </div>

      <div className="space-y-2">
        <div className="grid gap-2 text-[11px] font-bold text-[var(--text-tertiary)] @4xl:grid-cols-[1fr_auto_auto_auto]">
          <span>ویژگی</span>
          <span>ما</span>
          <span>رقبا</span>
          <span></span>
        </div>
        {rows.map((row, i) => (
          <div
            key={i}
            className="grid items-center gap-2 rounded-xl bg-[var(--bg-raised)]/60 p-3 @4xl:grid-cols-[1fr_auto_auto_auto]"
          >
            <input
              name={`feature_${i}`}
              className="input"
              placeholder="مثلا: تحویل سریع"
              value={row.feature}
              onChange={(e) => updateRow(i, { feature: e.target.value })}
            />
            <Cell name={`us_${i}`} value={row.us} onChange={(v) => updateRow(i, { us: v })} />
            <Cell name={`others_${i}`} value={row.others} onChange={(v) => updateRow(i, { others: v })} />
            <button type="button" onClick={() => removeRow(i)} className="text-xs font-bold text-rose-600">
              حذف
            </button>
          </div>
        ))}
      </div>

      <div className="flex gap-2">
        <button type="button" onClick={addRow} className="btn btn-ghost">
          + افزودن ردیف
        </button>
        <button type="submit" className="btn btn-primary">
          ذخیره جدول مقایسه
        </button>
      </div>
    </FeedbackForm>
  );
}
