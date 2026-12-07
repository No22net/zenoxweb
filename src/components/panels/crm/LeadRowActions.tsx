"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  updateLeadTemperatureAction,
  touchLeadAction,
  archiveLeadAction,
  convertLeadToCustomerAction,
} from "@/app/actions/crm";
import { LEAD_TEMPERATURE_LABELS, type LeadTemperature } from "@/lib/crm-shared";
import Icon from "@/components/Icon";

export default function LeadRowActions({
  leadId,
  currentTemperature,
  alreadyConverted,
}: {
  leadId: string;
  currentTemperature: string;
  alreadyConverted: boolean;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function run(fn: () => Promise<{ ok: boolean; error?: string }>) {
    setError(null);
    startTransition(async () => {
      const res = await fn();
      if (!res.ok) setError(res.error ?? "خطا رخ داد");
      else router.refresh();
    });
  }

  return (
    <div className="flex items-center justify-end gap-1.5">
      {error && <span className="text-[10px] text-rose-600">{error}</span>}
      <select
        disabled={pending}
        value={currentTemperature}
        onChange={(e) => run(() => updateLeadTemperatureAction(leadId, e.target.value as LeadTemperature))}
        className="input h-8 w-20 py-0 text-[11px]"
      >
        {Object.entries(LEAD_TEMPERATURE_LABELS).map(([key, label]) => (
          <option key={key} value={key}>
            {label}
          </option>
        ))}
      </select>
      <button
        type="button"
        title="ثبت پیگیری"
        disabled={pending}
        onClick={() => run(() => touchLeadAction(leadId))}
        className="btn btn-ghost h-8 w-8 p-0"
      >
        <Icon src="call" size={14} />
      </button>
      {!alreadyConverted && (
        <button
          type="button"
          title="تبدیل به مشتری"
          disabled={pending}
          onClick={() => run(() => convertLeadToCustomerAction(leadId))}
          className="btn btn-ghost h-8 w-8 p-0"
        >
          <Icon src="person_add" size={14} />
        </button>
      )}
      <button
        type="button"
        title="بایگانی"
        disabled={pending}
        onClick={() => run(() => archiveLeadAction(leadId))}
        className="btn btn-ghost h-8 w-8 p-0"
      >
        <Icon src="archive" size={14} />
      </button>
    </div>
  );
}
