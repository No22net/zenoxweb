"use client";

import { useActionState } from "react";
import { replyTicketAction } from "@/app/actions/support";

export default function TicketReplyForm({ ticketId }: { ticketId: string }) {
  const [state, formAction, pending] = useActionState(replyTicketAction, { ok: false, message: "" });

  return (
    <form action={formAction} className="space-y-3">
      <input type="hidden" name="ticketId" value={ticketId} />
      <div>
        <textarea
          name="message"
          className="input min-h-24"
          placeholder="پیام خود را بنویسید..."
          required
        />
      </div>
      {state.message && (
        <p className={`rounded-xl px-3 py-2 text-xs ${state.ok ? "bg-emerald-50 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-300" : "bg-rose-50 dark:bg-rose-500/10 text-rose-700 dark:text-rose-300"}`}>
          {state.message}
        </p>
      )}
      <button type="submit" disabled={pending} className="btn btn-primary">
        {pending ? "در حال ارسال..." : "ارسال پاسخ"}
      </button>
    </form>
  );
}
