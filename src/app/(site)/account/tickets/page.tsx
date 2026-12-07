import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { getCustomerTickets } from "@/lib/support";
import { TICKET_PRIORITY_LABELS, TICKET_STATUS_LABELS } from "@/lib/support";
import { faDate } from "@/lib/format";

export const dynamic = "force-dynamic";

export default async function CustomerTicketsPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const tickets = await getCustomerTickets(user.id);

  return (
    <div className="space-y-6">
      <header className="glass card flex items-center justify-between p-6">
        <div>
          <h1 className="text-xl font-black text-[var(--text-primary)]">تیکت‌های پشتیبانی</h1>
          <p className="mt-1 text-xs text-[var(--text-secondary)]">تمام درخواست‌های پشتیبانی و مکاتبه‌های شما</p>
        </div>
        <Link href="/account/tickets/new" className="btn btn-primary">
          + تیکت جدید
        </Link>
      </header>

      <div className="glass card overflow-x-auto p-6">
        {tickets.length === 0 ? (
          <p className="text-xs text-[var(--text-secondary)]">تیکتی ثبت نکرده‌اید.</p>
        ) : (
          <table className="data w-full min-w-[640px] table-cards">
            <thead>
              <tr>
                <th>موضوع</th>
                <th>اولویت</th>
                <th>وضعیت</th>
                <th>تاریخ ایجاد</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {tickets.map((t) => (
                <tr key={t.id}>
                  <td className="font-bold text-[var(--text-primary)]" data-label="موضوع">{t.subject}</td>
                  <td data-label="اولویت">
                    <span
                      className={`rounded-full px-2 py-1 text-[11px] ${
                        t.priority === "URGENT"
                          ? "bg-red-100 dark:bg-red-500/15 text-red-700 dark:text-red-300"
                          : t.priority === "HIGH"
                            ? "bg-orange-100 text-orange-700"
                            : t.priority === "NORMAL"
                              ? "bg-blue-100 dark:bg-blue-500/15 text-blue-700 dark:text-blue-300"
                              : "bg-[var(--surface-2)] text-[var(--text-primary)]"
                      }`}
                    >
                      {TICKET_PRIORITY_LABELS[t.priority as "LOW" | "NORMAL" | "HIGH" | "URGENT"]}
                    </span>
                  </td>
                  <td data-label="وضعیت">
                    <span
                      className={`rounded-full px-2 py-1 text-[11px] ${
                        t.status === "OPEN"
                          ? "bg-amber-100 dark:bg-amber-500/15 text-amber-700 dark:text-amber-300"
                          : t.status === "ANSWERED"
                            ? "bg-emerald-100 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                            : "bg-[var(--surface-2)] text-[var(--text-primary)]"
                      }`}
                    >
                      {TICKET_STATUS_LABELS[t.status as "OPEN" | "ANSWERED" | "CLOSED"]}
                    </span>
                  </td>
                  <td data-label="تاریخ ایجاد">{faDate(t.createdAt)}</td>
                  <td>
                    <Link href={`/account/tickets/${t.id}`} className="text-xs font-bold text-[var(--brand)]">
                      باز
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
