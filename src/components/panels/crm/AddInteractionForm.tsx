"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { addInteractionAction } from "@/app/actions/crm";
import { INTERACTION_TYPE_LABELS } from "@/lib/crm-shared";
import Icon from "@/components/Icon";
import { emitError, emitSuccess } from "@/lib/ui-feedback";

export default function AddInteractionForm({ customerId, dealId }: { customerId: string; dealId?: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  return (
    <div className="relative">
      <button type="button" onClick={() => setOpen((v) => !v)} className="btn btn-ghost h-8 w-8 p-0">
        <Icon src="add_comment" size={16} />
      </button>
      {open && (
        <div className="glass card absolute left-0 top-full z-20 mt-2 w-72 space-y-2 p-4 shadow-xl">
          <form
            action={(formData) => {
              setError(null);
              startTransition(async () => {
                const res = await addInteractionAction(formData);
                if (!res.ok) {
                  setError(res.error);
                  emitError(res.error ?? "ثبت تعامل انجام نشد.");
                } else {
                  emitSuccess("تعامل ثبت شد.");
                  setOpen(false);
                  router.refresh();
                }
              });
            }}
            className="space-y-2"
          >
            <input type="hidden" name="customerId" value={customerId} />
            {dealId && <input type="hidden" name="dealId" value={dealId} />}
            <select name="type" className="input" defaultValue="CALL">
              {Object.entries(INTERACTION_TYPE_LABELS).map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </select>
            <textarea name="summary" required className="input min-h-16" placeholder="خلاصه‌ی تعامل..." />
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
