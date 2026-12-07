import FeedbackForm from "@/components/admin/FeedbackForm";
import { restoreContentRevisionAction } from "@/app/actions/content";
import {
  REVISION_ACTION_LABELS,
  diffSnapshots,
  summarizeChanges,
  type ContentEntityType,
  type RevisionRow,
} from "@/lib/content-revisions";
import { faDateTime, toFa } from "@/lib/format";

/**
 * تاریخچه‌ی نسخه‌های مقاله/نمونه‌کار — مؤلفه‌ی سروری.
 *
 * لیست از دیتابیس خوانده می‌شود و هر ردیف دکمه‌ی «بازگردانی» دارد. تفاوت هر
 * نسخه با نسخه‌ی قبلی‌اش به‌صورت فیلدهای فارسی نشان داده می‌شود تا مالک بداند
 * دقیقاً چه چیزی برمی‌گردد؛ برای نسخه‌ی اول فقط خلاصه‌ی متنی نمایش داده می‌شود.
 */

function changeSummary(current: RevisionRow, previous: RevisionRow | undefined): string {
  if (!previous) return current.summary || "نسخه‌ی اولیه";
  return summarizeChanges(diffSnapshots(previous.snapshot, current.snapshot));
}

export default async function ContentRevisions({
  entityType,
  entityId: _entityId,
  revisions,
  publicHref,
}: {
  entityType: ContentEntityType;
  entityId: string;
  revisions: RevisionRow[];
  publicHref?: string;
}) {
  return (
    <section className="glass card p-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-bold text-[var(--text-primary)]">تاریخچه‌ی نسخه‌ها</h2>
          <p className="mt-1 text-[11px] leading-5 text-[var(--text-tertiary)]">
            هر ذخیره یک نسخه می‌سازد؛ آخرین {toFa(20)} نسخه نگه داشته می‌شود و بازگردانی هم
            خودش یک نسخه‌ی تازه ثبت می‌کند.
          </p>
        </div>
        {publicHref ? (
          <a href={publicHref} target="_blank" rel="noreferrer" className="btn btn-ghost text-xs">
            <span className="material-symbols text-base" aria-hidden>
              open_in_new
            </span>
            صفحه‌ی عمومی
          </a>
        ) : null}
      </div>

      {revisions.length === 0 ? (
        <p className="mt-4 rounded-xl border-2 border-dashed border-[var(--input-border)] p-4 text-center text-[11px] text-[var(--text-tertiary)]">
          هنوز نسخه‌ای ثبت نشده؛ اولین ذخیره‌ی بعدی این‌جا ظاهر می‌شود.
        </p>
      ) : (
        <ol className="mt-4 space-y-2">
          {revisions.map((revision, index) => {
            const previous = revisions[index + 1];
            const isCurrent = index === 0;
            const changes = previous ? diffSnapshots(previous.snapshot, revision.snapshot) : [];
            return (
              <li
                key={revision.id}
                className="rounded-xl border border-[var(--border-subtle)] bg-[var(--glass-soft-bg)] p-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-full bg-[var(--surface-2)] px-2 py-0.5 text-[10px] font-bold text-[var(--text-secondary)]">
                      {REVISION_ACTION_LABELS[revision.action] ?? revision.action}
                    </span>
                    {isCurrent && (
                      <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
                        نسخه‌ی فعلی
                      </span>
                    )}
                    <span className="text-[11px] text-[var(--text-tertiary)]">
                      {faDateTime(revision.createdAt)} · {revision.actorName || "—"}
                    </span>
                  </div>
                  {!isCurrent ? (
                    <FeedbackForm
                      action={restoreContentRevisionAction}
                      label="بازگردانی نسخه"
                      quiet
                      className="inline"
                    >
                      <input type="hidden" name="revisionId" value={revision.id} />
                      <button type="submit" className="btn btn-ghost text-[11px]">
                        بازگردانی به این نسخه
                      </button>
                    </FeedbackForm>
                  ) : null}
                </div>
                <p className="mt-2 text-[11px] leading-5 text-[var(--text-secondary)]">
                  {changeSummary(revision, previous)}
                </p>
                {changes.length > 0 && (
                  <ul className="mt-1.5 space-y-0.5">
                    {changes.slice(0, 6).map((change) => (
                      <li key={change.field} className="text-[10px] leading-5 text-[var(--text-tertiary)]">
                        <span className="font-bold text-[var(--text-secondary)]">{change.label}:</span>{" "}
                        {change.before ? change.before : "خالی"} ← {change.after ? change.after : "خالی"}
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            );
          })}
        </ol>
      )}

      <p className="mt-4 text-[10px] leading-5 text-[var(--text-tertiary)]">
        بازگردانی فقط فیلدهای محتوایی را برمی‌گرداند ({entityType === "blog_post" ? "نویسنده و زمان ساخت دست‌نخورده می‌ماند" : "دسته و ترتیب نمایش هم بخشی از نسخه است"}).
      </p>
    </section>
  );
}
