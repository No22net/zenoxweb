import {
  addSeoMilestoneAction,
  addSeoReportAction,
  createSeoProjectAction,
  deleteSeoMilestoneAction,
  toggleSeoMilestoneAction,
  updateSeoProjectAction,
} from "@/app/actions/admin";
import { faDate, faDateTime } from "@/lib/format";
import type { seoMilestones, seoProjects, seoReports } from "@/db/schema";
import FeedbackForm from "@/components/admin/FeedbackForm";

type SeoProjectRow = typeof seoProjects.$inferSelect;
type SeoMilestoneRow = typeof seoMilestones.$inferSelect;
type SeoReportRow = typeof seoReports.$inferSelect;

const SEO_STATUS_LABELS: Record<string, string> = {
  ACTIVE: "در حال انجام",
  PAUSED: "متوقف‌شده",
  COMPLETED: "تکمیل‌شده",
  CANCELLED: "لغوشده",
};

/**
 * پنل مدیریت پروژه‌ی سئو در صفحه‌ی جزئیات سفارش ادمین. سه حالت دارد:
 * ۱) سفارش اصلاً خدمت سئو ندارد → این کامپوننت اصلاً رندر نمی‌شود (چک در
 *    خود صفحه‌ی سفارش انجام می‌شود، نه این‌جا)
 * ۲) خدمت سئو دارد ولی پروژه هنوز ساخته نشده → فرم «شروع پروژه‌ی سئو»
 * ۳) پروژه ساخته شده → مدیریت Milestone و گزارش‌ها
 */
export default function SeoProjectPanel({
  orderId,
  orderAddonServiceId,
  customerId,
  project,
  milestones,
  reports,
}: {
  orderId: string;
  orderAddonServiceId: string;
  customerId: string;
  project: SeoProjectRow | null;
  milestones: SeoMilestoneRow[];
  reports: SeoReportRow[];
}) {
  if (!project) {
    return (
      <section className="glass card space-y-3 p-6">
        <h2 className="text-sm font-bold text-[var(--text-primary)]">پروژه‌ی سئو</h2>
        <p className="text-[11px] leading-6 text-[var(--text-tertiary)]">
          مشتری خدمت سئو را خریده ولی هنوز پروژه‌ی قابل‌پیگیری برایش ساخته نشده. با تکمیل فرم زیر،
          یک پروژه با Progress Bar و Milestone برای مشتری در پنل کاربری‌اش قابل‌مشاهده می‌شود.
        </p>
        <FeedbackForm action={createSeoProjectAction} label="ساخت پروژه سئو" className="space-y-3">
          <input type="hidden" name="orderAddonServiceId" value={orderAddonServiceId} />
          <input type="hidden" name="orderId" value={orderId} />
          <input type="hidden" name="customerId" value={customerId} />
          <div>
            <label className="label">آدرس سایت هدف</label>
            <input name="targetUrl" className="input" placeholder="https://example.com" />
          </div>
          <div>
            <label className="label">کلمات کلیدی هدف (با ویرگول جدا کنید)</label>
            <input name="targetKeywords" className="input" placeholder="طراحی سایت, خرید قالب" />
          </div>
          <button type="submit" className="btn btn-primary w-full">
            شروع پروژه‌ی سئو
          </button>
        </FeedbackForm>
      </section>
    );
  }

  const completedCount = milestones.filter((m) => m.isCompleted).length;
  const progressPercent = milestones.length > 0 ? Math.round((completedCount / milestones.length) * 100) : 0;

  return (
    <section className="glass card space-y-5 p-6">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-bold text-[var(--text-primary)]">پروژه‌ی سئو</h2>
        <span className="rounded-full bg-indigo-100 dark:bg-indigo-500/15 px-2.5 py-1 text-[11px] font-bold text-[var(--brand)]">
          {SEO_STATUS_LABELS[project.status] ?? project.status}
        </span>
      </div>

      {/* اطلاعات پروژه — قابل‌ویرایش */}
      <FeedbackForm action={updateSeoProjectAction} label="ذخیره پروژه سئو" className="grid gap-3 rounded-xl bg-[var(--bg-raised)]/60 p-4 @3xl:grid-cols-2">
        <input type="hidden" name="id" value={project.id} />
        <input type="hidden" name="orderId" value={orderId} />
        <div>
          <label className="label">آدرس سایت هدف</label>
          <input name="targetUrl" className="input" defaultValue={project.targetUrl} />
        </div>
        <div>
          <label className="label">وضعیت پروژه</label>
          <select name="status" className="input" defaultValue={project.status}>
            {Object.entries(SEO_STATUS_LABELS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </div>
        <div className="@3xl:col-span-2">
          <label className="label">کلمات کلیدی هدف</label>
          <input name="targetKeywords" className="input" defaultValue={project.targetKeywords.join(", ")} />
        </div>
        <button type="submit" className="btn btn-ghost @3xl:col-span-2">
          ذخیره تغییرات پروژه
        </button>
      </FeedbackForm>

      {/* نوار پیشرفت */}
      <div>
        <div className="mb-1.5 flex items-center justify-between text-[11px] text-[var(--text-secondary)]">
          <span>
            پیشرفت — {completedCount} از {milestones.length} مرحله
          </span>
          <span className="font-bold">{progressPercent}٪</span>
        </div>
        <div className="h-2.5 w-full overflow-hidden rounded-full bg-[var(--surface-2)]">
          <div className="brand-gradient h-full rounded-full transition-all" style={{ width: `${progressPercent}%` }} />
        </div>
      </div>

      {/* Milestone ها */}
      <div className="space-y-2">
        <h3 className="text-xs font-bold text-[var(--text-primary)]">مراحل (Milestone)</h3>
        {milestones.map((m) => (
          <div
            key={m.id}
            className="flex items-start justify-between gap-3rounded-xl bg-[var(--bg-raised)]/60 px-3 py-2.5">
            <div className="flex items-start gap-2">
              <FeedbackForm action={toggleSeoMilestoneAction} label="تغییر وضعیت مرحله" quiet>
                <input type="hidden" name="id" value={m.id} />
                <input type="hidden" name="orderId" value={orderId} />
                <button
                  type="submit"
                  className={`mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-md border text-[10px] ${
                    m.isCompleted
                      ? "border-emerald-400 bg-emerald-500 text-[var(--text-invert)]"
                      : "border-[var(--input-border)] "
                  }`}
                  aria-label={m.isCompleted ? "بازکردن مرحله" : "تکمیل مرحله"}
                >
                  {m.isCompleted && "✓"}
                </button>
              </FeedbackForm>
              <div>
                <p className={`text-xs font-bold ${m.isCompleted ? "text-[var(--text-tertiary)] dark:text-[var(--text-tertiary)] line-through" : "text-[var(--text-primary)]"}`}>
                  {m.title}
                </p>
                {m.description && <p className="mt-0.5 text-[11px] text-[var(--text-tertiary)]">{m.description}</p>}
                {m.completedAt && (
                  <p className="mt-0.5 text-[10px] text-emerald-600 dark:text-emerald-400">تکمیل در {faDate(m.completedAt)}</p>
                )}
              </div>
            </div>
            <FeedbackForm action={deleteSeoMilestoneAction} label="حذف مرحله" quiet>
              <input type="hidden" name="id" value={m.id} />
              <input type="hidden" name="orderId" value={orderId} />
              <button type="submit" className="text-[11px] text-rose-600 dark:text-rose-400">
                حذف
              </button>
            </FeedbackForm>
          </div>
        ))}
        {milestones.length === 0 && (
          <p className="text-[11px] text-[var(--text-tertiary)]">هنوز مرحله‌ای تعریف نشده.</p>
        )}
        <FeedbackForm action={addSeoMilestoneAction} label="افزودن مرحله" className="flex flex-wrap gap-2 pt-1">
          <input type="hidden" name="seoProjectId" value={project.id} />
          <input type="hidden" name="orderId" value={orderId} />
          <input type="hidden" name="sortOrder" value={milestones.length} />
          <input name="title" className="input flex-1" placeholder="عنوان مرحله‌ی جدید (مثلا: تحلیل کلمات کلیدی)" required />
          <button type="submit" className="btn btn-ghost">
            افزودن مرحله
          </button>
        </FeedbackForm>
      </div>

      {/* گزارش‌های دوره‌ای */}
      <div className="space-y-2 border-t border-[var(--border-subtle-soft)] pt-4">
        <h3 className="text-xs font-bold text-[var(--text-primary)]">گزارش‌های دوره‌ای</h3>
        <FeedbackForm action={addSeoReportAction} label="ثبت گزارش سئو" className="space-y-2">
          <input type="hidden" name="seoProjectId" value={project.id} />
          <input type="hidden" name="orderId" value={orderId} />
          <textarea name="summary" className="input min-h-16" placeholder="خلاصه‌ی پیشرفت این هفته برای مشتری..." required />
          <button type="submit" className="btn btn-ghost w-full">
            ثبت گزارش جدید
          </button>
        </FeedbackForm>
        <div className="space-y-2 pt-1">
          {reports.map((r) => (
            <div key={r.id} className="rounded-xl bg-[var(--bg-raised)]/60 px-3 py-2">
              <p className="text-[11px] leading-6 text-[var(--text-primary)]">{r.summary}</p>
              <p className="mt-1 text-[10px] text-[var(--text-tertiary)] dark:text-[var(--text-tertiary)]">{faDateTime(r.createdAt)}</p>
            </div>
          ))}
          {reports.length === 0 && (
            <p className="text-[11px] text-[var(--text-tertiary)]">هنوز گزارشی ثبت نشده.</p>
          )}
        </div>
      </div>
    </section>
  );
}
