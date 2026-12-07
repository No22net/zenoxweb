import { and, desc, eq, gte, isNull, sql } from "drizzle-orm";
import { db } from "@/db";
import { notifyAdminsInBackground } from "@/lib/realtime";

import { orders, taskActivityLogs, tasks, users } from "@/db/schema";
import { newId } from "@/lib/auth";
import type { SessionUser } from "@/lib/auth";
import { getSettings } from "@/lib/settings";
// انواع، ثابت‌ها، برچسب‌ها و توابع خالص (بدون وابستگی به db/auth) از این پس در
// lib/tasks-shared.ts نگه‌داری می‌شوند تا Client Componentها بتوانند بدون
// کشیدن db/pg/next-headers به باندل مرورگر، مستقیماً از آن import کنند.
// این‌جا هم برای استفاده‌ی داخلی import و هم برای سازگاری با کدهای سرور
// موجود (که قبلاً از lib/tasks می‌گرفتند) دوباره export می‌شوند.
import {
  ALLOWED_TRANSITIONS,
  assertTransitionAllowed,
  ERR_CANCEL_DISABLED,
  ERR_INVALID_TRANSITION,
  ERR_LOCKED,
  ERR_NOT_FOUND,
  ERR_NOT_OWNER_OF_TASK,
  ERR_REOPEN_DISABLED,
  TASK_ACTIVITY_LABELS,
  TASK_SOURCE_LABELS,
  TASK_STATUS_LABELS,
  TASK_STATUS_ORDER,
  TASK_TYPE_LABELS,
  TaskError,
  taskStatusColor,
  type TaskActivityAction,
  type TaskSource,
  type TaskStatus,
  type TaskType,
  nextOccurrenceDate,
  type RecurrenceRule,
} from "@/lib/tasks-shared";
import { auditLogInBackground } from "@/lib/audit";

export {
  ALLOWED_TRANSITIONS,
  ERR_CANCEL_DISABLED,
  ERR_INVALID_TRANSITION,
  ERR_LOCKED,
  ERR_NOT_FOUND,
  ERR_NOT_OWNER_OF_TASK,
  ERR_REOPEN_DISABLED,
  TASK_ACTIVITY_LABELS,
  TASK_SOURCE_LABELS,
  TASK_STATUS_LABELS,
  TASK_STATUS_ORDER,
  TASK_TYPE_LABELS,
  TaskError,
  taskStatusColor,
  type TaskActivityAction,
  type TaskSource,
  type TaskStatus,
  type TaskType,
};

export type Task = typeof tasks.$inferSelect;
export type TaskActivityLog = typeof taskActivityLogs.$inferSelect;

/* ===================== اتصال پشتیبانی ↔ تسک‌ها (اتوماسیون) =====================
 *
 * تصمیم مالک: هر سفارش/تیکت/چت/مشاوره باید بلافاصله در «تسک‌های جدید» ظاهر
 * شود؛ وقتی کارشناس جواب داد، تسک برای همان کارشناس شروع (claim) شود؛ و وقتی
 * چت/تیکت بسته شد یا مشاوره تمام شد، همان تسک در ستون «انجام شد» برود.
 *
 * همه‌ی توابع این بخش idempotent هستند (چک وجود + ایندکس یکتای جزئی در
 * دیتابیس) و هرگز throw نمی‌کنند — مثل notifyAdminsInBackground، شکستِ sync
 * هرگز جریان اصلی تیکت/چت/مشاوره را ناموفق نمی‌کند.
 */

const TASK_LINK_ERROR_IGNORED = ["23505"] as const;

function logTaskLinkFailure(context: string, error: unknown): void {
  const code = (error as { code?: string } | null)?.code;
  if (code && (TASK_LINK_ERROR_IGNORED as readonly string[]).includes(code)) return; // race بی‌خطر — دیگری زودتر رسید
  console.error(`[support-tasks] ${context} failed`, error);
}

/** اولویت خودکار تسک از روی اولویت تیکت (URGENT بالاترین). */
function priorityFromTicket(priority: string): number {
  switch (priority) {
    case "URGENT":
      return 3;
    case "HIGH":
      return 2;
    case "LOW":
      return -1;
    default:
      return 1;
  }
}

/**
 * ساخت تسک خودکار برای یک تیکت جدید — با چکِ وجود و گرفتن unique violation.
 * اگر مالک ساخت خودکار را در تنظیمات خاموش کرده باشد (taskAutoOrderImportEnabled)،
 * همان کلید برای همه‌ی منابع پشتیبانی هم احترام می‌شود.
 */
export async function createTaskFromTicket(params: {
  ticketId: string;
  customerName: string;
  subject: string;
  priority: string;
}): Promise<void> {
  try {
    const settings = await getSettings();
    if (!settings.taskAutoOrderImportEnabled) return;
    const existing = await db.select({ id: tasks.id }).from(tasks).where(eq(tasks.supportRef, params.ticketId)).limit(1);
    if (existing[0]) return;
    const id = newId();
    await db.insert(tasks).values({
      id,
      title: `تیکت: ${params.subject}`.slice(0, 200),
      description: `تیکت جدید از ${params.customerName} — نیازمند پاسخ کارشناس پشتیبانی.`,
      type: "SUPPORT",
      source: "SYSTEM",
      status: "PENDING",
      priority: priorityFromTicket(params.priority),
      supportRef: params.ticketId,
    });
  } catch (error) {
    logTaskLinkFailure("createTaskFromTicket", error);
  }
}

/** ساخت تسک خودکار برای گفتگوی چت جدید. */
export async function createTaskFromChat(params: { threadId: string; visitorName: string; preview: string }): Promise<void> {
  try {
    const settings = await getSettings();
    if (!settings.taskAutoOrderImportEnabled) return;
    const existing = await db.select({ id: tasks.id }).from(tasks).where(eq(tasks.chatRef, params.threadId)).limit(1);
    if (existing[0]) return;
    const id = newId();
    await db.insert(tasks).values({
      id,
      title: `چت آنلاین: ${params.visitorName}`.slice(0, 200),
      description: params.preview.slice(0, 500),
      type: "SUPPORT",
      source: "SYSTEM",
      status: "PENDING",
      priority: 1,
      chatRef: params.threadId,
    });
  } catch (error) {
    logTaskLinkFailure("createTaskFromChat", error);
  }
}

/** ساخت تسک خودکار برای درخواست مشاوره جدید. */
export async function createTaskFromConsultation(params: { consultId: string; name: string; phone: string; kind: string }): Promise<void> {
  try {
    const settings = await getSettings();
    if (!settings.taskAutoOrderImportEnabled) return;
    const existing = await db.select({ id: tasks.id }).from(tasks).where(eq(tasks.consultRef, params.consultId)).limit(1);
    if (existing[0]) return;
    const id = newId();
    await db.insert(tasks).values({
      id,
      title: `درخواست مشاوره: ${params.name}`.slice(0, 200),
      description: `درخواست ${params.kind} از ${params.phone} — نیازمند تماس کارشناس.`,
      type: "SUPPORT",
      source: "SYSTEM",
      status: "PENDING",
      priority: 1,
      consultRef: params.consultId,
    });
  } catch (error) {
    logTaskLinkFailure("createTaskFromConsultation", error);
  }
}

/**
 * وقتی کارشناس برای اولین‌بار به تیکت/چت پاسخ می‌دهد، تسکِ همان منبع به‌صورت
 * اتمیک برای او claim و IN_PROGRESS می‌شود (اگر هنوز PENDING باشد). اگر تسک
 * قبلاً توسط کس دیگری claim شده باشد، دست نمی‌زنیم.
 */
export async function claimTaskForSupportRef(params: { supportRef?: string; chatRef?: string; consultRef?: string; actorId: string }): Promise<void> {
  try {
    if (params.supportRef) {
      await db
        .update(tasks)
        .set({ status: "IN_PROGRESS", assignedTo: params.actorId, assignedAt: new Date(), lockedBy: params.actorId, lockedAt: new Date(), version: sql`${tasks.version} + 1`, updatedAt: new Date() })
        .where(and(eq(tasks.supportRef, params.supportRef), eq(tasks.status, "PENDING")));
    } else if (params.chatRef) {
      await db
        .update(tasks)
        .set({ status: "IN_PROGRESS", assignedTo: params.actorId, assignedAt: new Date(), lockedBy: params.actorId, lockedAt: new Date(), version: sql`${tasks.version} + 1`, updatedAt: new Date() })
        .where(and(eq(tasks.chatRef, params.chatRef), eq(tasks.status, "PENDING")));
    } else if (params.consultRef) {
      await db
        .update(tasks)
        .set({ status: "IN_PROGRESS", assignedTo: params.actorId, assignedAt: new Date(), lockedBy: params.actorId, lockedAt: new Date(), version: sql`${tasks.version} + 1`, updatedAt: new Date() })
        .where(and(eq(tasks.consultRef, params.consultRef), eq(tasks.status, "PENDING")));
    }
  } catch (error) {
    logTaskLinkFailure("claimTaskForSupportRef", error);
  }
}

/** اتمام تسکِ متصل به تیکت/چت/مشاوره — وقتی چت/تیکت بسته می‌شود یا مشاوره تمام. */
export async function completeTaskForSupportRef(params: { supportRef?: string; chatRef?: string; consultRef?: string }): Promise<void> {
  try {
    if (params.supportRef) {
      await db
        .update(tasks)
        .set({ status: "DONE", version: sql`${tasks.version} + 1`, updatedAt: new Date() })
        .where(and(eq(tasks.supportRef, params.supportRef), sql`${tasks.status} IN ('PENDING','IN_PROGRESS','IN_REVIEW')`));
    } else if (params.chatRef) {
      await db
        .update(tasks)
        .set({ status: "DONE", version: sql`${tasks.version} + 1`, updatedAt: new Date() })
        .where(and(eq(tasks.chatRef, params.chatRef), sql`${tasks.status} IN ('PENDING','IN_PROGRESS','IN_REVIEW')`));
    } else if (params.consultRef) {
      await db
        .update(tasks)
        .set({ status: "DONE", version: sql`${tasks.version} + 1`, updatedAt: new Date() })
        .where(and(eq(tasks.consultRef, params.consultRef), sql`${tasks.status} IN ('PENDING','IN_PROGRESS','IN_REVIEW')`));
    }
  } catch (error) {
    logTaskLinkFailure("completeTaskForSupportRef", error);
  }
}

/* --------------------------------- کمک‌کننده‌ها --------------------------------- */

function isOwnerOrHasTasksPermission(user: SessionUser): boolean {
  // نسخه ۲.۰.۳ — فضای‌کاری یکپارچه پشتیبانی: نقش SUPPORT هم تسک‌ها را کامل
  // انجام می‌دهد (تصمیم مالک: همه‌چیز برای همه‌ی اعضا، فقط تنظیمات برای مالک).
  if (user.role === "SUPPORT") return true;
  if (user.role === "OWNER") return true;
  return user.role === "ADMIN";
}

/** فقط برای اکشن‌های override (unlock، reassign، force complete، بازگشایی) — همیشه فقط OWNER. */
export function requireTaskOverride(user: SessionUser): void {
  if (user.role !== "OWNER") {
    throw new TaskError("این عملیات فقط برای مالک سایت مجاز است.");
  }
}

function logActivity(params: {
  taskId: string;
  actor: SessionUser | null;
  action: TaskActivityAction;
  fromStatus?: TaskStatus | null;
  toStatus?: TaskStatus | null;
  note?: string;
  metadata?: Record<string, unknown>;
}) {
  // برخلاف logOrderEvent، این‌جا از after() استفاده نمی‌کنیم: برای مالک، این
  // لاگ خودِ رکورد رسمی «چه کسی چه‌کاری کرد» است (نه صرفاً نمایش تزئینی برای
  // مشتری)، پس باید همیشه با موفقیت تغییر وضعیت هم‌زمان و تضمین‌شده ثبت شود.
  const insert = db.insert(taskActivityLogs).values({
    id: newId(),
    taskId: params.taskId,
    actorId: params.actor?.id ?? null,
    actorName: params.actor?.name ?? "سیستم",
    actorRole: params.actor?.role ?? "SYSTEM",
    action: params.action,
    fromStatus: params.fromStatus ?? null,
    toStatus: params.toStatus ?? null,
    note: params.note ?? "",
    metadata: params.metadata,
  });

  // Realtime ادمین‌ها — هر تغییر رسمی تسک، اعلان زنده هم پخش می‌کند.
  // await نمی‌کنیم (fire-and-forget) چون notifyAdmins خودش هرگز throw نمی‌کند
  // و نباید رکورد رسمی لاگ را کند کند.
  notifyAdminsInBackground({
    type: "task_updated",
    title: "تسک به‌روزرسانی شد",
    body: `توسط ${params.actor?.name ?? "سیستم"}${params.note ? ` — ${params.note}` : ""}`,
    link: `/admin/tasks`,
    refType: "task",
    refId: params.taskId,
    actorName: params.actor?.name ?? "سیستم",
  });

  // لاگ فعالیت یکپارچه (نسخه ۲.۰.۳): هر رویداد رسمی تسک هم در لاگ حسابرسی
  // ثبت می‌شود تا در /support/activity همه‌ی کارهای تیم در یک جا دیده شود.
  auditLogInBackground({
    actorId: params.actor?.id ?? null,
    actorName: params.actor?.name ?? "سیستم",
    action: `TASK_${params.action}`,
    entityType: "task",
    entityId: params.taskId,
    details: {
      label: TASK_ACTIVITY_LABELS[params.action] ?? params.action,
      fromStatus: params.fromStatus ?? undefined,
      toStatus: params.toStatus ?? undefined,
      note: params.note || undefined,
    },
  });

  return insert;
}

async function getTaskOrThrow(taskId: string): Promise<Task> {
  const rows = await db.select().from(tasks).where(eq(tasks.id, taskId)).limit(1);
  const task = rows[0];
  if (!task) throw new TaskError(ERR_NOT_FOUND);
  return task;
}

/* ------------------------------- ساخت تسک دستی ---------------------------------- */

export async function createManualTask(
  actor: SessionUser,
  input: {
    title: string;
    description: string;
    type: TaskType;
    priority: number;
    dueAt: Date | null;
    // --- افزوده‌شده برای ماژول CRM: اتصال اختیاری تسک به یک Deal یا مشتری CRM ---
    dealRef?: string;
    customerRef?: string;
  },
): Promise<Task> {
  if (!isOwnerOrHasTasksPermission(actor)) throw new TaskError("دسترسی لازم برای ساخت تسک را ندارید.");
  const settings = await getSettings();
  if (!settings.taskManualCreationEnabled && actor.role !== "OWNER") {
    throw new TaskError("ساخت تسک دستی توسط ادمین در تنظیمات غیرفعال است.");
  }
  const title = input.title.trim();
  if (!title) throw new TaskError("عنوان تسک نمی‌تواند خالی باشد.");

  const id = newId();
  const [task] = await db
    .insert(tasks)
    .values({
      id,
      title,
      description: input.description.trim(),
      type: input.type,
      source: "MANUAL_ADMIN",
      status: "PENDING",
      priority: input.priority,
      createdBy: actor.id,
      dueAt: input.dueAt ?? undefined,
      dealRef: input.dealRef ?? undefined,
      customerRef: input.customerRef ?? undefined,
    })
    .returning();

  await logActivity({
    taskId: task.id,
    actor,
    action: "TASK_CREATED",
    toStatus: "PENDING",
    note: `تسک دستی ساخته شد: ${title}`,
  });

  return task;
}

/* ------------------------------ claim کردن تسک (اتمیک) --------------------------- */

/**
 * قلب مکانیزم قفل: یک UPDATE شرطی که فقط وقتی status هنوز PENDING و
 * locked_by هنوز NULL است اجرا می‌شود. اگر بین خواندن صفحه توسط دو ادمین و
 * کلیک هم‌زمان روی «شروع تسک» یک race پیش بیاید، فقط اولین UPDATE که واقعاً
 * به دیتابیس می‌رسد یک ردیف را تغییر می‌دهد؛ UPDATE دوم صفر ردیف برمی‌گرداند
 * چون شرط WHERE دیگر برقرار نیست (status از PENDING خارج شده). به همین دلیل
 * نیازی به SELECT ... FOR UPDATE یا advisory lock نیست — این خودِ atomic
 * compare-and-swap دیتابیس است و Postgres آن را برای ما تضمین می‌کند.
 */
export async function claimTask(actor: SessionUser, taskId: string): Promise<Task> {
  if (!isOwnerOrHasTasksPermission(actor)) throw new TaskError("دسترسی لازم برای این تسک‌ها را ندارید.");

  const [updated] = await db
    .update(tasks)
    .set({
      status: "IN_PROGRESS",
      assignedTo: actor.id,
      assignedAt: new Date(),
      lockedBy: actor.id,
      lockedAt: new Date(),
      version: sql`${tasks.version} + 1`,
      updatedAt: new Date(),
    })
    .where(and(eq(tasks.id, taskId), eq(tasks.status, "PENDING"), isNull(tasks.lockedBy)))
    .returning();

  if (!updated) {
    // برای پیام خطای دقیق‌تر بررسی می‌کنیم که تسک اصلاً وجود دارد یا قفل شده
    const existing = await db.select().from(tasks).where(eq(tasks.id, taskId)).limit(1);
    if (!existing[0]) throw new TaskError(ERR_NOT_FOUND);
    throw new TaskError(ERR_LOCKED);
  }

  await logActivity({
    taskId: updated.id,
    actor,
    action: "TASK_CLAIMED",
    fromStatus: "PENDING",
    toStatus: "IN_PROGRESS",
  });

  return updated;
}

/* --------------------------------- تکمیل تسک ------------------------------------ */

export async function completeTask(actor: SessionUser, taskId: string): Promise<Task> {
  const task = await getTaskOrThrow(taskId);
  const isOverride = actor.role === "OWNER";
  if (!isOverride) {
    if (!isOwnerOrHasTasksPermission(actor)) throw new TaskError("دسترسی لازم برای این تسک‌ها را ندارید.");
    if (task.assignedTo !== actor.id) throw new TaskError(ERR_NOT_OWNER_OF_TASK);
  }
  assertTransitionAllowed(task.status as TaskStatus, "DONE");

  const [updated] = await db
    .update(tasks)
    .set({ status: "DONE", version: sql`${tasks.version} + 1`, updatedAt: new Date() })
    .where(and(eq(tasks.id, taskId), eq(tasks.status, task.status)))
    .returning();
  if (!updated) throw new TaskError("وضعیت تسک هم‌زمان توسط شخص دیگری تغییر کرد؛ صفحه را تازه کنید.");

  await logActivity({
    taskId,
    actor,
    action: "TASK_COMPLETED",
    fromStatus: task.status as TaskStatus,
    toStatus: "DONE",
    note: isOverride && task.assignedTo !== actor.id ? "تکمیل با override توسط مالک" : "",
  });

  // فاز ۳: اگر تسک تکرارشونده است، نمونه‌ی بعدی خودکار ساخته می‌شود.
  await spawnNextRecurrence(updated);

  return updated;
}

/* ---------------------------- بازگشت به صف (PENDING) ----------------------------- */

export async function returnTaskToPending(actor: SessionUser, taskId: string): Promise<Task> {
  const task = await getTaskOrThrow(taskId);
  const isOverride = actor.role === "OWNER";
  if (!isOverride) {
    if (!isOwnerOrHasTasksPermission(actor)) throw new TaskError("دسترسی لازم برای این تسک‌ها را ندارید.");
    if (task.assignedTo !== actor.id) throw new TaskError(ERR_NOT_OWNER_OF_TASK);
  }
  assertTransitionAllowed(task.status as TaskStatus, "PENDING");

  const [updated] = await db
    .update(tasks)
    .set({
      status: "PENDING",
      assignedTo: null,
      assignedAt: null,
      lockedBy: null,
      lockedAt: null,
      version: sql`${tasks.version} + 1`,
      updatedAt: new Date(),
    })
    .where(and(eq(tasks.id, taskId), eq(tasks.status, task.status)))
    .returning();
  if (!updated) throw new TaskError("وضعیت تسک هم‌زمان توسط شخص دیگری تغییر کرد؛ صفحه را تازه کنید.");

  await logActivity({
    taskId,
    actor,
    action: "TASK_RETURNED_TO_PENDING",
    fromStatus: task.status as TaskStatus,
    toStatus: "PENDING",
  });
  return updated;
}

/* -------------------------------- لغو تسک --------------------------------------- */

export async function cancelTask(actor: SessionUser, taskId: string): Promise<Task> {
  const task = await getTaskOrThrow(taskId);
  const isOverride = actor.role === "OWNER";
  if (!isOverride) {
    if (!isOwnerOrHasTasksPermission(actor)) throw new TaskError("دسترسی لازم برای این تسک‌ها را ندارید.");
    if (task.assignedTo !== actor.id && task.status !== "PENDING") throw new TaskError(ERR_NOT_OWNER_OF_TASK);
    const settings = await getSettings();
    if (!settings.taskAdminCancelEnabled) throw new TaskError(ERR_CANCEL_DISABLED);
  }
  assertTransitionAllowed(task.status as TaskStatus, "CANCELLED");

  const [updated] = await db
    .update(tasks)
    .set({ status: "CANCELLED", version: sql`${tasks.version} + 1`, updatedAt: new Date() })
    .where(and(eq(tasks.id, taskId), eq(tasks.status, task.status)))
    .returning();
  if (!updated) throw new TaskError("وضعیت تسک هم‌زمان توسط شخص دیگری تغییر کرد؛ صفحه را تازه کنید.");

  await logActivity({
    taskId,
    actor,
    action: "TASK_CANCELLED",
    fromStatus: task.status as TaskStatus,
    toStatus: "CANCELLED",
  });
  return updated;
}

/* ------------------------------- بازگشایی (OWNER) -------------------------------- */

export async function reopenTask(actor: SessionUser, taskId: string): Promise<Task> {
  requireTaskOverride(actor);
  const settings = await getSettings();
  if (!settings.taskReopenCompletedEnabled) throw new TaskError(ERR_REOPEN_DISABLED);

  const task = await getTaskOrThrow(taskId);
  assertTransitionAllowed(task.status as TaskStatus, "PENDING");

  const [updated] = await db
    .update(tasks)
    .set({
      status: "PENDING",
      assignedTo: null,
      assignedAt: null,
      lockedBy: null,
      lockedAt: null,
      version: sql`${tasks.version} + 1`,
      updatedAt: new Date(),
    })
    .where(and(eq(tasks.id, taskId), eq(tasks.status, task.status)))
    .returning();
  if (!updated) throw new TaskError("وضعیت تسک هم‌زمان توسط شخص دیگری تغییر کرد؛ صفحه را تازه کنید.");

  await logActivity({
    taskId,
    actor,
    action: "TASK_REOPENED",
    fromStatus: task.status as TaskStatus,
    toStatus: "PENDING",
  });
  return updated;
}

/* ------------------------------ باز کردن قفل (OWNER) ------------------------------ */

export async function unlockTask(actor: SessionUser, taskId: string): Promise<Task> {
  requireTaskOverride(actor);
  const task = await getTaskOrThrow(taskId);
  if (task.status !== "IN_PROGRESS") throw new TaskError("فقط تسک‌های در حال انجام قفل دارند.");

  const [updated] = await db
    .update(tasks)
    .set({
      status: "PENDING",
      assignedTo: null,
      assignedAt: null,
      lockedBy: null,
      lockedAt: null,
      version: sql`${tasks.version} + 1`,
      updatedAt: new Date(),
    })
    .where(and(eq(tasks.id, taskId), eq(tasks.status, "IN_PROGRESS")))
    .returning();
  if (!updated) throw new TaskError("این تسک دیگر قفل نیست؛ صفحه را تازه کنید.");

  await logActivity({
    taskId,
    actor,
    action: "TASK_UNLOCKED",
    fromStatus: "IN_PROGRESS",
    toStatus: "PENDING",
    note: `قفل توسط مالک باز شد (قبلاً در اختیار ادمین دیگر بود)`,
  });
  return updated;
}

/* ----------------------------- واگذاری مجدد (OWNER) ------------------------------- */

export async function reassignTask(actor: SessionUser, taskId: string, newAssigneeId: string): Promise<Task> {
  requireTaskOverride(actor);
  const task = await getTaskOrThrow(taskId);

  const assigneeRows = await db.select().from(users).where(eq(users.id, newAssigneeId)).limit(1);
  const assignee = assigneeRows[0];
  // نسخه ۲.۰.۳ — واگذاری مجدد به پشتیبان‌ها هم ممکن باشد، نه فقط ادمین/مالک.
  if (!assignee || (assignee.role !== "ADMIN" && assignee.role !== "OWNER" && assignee.role !== "SUPPORT")) {
    throw new TaskError("کاربر مقصد باید یک ادمین، مالک یا کارشناس پشتیبانی باشد.");
  }

  const [updated] = await db
    .update(tasks)
    .set({
      status: "IN_PROGRESS",
      assignedTo: newAssigneeId,
      assignedAt: new Date(),
      lockedBy: newAssigneeId,
      lockedAt: new Date(),
      version: sql`${tasks.version} + 1`,
      updatedAt: new Date(),
    })
    .where(eq(tasks.id, taskId))
    .returning();
  if (!updated) throw new TaskError(ERR_NOT_FOUND);

  await logActivity({
    taskId,
    actor,
    action: "TASK_REASSIGNED",
    fromStatus: task.status as TaskStatus,
    toStatus: "IN_PROGRESS",
    note: `واگذاری مجدد به ${assignee.name}`,
    metadata: { newAssigneeId, newAssigneeName: assignee.name },
  });
  return updated;
}

/* ---------------------------------- یادداشت -------------------------------------- */

export async function addTaskNote(actor: SessionUser, taskId: string, note: string): Promise<void> {
  const task = await getTaskOrThrow(taskId);
  const isOverride = actor.role === "OWNER";
  if (!isOverride) {
    if (!isOwnerOrHasTasksPermission(actor)) throw new TaskError("دسترسی لازم برای این تسک‌ها را ندارید.");
    if (task.assignedTo !== actor.id) throw new TaskError(ERR_NOT_OWNER_OF_TASK);
  }
  const trimmed = note.trim();
  if (!trimmed) throw new TaskError("متن یادداشت نمی‌تواند خالی باشد.");

  await logActivity({ taskId, actor, action: "NOTE_ADDED", note: trimmed });
}

/* ------------------------------ ورود خودکار سفارش --------------------------------- */

/**
 * وقتی سفارش تازه‌ای ثبت می‌شود این تابع صدا زده می‌شود (از همان محل‌هایی در
 * src/app/actions/orders.ts که logOrderEvent با eventType="ORDER_CREATED"
 * صدا زده می‌شود). idempotent است: ابتدا وجود تسک با همین order_ref چک
 * می‌شود؛ و چون ایندکس یکتای جزئی روی order_ref هم در دیتابیس وجود دارد
 * (رجوع کنید به migrate.ts)، حتی اگر دو درخواست هم‌زمان از این چک عبور
 * کنند، دومین INSERT با خطای unique violation (کد 23505) در دیتابیس رد
 * می‌شود — این چک در برنامه صرفاً مسیر معمول را سریع می‌کند، نه تنها خط دفاعی.
 */
export async function createTaskFromOrder(params: {
  orderId: string;
  customerName: string;
  summary?: string;
}): Promise<void> {
  const settings = await getSettings();
  if (!settings.taskAutoOrderImportEnabled) return;

  const existing = await db.select({ id: tasks.id }).from(tasks).where(eq(tasks.orderRef, params.orderId)).limit(1);
  if (existing[0]) return;

  const id = newId();
  try {
    await db.insert(tasks).values({
      id,
      title: `سفارش جدید: ${params.customerName}`,
      description: params.summary ?? "",
      type: "ORDER",
      source: "AUTO_ORDER",
      status: "PENDING",
      priority: settings.taskDefaultPriority,
      orderRef: params.orderId,
    });
  } catch (error) {
    // 23505 = unique_violation: یعنی هم‌زمان یک درخواست دیگر همین تسک را
    // ساخت (race در چک وجود بالا) — این حالت خطا نیست، فقط یعنی دیگری زودتر
    // رسید؛ idempotency حفظ شده، پس بی‌سروصدا برمی‌گردیم.
    const code = (error as { code?: string } | null)?.code;
    if (code === "23505") return;
    throw error;
  }

  await logActivity({
    taskId: id,
    actor: null,
    action: "ORDER_AUTO_IMPORTED",
    toStatus: "PENDING",
    note: `تسک به‌صورت خودکار از سفارش ${params.orderId} ساخته شد`,
    metadata: { orderId: params.orderId },
  });
}

/* ---------------------------------- کوئری‌ها -------------------------------------- */

/**
 * مدت ماندگاری تسک‌های تمام‌شده روی برد قبل از انتقال به بایگانی — نسخه ۲.۵:
 * تسک‌های DONE/CANCELLED بعد از ۲۴ ساعت از برد حذف می‌شوند و فقط از تقویم
 * (تب «تقویم شمسی»، کلیک روی روز) قابل دسترسی‌اند.
 */
export const TASK_ARCHIVE_AFTER_MS = 24 * 60 * 60 * 1000;

export async function listTasks(filter?: { status?: TaskStatus; excludeArchived?: boolean }) {
  const rows = filter?.status
    ? await db.select().from(tasks).where(eq(tasks.status, filter.status))
    : await db.select().from(tasks);
  // نسخه ۲.۵ — بایگانی: در نمای پیش‌فرض برد، تسک‌های تمام‌شده/لغوشده‌ای که
  // updatedAt آن‌ها قدیمی‌تر از ۲۴ ساعت است نمایش داده نمی‌شوند (تا برد تمیز
  // بماند)؛ آنها از تقویم قابل دسترسی‌اند. حالت status صریح هرگز آرشیو نمی‌کند
  // (نمای جزئیات/فیلتر خاص باید خودش تصمیم بگیرد).
  const excludeArchived = filter?.excludeArchived ?? true;
  const visible =
    excludeArchived && !filter?.status
      ? rows.filter((t) => {
          if (t.status !== "DONE" && t.status !== "CANCELLED") return true;
          return Date.now() - new Date(t.updatedAt).getTime() < TASK_ARCHIVE_AFTER_MS;
        })
      : rows;
  // صف پیش‌فرض: اولویت بالاتر اول، در تساوی قدیمی‌ترین createdAt اول
  return visible.sort((a, b) => {
    if (b.priority !== a.priority) return b.priority - a.priority;
    return new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
  });
}

/**
 * بایگانی تسک‌ها — نسخه ۲.۵: همه‌ی تسک‌های تمام‌شده/لغوشده‌ی ۹۰ روز اخیر
 * (بایگانی ماندگار است؛ فقط از برد حذف می‌شوند). فیلتر «روز شمسی» را کلاینت
 * (TaskCalendar) با همان نگاشت شمسی tasksByFaDay انجام می‌دهد تا یک الگوریتم
 * تاریخ واحد بین نمایش برد و بایگانی داشته باشیم؛ سمت سرور فقط سقف زمانی
 * می‌گذارد تا کوئری سبک بماند و از ایندکس tasks_status_idx استفاده شود.
 */
export async function listArchivedTasks(): Promise<Task[]> {
  const cutoff = new Date(Date.now() - 90 * 24 * 60 * 60 * 1000);
  return db
    .select()
    .from(tasks)
    .where(and(sql`${tasks.status} IN ('DONE','CANCELLED')`, gte(tasks.updatedAt, cutoff)));
}

export async function getTaskWithActivity(taskId: string) {
  const task = await getTaskOrThrow(taskId);
  const activity = await db
    .select()
    .from(taskActivityLogs)
    .where(eq(taskActivityLogs.taskId, taskId))
    .orderBy(desc(taskActivityLogs.createdAt));
  return { task, activity };
}

/** تسک‌های متصل به یک Deal یا مشتری CRM خاص — برای نمایش در صفحه‌ی جزئیات Deal/پروفایل مشتری. */
export async function listTasksForCrm(filter: { dealRef?: string; customerRef?: string }) {
  if (filter.dealRef) return db.select().from(tasks).where(eq(tasks.dealRef, filter.dealRef));
  if (filter.customerRef) return db.select().from(tasks).where(eq(tasks.customerRef, filter.customerRef));
  return [];
}

/**
 * ویجت «تسک‌های امروز من» در داشبورد CRM. تسک‌ها در این پروژه صف‌محورند
 * (رجوع کنید به claimTask) — یعنی تا وقتی کسی «شروع» را نزند assignedTo
 * خالی می‌ماند. پس این ویجت هم تسک‌های claim‌شده توسط خود actor و هم
 * تسک‌های CRM هنوز claim‌نشده (برای کل تیم) را که امروز یا زودتر سررسید
 * دارند نشان می‌دهد؛ تسک‌های بدون سررسید هم همیشه نمایش داده می‌شوند تا از
 * دید ادمین گم نشوند.
 */
export async function listMyDueCrmTasks(actorId: string) {
  const endOfToday = new Date();
  endOfToday.setHours(23, 59, 59, 999);
  const rows = await db
    .select()
    .from(tasks)
    .where(
      and(
        eq(tasks.type, "CRM"),
        sql`${tasks.status} IN ('PENDING','IN_PROGRESS')`,
        sql`(${tasks.assignedTo} = ${actorId} OR ${tasks.assignedTo} IS NULL)`,
      ),
    );
  return rows.filter((t) => !t.dueAt || new Date(t.dueAt).getTime() <= endOfToday.getTime());
}

export async function listOrdersWithTasks() {
  const rows = await db
    .select({
      order: orders,
      task: tasks,
      customerName: users.name,
    })
    .from(orders)
    .leftJoin(tasks, eq(tasks.orderRef, orders.id))
    .leftJoin(users, eq(users.id, orders.customerId))
    .orderBy(desc(orders.createdAt));
  return rows;
}

/** خلاصه‌ی عملکرد هر ادمین برای داشبورد مالک — محاسبه در حافظه، چون تعداد ادمین‌ها/تسک‌ها در این مقیاس کوچک است. */
export async function getAdminPerformanceSummary() {
  const allTasks = await db.select().from(tasks);
  const allUsers = await db.select().from(users).where(sql`${users.role} IN ('ADMIN','OWNER')`);

  return allUsers.map((admin) => {
    const assigned = allTasks.filter((t) => t.assignedTo === admin.id || t.createdBy === admin.id);
    const completed = allTasks.filter((t) => t.assignedTo === admin.id && t.status === "DONE");
    const inProgress = allTasks.filter((t) => t.assignedTo === admin.id && t.status === "IN_PROGRESS");
    const pending = allTasks.filter((t) => t.createdBy === admin.id && t.status === "PENDING");
    const cancelled = allTasks.filter((t) => t.assignedTo === admin.id && t.status === "CANCELLED");

    const completionTimes = completed
      .filter((t) => t.assignedAt)
      .map((t) => new Date(t.updatedAt).getTime() - new Date(t.assignedAt!).getTime())
      .filter((ms) => ms > 0);
    const avgCompletionMs =
      completionTimes.length > 0 ? completionTimes.reduce((a, b) => a + b, 0) / completionTimes.length : null;

    const lastActivityAt = assigned
      .map((t) => new Date(t.updatedAt).getTime())
      .sort((a, b) => b - a)[0];

    return {
      admin,
      completedCount: completed.length,
      inProgressCount: inProgress.length,
      pendingCreatedCount: pending.length,
      cancelledCount: cancelled.length,
      avgCompletionMs,
      lastActivityAt: lastActivityAt ? new Date(lastActivityAt) : null,
    };
  });
}

/* ==================== فاز ۳: جابه‌جایی کانبان، چک‌لیست، تکرارشونده ==================== */

/**
 * جابه‌جایی تسک بین ستون‌های کانبان (شامل IN_REVIEW جدید) — برای drag & drop.
 * مجوزها هم‌الگوی completeTask: صاحبِ تسک یا OWNER. گذارهای مجاز از
 * ALLOWED_TRANSITIONS چک می‌شود.
 */
export async function moveTaskToStatus(actor: SessionUser, taskId: string, toStatus: TaskStatus): Promise<Task> {
  const task = await getTaskOrThrow(taskId);
  const isOverride = actor.role === "OWNER";
  if (!isOverride) {
    if (!isOwnerOrHasTasksPermission(actor)) throw new TaskError("دسترسی لازم برای این تسک‌ها را ندارید.");
    if (task.assignedTo !== actor.id && task.createdBy !== actor.id) throw new TaskError(ERR_NOT_OWNER_OF_TASK);
  }
  assertTransitionAllowed(task.status as TaskStatus, toStatus);

  // رفتن به IN_PROGRESS توسط کسی که صاحب تسک نیست → claim محسوب می‌شود
  const claiming = toStatus === "IN_PROGRESS" && !task.assignedTo;
  const [updated] = await db
    .update(tasks)
    .set({
      status: toStatus,
      ...(claiming ? { assignedTo: actor.id, assignedAt: new Date(), lockedBy: actor.id, lockedAt: new Date() } : {}),
      version: sql`${tasks.version} + 1`,
      updatedAt: new Date(),
    })
    .where(and(eq(tasks.id, taskId), eq(tasks.status, task.status)))
    .returning();
  if (!updated) throw new TaskError("وضعیت تسک هم‌زمان توسط شخص دیگری تغییر کرد؛ صفحه را تازه کنید.");

  await logActivity({
    taskId,
    actor,
    action: claiming ? "TASK_CLAIMED" : "STATUS_CHANGED",
    fromStatus: task.status as TaskStatus,
    toStatus,
  });
  return updated;
}

/** افزودن زیرتسک (چک‌لیست) — زیرتسک‌ها status دوتایی PENDING/DONE دارند. */
export async function addSubtask(actor: SessionUser, parentId: string, title: string): Promise<Task> {
  const parent = await getTaskOrThrow(parentId);
  if (!isOwnerOrHasTasksPermission(actor)) throw new TaskError("دسترسی لازم را ندارید.");
  const trimmed = title.trim();
  if (!trimmed) throw new TaskError("عنوان زیرتسک نمی‌تواند خالی باشد.");

  const [sub] = await db
    .insert(tasks)
    .values({
      id: newId(),
      title: trimmed,
      description: "",
      type: "MANUAL",
      source: "MANUAL_ADMIN",
      status: "PENDING",
      priority: parent.priority,
      createdBy: actor.id,
      parentTaskId: parent.id,
      dealRef: parent.dealRef ?? undefined,
      customerRef: parent.customerRef ?? undefined,
    })
    .returning();

  await logActivity({ taskId: parent.id, actor, action: "NOTE_ADDED", note: `زیرتسک افزوده شد: ${trimmed}` });
  return sub;
}

/** تغییر وضعیت زیرتسک (تا حد PENDING/DONE). */
export async function toggleSubtask(actor: SessionUser, subtaskId: string): Promise<Task> {
  const sub = await getTaskOrThrow(subtaskId);
  if (!isOwnerOrHasTasksPermission(actor)) throw new TaskError("دسترسی لازم را ندارید.");
  const next = sub.status === "DONE" ? "PENDING" : "DONE";
  const [updated] = await db
    .update(tasks)
    .set({ status: next, updatedAt: new Date() })
    .where(eq(tasks.id, subtaskId))
    .returning();
  if (!updated) throw new TaskError(ERR_NOT_FOUND);
  return updated;
}

/** زیرتسک‌های یک تسک مرتب‌شده بر اساس زمان ساخت. */
export async function listSubtasks(parentId: string): Promise<Task[]> {
  return db.select().from(tasks).where(eq(tasks.parentTaskId, parentId)).orderBy(tasks.createdAt);
}


/**
 * تولید نمونه‌ی بعدی تسک تکرارشونده — بعد از اتمام تسک با recurrenceRule
 * فراخوانی می‌شود. نمونه‌ی جدید هم‌عنوان/هم‌توضیح با ددلاین بعدی ساخته می‌شود.
 */
async function spawnNextRecurrence(task: Task): Promise<void> {
  if (!task.recurrenceRule) return;
  const rule = task.recurrenceRule as unknown as RecurrenceRule;
  if (!rule?.freq) return;

  // از ددلاین قبلی مبنا می‌سازیم؛ اگر ددلاین نداشت از الان
  const base = task.dueAt ?? new Date();
  const nextDue = nextOccurrenceDate(rule, base);

  // جلوگیری از تکرار بی‌نهایت اگر ددلاین برای هر دلیلی به جلو نرفت
  if (nextDue.getTime() <= base.getTime()) return;

  await db.insert(tasks).values({
    id: newId(),
    title: task.title,
    description: task.description,
    type: task.type,
    source: task.source,
    status: "PENDING",
    priority: task.priority,
    createdBy: task.createdBy,
    assignedTo: null,
    tags: task.tags,
    recurrenceRule: task.recurrenceRule,
    dueAt: nextDue,
    dealRef: task.dealRef ?? undefined,
    customerRef: task.customerRef ?? undefined,
    metadata: { spawnedFrom: task.id } as Record<string, unknown>,
  });

  console.log(`[tasks] recurring task respawned: "${task.title.slice(0, 40)}" due ${nextDue.toISOString()}`);
}

/**
 * ویجت داشبورد اصلی (فاز ۳): تسک‌های امروز و عقب‌افتاده‌ی یک ادمین.
 * برخلاف listMyDueCrmTasks (فقط CRM)، همه‌ی انواع تسک را می‌پوشاند و
 * عقب‌افتاده‌ها (سررسید گذشته و هنوز انجام‌نشده) را شامل می‌شود.
 */
export async function listMyDueTasks(actorId: string) {
  const endOfToday = new Date();
  endOfToday.setHours(23, 59, 59, 999);
  const rows = await db
    .select()
    .from(tasks)
    .where(
      and(
        isNull(tasks.parentTaskId),
        sql`${tasks.status} IN ('PENDING','IN_PROGRESS','IN_REVIEW')`,
        sql`(${tasks.assignedTo} = ${actorId} OR ${tasks.assignedTo} IS NULL)`,
      ),
    );
  return rows
    .filter((t) => !t.dueAt || new Date(t.dueAt).getTime() <= endOfToday.getTime())
    .sort((a, b) => (a.dueAt?.getTime() ?? Infinity) - (b.dueAt?.getTime() ?? Infinity));
}
