import { faDate } from "@/lib/format";
import { resendNotificationAction } from "@/app/actions/admin";
import FeedbackForm from "@/components/admin/FeedbackForm";
import type { notificationLogs } from "@/db/schema";

type NotificationLog = typeof notificationLogs.$inferSelect;

/**
 * لاگ پیام‌ها — نسخه ۳.۱ (جدول دسکتاپ + کارت موبایل)
 *
 * قبلاً یک جدول `min-w-[760px]` بود؛ روی موبایل کاربر باید افقی اسکرول می‌کرد
 * و عملاً نمی‌توانست لاگ را بخواند. حالا در دسکتاپ همان جدول و در موبایل کارت
 * است — با همان داده و همان اکشن «ارسال مجدد» (بدون تکرار منطق نمایشی: هر دو
 * از StatusBadge و LogAction استفاده می‌کنند).
 */
function StatusBadge({ status }: { status: string }) {
  const cls =
    status === "SENT"
      ? "bg-emerald-100 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
      : status === "FAILED"
        ? "bg-rose-100 dark:bg-rose-500/15 text-rose-700 dark:text-rose-300"
        : "bg-[var(--surface-2)] text-[var(--text-secondary)]";
  return (
    <span className={`rounded-full px-2 py-1 text-[11px] ${cls}`}>
      {status === "SENT" ? "ارسال شد" : status === "FAILED" ? "ناموفق" : "در انتظار"}
    </span>
  );
}

function DeliveryNote({ log }: { log: NotificationLog }) {
  if (!log.deliveryLabel) return null;
  return (
    <span className="mt-1 block text-[10px] leading-4 text-[var(--text-tertiary)]">
      تحویل: {log.deliveryLabel}
      {log.deliveryState ? ` (کد ${log.deliveryState})` : ""}
    </span>
  );
}

function LogAction({ log }: { log: NotificationLog }) {
  if (log.status !== "FAILED") return <span className="text-[var(--text-tertiary)]">—</span>;
  return (
    <FeedbackForm action={resendNotificationAction} label="ارسال دوباره اعلان" quiet>
      <input type="hidden" name="id" value={log.id} />
      <button type="submit" className="text-xs font-bold text-[var(--brand)]">
        ارسال مجدد
      </button>
    </FeedbackForm>
  );
}

export default function LogList({ rows }: { rows: NotificationLog[] }) {
  if (rows.length === 0) {
    return (
      <section className="glass card p-6 text-xs text-[var(--text-tertiary)]">
        هنوز پیامی ارسال نشده است.
      </section>
    );
  }

  return (
    <>
      {/* دسکتاپ — جدول کامل */}
      <section className="glass card hidden overflow-x-auto p-6 md:block">
        <table className="data w-full min-w-[760px] table-cards">
          <thead>
            <tr>
              <th>رویداد</th>
              <th>کانال</th>
              <th>Provider</th>
              <th>گیرنده</th>
              <th>وضعیت</th>
              <th>خطا</th>
              <th>تاریخ</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {rows.map((log) => (
              <tr key={log.id}>
                <td className="text-[var(--text-primary)]" data-label="رویداد">{log.event}</td>
                <td data-label="کانال">{log.channel === "SMS" ? "پیامک" : "ایمیل"}</td>
                <td className="text-[var(--text-tertiary)]" data-label="Provider">{log.provider}</td>
                <td className="font-mono text-xs text-[var(--text-secondary)]" data-label="گیرنده">{log.recipient}</td>
                <td data-label="وضعیت">
                  <StatusBadge status={log.status} />
                  <DeliveryNote log={log} />
                </td>
                <td className="max-w-[220px] truncate text-[11px] text-rose-600" title={log.errorMessage ?? ""} data-label="خطا">
                  {log.errorMessage ?? "—"}
                </td>
                <td className="text-[var(--text-tertiary)]" data-label="تاریخ">{faDate(log.createdAt)}</td>
                <td>
                  <LogAction log={log} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      {/* موبایل — کارت‌های خوانا (جدول ۷۶۰px روی گوشی قابل استفاده نبود) */}
      <section className="space-y-3 md:hidden">
        {rows.map((log) => (
          <article key={log.id} className="glass card space-y-2.5 p-4">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="truncate text-sm font-bold text-[var(--text-primary)]">{log.event}</p>
                <p className="mt-0.5 text-[11px] text-[var(--text-tertiary)]">
                  {log.channel === "SMS" ? "پیامک" : "ایمیل"} · {log.provider} · {faDate(log.createdAt)}
                </p>
              </div>
              <StatusBadge status={log.status} />
            </div>
            <p className="break-all font-mono text-[11px] text-[var(--text-secondary)]" dir="ltr">
              {log.recipient}
            </p>
            <DeliveryNote log={log} />
            {log.errorMessage ? (
              <p className="rounded-lg bg-rose-50 p-2 text-[11px] leading-5 text-rose-700 dark:bg-rose-500/10 dark:text-rose-300">
                {log.errorMessage}
              </p>
            ) : null}
            <LogAction log={log} />
          </article>
        ))}
      </section>
    </>
  );
}
