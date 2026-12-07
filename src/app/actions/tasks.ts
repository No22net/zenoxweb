"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/db";
import { siteSettings } from "@/db/schema";
import { eq } from "drizzle-orm";
import { requireTasksWorkspace, requireOwner } from "@/lib/auth";
import { SETTINGS_ID, invalidateSettingsCache } from "@/lib/settings";
import { signalSuccess, ActionError, type ActionResult } from "@/lib/action-signals";
import {
  TaskError,
  addTaskNote,
  cancelTask,
  claimTask,
  completeTask,
  createManualTask,
  getTaskWithActivity,
  reassignTask,
  reopenTask,
  returnTaskToPending,
  unlockTask,
  type Task,
  type TaskType,
} from "@/lib/tasks";
import type { TaskStatus } from "@/lib/tasks-shared";

export type TaskActionResult = { ok: true; task?: Task } | { ok: false; error: string };

const str = (fd: FormData, key: string) => String(fd.get(key) ?? "").trim();
const int = (fd: FormData, key: string, fallback = 0) => {
  const raw = String(fd.get(key) ?? "").replace(/[^\d-]/g, "");
  const n = Number(raw);
  return Number.isFinite(n) ? n : fallback;
};

function revalidateTaskViews(taskId?: string) {
  revalidatePath("/admin/tasks");
  revalidatePath("/support/tasks");
  revalidatePath("/support");
  // نسخه ۲.۵ — میز کار پشتیبانی همیشه تسک‌ها را نمایش می‌دهد؛ بدون این
  // revalidate، تغییری که از /support/tasks انجام شده روی /support تا رفرش
  // بعدی دیده نمی‌شد. سرسختی بیشتر: تب تقویم هم invalidate می‌شود.
  revalidatePath("/support/tasks", "layout");
  revalidatePath("/admin", "layout");
  if (taskId) revalidatePath(`/admin/tasks/${taskId}`);
}

/** الگوی مشترک: اجرای عملیات تسک، تبدیل TaskError به پیام فارسی قابل‌نمایش، revalidate در صورت موفقیت. */
async function runTaskAction(taskId: string | undefined, fn: () => Promise<Task | void>): Promise<TaskActionResult> {
  try {
    const result = await fn();
    revalidateTaskViews(taskId);
    return { ok: true, task: result ?? undefined };
  } catch (error) {
    if (error instanceof TaskError) return { ok: false, error: error.message };
    console.error("task action failed", error);
    return { ok: false, error: "خطای غیرمنتظره رخ داد. دوباره تلاش کنید." };
  }
}

export async function createManualTaskAction(formData: FormData): Promise<TaskActionResult> {
  const actor = await requireTasksWorkspace();
  const title = str(formData, "title");
  const description = str(formData, "description");
  const type = (str(formData, "type") || "MANUAL") as TaskType;
  const priority = int(formData, "priority", 0);
  const dueAtRaw = str(formData, "dueAt");
  const dueAt = dueAtRaw ? new Date(dueAtRaw) : null;

  return runTaskAction(undefined, () => createManualTask(actor, { title, description, type, priority, dueAt }));
}

export async function claimTaskAction(taskId: string): Promise<TaskActionResult> {
  const actor = await requireTasksWorkspace();
  return runTaskAction(taskId, () => claimTask(actor, taskId));
}

export async function completeTaskAction(taskId: string): Promise<TaskActionResult> {
  const actor = await requireTasksWorkspace();
  return runTaskAction(taskId, () => completeTask(actor, taskId));
}

export async function returnTaskToPendingAction(taskId: string): Promise<TaskActionResult> {
  const actor = await requireTasksWorkspace();
  return runTaskAction(taskId, () => returnTaskToPending(actor, taskId));
}

export async function cancelTaskAction(taskId: string): Promise<TaskActionResult> {
  const actor = await requireTasksWorkspace();
  return runTaskAction(taskId, () => cancelTask(actor, taskId));
}

export async function addTaskNoteAction(taskId: string, note: string): Promise<TaskActionResult> {
  const actor = await requireTasksWorkspace();
  return runTaskAction(taskId, () => addTaskNote(actor, taskId, note));
}

/* --------------------------- عملیات فقط برای OWNER --------------------------- */

export async function unlockTaskAction(taskId: string): Promise<TaskActionResult> {
  const actor = await requireOwner();
  return runTaskAction(taskId, () => unlockTask(actor, taskId));
}

export async function reopenTaskAction(taskId: string): Promise<TaskActionResult> {
  const actor = await requireOwner();
  return runTaskAction(taskId, () => reopenTask(actor, taskId));
}

export async function reassignTaskAction(taskId: string, newAssigneeId: string): Promise<TaskActionResult> {
  const actor = await requireOwner();
  return runTaskAction(taskId, () => reassignTask(actor, taskId, newAssigneeId));
}

export async function getTaskDetailAction(taskId: string) {
  await requireTasksWorkspace();
  try {
    return { ok: true as const, ...(await getTaskWithActivity(taskId)) };
  } catch (error) {
    if (error instanceof TaskError) return { ok: false as const, error: error.message };
    throw error;
  }
}

/**
 * نسخه ۲.۸.۷ — قرارداد { ok, message }: FeedbackForm مقدار برگشتی اکشن را
 * می‌خواند و به toast تبدیل می‌کند؛ مسیر موفقیت دیگر throw نمی‌شود چون پاسخ
 * خطای اکشن (500) باعث اجرای چندباره‌ی آن می‌شد.
 */
export async function updateTaskSettingsAction(formData: FormData): Promise<ActionResult> {
  await requireOwner();
  try {
    await db
      .update(siteSettings)
      .set({
        taskAutoOrderImportEnabled: formData.get("taskAutoOrderImportEnabled") === "on",
        taskDefaultPriority: int(formData, "taskDefaultPriority", 0),
        taskManualCreationEnabled: formData.get("taskManualCreationEnabled") === "on",
        taskAdminCancelEnabled: formData.get("taskAdminCancelEnabled") === "on",
        taskReopenCompletedEnabled: formData.get("taskReopenCompletedEnabled") === "on",
        updatedAt: new Date(),
      })
      .where(eq(siteSettings.id, SETTINGS_ID));
    invalidateSettingsCache();
    revalidatePath("/admin/tasks");
    return signalSuccess("تنظیمات تسک‌ها ذخیره شد.");
  } catch (error) {
    console.error("updateTaskSettingsAction failed", error);
    throw new ActionError("ذخیره‌سازی تنظیمات ناموفق بود.");
  }
}

/* ==================== فاز ۳: کانبان DnD، چک‌لیست، تکرارشونده ==================== */

import {
  addSubtask,
  listSubtasks,
  moveTaskToStatus,
  toggleSubtask,
} from "@/lib/tasks";

/** جابه‌جایی کارت بین ستون‌های کانبان (شامل «در بازبینی»). */
export async function moveTaskColumnAction(taskId: string, toStatus: string): Promise<TaskActionResult> {
  const actor = await requireTasksWorkspace();
  const allowed = ["PENDING", "IN_PROGRESS", "IN_REVIEW", "DONE", "CANCELLED"] as const;
  if (!allowed.includes(toStatus as (typeof allowed)[number])) {
    return { ok: false, error: "وضعیت مقصد نامعتبر است." };
  }
  return runTaskAction(taskId, () => moveTaskToStatus(actor, taskId, toStatus as TaskStatus));
}

/** افزودن زیرتسک به چک‌لیست تسک. */
export async function addSubtaskAction(taskId: string, title: string): Promise<TaskActionResult> {
  const actor = await requireTasksWorkspace();
  return runTaskAction(taskId, async () => {
    await addSubtask(actor, taskId, title);
    return undefined;
  });
}

/** تیک زدن/برداشتن زیرتسک. */
export async function toggleSubtaskAction(taskId: string, subtaskId: string): Promise<TaskActionResult> {
  const actor = await requireTasksWorkspace();
  return runTaskAction(taskId, async () => {
    await toggleSubtask(actor, subtaskId);
    return undefined;
  });
}

/** دریافت زیرتسک‌های تسک + درصد پیشرفت (برای drawer). */
export async function getSubtasksAction(taskId: string): Promise<{ ok: true; subtasks: Task[]; percent: number; done: number } | { ok: false; error: string }> {
  try {
    await requireTasksWorkspace();
    const subtasks = await listSubtasks(taskId);
    const done = subtasks.filter((s) => s.status === "DONE").length;
    return { ok: true, subtasks, done, percent: subtasks.length ? Math.round((done / subtasks.length) * 100) : 0 };
  } catch (error) {
    console.error("getSubtasksAction failed", error);
    return { ok: false, error: "خطا در دریافت زیرتسک‌ها." };
  }
}


