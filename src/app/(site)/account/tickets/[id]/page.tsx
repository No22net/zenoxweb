import { notFound, redirect } from "next/navigation";
import Link from "next/link";
import { getCurrentUser } from "@/lib/auth";
import { hasAdminPermission } from "@/lib/permissions";
import { getTicket, TICKET_STATUS_LABELS, TICKET_PRIORITY_LABELS } from "@/lib/support";
import { faDate } from "@/lib/format";
import TicketReplyForm from "./TicketReplyForm";
import StaffManageForm from "./StaffManageForm";

export const dynamic = "force-dynamic";

type Params = Promise<{ id: string }>;

export default async function TicketDetailPage({ params }: { params: Params }) {
  const { id } = await params;
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  // "isStaff" یعنی این کاربر واقعاً اجازه دارد تیکت هر مشتری را ببیند —
  // این فقط برای OWNER یا ADMINی که دسترسی "support" دارد درست است. یک
  // ADMIN بدون این دسترسی باید مثل مشتری فقط تیکت‌های خودش (که عملاً ندارد)
  // را ببیند، نه تیکت مشتریان دیگر.
  const isStaff = user.role === "OWNER" || hasAdminPermission(user, "support");
  const data = await getTicket(id, user.id, isStaff);
  if (!data) notFound();

  const { ticket, customer, replies } = data;
  const isOwner = ticket.customerId === user.id;

  if (!isOwner && !isStaff) notFound();

  return (
    <div className="space-y-6">
      <header className="glass card flex flex-wrap items-center justify-between gap-3 p-6">
        <div>
          <h1 className="text-xl font-black text-[var(--text-primary)]">
            تیکت #{ticket.id.slice(0, 8)} - {ticket.subject}
          </h1>
          <p className="mt-1 text-xs text-[var(--text-secondary)]">
            توسط {customer?.name} — {faDate(ticket.createdAt)}
          </p>
        </div>
        <div className="flex gap-2">
          <span
            className={`rounded-full px-3 py-1 text-xs ${
              ticket.status === "OPEN"
                ? "bg-amber-100 dark:bg-amber-500/15 text-amber-700 dark:text-amber-300"
                : ticket.status === "ANSWERED"
                  ? "bg-emerald-100 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                  : "bg-[var(--surface-2)] text-[var(--text-primary)]"
            }`}
          >
            {TICKET_STATUS_LABELS[ticket.status as "OPEN" | "ANSWERED" | "CLOSED"]}
          </span>
          <span
            className={`rounded-full px-3 py-1 text-xs ${
              ticket.priority === "URGENT"
                ? "bg-red-100 dark:bg-red-500/15 text-red-700 dark:text-red-300"
                : ticket.priority === "HIGH"
                  ? "bg-orange-100 text-orange-700"
                  : ticket.priority === "NORMAL"
                    ? "bg-blue-100 dark:bg-blue-500/15 text-blue-700 dark:text-blue-300"
                    : "bg-[var(--surface-2)] text-[var(--text-primary)]"
            }`}
          >
            {TICKET_PRIORITY_LABELS[ticket.priority as "LOW" | "NORMAL" | "HIGH" | "URGENT"]}
          </span>
        </div>
      </header>

      <section className="glass card space-y-3 p-6">
        <div className="rounded-xl bg-[var(--glass-soft-bg)] p-4 text-sm leading-7 text-[var(--text-primary)] whitespace-pre-wrap">
          {ticket.message}
        </div>
      </section>

      {replies.length > 0 && (
        <section className="glass card space-y-4 p-6">
          <h2 className="text-sm font-bold text-[var(--text-primary)]">پاسخ‌ها</h2>
          {replies.map((r) => (
            <div key={r.id} className={`rounded-xl p-4 ${r.isStaff ? "bg-[var(--brand-soft)]" : "bg-[var(--bg-sunken)] bg-[var(--surface-2)]/60"}`}>
              <div className="flex items-center gap-2 mb-2">
                <span className="text-xs font-bold text-[var(--text-primary)]">{r.sender}</span>
                {r.isStaff && <span className="rounded-full bg-indigo-200 px-2 py-0.5 text-[10px] text-[var(--brand)]">تیم پشتیبانی</span>}
                <span className="text-[11px] text-[var(--text-tertiary)]">{faDate(r.createdAt)}</span>
              </div>
              <p className="text-xs leading-6 text-[var(--text-primary)] whitespace-pre-wrap">{r.message}</p>
            </div>
          ))}
        </section>
      )}

      {ticket.status === "CLOSED" ? (
        <section className="glass card p-6">
          <h2 className="mb-2 text-sm font-bold text-[var(--text-primary)]">پاسخ جدید</h2>
          <p className="rounded-xl bg-[var(--bg-sunken)] bg-[var(--surface-2)]/60 px-3 py-2 text-xs text-[var(--text-secondary)]">
            این تیکت برای همیشه بسته شده و امکان ارسال پیام جدید در آن وجود ندارد.
            {ticket.closedByName && ` (بسته‌شده توسط ${ticket.closedByName})`}
          </p>
        </section>
      ) : (
        <section className="glass card space-y-4 p-6">
          <h2 className="text-sm font-bold text-[var(--text-primary)]">پاسخ جدید</h2>
          <TicketReplyForm ticketId={ticket.id} />
        </section>
      )}

      {/* دکمه‌ی «پایان تیکت» هم برای تیم پشتیبانی و هم برای خودِ مشتری صاحب
          تیکت نمایش داده می‌شود — هرکدام می‌توانند تیکت را برای همیشه ببندند. */}
      {(isStaff || isOwner) && (
        <StaffManageForm ticketId={ticket.id} currentStatus={ticket.status} isStaff={isStaff} />
      )}

      <Link href="/account/tickets" className="btn btn-ghost">
        بازگشت به تیکت‌ها
      </Link>
    </div>
  );
}
