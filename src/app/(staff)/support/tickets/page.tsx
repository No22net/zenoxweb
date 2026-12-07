import Link from "next/link";
import { requireSupportAgent } from "@/lib/auth";
import {
  getTicketStatusCounts,
  listSupportTickets,
  TICKET_STATUS_LABELS,
  TICKET_PRIORITY_LABELS,
  type TicketInboxRow,
} from "@/lib/support";
import { faDateTime } from "@/lib/format";
import LivePoller from "@/components/LivePoller";
import TicketInboxFilters from "./TicketInboxFilters";
import QuickCloseTicket from "./QuickCloseTicket";

export const dynamic = "force-dynamic";

export const metadata = { title: "تیکت‌ها | پنل پشتیبانی" };

type SearchParams = Promise<{
  status?: string;
  priority?: string;
  q?: string;
  sort?: string;
}>;

/** بج وضعیت — پالت یکدست بین لایت/دارک. */
const STATUS_STYLE: Record<string, string> = {
  OPEN: "border-amber-300 bg-amber-100 text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300",
  ANSWERED: "border-sky-300 bg-sky-100 text-sky-800 dark:border-sky-500/30 dark:bg-sky-500/10 dark:text-sky-300",
  CLOSED: "border-slate-300 bg-slate-200 text-slate-700 dark:border-slate-500/30 dark:bg-slate-500/15 dark:text-slate-300",
};

const PRIORITY_STYLE: Record<string, string> = {
  URGENT: "border-rose-300 bg-rose-100 text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300",
  HIGH: "border-orange-300 bg-orange-100 text-orange-700 dark:border-orange-500/30 dark:bg-orange-500/10 dark:text-orange-300",
  NORMAL: "border-indigo-300 bg-indigo-100 text-indigo-700 dark:border-indigo-500/30 dark:bg-indigo-500/10 dark:text-indigo-300",
  LOW: "border-slate-300 bg-slate-100 text-slate-600 dark:border-slate-500/30 dark:bg-slate-500/10 dark:text-slate-400",
};

/** سن تیکت بدون پاسخ — هرچه بیشتر، فوری‌تر (۴۸+ ساعت قرمز). */
function waitingHint(row: TicketInboxRow): string | null {
  if (row.status !== "OPEN" || row.replyCount > 0) return null;
  const hours = (Date.now() - new Date(row.createdAt).getTime()) / 3_600_000;
  if (hours >= 48) return `${Math.floor(hours / 24)} روز بدون پاسخ`;
  if (hours >= 4) return `${Math.floor(hours)} ساعت بدون پاسخ`;
  return null;
}

/**
 * اینباکس تیکت‌ها — نسخه ۳.۰ (بازطراحی کاربری):
 * - فیلتر وضعیت با شمارشگر زنده، فیلتر اولویت، جستجو در موضوع/مشتری و
 *   مرتب‌سازی (آخرین فعالیت / قدیمی‌ترین / اولویت‌محور) — همه با query string.
 * - هر ردیف: پاسخ‌ها، آخرین فعالیت، هشدار «بدون پاسخ» و اقدام سریع بستن.
 * - فیلترها در کلاینت (TicketInboxFilters) ولی داده سمت سرور فیلتر می‌شود.
 */
export default async function SupportTicketsPage({ searchParams }: { searchParams: SearchParams }) {
  await requireSupportAgent();
  const sp = await searchParams;

  const [tickets, counts] = await Promise.all([
    listSupportTickets({ status: sp.status, priority: sp.priority, q: sp.q, sort: sp.sort }),
    getTicketStatusCounts(),
  ]);

  const hasFilters = Boolean(sp.status || sp.priority || sp.q);

  return (
    <div className="space-y-5">
      {/* پویایی: هر ۱۵ ثانیه بدون رفرش دستی تازه می‌شود (SSE زنده همیشه هم‌زمان refresh فوری می‌زند) */}
      <LivePoller intervalMs={15_000} />

      <header className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
        <div>
          <p className="eyebrow">پشتیبانی</p>
          <h1 className="display mt-1 text-2xl text-[var(--text-primary)]">تیکت‌ها</h1>
        </div>
        <p className="text-xs text-[var(--text-tertiary)]">
          {counts.OPEN ?? 0} بدون پاسخ · {counts.ANSWERED ?? 0} پاسخ‌داده‌شده · {counts.CLOSED ?? 0} بسته
        </p>
      </header>

      <TicketInboxFilters counts={counts} />

      {tickets.length === 0 ? (
        <div className="glass card rounded-lg border-dashed p-10 text-center">
          <p className="text-sm text-[var(--text-secondary)]">
            {hasFilters
              ? "با این فیلترها تیکتی پیدا نشد."
              : "تیکتی ثبت نشده است — پیام‌های فرم تماس و پنل کاربری این‌جا می‌آیند."}
          </p>
          {hasFilters && (
            <Link href="/support/tickets" className="mt-3 inline-block text-xs font-bold text-[var(--brand)] hover:underline">
              نمایش همه‌ی تیکت‌ها
            </Link>
          )}
        </div>
      ) : (
        <ul className="glass card divide-y divide-[var(--border-subtle)] overflow-hidden rounded-lg">
          {tickets.map((t) => {
            const wait = waitingHint(t);
            return (
              <li key={t.id}>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 p-4 transition hover:bg-[var(--surface-hover)]/60">
                  <Link href={`/support/tickets/${t.id}`} className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="truncate text-sm font-bold text-[var(--text-primary)]">{t.subject}</span>
                      <span className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${STATUS_STYLE[t.status] ?? STATUS_STYLE.CLOSED}`}>
                        {TICKET_STATUS_LABELS[t.status as keyof typeof TICKET_STATUS_LABELS] ?? t.status}
                      </span>
                      <span className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${PRIORITY_STYLE[t.priority] ?? PRIORITY_STYLE.NORMAL}`}>
                        {TICKET_PRIORITY_LABELS[t.priority as keyof typeof TICKET_PRIORITY_LABELS] ?? t.priority}
                      </span>
                      {wait && (
                        <span className="rounded-full bg-rose-50 px-2 py-0.5 text-[10px] font-bold text-rose-600 dark:bg-rose-500/10 dark:text-rose-300">
                          ⚠ {wait}
                        </span>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-[var(--text-tertiary)]">
                      <span className="font-bold text-[var(--text-secondary)]">{t.customerName}</span>
                      <span>{t.replyCount > 0 ? `${t.replyCount} پیام` : "بدون پاسخ"}</span>
                      <span>آخرین فعالیت: {faDateTime(t.lastReplyAt ?? t.updatedAt)}</span>
                      <span>ثبت: {faDateTime(t.createdAt)}</span>
                    </div>
                  </Link>

                  <div className="flex items-center gap-2">
                    {t.status !== "CLOSED" && <QuickCloseTicket ticketId={t.id} subject={t.subject} />}
                    <Link
                      href={`/support/tickets/${t.id}`}
                      className="rounded-lg bg-[var(--brand-soft)] px-3 py-1.5 text-[11px] font-bold text-[var(--brand)] transition hover:bg-[var(--brand)] hover:text-[var(--text-invert)]"
                    >
                      مشاهده و پاسخ
                    </Link>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
