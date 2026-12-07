"use client";

import { useState, useTransition } from "react";
import { createLeadAction, type CrmActionResult } from "@/app/actions/crm";
import { LEAD_SOURCE_LABELS, LEAD_TEMPERATURE_LABELS } from "@/lib/crm-shared";
import Icon from "@/components/Icon";
import { emitError, emitSuccess } from "@/lib/ui-feedback";

export default function NewLeadForm() {
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const [result, setResult] = useState<CrmActionResult<unknown> | null>(null);

  return (
    <div className="relative">
      <button type="button" data-crm-new="lead" onClick={() => setOpen((v) => !v)} className="btn btn-primary">
        <Icon src="add" size={16} />
        سرنخ جدید
      </button>

      {open && (
        <div className="glass card absolute left-0 top-full z-20 mt-2 w-80 space-y-3 p-4 shadow-xl sm:w-96">
          <form
            action={(formData) => {
              setResult(null);
              startTransition(async () => {
                const res = await createLeadAction(formData);
                setResult(res);
                if (res.ok) {
                  emitSuccess("سرنخ جدید ثبت شد.");
                  setOpen(false);
                } else emitError(res.error ?? "ثبت سرنخ انجام نشد.");
              });
            }}
            className="space-y-3"
          >
            <div>
              <label className="label">نام</label>
              <input name="name" required className="input" placeholder="نام سرنخ" />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="label">تلفن</label>
                <input name="phone" className="input" dir="ltr" />
              </div>
              <div>
                <label className="label">ایمیل</label>
                <input name="email" type="email" className="input" dir="ltr" />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="label">منبع</label>
                <select name="source" className="input" defaultValue="MANUAL">
                  {Object.entries(LEAD_SOURCE_LABELS).map(([key, label]) => (
                    <option key={key} value={key}>
                      {label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="label">دما</label>
                <select name="temperature" className="input" defaultValue="WARM">
                  {Object.entries(LEAD_TEMPERATURE_LABELS).map(([key, label]) => (
                    <option key={key} value={key}>
                      {label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div>
              <label className="label">یادداشت</label>
              <textarea name="notes" className="input min-h-16" />
            </div>

            {result && !result.ok && (
              <p className="rounded-lg bg-rose-50 dark:bg-rose-500/10 px-2 py-1.5 text-[11px] text-rose-700 dark:text-rose-300">{result.error}</p>
            )}

            <div className="flex gap-2">
              <button type="submit" disabled={pending} className="btn btn-primary flex-1">
                {pending ? "در حال ثبت..." : "ثبت سرنخ"}
              </button>
              <button type="button" onClick={() => setOpen(false)} className="btn btn-ghost">
                انصراف
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
