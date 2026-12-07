"use client";

import { useState, useTransition } from "react";
import { createManualTaskAction, type TaskActionResult } from "@/app/actions/tasks";
import { TASK_TYPE_LABELS } from "@/lib/tasks-shared";
import Icon from "@/components/Icon";
import { emitPending, emitSuccess } from "@/lib/ui-feedback";

export default function NewTaskForm() {
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const [result, setResult] = useState<TaskActionResult | null>(null);

  return (
    <div className="relative">
      <button type="button" onClick={() => setOpen((v) => !v)} className="btn btn-primary">
        <Icon src="add" size={16} />
        تسک جدید
      </button>

      {open && (
        <div className="glass card absolute left-0 top-full z-20 mt-2 w-80 space-y-3 p-4 shadow-xl sm:w-96">
          <form
            action={(formData) => {
              setResult(null);
              emitPending("در حال ساخت تسک جدید...");
              startTransition(async () => {
                const res = await createManualTaskAction(formData);
                setResult(res);
                if (res.ok) {
                  emitSuccess("تسک جدید ساخته شد.");
                  setOpen(false);
                }
              });
            }}
            className="space-y-3"
          >
            <div>
              <label className="label">عنوان</label>
              <input name="title" required className="input" placeholder="مثلاً: بررسی دامنه مشتری" />
            </div>
            <div>
              <label className="label">توضیحات</label>
              <textarea name="description" className="input min-h-16" />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="label">نوع</label>
                <select name="type" className="input" defaultValue="MANUAL">
                  {Object.entries(TASK_TYPE_LABELS)
                    .filter(([key]) => key !== "ORDER")
                    .map(([key, label]) => (
                      <option key={key} value={key}>
                        {label}
                      </option>
                    ))}
                </select>
              </div>
              <div>
                <label className="label">اولویت</label>
                <input name="priority" type="number" defaultValue={0} className="input" />
              </div>
            </div>
            <div>
              <label className="label">مهلت (اختیاری)</label>
              <input name="dueAt" type="datetime-local" className="input" />
            </div>

            {result && !result.ok && (
              <p className="rounded-lg bg-rose-50 dark:bg-rose-500/10 px-2 py-1.5 text-[11px] text-rose-700 dark:text-rose-300">{result.error}</p>
            )}

            <div className="flex gap-2">
              <button type="submit" disabled={pending} className="btn btn-primary flex-1">
                {pending ? "در حال ساخت..." : "ساخت تسک"}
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
