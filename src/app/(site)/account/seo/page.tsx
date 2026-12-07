import { asc, desc, eq } from "drizzle-orm";
import { redirect } from "next/navigation";
import { db } from "@/db";
import { seoMilestones, seoProjects, seoReports } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { faDate, faDateTime } from "@/lib/format";

export const dynamic = "force-dynamic";

const SEO_STATUS_LABELS: Record<string, string> = {
  ACTIVE: "در حال انجام",
  PAUSED: "متوقف‌شده",
  COMPLETED: "تکمیل‌شده",
  CANCELLED: "لغوشده",
};

const SEO_STATUS_COLORS: Record<string, string> = {
  ACTIVE: "bg-indigo-100 dark:bg-indigo-500/15 text-[var(--brand)]",
  PAUSED: "bg-amber-100 dark:bg-amber-500/15 text-amber-700 dark:text-amber-300",
  COMPLETED: "bg-emerald-100 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300",
  CANCELLED: "bg-[var(--surface-2)] text-[var(--text-secondary)]",
};

/**
 * «پروژه‌های سئو من» — این صفحه فقط زمانی در ناوبری ظاهر می‌شود (طبق
 * account/layout.tsx) که مشتری حداقل یک پروژه داشته باشد؛ ولی خودِ صفحه هم
 * مستقل محافظت شده (اگر کسی مستقیم آدرس را وارد کند و پروژه‌ای نداشته
 * باشد، پیام مناسب می‌بیند نه خطای پیش‌بینی‌نشده).
 */
export default async function AccountSeoPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const projects = await db
    .select()
    .from(seoProjects)
    .where(eq(seoProjects.customerId, user.id))
    .orderBy(desc(seoProjects.createdAt));

  if (projects.length === 0) {
    return (
      <div className="glass card p-8 text-center">
        <h1 className="text-lg font-black text-[var(--text-primary)]">پروژه‌های سئو من</h1>
        <p className="mt-2 text-xs text-[var(--text-secondary)]">هنوز پروژه‌ی سئوی فعالی برای حساب شما ثبت نشده.</p>
      </div>
    );
  }

  const [allMilestones, allReports] = await Promise.all([
    db.select().from(seoMilestones).orderBy(asc(seoMilestones.sortOrder)),
    db.select().from(seoReports).orderBy(desc(seoReports.createdAt)),
  ]);

  return (
    <div className="space-y-4">
      <h1 className="text-lg font-black text-[var(--text-primary)]">پروژه‌های سئو من</h1>

      {projects.map((project) => {
        const milestones = allMilestones.filter((m) => m.seoProjectId === project.id);
        const reports = allReports.filter((r) => r.seoProjectId === project.id);
        const completedCount = milestones.filter((m) => m.isCompleted).length;
        const progressPercent = milestones.length > 0 ? Math.round((completedCount / milestones.length) * 100) : 0;

        return (
          <section key={project.id} className="glass card space-y-5 p-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-bold text-[var(--text-primary)]">
                  {project.targetUrl || "پروژه‌ی سئو"}
                </h2>
                <p className="mt-0.5 text-[11px] text-[var(--text-tertiary)]">
                  شروع در {faDate(project.startedAt)}
                </p>
              </div>
              <span className={`rounded-full px-2.5 py-1 text-[11px] font-bold ${SEO_STATUS_COLORS[project.status] ?? ""}`}>
                {SEO_STATUS_LABELS[project.status] ?? project.status}
              </span>
            </div>

            {project.targetKeywords.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {project.targetKeywords.map((k) => (
                  <span
                    key={k}
                    className="rounded-md bg-[var(--glass-soft-bg)] px-2 py-0.5 text-[11px] text-[var(--text-secondary)]"
                  >
                    {k}
                  </span>
                ))}
              </div>
            )}

            {/* نوار پیشرفت */}
            <div>
              <div className="mb-1.5 flex items-center justify-between text-[11px] text-[var(--text-secondary)]">
                <span>
                  پیشرفت — {completedCount} از {milestones.length} مرحله
                </span>
                <span className="font-bold">{progressPercent}٪</span>
              </div>
              <div className="h-2.5 w-full overflow-hidden rounded-full bg-[var(--surface-2)]">
                <div
                  className="brand-gradient h-full rounded-full transition-all"
                  style={{ width: `${progressPercent}%` }}
                />
              </div>
            </div>

            {/* Milestone ها */}
            {milestones.length > 0 && (
              <div className="space-y-2">
                <h3 className="text-xs font-bold text-[var(--text-primary)]">مراحل پروژه</h3>
                {milestones.map((m) => (
                  <div key={m.id} className="flex items-start gap-2 rounded-xl bg-[var(--bg-raised)]/60 px-3 py-2.5">
                    <span
                      className={`mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-md text-[10px] ${
                        m.isCompleted
                          ? "bg-emerald-500 text-[var(--text-invert)]"
                          : "border border-[var(--input-border)] "
                      }`}
                    >
                      {m.isCompleted && "✓"}
                    </span>
                    <div>
                      <p
                        className={`text-xs font-bold ${
                          m.isCompleted ? "text-[var(--text-tertiary)] dark:text-[var(--text-tertiary)] line-through" : "text-[var(--text-primary)]"
                        }`}
                      >
                        {m.title}
                      </p>
                      {m.description && (
                        <p className="mt-0.5 text-[11px] text-[var(--text-tertiary)]">{m.description}</p>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* گزارش‌های دوره‌ای */}
            {reports.length > 0 && (
              <div className="space-y-2 border-t border-[var(--border-subtle-soft)] pt-4">
                <h3 className="text-xs font-bold text-[var(--text-primary)]">گزارش‌های پیشرفت</h3>
                {reports.map((r) => (
                  <div key={r.id} className="rounded-xl bg-[var(--bg-raised)]/60 px-3 py-2">
                    <p className="text-[11px] leading-6 text-[var(--text-primary)]">{r.summary}</p>
                    <p className="mt-1 text-[10px] text-[var(--text-tertiary)] dark:text-[var(--text-tertiary)]">{faDateTime(r.createdAt)}</p>
                  </div>
                ))}
              </div>
            )}
          </section>
        );
      })}
    </div>
  );
}
