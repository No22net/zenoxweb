"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { faDate, faDateTime, toFa } from "@/lib/format";
import { TASK_STATUS_LABELS, TASK_TYPE_LABELS, taskStatusColor, type TaskStatus } from "@/lib/tasks-shared";
import type { Task } from "@/lib/tasks";
// نمای مشترک — drawer در پوشه‌ی panels مشترک است (پنل ادمین و پشتیبانی هر دو از آن استفاده می‌کنند).
import TaskDetailDrawer from "@/components/panels/tasks/TaskDetailDrawer";
import {
  cancelTaskAction,
  claimTaskAction,
  completeTaskAction,
  reassignTaskAction,
  reopenTaskAction,
  returnTaskToPendingAction,
  unlockTaskAction,
  type TaskActionResult,
} from "@/app/actions/tasks";
import Icon from "@/components/Icon";

import { moveTaskColumnAction } from "@/app/actions/tasks";
import { priorityColor, priorityLabel } from "@/lib/tasks-shared";
import { emitError, emitPending, emitSuccess } from "@/lib/ui-feedback";

type AssignableAdmin = { id: string; name: string; role: string };

const COLUMNS: { status: TaskStatus; label: string }[] = [
  { status: "PENDING", label: "بک‌لاگ" },
  { status: "IN_PROGRESS", label: "در حال انجام" },
  { status: "IN_REVIEW", label: "در بازبینی" },
  { status: "DONE", label: "انجام شد" },
];

const SORTS: { key: SortKey; label: string }[] = [
  { key: "priority", label: "اولویت بالاتر" },
  { key: "due", label: "سررسید نزدیک‌تر" },
  { key: "oldest", label: "قدیمی‌ترین" },
];

type SortKey = "priority" | "due" | "oldest";

const SELECT_CLS =
  "rounded-lg border border-[var(--border-subtle)] bg-[var(--glass-soft-bg)] px-2.5 py-1.5 text-xs text-[var(--text-primary)] outline-none focus:border-[var(--brand)]";

/**
 * تخته‌ی کانبان تسک‌ها — نسخه ۳.۰ (ارتقای کاربردی):
 * - نوار ابزار: جستجو در عنوان/توضیح/تگ، فیلتر «واگذارشده به ∗»، مرتب‌سازی
 *   هر ستون (اولویت/سررسید/قدیمی‌ترین)، شمارشگر کلیک‌پذیر ستون‌ها (فوکوس).
 * - کارت غنی: مسئول، سررسید با رنگ هشدار، نشان «خودکار» و لینک «منبع» (تیکت/چت/...).
 * - انتقال بدون درگ: منوی «انتقال به...» روی هر کارت — جایگزین موبایل و
 *   کاربرانی که با درگ‌اند‌دراپ کار نمی‌کنند (درگ همچنان برقرار است).
 * - بخش «لغوشده‌ها» با بازگشایی — دیگر فقط از تقویم پیدا نمی‌شوند.
 */
export default function TaskBoard({
  tasks,
  archivedTasks = [],
  currentUserId,
  isOwner,
  assignableAdmins,
  base = "/support/tasks",
}: {
  tasks: Task[];
  archivedTasks?: Task[];
  currentUserId: string;
  isOwner: boolean;
  assignableAdmins: AssignableAdmin[];
  base?: "/admin/tasks" | "/support/tasks";
}) {
  const [openTaskId, setOpenTaskId] = useState<string | null>(null);
  const [errorByTask, setErrorByTask] = useState<Record<string, string>>({});
  // --- نوار ابزار جدید ---
  const [query, setQuery] = useState("");
  const [assignee, setAssignee] = useState("all"); // all | me | none | userId
  const [sort, setSort] = useState<SortKey>("priority");
  const [onlyOverdue, setOnlyOverdue] = useState(false);
  const [showCancelled, setShowCancelled] = useState(false);
  const [focusCol, setFocusCol] = useState<TaskStatus | null>(null);
  // فاز ۳: drag & drop
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dragOverCol, setDragOverCol] = useState<TaskStatus | null>(null);
  const [, startTransition] = useTransition();

  // مرز زمانی «عقب‌افتاده» ثابت در طول یک رندر — در useEffect به‌روزرسانی
  // دوره‌ای می‌شود تا بدون فراخوانی impure در render نیز تازه بماند.
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(t);
  }, []);

  const memberName = useMemo(
    () => new Map(assignableAdmins.map((a) => [a.id, a.name])),
    [assignableAdmins],
  );

  const filtered = tasks.filter((t) => {
    if (t.parentTaskId) return false; // زیرتسک‌ها در کانبان اصلی نشان داده نمی‌شوند
    const q = query.trim().toLowerCase();
    if (q) {
      const hay = `${t.title} ${t.description ?? ""} ${t.tags.join(" ")}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    if (assignee === "me" && t.assignedTo !== currentUserId) return false;
    if (assignee === "none" && t.assignedTo) return false;
    if (assignee !== "all" && assignee !== "me" && assignee !== "none" && t.assignedTo !== assignee) return false;
    if (onlyOverdue && !(t.dueAt && new Date(t.dueAt).getTime() < now && t.status !== "DONE" && t.status !== "CANCELLED")) return false;
    return true;
  });

  const sortItems = (list: Task[]): Task[] => {
    const arr = [...list];
    if (sort === "priority") {
      arr.sort((a, b) => b.priority - a.priority || new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
    } else if (sort === "due") {
      arr.sort(
        (a, b) =>
          (a.dueAt ? new Date(a.dueAt).getTime() : Infinity) - (b.dueAt ? new Date(b.dueAt).getTime() : Infinity),
      );
    } else {
      arr.sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
    }
    return arr;
  };

  const byStatus = (status: Task["status"]) => sortItems(filtered.filter((t) => t.status === status));

  // لغوشده‌ها: هم از همان لیست برد (زیر ۲۴ ساعت) هم از بایگانی — بدون تکرار
  const cancelled = useMemo(() => {
    const map = new Map<string, Task>();
    for (const t of [...tasks, ...archivedTasks]) {
      if (t.status === "CANCELLED") map.set(t.id, t);
    }
    return sortItems([...map.values()]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tasks, archivedTasks, sort]);

  const visibleColumns = focusCol ? COLUMNS.filter((c) => c.status === focusCol) : COLUMNS;

  function onDropTo(status: TaskStatus) {
    setDragOverCol(null);
    const taskId = draggingId;
    setDraggingId(null);
    if (!taskId) return;
    const task = tasks.find((t) => t.id === taskId);
    if (!task || task.status === status) return;
    emitPending("در حال جابه‌جایی تسک...");
    startTransition(async () => {
      const res = await moveTaskColumnAction(taskId, status);
      if (!res.ok) {
        setErrorByTask((s) => ({ ...s, [taskId]: res.error }));
        emitError(res.error ?? "جابه‌جایی تسک انجام نشد.");
      } else {
        emitSuccess("تسک جابه‌جا شد.");
      }
    });
  }

  const activeFilter = Boolean(query.trim()) || assignee !== "all" || onlyOverdue || focusCol;

  return (
    <>
      {/* نوار ابزار حرفه‌ای — جستجو/فیلتر/مرتب‌سازی (همه‌ی موارد client-side روی داده‌ی رندرشده) */}
      <div className="space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5">
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="جستجو در عنوان، توضیح یا تگ..."
              aria-label="جستجوی تسک"
              className="w-56 rounded-lg border border-[var(--border-subtle)] bg-[var(--glass-soft-bg)] px-3 py-1.5 text-xs text-[var(--text-primary)] outline-none focus:border-[var(--brand)]"
            />
            {query && (
              <button type="button" onClick={() => setQuery("")} className="text-[11px] font-bold text-[var(--brand)] hover:underline">
                پاک
              </button>
            )}
          </div>

          <select value={assignee} onChange={(e) => setAssignee(e.target.value)} className={SELECT_CLS} aria-label="فیلتر مسئول">
            <option value="all">همه‌ی اعضا</option>
            <option value="me">تسک‌های من</option>
            <option value="none">بدون مسئول</option>
            {assignableAdmins.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>

          <select value={sort} onChange={(e) => setSort(e.target.value as SortKey)} className={SELECT_CLS} aria-label="مرتب‌سازی">
            {SORTS.map((s) => (
              <option key={s.key} value={s.key}>
                مرتب: {s.label}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => setOnlyOverdue((v) => !v)}
            aria-pressed={onlyOverdue}
            className={`rounded-full border px-3 py-1.5 text-xs font-bold transition ${onlyOverdue ? "border-rose-600 bg-rose-600 text-white" : "border-[var(--border-subtle)] bg-[var(--glass-soft-bg)] text-[var(--text-secondary)] hover:bg-[var(--surface-hover)]"}`}
          >
            عقب‌افتاده
          </button>

          <button
            type="button"
            onClick={() => setShowCancelled((v) => !v)}
            aria-pressed={showCancelled}
            className={`rounded-full border px-3 py-1.5 text-xs font-bold transition ${showCancelled ? "border-[var(--brand)] bg-[var(--brand)] text-[var(--text-invert)]" : "border-[var(--border-subtle)] bg-[var(--glass-soft-bg)] text-[var(--text-secondary)] hover:bg-[var(--surface-hover)]"}`}
          >
            لغوشده‌ها <span className="opacity-70">{toFa(cancelled.length)}</span>
          </button>

          {activeFilter && (
            <button
              type="button"
              onClick={() => {
                setQuery("");
                setAssignee("all");
                setOnlyOverdue(false);
                setFocusCol(null);
              }}
              className="text-[11px] font-bold text-rose-600 hover:underline dark:text-rose-400"
            >
              حذف فیلترها
            </button>
          )}

          <span className="ms-auto text-[11px] text-[var(--text-tertiary)]">
            {toFa(filtered.length)} تسک — روی شماره‌ی هر ستون بزنید تا فقط همان ستون بماند؛ کارت‌ها را با درگ یا منوی «انتقال» جابه‌جا کنید
          </span>
        </div>

        {focusCol && (
          <div className="flex items-center gap-2">
            <span className="rounded-lg bg-[var(--brand-soft)] px-3 py-1 text-[11px] font-bold text-[var(--brand)]">
              نمایش فقط ستون «{TASK_STATUS_LABELS[focusCol]}»
            </span>
            <button type="button" onClick={() => setFocusCol(null)} className="text-[11px] font-bold text-[var(--brand)] hover:underline">
              نمایش همه‌ی ستون‌ها
            </button>
          </div>
        )}
      </div>

      <div className={`grid gap-3 ${focusCol ? "md:grid-cols-1 lg:grid-cols-2" : "md:grid-cols-2 lg:grid-cols-4"}`}>
        {visibleColumns.map((col) => {
          const items = byStatus(col.status);
          const isOver = dragOverCol === col.status;
          return (
            <div
              key={col.status}
              onDragOver={(e) => {
                e.preventDefault();
                setDragOverCol(col.status);
              }}
              onDragLeave={() => setDragOverCol((s) => (s === col.status ? null : s))}
              onDrop={(e) => {
                e.preventDefault();
                onDropTo(col.status);
              }}
              className={`glass card flex flex-col gap-3 p-3 transition ${isOver ? "ring-2 ring-indigo-400" : ""}`}
            >
              <div className="flex items-center justify-between px-1">
                <h2 className="text-sm font-black text-[var(--text-primary)]">{col.label}</h2>
                <button
                  type="button"
                  onClick={() => setFocusCol((s) => (s === col.status ? null : col.status))}
                  title="فیلتر روی این ستون"
                  className={`rounded-full px-2 py-0.5 text-[11px] font-bold transition ${
                    focusCol === col.status
                      ? "bg-[var(--brand)] text-[var(--text-invert)]"
                      : "bg-[var(--glass-soft-bg)] text-[var(--text-tertiary)] hover:text-[var(--text-primary)]"
                  }`}
                >
                  {toFa(items.length)}
                </button>
              </div>
              <div className="flex flex-col gap-2">
                {items.map((task) => (
                  <div
                    key={task.id}
                    draggable
                    onDragStart={() => setDraggingId(task.id)}
                    onDragEnd={() => setDraggingId(null)}
                    className={draggingId === task.id ? "opacity-40" : ""}
                  >
                    <TaskCard
                      task={task}
                      now={now}
                      currentUserId={currentUserId}
                      isOwner={isOwner}
                      assignableAdmins={assignableAdmins}
                      memberName={memberName}
                      base={base}
                      error={errorByTask[task.id]}
                      onError={(msg) => setErrorByTask((s) => ({ ...s, [task.id]: msg }))}
                      onOpen={() => setOpenTaskId(task.id)}
                    />
                  </div>
                ))}
                {items.length === 0 && (
                  <p className="rounded-xl border border-dashed border-[var(--input-border)]/70 py-6 text-center text-[11px] text-[var(--text-tertiary)] dark:text-[var(--text-tertiary)]">
                    تسکی در این ستون نیست
                  </p>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* لغوشده‌ها — قابل دسترسی بدون رفتن به تقویم/بایگانی */}
      {showCancelled && (
        <div className="glass card p-5">
          <div className="mb-3 flex items-center justify-between">
            <div>
              <h2 className="text-sm font-black text-[var(--text-primary)]">لغوشده‌ها ({toFa(cancelled.length)})</h2>
              <p className="mt-0.5 text-[11px] text-[var(--text-tertiary)]">
                تسک‌های لغوششده تا ۹۰ روز این‌جا می‌مانند؛ {isOwner ? "با «بازگشایی» دوباره به بک‌لاگ برمی‌گردند." : "بازگشایی فقط برای مالک است."}
              </p>
            </div>
            <button type="button" onClick={() => setShowCancelled(false)} className="btn btn-ghost !py-1.5 text-xs">
              بستن
            </button>
          </div>
          {cancelled.length === 0 ? (
            <p className="py-6 text-center text-xs text-[var(--text-tertiary)]">لغوشده‌ای وجود ندارد — عالی!</p>
          ) : (
            <div className="divide-y divide-[var(--border-subtle)]">
              {cancelled.map((t) => (
                <div key={t.id} className="flex flex-wrap items-center gap-2 py-2.5">
                  <span className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${taskStatusColor(t.status)}`}>
                    {TASK_STATUS_LABELS[t.status as TaskStatus]}
                  </span>
                  <button type="button" onClick={() => setOpenTaskId(t.id)} className="min-w-0 flex-1 truncate text-right text-sm font-bold text-[var(--text-primary)] hover:text-[var(--brand)]">
                    {t.title}
                  </button>
                  <span className="text-[10px] text-[var(--text-tertiary)]">{faDateTime(t.updatedAt)}</span>
                  {isOwner && (
                    <button
                      type="button"
                      onClick={() => {
                        emitPending("در حال بازگشایی تسک...");
                        startTransition(async () => {
                          const res = await reopenTaskAction(t.id);
                          if (!res.ok) emitError(res.error ?? "بازگشایی انجام نشد.");
                          else emitSuccess("تسک به بک‌لاگ برگشت.");
                        });
                      }}
                      className="rounded-lg border border-[var(--border-subtle)] px-2.5 py-1 text-[11px] font-bold text-[var(--text-secondary)] transition hover:border-[var(--brand)] hover:text-[var(--brand)]"
                    >
                      بازگشایی
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {openTaskId && (
        <TaskDetailDrawer taskId={openTaskId} members={assignableAdmins} base={base} onClose={() => setOpenTaskId(null)} />
      )}
    </>
  );
}

function TaskCard({
  task,
  now,
  currentUserId,
  isOwner,
  assignableAdmins,
  memberName,
  base,
  error,
  onError,
  onOpen,
}: {
  task: Task;
  now: number;
  currentUserId: string;
  isOwner: boolean;
  assignableAdmins: AssignableAdmin[];
  memberName: Map<string, string>;
  base: "/admin/tasks" | "/support/tasks";
  error?: string;
  onError: (msg: string) => void;
  onOpen: () => void;
}) {
  const [pending, startTransition] = useTransition();
  const [reassignOpen, setReassignOpen] = useState(false);
  const [moveOpen, setMoveOpen] = useState(false);
  const isMine = task.assignedTo === currentUserId;
  const isLocked = task.status === "IN_PROGRESS" && task.lockedBy && task.lockedBy !== currentUserId;

  const assigneeName = task.assignedTo ? memberName.get(task.assignedTo) ?? "نامشخص" : null;
  const due = task.dueAt ? new Date(task.dueAt) : null;
  const dueOverdue = Boolean(due && due.getTime() < now && task.status !== "DONE" && task.status !== "CANCELLED");
  const dueToday = Boolean(due && due.toDateString() === new Date(now).toDateString());
  const isAuto = task.source === "AUTO_ORDER" || Boolean(task.supportRef || task.chatRef || task.consultRef);

  const sourceHref = task.supportRef
    ? `/support/tickets/${task.supportRef}`
    : task.chatRef
      ? `/support/chat/${task.chatRef}`
      : task.consultRef
        ? "/support/consultations"
        : task.orderRef
          ? `${base}?tab=orders`
          : task.dealRef
            ? `${base === "/admin/tasks" ? "/admin/crm" : "/support/crm"}/pipeline`
            : null;
  const sourceLabel = task.supportRef
    ? "تیکت"
    : task.chatRef
      ? "چت"
      : task.consultRef
        ? "مشاوره"
        : task.orderRef
          ? "سفارش"
          : task.dealRef
            ? "معامله"
            : "";

  const run = (fn: () => Promise<TaskActionResult>) => {
    onError("");
    emitPending("در حال انجام عملیات روی تسک...");
    startTransition(async () => {
      const result = await fn();
      if (!result.ok) {
        onError(result.error);
        emitError(result.error ?? "عملیات تسک انجام نشد.");
      } else {
        emitSuccess("عملیات تسک انجام شد.");
      }
    });
  };

  return (
    <div
      className="relative rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-raised)] p-3 shadow-sm transition hover:border-[var(--border-strong)]"
      style={{ borderInlineStart: `3px solid ${task.priority > 0 ? "var(--brand)" : "transparent"}` }}
    >
      <button type="button" onClick={onOpen} className="block w-full text-right">
        <div className="flex items-start justify-between gap-2">
          <h3 className="text-sm font-bold text-[var(--text-primary)]">{task.title}</h3>
          <span className="shrink-0 rounded-full bg-[var(--surface-2)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--text-tertiary)]">
            #{task.id.slice(0, 6)}
          </span>
        </div>
        {task.description && <p className="mt-1 line-clamp-2 text-[11px] text-[var(--text-tertiary)]">{task.description}</p>}
      </button>

      <div className="mt-2 flex flex-wrap gap-1">
        <span className={`rounded-full border px-1.5 py-0.5 text-[10px] ${taskStatusColor(task.status)}`}>
          {TASK_STATUS_LABELS[task.status as keyof typeof TASK_STATUS_LABELS]}
        </span>
        <span className="rounded-full border border-indigo-200 dark:border-indigo-500/30 bg-[var(--brand-soft)] px-1.5 py-0.5 text-[10px] text-[var(--brand)]">
          {TASK_TYPE_LABELS[task.type as keyof typeof TASK_TYPE_LABELS] ?? task.type}
        </span>
        <span className={`rounded-full border px-1.5 py-0.5 text-[10px] ${priorityColor(task.priority)}`}>
          {priorityLabel(task.priority)}
        </span>
        {isAuto && (
          <span
            className="inline-flex items-center gap-0.5 rounded-full bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-700 dark:bg-amber-500/10 dark:text-amber-300"
            title="ساخته‌شده خودکار از سفارش/تیکت/چت/مشاوره"
          >
            <Icon src="bolt" size={11} /> خودکار
          </span>
        )}
        {task.tags.map((tag) => (
          <span key={tag} className="rounded-full bg-[var(--surface-2)] px-1.5 py-0.5 text-[10px] text-[var(--text-secondary)]">
            {tag}
          </span>
        ))}
        {task.recurrenceRule && (
          <span className="rounded-full border border-teal-200 dark:border-teal-500/30 bg-teal-50 dark:bg-teal-500/10 px-1.5 py-0.5 text-[10px] text-teal-700 dark:text-teal-300">
            🔁 تکرارشونده
          </span>
        )}
      </div>

      {/* ردیف جدید: مسئول + سررسید — مهم‌ترین اطلاعات کارت بدون باز کردن drawer */}
      <div className="mt-2 flex flex-wrap items-center gap-1.5">
        {assigneeName ? (
          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
            <Icon src="person" size={11} /> {assigneeName}
          </span>
        ) : (
          <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-700 dark:bg-amber-500/15 dark:text-amber-300">
            <Icon src="person_off" size={11} /> بدون مسئول
          </span>
        )}
        {due && (
          <span
            className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold ${
              dueOverdue
                ? "bg-rose-100 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300"
                : dueToday
                  ? "bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300"
                  : "bg-[var(--surface-2)] text-[var(--text-secondary)]"
            }`}
            title={`سررسید: ${faDateTime(due)}`}
          >
            <Icon src="event" size={11} />
            {dueOverdue
              ? `عقب‌افتاده — ${faDate(due)}`
              : dueToday
                ? `امروز ${toFa(due.getHours())}:${toFa(String(due.getMinutes()).padStart(2, "0"))}`
                : faDate(due)}
          </span>
        )}
        {isLocked && (
          <span className="inline-flex items-center gap-1 text-[10px] text-rose-600">
            <Icon src="lock" size={11} />
            قفل — ادمین دیگر
          </span>
        )}
      </div>

      <div className="mt-2 flex items-center justify-between text-[10px] text-[var(--text-tertiary)]">
        <span>{faDateTime(task.createdAt)}</span>
        {sourceHref && (
          <Link href={sourceHref} className="inline-flex items-center gap-1 font-bold text-[var(--brand)] hover:underline">
            مشاهده‌ی {sourceLabel}
            <Icon src="open_in_new" size={11} />
          </Link>
        )}
      </div>

      {error && <p className="mt-2 rounded-lg bg-rose-50 dark:bg-rose-500/10 px-2 py-1 text-[10px] text-rose-700 dark:text-rose-300">{error}</p>}

      <div className="mt-2 flex flex-wrap gap-1.5">
        {task.status === "PENDING" && (
          <button
            type="button"
            disabled={pending}
            onClick={() => run(() => claimTaskAction(task.id))}
            className="btn btn-primary !py-1 !px-2.5 text-[11px]"
          >
            شروع تسک
          </button>
        )}

        {task.status === "IN_PROGRESS" && isMine && (
          <>
            <button
              type="button"
              disabled={pending}
              onClick={() => run(() => completeTaskAction(task.id))}
              className="btn btn-primary !py-1 !px-2.5 text-[11px]"
            >
              اتمام
            </button>
            <button
              type="button"
              disabled={pending}
              onClick={() => run(() => returnTaskToPendingAction(task.id))}
              className="btn btn-ghost !py-1 !px-2.5 text-[11px]"
            >
              بازگشت به صف
            </button>
            <button
              type="button"
              disabled={pending}
              onClick={() => run(() => cancelTaskAction(task.id))}
              className="btn btn-ghost !py-1 !px-2.5 text-[11px] text-rose-600"
            >
              لغو
            </button>
          </>
        )}

        {task.status === "IN_PROGRESS" && !isMine && isOwner && (
          <>
            <button
              type="button"
              disabled={pending}
              onClick={() => run(() => unlockTaskAction(task.id))}
              className="btn btn-ghost !py-1 !px-2.5 text-[11px]"
            >
              باز کردن قفل
            </button>
            <button
              type="button"
              onClick={() => setReassignOpen((v) => !v)}
              className="btn btn-ghost !py-1 !px-2.5 text-[11px]"
            >
              واگذاری مجدد
            </button>
          </>
        )}

        {task.status === "PENDING" && isOwner && (
          <button
            type="button"
            disabled={pending}
            onClick={() => run(() => cancelTaskAction(task.id))}
            className="btn btn-ghost !py-1 !px-2.5 text-[11px] text-rose-600"
          >
            لغو
          </button>
        )}

        {(task.status === "DONE" || task.status === "CANCELLED") && isOwner && (
          <button
            type="button"
            disabled={pending}
            onClick={() => run(() => reopenTaskAction(task.id))}
            className="btn btn-ghost !py-1 !px-2.5 text-[11px]"
          >
            بازگشایی مجدد
          </button>
        )}

        {/* انتقال بدون درگ — جایگزین موبایل/کاربران بدون درگ‌اند‌دراپ */}
        {task.status !== "CANCELLED" && (
          <div className="relative">
            <button
              type="button"
              onClick={() => setMoveOpen((v) => !v)}
              aria-expanded={moveOpen}
              className="btn btn-ghost !py-1 !px-2.5 text-[11px]"
            >
              انتقال
            </button>
            {moveOpen && (
              <>
                <button type="button" className="fixed inset-0 z-10 cursor-default" aria-label="بستن منو" onClick={() => setMoveOpen(false)} />
                <div className="absolute bottom-full right-0 z-20 mb-1 w-36 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-raised)] p-1 shadow-xl">
                  {COLUMNS.filter((c) => c.status !== task.status).map((c) => (
                    <button
                      key={c.status}
                      type="button"
                      disabled={pending}
                      onClick={() => {
                        setMoveOpen(false);
                        run(() => moveTaskColumnAction(task.id, c.status));
                      }}
                      className="block w-full rounded-lg px-2.5 py-1.5 text-right text-[11px] font-bold text-[var(--text-secondary)] transition hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]"
                    >
                      {c.label}
                    </button>
                  ))}
                </div>
              </>
            )}
          </div>
        )}
      </div>

      {reassignOpen && (
        <div className="mt-2 flex flex-wrap gap-1.5 border-t border-[var(--border-subtle-soft)] pt-2">
          {assignableAdmins
            .filter((a) => a.id !== task.assignedTo)
            .map((a) => (
              <button
                key={a.id}
                type="button"
                disabled={pending}
                onClick={() => {
                  setReassignOpen(false);
                  run(() => reassignTaskAction(task.id, a.id));
                }}
                className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-raised)] px-2 py-1 text-[10px] text-[var(--text-secondary)] transition hover:border-[var(--brand)] hover:text-[var(--brand)]"
              >
                {a.name}
              </button>
            ))}
        </div>
      )}
    </div>
  );
}
