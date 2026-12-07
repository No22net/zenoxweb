"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { createCrmTaskAction } from "@/app/actions/crm";
import Icon from "@/components/Icon";
import { emitError, emitSuccess } from "@/lib/ui-feedback";

export default function NewCrmTaskForm({ dealRef, customerRef }: { dealRef?: string; customerRef?: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  return (
    <div className="relative">
      <button type="button" onClick={() => setOpen((v) => !v)} className="btn btn-ghost h-8 w-8 p-0">
        <Icon src="add_task" size={16} />
      </button>
      {open && (
        <div className="glass card absolute left-0 top-full z-20 mt-2 w-72 space-y-2 p-4 shadow-xl">
          <form
            action={(formData) => {
              setError(null);
              startTransition(async () => {
                const res = await createCrmTaskAction(formData);
                if (!res.ok) {
                  setError(res.error);
                  emitError(res.error ?? "ساخت تسک انجام نشد.");
                } else {
                  emitSuccess("تسک ساخته شد.");
                  setOpen(false);
                  router.refresh();
                }
              });
            }}
            className="space-y-2"
          >
            {dealRef && <input type="hidden" name="dealRef" value={dealRef} />}
            {customerRef && <input type="hidden" name="customerRef" value={customerRef} />}
            <input name="title" required className="input" placeholder="عنوان تسک" />
            <textarea name="description" className="input min-h-14" placeholder="توضیحات (اختیاری)" />
            <div className="grid grid-cols-2 gap-2">
              <input name="dueAt" type="datetime-local" className="input" />
              <select name="priority" className="input" defaultValue="0">
                <option value="0">عادی</option>
                <option value="1">مهم</option>
                <option value="2">فوری</option>
              </select>
            </div>
            {error && <p className="text-[11px] text-rose-600">{error}</p>}
            <div className="flex gap-2">
              <button type="submit" disabled={pending} className="btn btn-primary flex-1 text-xs">
                ساخت تسک
              </button>
              <button type="button" onClick={() => setOpen(false)} className="btn btn-ghost text-xs">
                انصراف
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
