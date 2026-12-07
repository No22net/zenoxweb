import { faDateTime } from "@/lib/format";

type Summary = {
  admin: { id: string; name: string; role: string };
  completedCount: number;
  inProgressCount: number;
  pendingCreatedCount: number;
  cancelledCount: number;
  avgCompletionMs: number | null;
  lastActivityAt: Date | null;
};

function formatDuration(ms: number | null): string {
  if (ms === null) return "—";
  const hours = ms / (1000 * 60 * 60);
  if (hours < 1) return `${Math.round(ms / (1000 * 60))} دقیقه`;
  if (hours < 24) return `${hours.toFixed(1)} ساعت`;
  return `${(hours / 24).toFixed(1)} روز`;
}

export default function AdminPerformancePanel({ summary }: { summary: Summary[] }) {
  return (
    <div className="glass card overflow-x-auto p-6">
      <h2 className="mb-4 text-sm font-black text-[var(--text-primary)]">عملکرد ادمین‌ها</h2>
      <table className="data w-full min-w-[760px] table-cards">
        <thead>
          <tr>
            <th>ادمین</th>
            <th>انجام‌شده</th>
            <th>در حال انجام</th>
            <th>در انتظار (ساخته‌شده توسط او)</th>
            <th>لغوشده</th>
            <th>میانگین زمان تکمیل</th>
            <th>آخرین فعالیت</th>
          </tr>
        </thead>
        <tbody>
          {summary.map((s) => (
            <tr key={s.admin.id}>
              <td data-label="ادمین">
                <span className="font-bold text-[var(--text-primary)]">{s.admin.name}</span>
                <span className="mr-1.5 text-[10px] text-[var(--text-tertiary)] dark:text-[var(--text-tertiary)]">
                  {s.admin.role === "OWNER" ? "مالک" : "ادمین"}
                </span>
              </td>
              <td className="font-bold text-emerald-700 dark:text-emerald-300" data-label="انجام‌شده">{s.completedCount}</td>
              <td className="text-[var(--brand)]" data-label="در حال انجام">{s.inProgressCount}</td>
              <td data-label="در انتظار (ساخته‌شده توسط او)">{s.pendingCreatedCount}</td>
              <td className="text-rose-600" data-label="لغوشده">{s.cancelledCount}</td>
              <td data-label="میانگین زمان تکمیل">{formatDuration(s.avgCompletionMs)}</td>
              <td className="text-[11px] text-[var(--text-tertiary)]" data-label="آخرین فعالیت">{s.lastActivityAt ? faDateTime(s.lastActivityAt) : "—"}</td>
            </tr>
          ))}
          {summary.length === 0 && (
            <tr>
              <td colSpan={7} className="text-xs text-[var(--text-tertiary)]">
                هنوز ادمینی ثبت نشده.
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}
