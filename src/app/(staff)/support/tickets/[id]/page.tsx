import { notFound, redirect } from "next/navigation";
import Link from "next/link";
import { getCurrentUser } from "@/lib/auth";
import { hasAdminPermission } from "@/lib/permissions";
import { getTicket, TICKET_STATUS_LABELS, TICKET_PRIORITY_LABELS } from "@/lib/support";
import { faDateTime, helperNow } from "@/lib/format";
import TicketReplyForm from "./TicketReplyForm";
import StaffManageForm from "./StaffManageForm";

export const dynamic = "force-dynamic";

export const metadata = { title: "جزئیات تیکت | پنل پشتیبانی" };

type Params = Promise<{ id: string }>;

const STATUS_STYLE: Record<string, string> = {
  OPEN: "border-amber-300 bg-amber-100 text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300",
  ANSWERED: "border-emerald-300 bg-emerald-100 text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300",
  CLOSED: "border-slate-300 bg-slate-200 text-slate-700 dark:border-slate-500/30 dark:bg-slate-500/15 dark:text-slate-300",
};

const PRIORITY_STYLE: Record<string, string> = {
  URGENT: "border-rose-300 bg-rose-100 text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300",
  HIGH: "border-orange-300 bg-orange-100 text-orange-700 dark:border-orange-500/30 dark:bg-orange-500/10 dark:text-orange-300",
  NORMAL: "border-indigo-300 bg-indigo-100 text-indigo-700 dark:border-indigo-500/30 dark:bg-indigo-500/10 dark:text-indigo-300",
  LOW: "border-slate-300 bg-slate-100 text-slate-600 dark:border-slate-500/30 dark:bg-slate-500/10 dark:text-slate-400",
};

/**
 * جزئیات تیکت — نسخه ۳.۰ (بازطراحی مکالمه‌ای):
 * - تاریخچه مثل یک گفتگو: پیام مشتری سمت راست، پاسخ تیم سمت چپ با تینت
 *   برند، هر حباب نام فرستنده + ساعت ثبت دارد.
 * - سایدبار چسبان: اطلاعات مشتری (تلفن/ایمیل کلیک‌پذیر)، متادیتای تیکت و
 *   اکشن «پایان تیکت» — بدون نیاز به اسکرول تا ته صفحه.
 * - فرم پاسخ زیر همان مکالمه تا ادامه‌ی بحث طبیعی به نظر برسد.
 */
export default async function SupportTicketDetailPage({ params }: { params: Params }) {
  const { id } = await params;
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  // تعریف واحد staff: OWNER، نقش SUPPORT، یا ADMIN با دسترسی "support".
  const isStaff =
    user.role === "OWNER" || user.role === "SUPPORT" || hasAdminPermission(user, "support");
  if (!isStaff) redirect("/account");

  const data = await getTicket(id, user.id, true);
  if (!data) notFound();

  const { ticket, customer, replies } = data;

  const statusKey = ticket.status as "OPEN" | "ANSWERED" | "CLOSED";
  const priorityKey = ticket.priority as "LOW" | "NORMAL" | "HIGH" | "URGENT";
  const waitingDays = Math.floor(
    (helperNow() - new Date(ticket.createdAt).getTime()) / 86_400_000,
  );

  return (
    <div className="space-y-4">
      {/* هدر: موضوع + بج‌ها + بازگشت */}
      <header className="glass card p-5">
        <Link
          href="/support/tickets"
          className="mb-3 inline-flex items-center gap-1 text-[11px] font-bold text-[var(--brand)] hover:underline"
        >
          <span className="material-symbols text-sm" aria-hidden>
            arrow_forward
          </span>
          بازگشت به اینباکس تیکت‌ها
        </Link>
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-xl font-black text-[var(--text-primary)]">{ticket.subject}</h1>
          <span className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${STATUS_STYLE[statusKey]}`}>
            {TICKET_STATUS_LABELS[statusKey]}
          </span>
          <span className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${PRIORITY_STYLE[priorityKey]}`}>
            اولویت: {TICKET_PRIORITY_LABELS[priorityKey]}
          </span>
        </div>
        <p className="mt-1.5 text-xs text-[var(--text-tertiary)]">
          تیکت #{ticket.id.slice(0, 8)} · ثبت {faDateTime(ticket.createdAt)}
          {waitingDays >= 1 && statusKey !== "CLOSED" && ` · ${waitingDays} روز از ثبت گذشته`}
          {ticket.closedAt && ` · بسته‌شده در ${faDateTime(ticket.closedAt)}`}
        </p>
      </header>

      <div className="grid gap-4 @4xl:grid-cols-3">
        {/* ستون اصلی: مکالمه + فرم پاسخ */}
        <div className="space-y-4 @4xl:col-span-2">
          <section className="glass card p-5">
            <h2 className="mb-4 text-sm font-black text-[var(--text-primary)]">گفتگو</h2>

            <div className="flex flex-col gap-3">
              {/* پیام اصلی تیکت — حباب مشتری */}
              <div className="flex justify-start">
                <div className="max-w-[85%] rounded-2xl rounded-tr-sm border border-[var(--border-subtle)] bg-[var(--surface-2)]/70 p-4">
                  <div className="mb-1.5 flex flex-wrap items-center gap-2">
                    <span className="text-xs font-bold text-[var(--text-primary)]">
                      {customer?.name ?? "مشتری"}
                    </span>
                    <span className="rounded-full bg-[var(--bg-sunken)] px-2 py-0.5 text-[10px] text-[var(--text-tertiary)]">
                      مشتری
                    </span>
                    <span className="text-[10px] text-[var(--text-tertiary)]">{faDateTime(ticket.createdAt)}</span>
                  </div>
                  <p className="whitespace-pre-wrap text-sm leading-7 text-[var(--text-primary)]">{ticket.message}</p>
                </div>
              </div>

              {/* پاسخ‌ها — کارشناس سمت چپ با تint برند، مشتری سمت راست */}
              {replies.map((r) => (
                <div key={r.id} className={`flex ${r.isStaff ? "justify-end" : "justify-start"}`}>
                  <div
                    className={`max-w-[85%] rounded-2xl p-4 ${
                      r.isStaff
                        ? "rounded-tl-sm bg-[var(--brand-soft)] ring-1 ring-[var(--brand)]/20"
                        : "rounded-tr-sm border border-[var(--border-subtle)] bg-[var(--surface-2)]/70"
                    }`}
                  >
                    <div className="mb-1.5 flex flex-wrap items-center gap-2">
                      <span className="text-xs font-bold text-[var(--text-primary)]">{r.sender}</span>
                      {r.isStaff && (
                        <span className="rounded-full bg-[var(--brand)] px-2 py-0.5 text-[10px] font-bold text-[var(--text-invert)]">
                          تیم پشتیبانی
                        </span>
                      )}
                      <span className="text-[10px] text-[var(--text-tertiary)]">{faDateTime(r.createdAt)}</span>
                    </div>
                    <p className="whitespace-pre-wrap text-sm leading-7 text-[var(--text-primary)]">{r.message}</p>
                  </div>
                </div>
              ))}

              {replies.length === 0 && (
                <p className="py-4 text-center text-xs text-[var(--text-tertiary)]">
                  هنوز پاسخی ثبت نشده — اولین پاسخ شما وضعیت را به «پاسخ داده شده» می‌برد.
                </p>
              )}
            </div>
          </section>

          {/* فرم پاسخ، در ادامه‌ی مکالمه */}
          {ticket.status === "CLOSED" ? (
            <section className="glass card p-5">
              <h2 className="mb-2 text-sm font-black text-[var(--text-primary)]">پاسخ جدید</h2>
              <p className="rounded-xl bg-[var(--surface-2)]/60 px-3 py-2.5 text-xs leading-6 text-[var(--text-secondary)]">
                این تیکت برای همیشه بسته شده و امکان ارسال پیام جدید در آن وجود ندارد.
                {ticket.closedByName && ` (بسته‌شده توسط ${ticket.closedByName})`}
              </p>
            </section>
          ) : (
            <section className="glass card space-y-3 p-5">
              <h2 className="text-sm font-black text-[var(--text-primary)]">
                پاسخ به {customer?.name ?? "مشتری"}
              </h2>
              <p className="text-[11px] text-[var(--text-tertiary)]">
                با ارسال پاسخ، ایمیل + پیامک اطلاع‌رسانی برای مشتری می‌رود و تیکت «پاسخ داده شده» می‌شود.
              </p>
              <TicketReplyForm ticketId={ticket.id} />
            </section>
          )}
        </div>

        {/* سایدبار چسبان: مشتری + متادیتای + مدیریت */}
        <aside className="space-y-4 lg:sticky lg:top-24 lg:h-fit">
          <section className="glass card p-5">
            <h2 className="mb-3 text-sm font-black text-[var(--text-primary)]">مشتری</h2>
            <div className="space-y-2 text-xs">
              <p className="text-sm font-bold text-[var(--text-primary)]">{customer?.name ?? "—"}</p>
              {customer?.email && (
                <a
                  href={`mailto:${customer.email}`}
                  dir="ltr"
                  className="block truncate font-mono text-[var(--text-secondary)] hover:text-[var(--brand)]"
                >
                  {customer.email}
                </a>
              )}
              {customer?.phone && (
                <a
                  href={`tel:${customer.phone}`}
                  dir="ltr"
                  className="block font-mono text-[var(--text-secondary)] hover:text-[var(--brand)]"
                >
                  {customer.phone}
                </a>
              )}
            </div>
          </section>

          <section className="glass card p-5">
            <h2 className="mb-3 text-sm font-black text-[var(--text-primary)]">خلاصه‌ی تیکت</h2>
            <dl className="space-y-2 text-xs">
              <div className="flex items-center justify-between gap-2">
                <dt className="text-[var(--text-tertiary)]">تعداد پیام‌ها</dt>
                <dd className="font-bold text-[var(--text-primary)]">{replies.length + 1}</dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-[var(--text-tertiary)]">تاریخ ثبت</dt>
                <dd className="font-bold text-[var(--text-primary)]">{faDateTime(ticket.createdAt)}</dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-[var(--text-tertiary)]">آخرین بروزرسانی</dt>
                <dd className="font-bold text-[var(--text-primary)]">{faDateTime(ticket.updatedAt)}</dd>
              </div>
              {ticket.orderId && (
                <div className="flex items-center justify-between gap-2">
                  <dt className="text-[var(--text-tertiary)]">مرتبط با سفارش</dt>
                  <dd className="font-bold text-[var(--brand)]">سفارش #{ticket.orderId.slice(0, 8)}</dd>
                </div>
              )}
            </dl>
          </section>

          <StaffManageForm ticketId={ticket.id} currentStatus={ticket.status} isStaff />
        </aside>
      </div>
    </div>
  );
}
