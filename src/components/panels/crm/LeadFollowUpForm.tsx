"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { updateLeadFollowUpAction } from "@/app/actions/crm";
import { emitError, emitSuccess } from "@/lib/ui-feedback";

/**
 * فرم فیلدهای فاز ۲ سرنخ: پیگیری بعدی (datetime-local)، تگ‌ها (با ویرگول)،
 * آیدی تلگرام و ارزش برآوردی. در یک پاپ‌اور کوچک باز می‌شود تا جدول شلوغ نماند.
 */
export default function LeadFollowUpForm({
  leadId,
  currentFollowUpAt,
  currentTags,
  currentTelegramId,
  currentValue,
}: {
  leadId: string;
  currentFollowUpAt: string;
  currentTags: string[];
  currentTelegramId: string;
  currentValue: number;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  // مقدار پیش‌فرض datetime-local به وقت محلی — DB همچنان UTC ذخیره می‌کند.
  function toLocalInputValue(iso: string): string {
    if (!iso) return "";
    const d = new Date(iso);
    const pad = (n: number) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }

  function onSubmit(formData: FormData) {
    setError(null);
    startTransition(async () => {
      const followUpRaw = String(formData.get("followUpAt") ?? "");
      const res = await updateLeadFollowUpAction(leadId, {
        followUpAt: followUpRaw ? new Date(followUpRaw).toISOString() : null,
        tags: String(formData.get("tags") ?? "")
          .split(/[,،]/)
          .map((t) => t.trim())
          .filter(Boolean),
        telegramId: String(formData.get("telegramId") ?? "").trim().replace(/^@/, ""),
        valueEstimate: Number(String(formData.get("valueEstimate") ?? "0").replace(/[^\d-]/g, "")) || 0,
      });
      if (!res.ok) {
        setError(res.error);
        emitError(res.error ?? "ذخیره اطلاعات انجام نشد.");
        return;
      }
      emitSuccess("اطلاعات پیگیری ذخیره شد.");
      setOpen(false);
      router.refresh();
    });
  }

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        title="پیگیری بعدی / تگ / ارزش"
        className="grid h-7 w-7 place-items-center rounded-lg bg-[var(--surface-2)] text-[var(--text-secondary)] transition hover:bg-[var(--border-subtle)] "
      >
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <circle cx="12" cy="12" r="10" />
          <polyline points="12 6 12 12 16 14" />
        </svg>
      </button>

      {open && (
        <div className="glass card absolute left-0 top-9 z-30 w-72 p-3 shadow-xl">
          <form action={onSubmit} className="space-y-2 text-xs">
            <p className="font-black text-[var(--text-primary)]">پیگیری و اطلاعات</p>
            <label className="block">
              <span className="text-[11px] text-[var(--text-tertiary)]">پیگیری بعدی</span>
              <input
                type="datetime-local"
                name="followUpAt"
                defaultValue={toLocalInputValue(currentFollowUpAt)}
                className="mt-1 w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-raised)]/80 px-2 py-1.5 bg-[var(--bg-raised)]/60"
              />
            </label>
            <label className="block">
              <span className="text-[11px] text-[var(--text-tertiary)]">تگ‌ها (با ویرگول)</span>
              <input
                name="tags"
                defaultValue={currentTags.join("، ")}
                className="mt-1 w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-raised)]/80 px-2 py-1.5 bg-[var(--bg-raised)]/60"
              />
            </label>
            <label className="block">
              <span className="text-[11px] text-[var(--text-tertiary)]">آیدی تلگرام</span>
              <input
                name="telegramId"
                dir="ltr"
                defaultValue={currentTelegramId}
                className="mt-1 w-full rounded-lg border border-[var(--border-subtle)] bg-white/80 px-2 py-1.5 text-left  bg-[var(--bg-raised)]/60"
              />
            </label>
            <label className="block">
              <span className="text-[11px] text-[var(--text-tertiary)]">ارزش برآوردی (تومان)</span>
              <input
                name="valueEstimate"
                inputMode="numeric"
                defaultValue={currentValue > 0 ? String(currentValue) : ""}
                className="mt-1 w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-raised)]/80 px-2 py-1.5 bg-[var(--bg-raised)]/60"
              />
            </label>
            {error && <p className="rounded bg-rose-50 px-2 py-1 text-[11px] text-rose-700 dark:bg-rose-500/10 dark:text-rose-300">{error}</p>}
            <div className="flex items-center gap-2 pt-1">
              <button type="submit" disabled={pending} className="btn btn-primary flex-1 py-1.5 text-[11px] disabled:opacity-50">
                {pending ? "در حال ذخیره..." : "ذخیره"}
              </button>
              <button type="button" onClick={() => setOpen(false)} className="btn btn-ghost px-3 py-1.5 text-[11px]">
                بستن
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
