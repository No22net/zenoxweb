import Link from "next/link";
import { and, desc, eq, isNull, lt, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { supportTickets, consultationRequests, contracts, tasks, users, chatThreads, blogPosts, portfolioItems } from "@/db/schema";
import { faDate, faDateTime, toFa } from "@/lib/format";
import { TASK_STATUS_LABELS, priorityLabel, taskStatusColor } from "@/lib/tasks-shared";

export const dynamic = "force-dynamic";

type SearchParams = Promise<{ queue?: string }>;

/**
 * میز کار پشتیبانی (نسخه ۳.۰ — ارتقای کاربردی):
 * - «تسک‌های جدید» منبع واحد کار است؛ حالا با فیلترهای «بدون مسئول / عقب‌افتاده»،
 *   ترتیب واقعی صف (اولویت بالاتر، بعد قدیمی‌تر) و هشدار سن کار.
 * - هر ردیف مستقیم به منبعش می‌رود (تیکت/چت/مشاوره/تسک) — بدون گشتن.
 * - آمار بالای صفحه همگی لینک‌اند؛ بخش آمار کامل‌تر در /support/stats.
 */

const OPEN_TASK_STATUSES = sql`${tasks.status} IN ('PENDING','IN_PROGRESS','IN_REVIEW')`;

function openTasksCond() {
  return OPEN_TASK_STATUSES;
}

/** فیلتر صف: all | unassigned | overdue (برای چیپ‌های بالای لیست) */
function queueCond(queue: string) {
  if (queue === "unassigned") return isNull(tasks.assignedTo);
  if (queue === "overdue") {
    return or(
      sql`${tasks.dueAt} IS NOT NULL AND ${tasks.dueAt} < now()`,
      and(eq(tasks.status, "PENDING"), lt(tasks.createdAt, sql`now() - interval '48 hours'`)),
    );
  }
  return undefined;
}

/** مقصد هر تسک در پنل پشتیبانی — منبعِ ساخت تسک تعیین می‌کند کجا باز شود. */
function taskHref(task: {
  supportRef: string | null;
  chatRef: string | null;
  consultRef: string | null;
}): string {
  if (task.supportRef) return `/support/tickets/${task.supportRef}`;
  if (task.chatRef) return `/support/chat/${task.chatRef}`;
  if (task.consultRef) return "/support/consultations";
  return "/support/tasks";
}

function taskSourceLabel(task: {
  type: string;
  supportRef: string | null;
  chatRef: string | null;
  consultRef: string | null;
  orderRef: string | null;
}): string {
  const type =
    task.type === "ORDER" ? "سفارش" : task.type === "SUPPORT" ? "پشتیبانی" : task.type === "CRM" ? "CRM" : task.type === "MAINTENANCE" ? "نگه‌داری" : task.type === "SYSTEM" ? "سیستمی" : "دستی";
  const from = task.orderRef
    ? "از سفارش"
    : task.supportRef
      ? "از تیکت"
      : task.chatRef
        ? "از چت"
        : task.consultRef
          ? "از مشاوره"
          : "";
  return from ? `${type} · ${from}` : type;
}

/** سن کار — رنگ هشدار: زیر ۲۴ ساعت عادی، تا ۷۲ ساعت کهربایی، بیشتر قرمز. */
function ageBadge(createdAt: Date): { text: string; cls: string } {
  const hours = (Date.now() - createdAt.getTime()) / 3_600_000;
  if (hours >= 72) return { text: `${Math.floor(hours / 24)} روز در صف`, cls: "text-rose-600 dark:text-rose-400" };
  if (hours >= 24) return { text: `${Math.floor(hours)} ساعت در صف`, cls: "text-amber-600 dark:text-amber-400" };
  if (hours >= 2) return { text: `${Math.max(1, Math.floor(hours))} ساعت پیش`, cls: "text-[var(--text-tertiary)]" };
  return { text: "همین حالا", cls: "text-[var(--text-tertiary)]" };
}

export default async function SupportHome({ searchParams }: { searchParams: SearchParams }) {
  const { queue: rawQueue } = await searchParams;
  const queue = rawQueue === "unassigned" || rawQueue === "overdue" ? rawQueue : "all";

  const [openChats, consults, pendingContracts, openTickets, queueTasks, [pendingTaskRow], [unassignedRow], [overdueRow]] =
    await Promise.all([
      // چت‌های باز — فقط شمارش (به‌جای خواندن همه‌ی threads)
      db
        .select({ count: sql<number>`count(*)::int` })
        .from(chatThreads)
        .where(eq(chatThreads.status, "OPEN"))
        .catch(() => [{ count: 0 }]),
      db.select().from(consultationRequests).where(eq(consultationRequests.status, "NEW")).orderBy(desc(consultationRequests.createdAt)).limit(5),
      db.select().from(contracts).where(eq(contracts.status, "PENDING")).orderBy(desc(contracts.createdAt)).limit(5),
      db
        .select({ t: supportTickets, customerName: users.name })
        .from(supportTickets)
        .innerJoin(users, eq(users.id, supportTickets.customerId))
        .where(eq(supportTickets.status, "OPEN"))
        .orderBy(desc(supportTickets.createdAt))
        .limit(5),
      // صف کار: ترتیب واقعی = اولویت بالاتر، بعد قدیمی‌تر؛ با فیلتر چیپ‌ها
      db
        .select({ task: tasks, assigneeName: users.name })
        .from(tasks)
        .leftJoin(users, eq(users.id, tasks.assignedTo))
        .where(and(openTasksCond(), queueCond(queue)))
        .orderBy(
          desc(tasks.priority),
          sql`${tasks.dueAt} asc nulls last`,
          desc(tasks.createdAt),
        )
        .limit(8),
      db
        .select({ c: sql<number>`count(*)::int` })
        .from(tasks)
        .where(openTasksCond())
        .catch(() => [{ c: 0 }]),
      // شمارشگر چیپ‌ها
      db
        .select({ c: sql<number>`count(*)::int` })
        .from(tasks)
        .where(and(openTasksCond(), isNull(tasks.assignedTo)))
        .catch(() => [{ c: 0 }]),
      db
        .select({ c: sql<number>`count(*)::int` })
        .from(tasks)
        .where(
          and(
            openTasksCond(),
            or(
              sql`${tasks.dueAt} IS NOT NULL AND ${tasks.dueAt} < now()`,
              and(eq(tasks.status, "PENDING"), lt(tasks.createdAt, sql`now() - interval '48 hours'`)),
            ),
          ),
        )
        .catch(() => [{ c: 0 }]),
    ]);

  /* نسخه ۳.۳.۱ — محتوای تازه‌ی منتشرشده: پشتیبان برای پاسخ به تیکت، مقاله یا
     نمونه‌کار مرتبط را مستقیم باز می‌کند (به‌جای گشتن در پنل وبلاگ). */
  const [freshPosts, freshWorks] = await Promise.all([
    db
      .select({ id: blogPosts.id, title: blogPosts.title, slug: blogPosts.slug, publishedAt: blogPosts.publishedAt })
      .from(blogPosts)
      .where(eq(blogPosts.isPublished, true))
      .orderBy(desc(blogPosts.publishedAt))
      .limit(4)
      .catch(() => []),
    db
      .select({ id: portfolioItems.id, title: portfolioItems.title, slug: portfolioItems.slug, categoryId: portfolioItems.categoryId })
      .from(portfolioItems)
      .where(eq(portfolioItems.isPublished, true))
      .orderBy(desc(portfolioItems.createdAt))
      .limit(4)
      .catch(() => []),
  ]);

  const stats = [
    { label: "تسک‌های باز", value: pendingTaskRow?.c ?? 0, href: "/support/tasks", icon: "checklist" },
    { label: "چت‌های باز", value: openChats[0]?.count ?? 0, href: "/support/chat", icon: "chat" },
    { label: "تیکت بدون پاسخ", value: openTickets.length, href: "/support/tickets?status=OPEN", icon: "confirmation_number" },
    { label: "مشاوره جدید", value: consults.length, href: "/support/consultations", icon: "support_agent" },
    { label: "قرارداد در انتظار تایید", value: pendingContracts.length, href: "/support/billing", icon: "history_edu" },
    { label: "آمار کامل تیم", value: null, href: "/support/stats", icon: "monitoring" },
  ];

  const queueChips = [
    { key: "all", label: "همه", count: pendingTaskRow?.c ?? 0 },
    { key: "unassigned", label: "بدون مسئول", count: unassignedRow?.c ?? 0 },
    { key: "overdue", label: "عقب‌افتاده", count: overdueRow?.c ?? 0 },
  ];

  return (
    <div className="space-y-8">
      <header className="space-y-2">
        <p className="eyebrow">میز کار</p>
        <h1 className="display text-2xl text-[var(--text-primary)]">پنل پشتیبانی</h1>
        <p className="text-xs text-[var(--text-secondary)]">
          هر سفارش، تیکت، چت و مشاوره‌ی جدید خودکار وارد صف زیر می‌شود؛ با پاسخ شما تسک شروع و با بستن گفتگو تمام می‌شود.
        </p>
      </header>

      <div className="grid gap-4 @2xl:grid-cols-2 @4xl:grid-cols-3">
        {stats.map((s) => (
          <Link
            key={s.label}
            href={s.href}
            className="card group rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-raised)] p-5 transition hover-lift"
          >
            <span className="material-symbols text-xl text-[var(--brand)]" aria-hidden>
              {s.icon}
            </span>
            {s.value !== null ? (
              <p className="stat-number mt-3 text-3xl text-[var(--text-primary)]">{toFa(s.value)}</p>
            ) : (
              <p className="mt-3 text-sm font-black text-[var(--brand)]">
                مشاهده <span className="material-symbols text-base align-middle">arrow_back</span>
              </p>
            )}
            <p className="mt-1 text-xs text-[var(--text-secondary)]">{s.label}</p>
          </Link>
        ))}
      </div>

      {/* صف کار — قلب میز کار */}
      <section className="glass card p-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-2 text-sm font-black text-[var(--text-primary)]">
              <span className="material-symbols text-lg text-[var(--brand)]" aria-hidden>
                bolt
              </span>
              صف کار
            </h2>
            <p className="mt-0.5 text-[11px] text-[var(--text-tertiary)]">
              سفارش، تیکت، چت و مشاوره — ترتیب: اولویت بالاتر، بعد ماندگاری طولانی‌تر
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {queueChips.map((c) => {
              const active = queue === c.key;
              return (
                <Link
                  key={c.key}
                  href={c.key === "all" ? "/support" : `/support?queue=${c.key}`}
                  className={`rounded-full border px-3 py-1 text-[11px] font-bold transition ${
                    active
                      ? "border-transparent bg-[var(--brand)] text-[var(--text-invert)]"
                      : "border-[var(--border-subtle)] bg-[var(--bg-raised)] text-[var(--text-secondary)] hover:border-[var(--border-strong)]"
                  }`}
                >
                  {c.label}
                  <span className={`ms-1.5 ${active ? "opacity-80" : "text-[var(--text-tertiary)]"}`}>{toFa(c.count)}</span>
                </Link>
              );
            })}
            <Link href="/support/tasks" className="btn btn-ghost px-3 py-1.5 text-xs">
              برد کانبان <span className="material-symbols text-sm" aria-hidden>
                arrow_back
              </span>
            </Link>
          </div>
        </div>

        <div className="divide-y divide-[var(--border-subtle)]">
          {queueTasks.map(({ task, assigneeName }) => {
            const age = ageBadge(task.createdAt);
            return (
              <Link
                key={task.id}
                href={taskHref(task)}
                className="flex flex-wrap items-center gap-2 py-3 transition hover:bg-[var(--surface-hover)]/50"
                title="باز کردن منبع این کار"
              >
                <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${taskStatusColor(task.status)}`}>
                  {TASK_STATUS_LABELS[task.status as keyof typeof TASK_STATUS_LABELS] ?? task.status}
                </span>
                <p className="min-w-0 flex-1 truncate text-sm font-bold text-[var(--text-primary)]">{task.title}</p>
                <span className="text-[10px] text-[var(--text-tertiary)]">{taskSourceLabel(task)}</span>
                <span className={`text-[10px] font-bold ${age.cls}`}>{age.text}</span>
                {assigneeName ? (
                  <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
                    {assigneeName}
                  </span>
                ) : (
                  <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-700 dark:bg-amber-500/15 dark:text-amber-300">
                    بدون مسئول
                  </span>
                )}
                <span className="text-[10px] text-[var(--text-tertiary)]" title={`اولویت ${task.priority}`}>
                  {priorityLabel(task.priority)}
                </span>
                <span className="material-symbols text-sm text-[var(--text-tertiary)]" aria-hidden>
                  chevron_left
                </span>
              </Link>
            );
          })}
          {queueTasks.length === 0 && (
            <p className="py-8 text-center text-xs text-[var(--text-tertiary)]">
              {queue === "unassigned"
                ? "همه‌ی کارها مسئول دارند — عالی!"
                : queue === "overdue"
                  ? "کار عقب‌افتاده‌ای نیست."
                  : "فعلاً صف خالی است — با ثبت سفارش/تیکت/چت بعدی، تسک‌اش خودکار همین‌جا می‌آید."}
            </p>
          )}
        </div>
      </section>

      <div className="grid gap-6 @4xl:grid-cols-2">
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-[var(--text-primary)]">آخرین مشاوره‌های در انتظار</h2>
            <Link href="/support/consultations" className="text-[11px] font-bold text-[var(--brand)] hover:underline">
              همه
            </Link>
          </div>
          {consults.length === 0 && <p className="text-xs text-[var(--text-tertiary)]">موردی نیست.</p>}
          {consults.map((c) => (
            <Link
              key={c.id}
              href="/support/consultations"
              className="block rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-raised)] p-4 transition hover:border-[var(--border-strong)]"
            >
              <div className="flex items-center justify-between">
                <p className="text-sm font-bold text-[var(--text-primary)]">{c.name}</p>
                <span className="rounded-sm bg-[var(--brand-soft)] px-2 py-0.5 text-[10px] font-bold text-[var(--brand)]">جدید</span>
              </div>
              <p className="mt-1 text-[11px] text-[var(--text-tertiary)]">
                {c.phone} — {faDate(c.createdAt)}
                {c.preferredTime ? ` — زمان تماس ترجیحی: ${c.preferredTime}` : ""}
              </p>
            </Link>
          ))}
        </section>

        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-[var(--text-primary)]">تیکت‌های بدون پاسخ</h2>
            <Link href="/support/tickets?status=OPEN" className="text-[11px] font-bold text-[var(--brand)] hover:underline">
              همه
            </Link>
          </div>
          {openTickets.length === 0 && <p className="text-xs text-[var(--text-tertiary)]">تیکت بی‌پاسخی نیست.</p>}
          {openTickets.map(({ t, customerName }) => (
            <Link
              key={t.id}
              href={`/support/tickets/${t.id}`}
              className="block rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-raised)] p-4 transition hover:border-[var(--border-strong)]"
            >
              <p className="text-sm font-bold text-[var(--text-primary)]">{t.subject}</p>
              <p className="mt-1 text-[11px] text-[var(--text-tertiary)]">
                {customerName} — {faDateTime(t.createdAt)}
              </p>
            </Link>
          ))}
        </section>
      </div>
      <section className="glass card p-6">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-black text-[var(--text-primary)]">محتوای تازه‌ی منتشرشده</h2>
            <p className="mt-0.5 text-[11px] text-[var(--text-tertiary)]">
              برای پاسخ به تیکت، مقاله یا نمونه‌کار مرتبط را مستقیم برای مشتری بفرست.
            </p>
          </div>
          <Link href="/admin/blog" className="text-[11px] font-bold text-[var(--brand)] hover:underline">
            مدیریت وبلاگ
          </Link>
        </div>
        <div className="grid gap-4 @3xl:grid-cols-2">
          <div className="space-y-2">
            <p className="text-[11px] font-bold text-[var(--text-secondary)]">آخرین مقالات</p>
            {freshPosts.length === 0 && <p className="text-xs text-[var(--text-tertiary)]">مقاله‌ای منتشر نشده.</p>}
            {freshPosts.map((post) => (
              <a
                key={post.id}
                href={`/blog/${post.slug}`}
                target="_blank"
                rel="noreferrer"
                className="flex items-center justify-between gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-raised)] px-3 py-2 text-xs transition hover:border-[var(--border-strong)]"
              >
                <span className="min-w-0 truncate font-bold text-[var(--text-primary)]">{post.title}</span>
                <span className="shrink-0 text-[10px] text-[var(--text-tertiary)]">{post.publishedAt ? faDate(post.publishedAt) : ""}</span>
              </a>
            ))}
          </div>
          <div className="space-y-2">
            <p className="text-[11px] font-bold text-[var(--text-secondary)]">آخرین نمونه‌کارها</p>
            {freshWorks.length === 0 && <p className="text-xs text-[var(--text-tertiary)]">نمونه‌کاری منتشر نشده.</p>}
            {freshWorks.map((work) => (
              <a
                key={work.id}
                href={`/ideas/${work.slug}`}
                target="_blank"
                rel="noreferrer"
                className="flex items-center justify-between gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-raised)] px-3 py-2 text-xs transition hover:border-[var(--border-strong)]"
              >
                <span className="min-w-0 truncate font-bold text-[var(--text-primary)]">{work.title}</span>
                <span className="material-symbols shrink-0 text-sm text-[var(--text-tertiary)]" aria-hidden>
                  open_in_new
                </span>
              </a>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}
