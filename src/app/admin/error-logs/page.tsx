import { redirect } from "next/navigation";
import { and, count, desc, eq, ilike, or } from "drizzle-orm";
import { db } from "@/db";
import { errorLogs } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { num } from "@/lib/format";
import { roleLabelFa } from "@/lib/device";
import ErrorLogRow from "./ErrorLogRow";

export const dynamic = "force-dynamic";

/**
 * نسخه ۲.۴ — لاگ خطاهای دقیق (ارور-چک کامل) — فقط مالک.
 * هر خطا با «چرا / چه یوزری / کجا / چطوری» ثبت شده؛ ردیف بازشو استک کامل،
 * UA، IP و کانتکست را نشان می‌دهد. فیلتر بر اساس شدت/منبع/یوزر + pagination.
 */

const PAGE_SIZE = 30;

const SOURCE_LABELS: Record<string, string> = {
  PAGE_ERROR: "خطای صفحه",
  GLOBAL_ERROR: "کرش سراسری",
  SERVER_ACTION: "اکشن سرور",
  API_ROUTE: "مسیر API",
  UNHANDLED_REJECTION: "سقوط پروسه",
  SCHEDULER: "زمان‌بند",
  TELEGRAM_BOT: "بات تلگرام",
  BACKUP: "بک‌آپ",
  PAYMENT: "پرداخت",
};

type SearchParams = Promise<{ page?: string; severity?: string; source?: string; user?: string }>;

export default async function ErrorLogsPage({ searchParams }: { searchParams: SearchParams }) {
  const me = await getCurrentUser();
  if (!me || me.role !== "OWNER") redirect("/admin");

  const { page: rawPage, severity, source, user } = await searchParams;
  const page = Math.max(1, Number(rawPage) || 1);

  const conditions = [];
  if (severity === "ERROR" || severity === "CRITICAL") conditions.push(eq(errorLogs.severity, severity));
  if (source) conditions.push(eq(errorLogs.source, source));
  if (user) {
    conditions.push(
      or(ilike(errorLogs.userName, `%${user}%`), ilike(errorLogs.userRole, `%${user}%`), ilike(errorLogs.userId, `%${user}%`)),
    );
  }
  const where = conditions.length > 0 ? and(...conditions) : undefined;

  const [rows, totalRows] = await Promise.all([
    db
      .select()
      .from(errorLogs)
      .where(where)
      .orderBy(desc(errorLogs.createdAt))
      .limit(PAGE_SIZE)
      .offset((page - 1) * PAGE_SIZE),
    db.select({ c: count() }).from(errorLogs).where(where),
  ]);
  const total = totalRows[0]?.c ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  const criticalCount = rows.filter((r) => r.severity === "CRITICAL").length;

  return (
    <div className="space-y-4">
      <div className="glass card p-6">
        <h1 className="text-xl font-black text-[var(--text-primary)]">لاگ خطاهای سیستم</h1>
        <p className="mt-1 text-xs leading-6 text-[var(--text-secondary)]">
          ارور-چک کامل: هر خطا با دلیل، یوزر، مسیر، IP و دستگاه ثبت می‌شود. خطاهای بحرانی همزمان به ربات تلگرام هم
          اعلام می‌شوند. {num(total)} رکورد — رکوردهای قدیمی‌تر از ۳۰ روز خودکار پاک می‌شوند.
        </p>
        {criticalCount > 0 && (
          <p className="mt-2 inline-block rounded-full bg-rose-100 dark:bg-rose-500/15 px-3 py-1 text-xs font-bold text-rose-700 dark:text-rose-300">
            {num(criticalCount)} خطای بحرانی در این صفحه
          </p>
        )}
      </div>

      {/* فیلترها */}
      <form className="glass card flex flex-wrap items-end gap-3 p-4" action="/admin/error-logs">
        <div>
          <label className="label">شدت</label>
          <select name="severity" className="input !py-1.5 text-xs" defaultValue={severity ?? ""}>
            <option value="">همه</option>
            <option value="CRITICAL">بحرانی</option>
            <option value="ERROR">خطا</option>
          </select>
        </div>
        <div>
          <label className="label">منبع</label>
          <select name="source" className="input !py-1.5 text-xs" defaultValue={source ?? ""}>
            <option value="">همه</option>
            {Object.entries(SOURCE_LABELS).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="label">یوزر (نام/نقش/شناسه)</label>
          <input name="user" className="input !py-1.5 text-xs" defaultValue={user ?? ""} placeholder="مثلا ادمین" />
        </div>
        <button type="submit" className="btn btn-ghost !py-1.5 text-xs">
          اعمال فیلتر
        </button>
      </form>

      <div className="space-y-2">
        {rows.map((r) => (
          <ErrorLogRow key={r.id} log={r} sourceLabel={SOURCE_LABELS[r.source] ?? r.source} userRole={roleLabelFa(r.userRole)} />
        ))}
        {rows.length === 0 && (
          <div className="glass card p-10 text-center">
            <p className="text-3xl">✅</p>
            <p className="mt-2 text-sm font-bold text-[var(--text-primary)]">هیچ خطایی ثبت نشده — سایت سالم است</p>
          </div>
        )}
      </div>

      {totalPages > 1 && (
        <div className="flex items-center justify-center gap-2 text-xs">
          {Array.from({ length: totalPages }, (_, i) => i + 1)
            .filter((p) => p === 1 || p === totalPages || Math.abs(p - page) <= 2)
            .map((p, idx, arr) => (
              <span key={p} className="flex items-center gap-2">
                {idx > 0 && p - arr[idx - 1] > 1 && <span className="text-[var(--text-tertiary)]">…</span>}
                <a
                  href={`/admin/error-logs?page=${p}${severity ? `&severity=${severity}` : ""}${source ? `&source=${source}` : ""}${user ? `&user=${encodeURIComponent(user)}` : ""}`}
                  className={`rounded px-3 py-1.5 font-bold ${p === page ? "bg-[var(--brand)] text-[var(--text-invert)]" : "bg-[var(--glass-soft-bg)] text-[var(--text-primary)]"}`}
                >
                  {num(p)}
                </a>
              </span>
            ))}
        </div>
      )}
    </div>
  );
}
