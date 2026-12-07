import Link from "next/link";
import { and, count, desc, eq, ilike, inArray, or } from "drizzle-orm";
import { db } from "@/db";
import { chatMessages, chatThreads } from "@/db/schema";
import { faDate, toFa } from "@/lib/format";
import LivePoller from "@/components/LivePoller";
import ChatInboxFilters from "./ChatInboxFilters";

export const dynamic = "force-dynamic";

export const metadata = { title: "چت آنلاین | پنل پشتیبانی" };

type SearchParams = Promise<{ status?: string; q?: string }>;

const STATUS_STYLE: Record<string, string> = {
  OPEN: "border-amber-300 bg-amber-100 text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300",
  ANSWERED: "border-emerald-300 bg-emerald-100 text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300",
  CLOSED: "border-slate-300 bg-slate-200 text-slate-700 dark:border-slate-500/30 dark:bg-slate-500/15 dark:text-slate-300",
};

const STATUS_LABELS: Record<string, string> = {
  OPEN: "در انتظار پاسخ",
  ANSWERED: "پاسخ داده شد",
  CLOSED: "بسته",
};

/** زمان نسبی فارسی: «همین حالا»، «۵ دقیقه پیش»، «۲ ساعت پیش»، «۳ روز پیش»… */
function relTime(d: Date): string {
  const diff = Date.now() - d.getTime();
  const m = Math.floor(diff / 60_000);
  if (m < 1) return "همین حالا";
  if (m < 60) return `${toFa(m)} دقیقه پیش`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${toFa(h)} ساعت پیش`;
  const days = Math.floor(h / 24);
  if (days < 7) return `${toFa(days)} روز پیش`;
  return faDate(d);
}

/**
 * اینباکس چت آنلاین — نسخه ۳.۰ (بازطراحی کاربری):
 * - فیلتر وضعیت با شمارشگر + جستجو (بدون N+1: پیش‌نمایش‌ها با یک کوئری).
 * - بج «در انتظار پاسخ» برای گفتگوهایی که بازدیدکننده منتظر ماست + نشان
 *   «تبدیل‌شده به تیکت» برای گفتگوهایی که به تیکت ختم شده‌اند.
 * - زمان نسبی («۵ دقیقه پیش») + رفرش زنده هر ۱۵ ثانیه.
 */
export default async function SupportChatInbox({ searchParams }: { searchParams: SearchParams }) {
  const sp = await searchParams;
  const status = sp.status && ["OPEN", "ANSWERED", "CLOSED"].includes(sp.status) ? sp.status : undefined;
  const q = (sp.q ?? "").trim();

  const conds = [];
  if (status) conds.push(eq(chatThreads.status, status));
  if (q) conds.push(or(ilike(chatThreads.visitorName, `%${q}%`), ilike(chatThreads.visitorContact, `%${q}%`))!);
  const where = conds.length > 0 ? and(...conds) : undefined;

  const [threads, statusRows] = await Promise.all([
    db.select().from(chatThreads).where(where).orderBy(desc(chatThreads.lastMessageAt)).limit(100),
    db.select({ status: chatThreads.status, n: count() }).from(chatThreads).groupBy(chatThreads.status),
  ]);

  const counts: Record<string, number> = { OPEN: 0, ANSWERED: 0, CLOSED: 0 };
  for (const r of statusRows) counts[r.status] = r.n;

  // پیش‌نمایش آخرین پیام هر مکالمه — یک کوئری برای همه‌ی ردیف‌های دیده‌شده
  const previews = new Map<string, { body: string; sender: string }>();
  if (threads.length > 0) {
    const recent = await db
      .select()
      .from(chatMessages)
      .where(inArray(chatMessages.threadId, threads.slice(0, 60).map((t) => t.id)))
      .orderBy(desc(chatMessages.createdAt))
      .limit(600);
    for (const m of recent) {
      if (!previews.has(m.threadId)) previews.set(m.threadId, { body: m.body, sender: m.sender });
    }
  }

  const hasFilter = Boolean(status || q);

  return (
    <div className="space-y-5">
      <LivePoller intervalMs={15_000} />

      <header className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
        <div>
          <p className="eyebrow">چت آنلاین</p>
          <h1 className="display mt-1 text-2xl text-[var(--text-primary)]">گفتگوها</h1>
        </div>
        <p className="text-xs text-[var(--text-tertiary)]">
          {counts.OPEN ?? 0} در انتظار پاسخ · {counts.ANSWERED ?? 0} پاسخ‌داده‌شده · {counts.CLOSED ?? 0} بسته
        </p>
      </header>

      <ChatInboxFilters counts={counts} />

      {threads.length === 0 && (
        <div className="rounded-lg border border-dashed border-[var(--border-strong)] p-10 text-center">
          <p className="text-sm text-[var(--text-secondary)]">
            {hasFilter ? "با این فیلترها گفتگویی پیدا نشد." : "هنوز گفتگویی شروع نشده است — ویجت چت سایت، مهمان‌ها را همین‌جا می‌آورد."}
          </p>
          {hasFilter && (
            <Link href="/support/chat" className="mt-3 inline-block text-xs font-bold text-[var(--brand)] hover:underline">
              نمایش همه‌ی گفتگوها
            </Link>
          )}
        </div>
      )}

      <div className="grid gap-2 @2xl:grid-cols-2">
        {threads.map((t) => {
          const preview = previews.get(t.id);
          const waiting = t.status === "OPEN";
          return (
            <Link
              key={t.id}
              href={`/support/chat/${t.id}`}
              className={`block rounded-lg border bg-[var(--bg-raised)] p-4 transition hover:border-[var(--border-strong)] ${
                waiting ? "border-amber-300/70 dark:border-amber-500/30" : "border-[var(--border-subtle)]"
              }`}
            >
              <div className="flex items-center justify-between gap-3">
                <div className="flex min-w-0 items-center gap-2">
                  {waiting && <span className="h-2 w-2 shrink-0 animate-pulse rounded-full bg-amber-500" aria-hidden />}
                  <p className="truncate text-sm font-bold text-[var(--text-primary)]">{t.visitorName}</p>
                  {t.convertedTicketId && (
                    <span
                      className="rounded-full bg-indigo-100 px-2 py-0.5 text-[10px] font-bold text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300"
                      title="این گفتگو به تیکت تبدیل شده است"
                    >
                      تیکت شد
                    </span>
                  )}
                </div>
                <span className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-bold ${STATUS_STYLE[t.status] ?? STATUS_STYLE.CLOSED}`}>
                  {STATUS_LABELS[t.status] ?? t.status}
                </span>
              </div>

              {t.visitorContact && (
                <p className="mt-1 text-[11px] text-[var(--text-tertiary)]" dir="ltr">
                  {t.visitorContact}
                </p>
              )}

              <p className="mt-1.5 line-clamp-2 min-h-[1.25rem] text-xs leading-5 text-[var(--text-secondary)]">
                {preview ? (
                  <>
                    {preview.sender === "STAFF" && <span className="font-bold text-[var(--brand)]">شما: </span>}
                    {preview.body}
                  </>
                ) : (
                  <span className="text-[var(--text-tertiary)]">بدون پیام</span>
                )}
              </p>

              <p className="mt-1.5 text-[10px] text-[var(--text-tertiary)]">
                آخرین پیام {relTime(new Date(t.lastMessageAt))}
              </p>
            </Link>
          );
        })}
      </div>
    </div>
  );
}
