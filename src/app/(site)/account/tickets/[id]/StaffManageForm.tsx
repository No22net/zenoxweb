"use client";

import { useActionState, useState } from "react";
import { closeTicketAction, type SupportActionState } from "@/app/actions/support";

const initial: SupportActionState = { ok: false, message: "" };

/**
 * جایگزین select قابل‌تغییر قبلی (باز/پاسخ‌داده‌شده/بسته) با یک دکمه‌ی
 * «پایان تیکت» — بستن دائمی و برگشت‌ناپذیر. بعد از تایید، دیگر امکان پاسخ
 * جدید (نه از طرف تیم و نه از طرف مشتری) در این تیکت وجود ندارد؛ فقط در
 * دیتابیس برای مشاهده باقی می‌ماند.
 */
export default function StaffManageForm({
  ticketId,
  currentStatus,
  isStaff = true,
}: {
  ticketId: string;
  currentStatus: string;
  isStaff?: boolean;
}) {
  const [state, action, pending] = useActionState(closeTicketAction, initial);
  const [confirming, setConfirming] = useState(false);

  if (currentStatus === "CLOSED") {
    return (
      <section className="glass card p-6">
        <h2 className="text-sm font-bold text-[var(--text-primary)]">{isStaff ? "مدیریت تیکت (فقط برای تیم)" : "وضعیت تیکت"}</h2>
        <p className="mt-2 rounded-xl bg-[var(--bg-sunken)] bg-[var(--surface-2)]/60 px-3 py-2 text-xs text-[var(--text-secondary)]">
          این تیکت برای همیشه بسته شده و امکان ارسال پیام جدید در آن وجود ندارد.
        </p>
      </section>
    );
  }

  return (
    <section className="glass card space-y-3 p-6">
      <h2 className="text-sm font-bold text-[var(--text-primary)]">{isStaff ? "مدیریت تیکت (فقط برای تیم)" : "وضعیت تیکت"}</h2>
      <form action={action} className="space-y-2">
        <input type="hidden" name="ticketId" value={ticketId} />
        {!confirming ? (
          <button
            type="button"
            onClick={() => setConfirming(true)}
            className="btn btn-ghost w-full text-rose-600"
          >
            پایان تیکت
          </button>
        ) : (
          <div className="space-y-2">
            <p className="rounded-xl bg-rose-50 dark:bg-rose-500/10 px-3 py-2 text-[11px] leading-6 text-rose-700 dark:text-rose-300">
              با پایان‌دادن، این تیکت برای همیشه بسته می‌شود و دیگر قابل‌بازگشایی یا پاسخ‌گویی نیست. مطمئنید؟
            </p>
            <div className="flex gap-2">
              <button type="submit" disabled={pending} className="btn btn-primary flex-1 !bg-rose-600 hover:!bg-rose-700">
                {pending ? "در حال ثبت..." : "بله، تیکت را برای همیشه ببند"}
              </button>
              <button type="button" onClick={() => setConfirming(false)} className="btn btn-ghost">
                انصراف
              </button>
            </div>
          </div>
        )}
      </form>
      {state.message && (
        <p className={`rounded-xl px-3 py-2 text-xs ${state.ok ? "bg-emerald-50 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-300" : "bg-rose-50 dark:bg-rose-500/10 text-rose-700 dark:text-rose-300"}`}>
          {state.message}
        </p>
      )}
    </section>
  );
}
