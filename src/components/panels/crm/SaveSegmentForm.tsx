"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { saveSegmentAction } from "@/app/actions/crm";
import { emitError, emitSuccess } from "@/lib/ui-feedback";

/**
 * ذخیره‌ی فیلترهای فعلی لیست به‌عنوان یک سگمنت نام‌دار (فاز ۲).
 * فیلترها به‌صورت JSON در crm_saved_segments ذخیره و بعداً یک‌کلیکی بازیابی می‌شوند.
 */
export default function SaveSegmentForm({
  entity,
  currentFilters,
}: {
  entity: "LEAD" | "CUSTOMER";
  currentFilters: Record<string, string>;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function onSubmit(formData: FormData) {
    setError(null);
    startTransition(async () => {
      const fd = new FormData();
      fd.set("name", String(formData.get("name") ?? ""));
      fd.set("entity", entity);
      fd.set("filters", JSON.stringify(currentFilters));
      const res = await saveSegmentAction(fd);
      if (!res.ok) {
        setError(res.error);
        emitError(res.error ?? "ذخیره سگمنت انجام نشد.");
        return;
      }
      emitSuccess("سگمنت ذخیره شد.");
      setOpen(false);
      router.refresh();
    });
  }

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="rounded bg-[var(--surface-2)] px-3 py-2 text-xs font-bold text-[var(--text-secondary)] transition hover:bg-[var(--border-subtle)] "
      >
        ذخیره‌ی فیلتر فعلی
      </button>
      {open && (
        <div className="glass card absolute left-0 top-11 z-30 w-60 p-3 shadow-xl">
          <form action={onSubmit} className="space-y-2 text-xs">
            <p className="font-black text-[var(--text-primary)]">ذخیره‌ی سگمنت</p>
            <input
              name="name"
              placeholder="نام سگمنت (مثلا: لیدهای داغ)"
              autoFocus
              className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-raised)]/80 px-2 py-1.5 bg-[var(--bg-raised)]/60"
            />
            {error && <p className="rounded bg-rose-50 px-2 py-1 text-[11px] text-rose-700 dark:bg-rose-500/10 dark:text-rose-300">{error}</p>}
            <div className="flex items-center gap-2">
              <button type="submit" disabled={pending} className="btn btn-primary flex-1 py-1.5 text-[11px] disabled:opacity-50">
                ذخیره
              </button>
              <button type="button" onClick={() => setOpen(false)} className="btn btn-ghost px-3 py-1.5 text-[11px]">
                انصراف
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
