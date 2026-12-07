"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { activatePipelineStageAction, deactivatePipelineStageAction } from "@/app/actions/crm";
import { runCheckedAction } from "@/lib/action-feedback";
import Icon from "@/components/Icon";

/**
 * دکمه‌ی فعال/غیرفعال کردن مرحله‌ی پایپ‌لاین (رفع باگ ۱.۳.۳: تا پیش از این
 * غیرفعال‌کردن یک‌طرفه بود و مرحله‌ی غیرفعال هرگز قابل برگشت نبود).
 * بازخورد هر دو عملیات با toast (در حال انجام / موفق / انجام نشد).
 */
export default function StageRowActions({ stageId, isActive }: { stageId: string; isActive: boolean }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  const label = isActive ? "غیرفعال کردن مرحله" : "فعال‌سازی مجدد مرحله";

  return (
    <div className="flex items-center gap-2">
      {error && <span className="text-[10px] text-rose-600">{error}</span>}
      <button
        type="button"
        disabled={pending}
        title={label}
        onClick={() =>
          startTransition(async () => {
            setError(null);
            try {
              await runCheckedAction(label, () =>
                isActive ? deactivatePipelineStageAction(stageId) : activatePipelineStageAction(stageId),
              );
              router.refresh();
            } catch {
              // toast خطا در runCheckedAction نمایش داده شده است
            }
          })
        }
        className="btn btn-ghost h-7 w-7 p-0"
      >
        <Icon src={isActive ? "visibility_off" : "visibility"} size={14} />
      </button>
    </div>
  );
}
