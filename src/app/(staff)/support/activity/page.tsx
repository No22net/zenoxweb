import Link from "next/link";
import { redirect } from "next/navigation";
import { and, count, desc, ilike, or, type SQL } from "drizzle-orm";
import { db } from "@/db";
import { adminAuditLogs } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { faDateTime, toFa } from "@/lib/format";
import { TASK_ACTIVITY_LABELS } from "@/lib/tasks-shared";

export const dynamic = "force-dynamic";

export const metadata = { title: "لاگ فعالیت | پنل پشتیبانی" };

/**
 * لاگ فعالیت تیم (نسخه ۲.۰.۳ — تصمیم مالک): «هر تغییری و کاری توسط هر ادمینی
 * انجام شد» این‌جا ثبت و نمایش داده می‌شود. منبع داده همان جدول append-only
 * لاگ حسابرسی است که اکنون تمام اکشن‌های تیم (تیکت، چت، مشاوره، CRM، تسک،
 * نمونه‌کار و...) را پوشش می‌دهد. فقط ADMIN/OWNER (نه SUPPORT) می‌بیند.
 */

const PAGE_SIZE = 40;

const ACTION_LABELS: Record<string, string> = {
  ORDER_QUOTE_SET: "صدور/تغییر پیش‌فاکتور",
  ORDER_STATUS_CHANGED: "تغییر وضعیت سفارش",
  TEMPLATE_DELETED: "حذف نمونه‌کار",
  USER_DELETED: "حذف کاربر",
  STAFF_PERMISSIONS_CHANGED: "تغییر دسترسی‌های ادمین",
  SETTINGS_EMBED_HTML_SAVED: "ذخیره کد HTML اینماد/لوگو",
  // پوشش جدید (نسخه ۲.۰.۳)
  TICKET_REPLIED: "پاسخ به تیکت",
  TICKET_CLOSED: "بستن تیکت",
  CHAT_REPLIED: "پاسخ در چت آنلاین",
  CHAT_CLOSED: "بستن گفتگوی چت",
  CONSULTATION_STATUS_CHANGED: "تغییر وضعیت مشاوره",
  CONSULTATION_DELETED: "حذف درخواست مشاوره",
  PORTFOLIO_CREATED: "ساخت نمونه‌کار",
  PORTFOLIO_UPDATED: "ویرایش نمونه‌کار",
  PORTFOLIO_DELETED: "حذف نمونه‌کار",
  BLOG_PUBLISHED: "انتشار مقاله در وبلاگ",
  STAFF_PROFILE_UPDATED: "به‌روزرسانی پروفایل عمومی",
  CRM_LEAD_CREATED: "ساخت سرنخ",
  CRM_LEAD_CONVERTED: "تبدیل سرنخ به مشتری",
  CRM_DEAL_MOVED: "جابه‌جایی معامله",
  CRM_DEAL_CONVERTED: "تبدیل معامله به سفارش",
  ...TASK_ACTIVITY_LABELS,
};

const ACTION_GROUPS: { key: string; label: string; match: string[] }[] = [
  { key: "ticket", label: "تیکت‌ها", match: ["TICKET_", "TASK_NOTE_ADDED"] },
  { key: "chat", label: "چت آنلاین", match: ["CHAT_"] },
  { key: "consultation", label: "مشاوره", match: ["CONSULTATION_"] },
  { key: "crm", label: "CRM", match: ["CRM_"] },
  { key: "task", label: "تسک‌ها", match: ["TASK_"] },
  { key: "portfolio", label: "نمونه‌کارها", match: ["PORTFOLIO_", "TEMPLATE_"] },
  { key: "blog", label: "وبلاگ", match: ["BLOG_"] },
  { key: "order", label: "سفارش‌ها", match: ["ORDER_"] },
  { key: "user", label: "کاربران و دسترسی", match: ["USER_", "STAFF_"] },
];

type SearchParams = Promise<{ page?: string; actor?: string; group?: string; q?: string }>;

function labelFor(action: string): string {
  return ACTION_LABELS[action] ?? action;
}

function groupOf(action: string): string | null {
  for (const g of ACTION_GROUPS) {
    if (g.match.some((m) => action.startsWith(m) || action === m)) return g.key;
  }
  return null;
}

export default async function SupportActivityPage({ searchParams }: { searchParams: SearchParams }) {
  const me = await getCurrentUser();
  if (!me) redirect("/login");
  // لاگ کل فعالیت تیم، خروجی مدیریتی است — نقش SUPPORT آن را نمی‌بیند.
  if (me.role !== "ADMIN" && me.role !== "OWNER") redirect("/support");

  const sp = await searchParams;
  const page = Math.max(1, Number(sp.page ?? "1") || 1);
  const actorFilter = (sp.actor ?? "").trim();
  const groupFilter = (sp.group ?? "").trim();
  const q = (sp.q ?? "").trim();

  const conditions: SQL[] = [];
  if (actorFilter) conditions.push(ilike(adminAuditLogs.actorName, `%${actorFilter}%`));
  if (q) {
    const like = `%${q}%`;
    const searchClause = or(
      ilike(adminAuditLogs.action, like),
      ilike(adminAuditLogs.entityType, like),
      ilike(adminAuditLogs.entityId, like),
    );
    if (searchClause) conditions.push(searchClause);
  }
  const where = conditions.length > 0 ? and(...conditions) : undefined;

  const [rows, totalRow] = await Promise.all([
    db
      .select()
      .from(adminAuditLogs)
      .where(where)
      .orderBy(desc(adminAuditLogs.createdAt))
      .limit(PAGE_SIZE)
      .offset((page - 1) * PAGE_SIZE),
    db.select({ c: count() }).from(adminAuditLogs).where(where),
  ]);

  // فیلتر گروهی بعد از خواندن (چون action آزاد است؛ نتیجه‌ی ۴۰ ردیف آخر صفحه کافی است)
  const filtered = groupFilter ? rows.filter((r) => groupOf(r.action) === groupFilter) : rows;
  const total = totalRow[0]?.c ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  const pageHref = (p: number) => {
    const params = new URLSearchParams();
    if (p > 1) params.set("page", String(p));
    if (actorFilter) params.set("actor", actorFilter);
    if (groupFilter) params.set("group", groupFilter);
    if (q) params.set("q", q);
    const qs = params.toString();
    return `/support/activity${qs ? `?${qs}` : ""}`;
  };

  return (
    <div className="space-y-4">
      <div className="glass card p-6">
        <h1 className="text-xl font-black text-[var(--text-primary)]">لاگ فعالیت تیم</h1>
        <p className="mt-1 text-xs leading-6 text-[var(--text-secondary)]">
          تاریخچه‌ی تغییرناپذیر همه‌ی کارها: هر تغییر و اقدامی که توسط هر ادمین/کارشناسی انجام شده، همین‌جا ثبت است — از پاسخ تیکت و بستن چت تا جابه‌جایی معامله و ویرایش نمونه‌کار. {toFa(total)} رکورد.
        </p>
      </div>

      {/* فیلترها — فرم GET بدون JS */}
      <form className="glass card grid grid-cols-2 gap-2 p-4 @2xl:grid-cols-4" method="get">
        <input
          name="actor"
          defaultValue={actorFilter}
          placeholder="نام انجام‌دهنده..."
          className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-raised)]/80 px-3 py-2 text-xs outline-none focus:border-[var(--brand)] bg-[var(--bg-raised)]/60"
        />
        <input
          name="q"
          defaultValue={q}
          placeholder="جستجو در اکشن/موجودیت..."
          className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-raised)]/80 px-3 py-2 text-xs outline-none focus:border-[var(--brand)] bg-[var(--bg-raised)]/60"
        />
        <select name="group" defaultValue={groupFilter} className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-raised)]/80 px-2 py-2 text-xs bg-[var(--bg-raised)]/60">
          <option value="">همه‌ی بخش‌ها</option>
          {ACTION_GROUPS.map((g) => (
            <option key={g.key} value={g.key}>{g.label}</option>
          ))}
        </select>
        <button type="submit" className="btn btn-primary py-2 text-xs">اعمال فیلتر</button>
      </form>

      {/* میان‌برهای گروهی */}
      <div className="glass card flex flex-wrap gap-2 px-4 py-3">
        <Link href="/support/activity" className={`rounded-full px-3 py-1 text-[11px] font-bold transition ${!groupFilter ? "bg-[var(--brand)] text-white" : "bg-[var(--surface-2)] text-[var(--text-secondary)] hover:bg-[var(--surface-hover)]"}`}>
          همه
        </Link>
        {ACTION_GROUPS.map((g) => (
          <Link
            key={g.key}
            href={`/support/activity?group=${g.key}`}
            className={`rounded-full px-3 py-1 text-[11px] font-bold transition ${groupFilter === g.key ? "bg-[var(--brand)] text-white" : "bg-[var(--surface-2)] text-[var(--text-secondary)] hover:bg-[var(--surface-hover)]"}`}
          >
            {g.label}
          </Link>
        ))}
      </div>

      <div className="glass card overflow-x-auto p-6">
        <table className="data w-full min-w-[720px] table-cards">
          <thead>
            <tr>
              <th>زمان</th>
              <th>انجام‌دهنده</th>
              <th>اقدام</th>
              <th>بخش</th>
              <th>جزئیات</th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((r) => (
              <tr key={r.id}>
                <td className="whitespace-nowrap text-xs" data-label="زمان">{faDateTime(r.createdAt)}</td>
                <td className="font-bold text-[var(--text-primary)]" data-label="انجام‌دهنده">{r.actorName || "سیستم"}</td>
                <td data-label="اقدام">
                  <span className="rounded-full border border-indigo-200 bg-indigo-50 px-2 py-1 text-[11px] font-bold text-indigo-700 dark:border-indigo-500/40 dark:bg-indigo-500/10 dark:text-indigo-300">
                    {labelFor(r.action)}
                  </span>
                </td>
                <td className="text-xs text-[var(--text-tertiary)]" data-label="بخش">{r.entityType || "—"}</td>
                <td className="max-w-[280px] truncate text-[11px] text-[var(--text-tertiary)]" title={r.details ? JSON.stringify(r.details) : ""} data-label="جزئیات">
                  {r.details ? JSON.stringify(r.details) : "—"}
                </td>
              </tr>
            ))}
            {filtered.length === 0 && (
              <tr>
                <td colSpan={5} className="py-10 text-center">
                  <p className="text-sm font-bold text-[var(--text-tertiary)]">رکوردی با این فیلتر یافت نشد.</p>
                  <p className="mt-1 text-xs text-[var(--text-tertiary)]">فیلترها را پاک کنید یا بعد از انجام اولین کار تیم برگردید.</p>
                </td>
              </tr>
            )}
          </tbody>
        </table>

        {totalPages > 1 && (
          <div className="mt-4 flex items-center justify-center gap-3">
            {page > 1 ? (
              <Link href={pageHref(page - 1)} className="btn btn-ghost px-3 py-1.5 text-xs">قبلی</Link>
            ) : (
              <span className="btn btn-ghost px-3 py-1.5 text-xs opacity-40">قبلی</span>
            )}
            <span className="text-xs text-[var(--text-tertiary)]">صفحه {toFa(page)} از {toFa(totalPages)}</span>
            {page < totalPages ? (
              <Link href={pageHref(page + 1)} className="btn btn-ghost px-3 py-1.5 text-xs">بعدی</Link>
            ) : (
              <span className="btn btn-ghost px-3 py-1.5 text-xs opacity-40">بعدی</span>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
