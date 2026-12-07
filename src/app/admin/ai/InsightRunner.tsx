"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { runDashboardInsightAction } from "@/app/actions/ai";

/**
 * دکمه «بررسی همین حالا» — اجرای دستی چک ۴ ساعته.
 * اجرا چند ثانیه طول می‌کشد (فراخوانی z.ai)؛ useTransition + state خروجی.
 */
export default function InsightRunner() {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const run = () => {
    setBusy(true);
    setMessage(null);
    startTransition(async () => {
      const res = await runDashboardInsightAction();
      setBusy(false);
      if (!res.ok) {
        setMessage(res.error ?? "اجرای بررسی ناموفق بود.");
        return;
      }
      setMessage(null);
      router.refresh();
    });
  };

  return (
    <div className="flex flex-col items-end gap-1">
      <button type="button" onClick={run} disabled={busy || isPending} className="btn btn-primary text-xs disabled:opacity-50">
        {busy || isPending ? "در حال بررسی با هوش مصنوعی..." : "بررسی همین حالا"}
      </button>
      {message && <p className="max-w-xs text-left text-[11px] leading-5 text-rose-600 dark:text-rose-400">{message}</p>}
    </div>
  );
}
