"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { createPipelineStageAction } from "@/app/actions/crm";
import Icon from "@/components/Icon";
import { emitError, emitSuccess } from "@/lib/ui-feedback";

export default function NewStageForm({ nextSortOrder }: { nextSortOrder: number }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  return (
    <div className="relative">
      <button type="button" onClick={() => setOpen((v) => !v)} className="btn btn-ghost text-xs">
        <Icon src="add" size={14} />
        مرحله‌ی جدید
      </button>
      {open && (
        <div className="glass card absolute left-0 top-full z-20 mt-2 w-64 space-y-2 p-4 shadow-xl">
          <form
            action={(formData) => {
              setError(null);
              startTransition(async () => {
                const res = await createPipelineStageAction(formData);
                if (!res.ok) {
                  setError(res.error);
                  emitError(res.error ?? "ساخت مرحله انجام نشد.");
                } else {
                  emitSuccess("مرحله‌ی جدید ساخته شد.");
                  setOpen(false);
                  router.refresh();
                }
              });
            }}
            className="space-y-2"
          >
            <input name="title" required className="input" placeholder="عنوان مرحله" />
            <input type="hidden" name="sortOrder" value={nextSortOrder} />
            <label className="flex items-center gap-2 text-[11px] text-[var(--text-tertiary)]">
              <input type="checkbox" name="isTerminal" />
              مرحله‌ی پایانی (مثل «باطل شده»)
            </label>
            {error && <p className="text-[11px] text-rose-600">{error}</p>}
            <div className="flex gap-2">
              <button type="submit" disabled={pending} className="btn btn-primary flex-1 text-xs">
                ثبت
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
