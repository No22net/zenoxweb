"use client";

import { useActionState } from "react";
import { updateConsultationStatusAction, type ConsultationActionState } from "@/app/actions/public-v2";
import { useEffect } from "react";
import { emitPending } from "@/lib/ui-feedback";

const STATUS_OPTIONS = [
  { value: "NEW", label: "جدید" },
  { value: "CONTACTED", label: "تماس گرفته شد" },
  { value: "DONE", label: "انجام شد" },
  { value: "CLOSED", label: "بسته" },
] as const;

const initial: ConsultationActionState = { ok: false, message: "" };

/**
 * یک ردیف درخواست مشاوره با فرم تغییر وضعیت + یادداشت داخلی — نسخه ۲.۰.۲
 * (قبلاً جدول فقط خواندنی بود و وضعیت هیچ مسیر تغییری نداشت).
 */
export default function ConsultationRow({
  row,
}: {
  row: {
    id: string;
    name: string;
    phone: string;
    email: string;
    kindLabel: string;
    statusLabel: string;
    status: string;
    adminNote: string;
    createdAt: string;
    phoneVerified: boolean;
    sourcePage?: string;
  };
}) {
  const [state, action, pending] = useActionState(updateConsultationStatusAction, initial);

  // اعلان «در حال انجام» هنگام submit — نتیجه‌ی نهایی (انجام شد/انجام نشد)
  // از state.message خود اکشن در پایین فرم نشان داده می‌شود.
  useEffect(() => {
    if (pending) emitPending("در حال ثبت وضعیت درخواست مشاوره...");
  }, [pending]);

  return (
    <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-raised)] p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-sm font-bold text-[var(--text-primary)]">
            {row.name}
            {row.phoneVerified && (
              <span className="ms-2 rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-bold text-emerald-700">شماره تاییدشده</span>
            )}
          </p>
          <p className="mt-0.5 text-[11px] text-[var(--text-tertiary)]" dir="ltr">
            {row.phone}{row.email ? ` · ${row.email}` : ""}
          </p>
        </div>
        <div className="flex items-center gap-2 text-[11px] text-[var(--text-tertiary)]">
          <span className="rounded bg-[var(--surface-2)] px-2 py-0.5">{row.kindLabel}</span>
          {row.sourcePage && (
            <span className="rounded bg-[var(--surface-2)] px-2 py-0.5 font-mono text-[10px]" dir="ltr">
              /services/{row.sourcePage}
            </span>
          )}
          <span className="rounded bg-[var(--brand-soft)] px-2 py-0.5 font-bold text-[var(--brand)]">{row.statusLabel}</span>
          <span>{row.createdAt}</span>
        </div>
      </div>

      <form action={action} className="mt-3 flex flex-wrap items-end gap-2">
        <input type="hidden" name="id" value={row.id} />
        <div>
          <label className="label">وضعیت</label>
          <select name="status" defaultValue={row.status} className="input !py-1.5 text-xs">
            {STATUS_OPTIONS.map((s) => (
              <option key={s.value} value={s.value}>{s.label}</option>
            ))}
          </select>
        </div>
        <div className="min-w-48 flex-1">
          <label className="label">یادداشت داخلی</label>
          <input
            name="adminNote"
            defaultValue={row.adminNote}
            className="input !py-1.5 text-xs"
            placeholder="مثلا: تماس گرفتم، فردا ساعت ۱۰ دوباره تماس می‌گیرم"
          />
        </div>
        <button type="submit" disabled={pending} className="btn btn-primary !py-1.5 text-xs">
          {pending ? "..." : "ثبت"}
        </button>
      </form>
      {state.message && (
        <p className={`mt-2 text-[11px] ${state.ok ? "text-emerald-600" : "text-rose-600"}`}>{state.message}</p>
      )}
    </div>
  );
}
