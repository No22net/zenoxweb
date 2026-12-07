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
          className="input min-h-28 resize-y"
          placeholder="پاسخ خود را بنویسید... (Ctrl+Enter برای ارسال سریع)"
          required
          onKeyDown={(e) => {
            // میان‌بر ارسال: ترکیبی پرکاربرد در اینباکس‌های پشتیبانی
            if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
              e.preventDefault();
              e.currentTarget.form?.requestSubmit();
            }
          }}
        />
      </div>
      {state.message && (
        <p className={`rounded-xl px-3 py-2 text-xs ${state.ok ? "bg-emerald-50 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-300" : "bg-rose-50 dark:bg-rose-500/10 text-rose-700 dark:text-rose-300"}`}>
          {state.message}
        </p>
      )}
      <div className="flex items-center justify-between gap-3">
        <p className="text-[11px] text-[var(--text-tertiary)]">ارسال‌شده = اطلاع‌رسانی ایمیل + پیامک به مشتری</p>
        <button type="submit" disabled={pending} className="btn btn-primary">
          {pending ? "در حال ارسال..." : "ارسال پاسخ"}
        </button>
      </div>
    </form>
  );
}
