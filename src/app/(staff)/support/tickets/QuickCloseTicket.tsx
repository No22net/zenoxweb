"use client";

import { useActionState, useState } from "react";
import { closeTicketAction, type SupportActionState } from "@/app/actions/support";

const initial: SupportActionState = { ok: false, message: "" };

/**
 * اقدام سریع «بستن تیکت» در ردیف‌های اینباکس — همان closeTicketAction صفحه‌ی
 * جزئیات، با تایید درون‌خطی (چون برگشت‌ناپذیر است). بعد از موفقیت،
 * خودِ اکشن /support/tickets را revalidate می‌کند و ردیف تازه می‌شود.
 */
export default function QuickCloseTicket({
  ticketId,
  subject,
}: {
  ticketId: string;
  subject: string;
}) {
  const [state, action, pending] = useActionState(closeTicketAction, initial);
  const [confirming, setConfirming] = useState(false);

  // بعد از موفقیت، اکشن صفحه را revalidate می‌کند و وضعیت ردیف از سرور
  // تازه می‌شود؛ تا آن لحظه تایید موفق نشان می‌دهیم.
  if (state.ok) {
    return (
      <span className="rounded-lg bg-emerald-50 px-2.5 py-1.5 text-[11px] font-bold text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300">
        بسته شد ✓
      </span>
    );
  }

  if (!confirming) {
    return (
      <button
        type="button"
        onClick={() => setConfirming(true)}
        title={`بستن دائمی تیکت «${subject}»`}
        aria-label={`بستن تیکت ${subject}`}
        className="grid h-8 w-8 place-items-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-raised)] text-[var(--text-tertiary)] transition hover:border-rose-300 hover:text-rose-600 dark:hover:border-rose-500/40"
      >
        <span className="material-symbols text-base" aria-hidden>
          task_alt
        </span>
      </button>
    );
  }

  return (
    <div className="flex items-center gap-1.5">
      <form action={action}>
        <input type="hidden" name="ticketId" value={ticketId} />
        <button
          type="submit"
          disabled={pending}
          className="rounded-lg bg-rose-600 px-2.5 py-1.5 text-[11px] font-bold text-white transition hover:bg-rose-700 disabled:opacity-60"
        >
          {pending ? "در حال بستن..." : "بله، برای همیشه"}
        </button>
      </form>
      <button
        type="button"
        onClick={() => setConfirming(false)}
        className="rounded-lg border border-[var(--border-subtle)] px-2.5 py-1.5 text-[11px] font-bold text-[var(--text-secondary)]"
      >
        انصراف
      </button>
      {!state.ok && state.message && (
        <span className="text-[10px] text-rose-600">{state.message}</span>
      )}
    </div>
  );
}
