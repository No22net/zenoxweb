"use client";

import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { faDateTime, helperNow } from "@/lib/format";
import {
  TASK_ACTIVITY_LABELS,
  TASK_STATUS_LABELS,
  TASK_TYPE_LABELS,
  taskStatusColor,
  type TaskStatus,
} from "@/lib/tasks-shared";
import type { Task, TaskActivityLog } from "@/lib/tasks";
import { addSubtaskAction, addTaskNoteAction, getSubtasksAction, getTaskDetailAction, moveTaskColumnAction, toggleSubtaskAction } from "@/app/actions/tasks";
import { priorityColor, priorityLabel, recurrenceLabel, type RecurrenceRule } from "@/lib/tasks-shared";
import { toFa } from "@/lib/format";
import Icon from "@/components/Icon";
import { emitError, emitPending, emitSuccess } from "@/lib/ui-feedback";

/**
 * کشوی جزئیات تسک — نسخه ۲.۵ به پوشه‌ی مشترک panels منتقل شد تا پنل
 * پشتیبانی دیگر به پوشه‌ی ادمین وابسته نباشد (import منبع مشترک).
 * نوتیفیکیشن سه‌حالته: ثبت یادداشت و تغییر زیرتسک‌ها pending + success/error دارند.
 */
export default function TaskDetailDrawer({
  taskId,
  members = [],
  base = "/support/tasks",
  onClose,
}: {
  taskId: string;
  /** اعضا برای نمایش نام مسئول کنار «اختصاص‌یافته» */
  members?: { id: string; name: string }[];
  base?: "/admin/tasks" | "/support/tasks";
  onClose: () => void;
}) {
  const [data, setData] = useState<{ task: Task; activity: TaskActivityLog[] } | null>(null);
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  const [pending, startTransition] = useTransition();
  // فاز ۳: چک‌لیست (زیرتسک‌ها)
  const [subtasks, setSubtasks] = useState<Task[]>([]);
  const [newSub, setNewSub] = useState("");

  const cancelledRef = useRef(false);

  const refreshDetail = useCallback(
    (tid: string) => {
      getTaskDetailAction(tid).then((res) => {
        if (cancelledRef.current) return;
        if (res.ok) setData({ task: res.task, activity: res.activity });
        else setError(res.error);
      });
      getSubtasksAction(tid).then((res) => {
        if (cancelledRef.current) return;
        if (res.ok) setSubtasks(res.subtasks);
      });
    },
    [],
  );

  useEffect(() => {
    cancelledRef.current = false;
    refreshDetail(taskId);
    return () => {
      cancelledRef.current = true;
    };
  }, [taskId, refreshDetail]);

  const submitNote = () => {
    if (!note.trim()) return;
    emitPending("در حال ثبت یادداشت...");
    startTransition(async () => {
      const res = await addTaskNoteAction(taskId, note);
      if (res.ok) {
        setNote("");
        emitSuccess("یادداشت ثبت شد.");
        const refreshed = await getTaskDetailAction(taskId);
        if (refreshed.ok) setData({ task: refreshed.task, activity: refreshed.activity });
      } else {
        setError(res.error);
        emitError(res.error ?? "ثبت یادداشت انجام نشد.");
      }
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/40" onClick={onClose}>
      <div
        className="h-full w-full max-w-md overflow-y-auto bg-[var(--bg-raised)] p-5 shadow-2xl sm:rounded-s-3xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <h2 className="text-base font-black text-[var(--text-primary)]">جزئیات تسک</h2>
          <button type="button" onClick={onClose} className="btn btn-ghost !p-2">
            <Icon src="close" size={18} />
          </button>
        </div>

        {error && <p className="mt-3 rounded-lg bg-rose-50 dark:bg-rose-500/10 px-3 py-2 text-xs text-rose-700 dark:text-rose-300">{error}</p>}

        {!data && !error && <p className="mt-4 text-xs text-[var(--text-tertiary)]">در حال بارگذاری...</p>}

        {data && (
          <div className="mt-4 space-y-4">
            <div>
              <div className="flex items-start justify-between gap-2">
                <h3 className="text-sm font-bold text-[var(--text-primary)]">{data.task.title}</h3>
                <span className="rounded-full bg-[var(--surface-2)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--text-tertiary)]">
                  #{data.task.id.slice(0, 8)}
                </span>
              </div>
              {data.task.description && <p className="mt-1 text-xs text-[var(--text-tertiary)]">{data.task.description}</p>}
            </div>

            <div className="flex flex-wrap gap-1.5">
              <span className={`rounded-full border px-2 py-0.5 text-[11px] ${taskStatusColor(data.task.status)}`}>
                {TASK_STATUS_LABELS[data.task.status as keyof typeof TASK_STATUS_LABELS]}
              </span>
              <span className={`rounded-full border px-2 py-0.5 text-[11px] ${priorityColor(data.task.priority)}`}>
                اولویت: {priorityLabel(data.task.priority)}
              </span>
              <span className="rounded-full border border-indigo-200 dark:border-indigo-500/30 bg-[var(--brand-soft)] px-2 py-0.5 text-[11px] text-[var(--brand)]">
                {TASK_TYPE_LABELS[data.task.type as keyof typeof TASK_TYPE_LABELS] ?? data.task.type}
              </span>
              {data.task.recurrenceRule && (
                <span className="rounded-full border border-teal-200 dark:border-teal-500/30 bg-teal-50 dark:bg-teal-500/10 px-2 py-0.5 text-[11px] text-teal-700 dark:text-teal-300">
                  🔁 {recurrenceLabel(data.task.recurrenceRule as unknown as RecurrenceRule)}
                </span>
              )}
            </div>

            {/* انتقال بدون درگ — از داخل کشو، برای موبایل و کاربران بدون درگ‌اند‌دراپ */}
            <div>
              <h4 className="mb-2 text-xs font-bold text-[var(--text-primary)]">انتقال به ستون</h4>
              <div className="flex flex-wrap gap-1.5">
                {(Object.keys(TASK_STATUS_LABELS) as TaskStatus[])
                  .filter((s) => s !== data.task.status && s !== "CANCELLED")
                  .map((s) => (
                    <button
                      key={s}
                      type="button"
                      disabled={pending}
                      onClick={() => {
                        emitPending("در حال جابه‌جایی تسک...");
                        startTransition(async () => {
                          const r = await moveTaskColumnAction(taskId, s);
                          if (!r.ok) emitError(r.error ?? "جابه‌جایی تسک انجام نشد.");
                          else emitSuccess("تسک جابه‌جا شد.");
                          refreshDetail(taskId);
                        });
                      }}
                      className="rounded-lg border border-[var(--border-subtle)] bg-[var(--glass-soft-bg)] px-2.5 py-1.5 text-[11px] font-bold text-[var(--text-secondary)] transition hover:border-[var(--brand)] hover:text-[var(--brand)]"
                    >
                      {TASK_STATUS_LABELS[s]}
                    </button>
                  ))}
              </div>
            </div>

            {/* فاز ۳: چک‌لیست زیرتسک‌ها با درصد پیشرفت */}
            <div>
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-bold text-[var(--text-primary)]">چک‌لیست</h4>
                {subtasks.length > 0 && (
                  <span className="text-[11px] font-bold text-[var(--brand)] dark:text-indigo-400">
                    {toFa(Math.round((subtasks.filter((s) => s.status === "DONE").length / subtasks.length) * 100))}٪
                  </span>
                )}
              </div>
              {subtasks.length > 0 && (
                <div className="mt-1.5 h-1.5 rounded-full bg-[var(--surface-2)]">
                  <div
                    className="h-1.5 rounded-full bg-emerald-500 transition-all"
                    style={{ width: `${(subtasks.filter((s) => s.status === "DONE").length / subtasks.length) * 100}%` }}
                  />
                </div>
              )}
              <ul className="mt-2 space-y-1.5">
                {subtasks.map((s) => (
                  <li key={s.id} className="flex items-center gap-2 text-xs">
                    <input
                      type="checkbox"
                      checked={s.status === "DONE"}
                      disabled={pending}
                      onChange={() => {
                        emitPending("در حال تغییر وضعیت زیرتسک...");
                        startTransition(async () => {
                          const r = await toggleSubtaskAction(taskId, s.id);
                          if (!r.ok) emitError(r.error ?? "تغییر وضعیت زیرتسک انجام نشد.");
                          else emitSuccess("وضعیت زیرتسک به‌روزرسانی شد.");
                          refreshDetail(taskId);
                        });
                      }}
                      className="h-3.5 w-3.5 accent-emerald-600"
                    />
                    <span className={s.status === "DONE" ? "text-[var(--text-tertiary)] line-through" : "text-[var(--text-primary)]"}>{s.title}</span>
                  </li>
                ))}
              </ul>
              <div className="mt-2 flex items-center gap-1.5">
                <input
                  value={newSub}
                  onChange={(e) => setNewSub(e.target.value)}
                  placeholder="زیرتسک جدید..."
                  className="input !py-1.5 text-xs"
                />
                <button
                  type="button"
                  disabled={pending || !newSub.trim()}
                  onClick={() => {
                    emitPending("در حال افزودن زیرتسک...");
                    startTransition(async () => {
                      const r = await addSubtaskAction(taskId, newSub);
                      if (!r.ok) emitError(r.error ?? "افزودن زیرتسک انجام نشد.");
                      else {
                        setNewSub("");
                        emitSuccess("زیرتسک افزوده شد.");
                      }
                      refreshDetail(taskId);
                    });
                  }}
                  className="btn btn-ghost !py-1.5 !px-3 text-xs"
                >
                  افزودن
                </button>
              </div>
            </div>

            <dl className="grid grid-cols-2 gap-x-3 gap-y-2 rounded-xl bg-[var(--surface-2)]/60 p-3 text-[11px]">
              <dt className="text-[var(--text-tertiary)]">ساخته‌شده</dt>
              <dd className="text-[var(--text-primary)]">{faDateTime(data.task.createdAt)}</dd>
              <dt className="text-[var(--text-tertiary)]">آخرین تغییر</dt>
              <dd className="text-[var(--text-primary)]">{faDateTime(data.task.updatedAt)}</dd>
              <dt className="text-[var(--text-tertiary)]">اختصاص‌یافته</dt>
              <dd className="text-[var(--text-primary)]">
                {data.task.assignedTo
                  ? members.find((m) => m.id === data.task.assignedTo)?.name ?? "نامشخص"
                  : "بدون مسئول"}
              </dd>
              <dt className="text-[var(--text-tertiary)]">مهلت</dt>
              <dd className={
                data.task.dueAt && new Date(data.task.dueAt).getTime() < helperNow() && data.task.status !== "DONE"
                  ? "font-bold text-rose-600 dark:text-rose-400"
                  : "text-[var(--text-primary)]"
              }>
                {data.task.dueAt ? faDateTime(data.task.dueAt) : "—"}
              </dd>
              {(data.task.supportRef || data.task.chatRef || data.task.consultRef || data.task.orderRef) && (
                <>
                  <dt className="text-[var(--text-tertiary)]">منبع</dt>
                  <dd>
                    <Link
                      href={
                        data.task.supportRef
                          ? `/support/tickets/${data.task.supportRef}`
                          : data.task.chatRef
                            ? `/support/chat/${data.task.chatRef}`
                            : data.task.consultRef
                              ? "/support/consultations"
                              : `${base}?tab=orders`
                      }
                      className="inline-flex items-center gap-1 font-bold text-[var(--brand)] hover:underline"
                    >
                      مشاهده <Icon src="open_in_new" size={12} />
                    </Link>
                  </dd>
                </>
              )}
              {data.task.orderRef && (
                <>
                  <dt className="text-[var(--text-tertiary)]">سفارش مرتبط</dt>
                  <dd className="font-mono text-[var(--text-primary)]">#{data.task.orderRef.slice(0, 8)}</dd>
                </>
              )}
            </dl>

            <div>
              <label className="label">افزودن یادداشت</label>
              <textarea
                value={note}
                onChange={(e) => setNote(e.target.value)}
                className="input min-h-16"
                placeholder="یادداشتی برای این تسک بنویسید..."
              />
              <button
                type="button"
                disabled={pending || !note.trim()}
                onClick={submitNote}
                className="btn btn-primary mt-2 !py-1.5 text-xs"
              >
                ثبت یادداشت
              </button>
            </div>

            <div>
              <h4 className="mb-2 text-xs font-bold text-[var(--text-primary)]">تاریخچه فعالیت</h4>
              <div className="space-y-2 rounded-xl bg-[#0d1117] p-3 font-mono text-[11px] leading-6 text-emerald-300">
                {data.activity.length === 0 && <p className="text-[var(--text-tertiary)]">لاگی ثبت نشده.</p>}
                {data.activity.map((log) => (
                  <div key={log.id} className="border-b border-white/5 pb-1.5 last:border-0">
                    <span className="text-[var(--text-tertiary)]">[{faDateTime(log.createdAt)}]</span>{" "}
                    <span className="text-cyan-300">{log.actorName || "سیستم"}</span>{" "}
                    <span className="text-amber-300">
                      {TASK_ACTIVITY_LABELS[log.action as keyof typeof TASK_ACTIVITY_LABELS] ?? log.action}
                    </span>
                    {log.fromStatus && log.toStatus && (
                      <span className="text-[var(--text-tertiary)]">
                        {" "}
                        ({TASK_STATUS_LABELS[log.fromStatus as keyof typeof TASK_STATUS_LABELS] ?? log.fromStatus} →{" "}
                        {TASK_STATUS_LABELS[log.toStatus as keyof typeof TASK_STATUS_LABELS] ?? log.toStatus})
                      </span>
                    )}
                    {log.note && <div className="text-[var(--text-secondary)]">{log.note}</div>}
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
