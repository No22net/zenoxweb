import { redirect } from "next/navigation";
import { and, count, desc, eq, ilike, or, sql, type SQL } from "drizzle-orm";

import { db } from "@/db";
import { adminAuditLogs } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { hasAdminPermission } from "@/lib/permissions";
import { faDateTime, num, toFa } from "@/lib/format";

export const dynamic = "force-dynamic";

/**
 * لاگ حسابرسی — append-only و فقط خواندنی.
 *
 * نسخه ۳.۳.۱: فیلتر ادمین/اکشن/موجودیت/جستجو، نمایش خوانای جزئیات (به‌جای
 * JSON خام) و دسترسی از طریق مجوز «audit» به‌جای فقط مالک. هیچ اکشن ویرایش یا
 * حذفی روی این جدول وجود ندارد؛ حتی بازگردانی نسخه هم فقط اکشن تازه ثبت
 * می‌کند.
 */

const PAGE_SIZE = 30;

const ACTION_LABELS: Record<string, string> = {
  ORDER_QUOTE_SET: "صدور/تغییر پیش‌فاکتور",
  ORDER_STATUS_CHANGED: "تغییر وضعیت سفارش",
  TEMPLATE_DELETED: "حذف نمونه‌کار",
  USER_DELETED: "حذف کاربر",
  STAFF_PERMISSIONS_CHANGED: "تغییر دسترسی‌های ادمین",
  STAFF_PROFILE_UPDATED: "به‌روزرسانی پروفایل عمومی",
  BLOG_PUBLISHED: "انتشار مقاله در وبلاگ",
  BLOG_CREATED: "ساخت مقاله",
  BLOG_UPDATED: "ویرایش مقاله",
  BLOG_UNPUBLISHED: "خروج مقاله از انتشار",
  BLOG_RESTORED: "بازگردانی نسخه‌ی مقاله",
  PORTFOLIO_CREATED: "ساخت نمونه‌کار",
  PORTFOLIO_UPDATED: "ویرایش نمونه‌کار",
  PORTFOLIO_PUBLISHED: "انتشار نمونه‌کار",
  PORTFOLIO_UNPUBLISHED: "خروج نمونه‌کار از انتشار",
  PORTFOLIO_RESTORED: "بازگردانی نسخه‌ی نمونه‌کار",
  PORTFOLIO_DELETED: "حذف نمونه‌کار",
  SEO_PUBLISH_BLOCKED: "انتشار متوقف‌شده (سئو)",
  SEO_PUBLISH_OVERRIDDEN: "انتشار با تأیید وجود ایراد سئو",
  GOOGLE_OAUTH_UPDATED: "تغییر کلیدهای ورود با گوگل",
  SETTINGS_EMBED_HTML_SAVED: "ذخیره کد HTML اینماد/لوگو",
};

const ENTITY_LABELS: Record<string, string> = {
  blog_post: "مقاله‌ی وبلاگ",
  portfolio: "نمونه‌کار",
  order: "سفارش",
  user: "کاربر",
  task: "تسک",
  template: "قالب",
};

type SearchParams = Promise<{ page?: string; action?: string; entity?: string; q?: string }>;

type ChangeRow = { field?: unknown; before?: unknown; after?: unknown };

function asDetails(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function changeRows(details: Record<string, unknown>): ChangeRow[] {
  return Array.isArray(details.changed) ? (details.changed as ChangeRow[]) : [];
}

function text(value: unknown): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "object") return JSON.stringify(value);
  return String(value);
}

function auditHref(params: Record<string, string | number | undefined>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === "") continue;
    search.set(key, String(value));
  }
  const query = search.toString();
  return query ? `/admin/audit?${query}` : "/admin/audit";
}

export default async function AuditLogPage({ searchParams }: { searchParams: SearchParams }) {
  const me = await getCurrentUser();
  if (!me || !(me.role === "OWNER" || hasAdminPermission(me, "audit"))) redirect("/admin");

  const params = await searchParams;
  const page = Math.max(1, Number(params.page) || 1);
  const action = (params.action ?? "").trim().slice(0, 80);
  const entity = (params.entity ?? "").trim().slice(0, 40);
  const q = (params.q ?? "").trim().slice(0, 80);

  const conditions: SQL[] = [];
  if (action) conditions.push(eq(adminAuditLogs.action, action));
  if (entity) conditions.push(eq(adminAuditLogs.entityType, entity));
  if (q) {
    const like = `%${q}%`;
    const search = or(
      ilike(adminAuditLogs.actorName, like),
      ilike(adminAuditLogs.action, like),
      ilike(adminAuditLogs.entityId, like),
      sql`${adminAuditLogs.details}::text ILIKE ${like}`,
    );
    if (search) conditions.push(search);
  }
  const where = conditions.length > 0 ? and(...conditions) : undefined;

  const [rows, totalRows, actionOptions, entityOptions] = await Promise.all([
    db
      .select()
      .from(adminAuditLogs)
      .where(where)
      .orderBy(desc(adminAuditLogs.createdAt))
      .limit(PAGE_SIZE)
      .offset((page - 1) * PAGE_SIZE),
    db.select({ c: count() }).from(adminAuditLogs).where(where),
    db.selectDistinct({ action: adminAuditLogs.action }).from(adminAuditLogs),
    db.selectDistinct({ entityType: adminAuditLogs.entityType }).from(adminAuditLogs),
  ]);
  const total = totalRows[0]?.c ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const filters = { action, entity, q };

  return (
    <div className="space-y-4">
      <div className="glass card p-6">
        <h1 className="text-xl font-black text-[var(--text-primary)]">لاگ حسابرسی</h1>
        <p className="mt-1 text-xs text-[var(--text-secondary)]">
          تاریخچه‌ی تغییرناپذیر اکشن‌های مهم: تغییر قیمت، حذف، وضعیت، دسترسی‌ها و ویرایش
          مقاله/نمونه‌کار (با فیلدهای تغییرکرده). {num(total)} رکورد.
        </p>
      </div>

      <form className="glass card flex flex-wrap items-end gap-3 p-4" method="get" action="/admin/audit">
        <div className="min-w-40 flex-1">
          <label className="label" htmlFor="q">جستجو (ادمین، شناسه، جزئیات)</label>
          <input id="q" name="q" defaultValue={q} className="input" placeholder="مثلاً: عنوان مقاله یا نام ادمین" />
        </div>
        <div className="min-w-36">
          <label className="label" htmlFor="action">اکشن</label>
          <select id="action" name="action" defaultValue={action} className="input">
            <option value="">همه</option>
            {actionOptions.map((row) => (
              <option key={row.action} value={row.action}>
                {ACTION_LABELS[row.action] ?? row.action}
              </option>
            ))}
          </select>
        </div>
        <div className="min-w-32">
          <label className="label" htmlFor="entity">موجودیت</label>
          <select id="entity" name="entity" defaultValue={entity} className="input">
            <option value="">همه</option>
            {entityOptions.map((row) => (
              <option key={row.entityType} value={row.entityType}>
                {(ENTITY_LABELS[row.entityType] ?? row.entityType) || "—"}
              </option>
            ))}
          </select>
        </div>
        <div className="flex gap-2">
          <button type="submit" className="btn btn-primary text-xs">اعمال فیلتر</button>
          <a href="/admin/audit" className="btn btn-ghost text-xs">پاک‌کردن</a>
        </div>
      </form>

      <div className="glass card overflow-x-auto p-6">
        <table className="data w-full min-w-[760px] table-cards">
          <thead>
            <tr>
              <th>زمان</th>
              <th>انجام‌دهنده</th>
              <th>اکشن</th>
              <th>موجودیت</th>
              <th>جزئیات</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => {
              const details = asDetails(row.details);
              const changes = changeRows(details);
              return (
                <tr key={row.id}>
                  <td className="whitespace-nowrap text-xs" data-label="زمان">{faDateTime(row.createdAt)}</td>
                  <td className="font-bold text-[var(--text-primary)]" data-label="انجام‌دهنده">
                    {row.actorName || "—"}
                  </td>
                  <td data-label="اکشن">
                    <span className="rounded-full border border-indigo-200 bg-indigo-50 px-2 py-1 text-[11px] font-bold text-indigo-700 dark:border-indigo-500/40 dark:bg-indigo-500/10 dark:text-indigo-300">
                      {ACTION_LABELS[row.action] ?? row.action}
                    </span>
                  </td>
                  <td className="text-xs" data-label="موجودیت">
                    {(ENTITY_LABELS[row.entityType] ?? row.entityType) || "—"}
                    {row.entityId ? (
                      <div className="text-[10px] text-[var(--text-tertiary)]" dir="ltr">
                        {row.entityId.slice(0, 12)}…
                      </div>
                    ) : null}
                  </td>
                  <td className="max-w-[340px] align-top text-[11px] leading-6 text-[var(--text-secondary)]" data-label="جزئیات">
                    {details.label ? (
                      <p className="font-bold text-[var(--text-primary)]">{text(details.label)}</p>
                    ) : null}
                    {details.title ? <p className="text-[var(--text-tertiary)]">{text(details.title)}</p> : null}
                    {typeof details.score === "number" ? (
                      <p className="text-[var(--text-tertiary)]">امتیاز سئو: {toFa(details.score)}</p>
                    ) : null}
                    {changes.length > 0 ? (
                      <ul className="mt-1 space-y-0.5">
                        {changes.slice(0, 4).map((change, index) => (
                          <li key={`${row.id}-${index}`} className="text-[10px] text-[var(--text-tertiary)]">
                            <span className="font-bold">{text(change.field)}:</span>{" "}
                            {text(change.before) || "خالی"} ← {text(change.after) || "خالی"}
                          </li>
                        ))}
                        {changes.length > 4 ? (
                          <li className="text-[10px] text-[var(--text-tertiary)]">
                            و {toFa(changes.length - 4)} تغییر دیگر
                          </li>
                        ) : null}
                      </ul>
                    ) : null}
                    {!details.label && changes.length === 0 ? (
                      <span className="text-[var(--text-tertiary)]">
                        {Object.keys(details).length > 0 ? JSON.stringify(details) : "—"}
                      </span>
                    ) : null}
                  </td>
                </tr>
              );
            })}
            {rows.length === 0 && (
              <tr>
                <td colSpan={5} className="py-10 text-center">
                  <p className="text-3xl">🛡</p>
                  <p className="mt-2 text-sm font-bold text-[var(--text-primary)]">رکوردی با این فیلتر پیدا نشد</p>
                  <p className="mt-1 text-xs text-[var(--text-tertiary)]">
                    فیلترها را پاک کنید یا اولین تغییر مهم را انجام دهید.
                  </p>
                </td>
              </tr>
            )}
          </tbody>
        </table>
        {totalPages > 1 && (
          <div className="mt-4 flex items-center justify-center gap-1.5">
            {page > 1 && (
              <a href={auditHref({ ...filters, page: page - 1 })} className="rounded-lg bg-[var(--glass-soft-bg)] px-3 py-1.5 text-xs font-bold text-[var(--text-primary)]">
                قبلی
              </a>
            )}
            <span className="px-2 text-xs text-[var(--text-tertiary)]">
              صفحه {toFa(page)} از {toFa(totalPages)}
            </span>
            {page < totalPages && (
              <a href={auditHref({ ...filters, page: page + 1 })} className="rounded-lg bg-[var(--glass-soft-bg)] px-3 py-1.5 text-xs font-bold text-[var(--text-primary)]">
                بعدی
              </a>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
