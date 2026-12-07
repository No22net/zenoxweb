"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { saveCrmSettingsAction } from "@/app/actions/crm";
import { emitError, emitSuccess } from "@/lib/ui-feedback";

export default function CrmSettingsForm({ currentDays }: { currentDays: number }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  return (
    <form
      action={(formData) => {
        setError(null);
        setSaved(false);
        startTransition(async () => {
          const res = await saveCrmSettingsAction(formData);
          if (!res.ok) {
            setError(res.error);
            emitError(res.error ?? "ذخیره تنظیمات انجام نشد.");
          } else {
            emitSuccess("تنظیمات CRM ذخیره شد.");
            setSaved(true);
            router.refresh();
          }
        });
      }}
      className="mt-3 flex flex-wrap items-end gap-3"
    >
      <div>
        <label className="label">بعد از چند روز بدون پیگیری، سرنخ «بی‌پاسخ» شناخته شود؟</label>
        <input name="crmUnresponsiveLeadDays" type="number" min={1} defaultValue={currentDays} className="input w-32" dir="ltr" />
      </div>
      <button type="submit" disabled={pending} className="btn btn-primary">
        {pending ? "در حال ذخیره..." : "ذخیره"}
      </button>
      {saved && <span className="text-[11px] text-emerald-600">ذخیره شد.</span>}
      {error && <span className="text-[11px] text-rose-600">{error}</span>}
    </form>
  );
}
