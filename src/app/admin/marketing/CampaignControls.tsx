"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { retryCampaignAction, sendCampaignBatchAction } from "@/app/actions/marketing";
import type { CampaignProgress, CampaignStatus } from "@/lib/marketing/types";
import { emitError, emitSuccess } from "@/lib/ui-feedback";

/**
 * «ادامه ارسال» / «تلاش مجدد ناموفق‌ها» برای کمپین‌های نیمه‌کاره.
 * همان حلقه‌ی دسته‌ای فرم را اجرا می‌کند؛ چون وضعیت در دیتابیس است، بستن
 * مرورگر فقط ارسال را متوقف می‌کند، نه خراب.
 */
export default function CampaignControls({
  campaignId,
  status,
}: {
  campaignId: string;
  status: CampaignStatus;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<CampaignProgress | null>(null);
  const [error, setError] = useState("");

  if (status === "COMPLETED" || status === "CANCELLED") return <span className="text-[11px] text-[var(--text-tertiary)]">—</span>;

  const retryFirst = status === "PARTIAL" || status === "FAILED";

  async function run() {
    setBusy(true);
    setError("");

    if (retryFirst) {
      const retry = await retryCampaignAction(campaignId);
      if (!retry.ok) {
        setError(retry.message);
        emitError(retry.message);
        setBusy(false);
        return;
      }
      setProgress(retry.progress);
      emitSuccess("گیرندگان ناموفق دوباره در صف قرار گرفتند.");
    }

    for (;;) {
      const res = await sendCampaignBatchAction(campaignId);
      if (!res.ok) {
        setError(res.message);
        emitError(res.message);
        break;
      }
      setProgress(res.progress);
      if (res.done || res.progress.remaining === 0) break;
      await new Promise((resolve) => setTimeout(resolve, 120));
    }

    setBusy(false);
    router.refresh();
  }

  return (
    <div className="space-y-1">
      <button
        type="button"
        onClick={run}
        disabled={busy}
        className="btn btn-ghost whitespace-nowrap px-2 py-1 text-[11px]"
      >
        {busy ? "در حال ارسال..." : retryFirst ? "تلاش مجدد ناموفق‌ها" : "ادامه ارسال"}
      </button>
      {progress && (
        <p className="text-[10px] text-[var(--text-tertiary)]">
          {progress.processed}/{progress.total}
        </p>
      )}
      {error && <p className="max-w-[180px] text-[10px] text-rose-600">{error}</p>}
    </div>
  );
}
