"use client";

import { useActionState, useState } from "react";
import { approveContractAction, type ApproveContractState } from "@/app/actions/billing";

const initial: ApproveContractState = { ok: false, message: "" };

export default function ContractApproveForm({ token }: { token: string }) {
  const [state, action, pending] = useActionState(approveContractAction, initial);
  const [confirmed, setConfirmed] = useState(false);

  if (state.ok) {
    return (
      <div className="rounded-lg border border-emerald-300 bg-emerald-50 p-6 text-center">
        <p className="text-lg font-bold text-emerald-700">{state.message}</p>
      </div>
    );
  }

  return (
    <form action={action} className="card space-y-4 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-raised)] p-6">
      <input type="hidden" name="token" value={token} />
      <div className="space-y-1.5">
        <h2 className="text-sm font-bold text-[var(--text-primary)]">تایید قرارداد</h2>
        <p className="text-[11px] leading-6 text-[var(--text-secondary)]">
          با تایید، نام، شماره موبایل، زمان و IP شما به‌عنوان رکورد موافقت با مفاد قرارداد ثبت می‌شود.
        </p>
      </div>

      <label className="flex items-start gap-2.5 rounded border border-[var(--border-subtle)] bg-[var(--bg-sunken)] p-3 text-xs leading-6 text-[var(--text-primary)]">
        <input
          type="checkbox"
          checked={confirmed}
          onChange={(e) => setConfirmed(e.target.checked)}
          className="mt-1 h-4 w-4 shrink-0 accent-[var(--brand)]"
        />
        متن قرارداد را کامل مطالعه کردم و با تمام بندهای آن موافقم.
      </label>

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label className="label">نام و نام خانوادگی</label>
          <input name="approvedName" className="input" required minLength={3} />
        </div>
        <div>
          <label className="label">شماره موبایل</label>
          <input name="approvedPhone" className="input" dir="ltr" placeholder="09121234567" inputMode="numeric" required />
        </div>
      </div>

      {state.message && !state.ok && (
        <p className="rounded border border-rose-300 bg-rose-50 px-3 py-2 text-xs text-rose-700">{state.message}</p>
      )}

      <button type="submit" disabled={pending || !confirmed} className="btn btn-primary w-full !py-3 disabled:cursor-not-allowed disabled:opacity-50">
        {pending ? "در حال ثبت تایید..." : "تایید نهایی قرارداد"}
      </button>
    </form>
  );
}
