import { and, count, eq, gte, inArray, lt } from "drizzle-orm";
import { db } from "@/db";
import {
  chatMessages,
  chatThreads,
  consultationRequests,
  supportTickets,
  tasks,
  teamPointEntries,
  ticketReplies,
  users,
} from "@/db/schema";

/**
 * لایه‌ی داده‌ی «آمار و گزارش‌های پشتیبانی» — نسخه ۱.۰.
 *
 * تصمیم طراحی:
 * - همه‌چیز روی داده‌ی خام (جدول‌های اصلی) محاسبه می‌شود، نه جدول خلاصه،
 *   چون حجم پشتیبانی یک آژانس کوچک است و بازه‌ی حداکثر ۹۰ روز سریع جمع می‌شود.
 * - «زمان اولین پاسخ» فقط روی تیکت/گفتگوهایی ساخته می‌شود که «در همین بازه»
 *   ایجاد شده‌اند (cohort) تا مقایسه‌ی دوره‌ها معنادار باشد.
 * - خروجی‌ها عمداً JSON-serializable هستند چون از سرور به کامپوننت نمودار
 *   (client component) پاس داده می‌شوند.
 * - داده‌های مالی عمداً این‌جا نیستند (تصمیم مالک: آمار برای همه‌ی تیم).
 */

export type SupportRangeKey = "7d" | "30d" | "90d";

export const SUPPORT_RANGES: Record<SupportRangeKey, { days: number; label: string }> = {
  "7d": { days: 7, label: "۷ روز" },
  "30d": { days: 30, label: "۳۰ روز" },
  "90d": { days: 90, label: "۹۰ روز" },
};

export type SupportRange = {
  key: SupportRangeKey;
  label: string;
  days: number;
  start: Date;
  end: Date;
};

/** بازه‌ی زمانی از کلید query string — پیش‌فرض ۳۰ روز (هم‌سبک مرکز آمار ادمین). */
export function resolveSupportRange(key: string | undefined, now = new Date()): SupportRange {
  const safeKey: SupportRangeKey =
    key && key in SUPPORT_RANGES ? (key as SupportRangeKey) : "30d";
  const { days, label } = SUPPORT_RANGES[safeKey];
  const end = new Date(now.getTime() + 60_000);
  const start = new Date(now.getTime() - (days - 1) * 86_400_000);
  start.setUTCHours(0, 0, 0, 0);
  return { key: safeKey, label, days, start, end };
}

/** دوره‌ی قبلِ هم‌طول — برای سوییچ «مقایسه با دوره‌ی قبل». */
export function previousRange(range: SupportRange): { start: Date; end: Date } {
  const end = new Date(range.start.getTime() - 1);
  const start = new Date(range.start.getTime() - range.days * 86_400_000);
  return { start, end };
}

/** کلید روز به وقت UTC — YYYY-MM-DD (همان مبنای daily_stats ادمین). */
function dayKey(d: Date): string {
  return d.toISOString().slice(0, 10);
}

function listDayKeys(start: Date, end: Date): string[] {
  const keys: string[] = [];
  const cursor = new Date(start);
  cursor.setUTCHours(0, 0, 0, 0);
  while (cursor.getTime() <= end.getTime()) {
    keys.push(dayKey(cursor));
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return keys;
}

function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0
    ? Math.round((sorted[mid - 1] + sorted[mid]) / 2)
    : sorted[mid];
}

function avg(values: number[]): number | null {
  if (values.length === 0) return null;
  return Math.round(values.reduce((a, b) => a + b, 0) / values.length);
}

/** شمارش گروهی یک فیلد متنی — خروجی مرتب‌شده بر اساس فراوانی. */
function tally(values: string[]): { value: string; count: number }[] {
  const map = new Map<string, number>();
  for (const v of values) map.set(v, (map.get(v) ?? 0) + 1);
  return [...map.entries()]
    .map(([value, count]) => ({ value, count }))
    .sort((a, b) => b.count - a.count);
}

/** روزهای تقویمی بازه (حداکثر ۹۰) — برای سری روزانه. */
export type StatsDay = {
  date: string;
  newTickets: number;
  closedTickets: number;
  newChats: number;
  newConsults: number;
  newTasks: number;
  tasksDone: number;
  /** میانه‌ی زمان اولین پاسخ تیکت‌های ساخته‌شده در این روز (ثانیه) — null = بدون پاسخ. */
  firstReplySec: number | null;
  /** میانه‌ی زمان اولین پاسخ چت‌های ساخته‌شده در این روز (ثانیه). */
  chatFirstReplySec: number | null;
};

export type AgentStat = {
  userId: string;
  name: string;
  role: string;
  replies: number; // تعداد پاسخ کارشناسی در بازه
  ticketsHandled: number; // تیکت‌هایی که دست‌کم یک پاسخ از این عضو گرفته‌اند
  tasksDone: number; // تسک‌هایی که در بازه تمام‌شده و متعلق به اویند
  points: number; // امتیاز تیمی ثبت‌شده در بازه
};

/** KPIهای یک دوره — برای دوره‌ی جاری و دوره‌ی قبل استفاده می‌شود. */
export type SupportTotals = {
  ticketsNew: number;
  ticketsClosed: number;
  ticketsReplies: number;
  chatsNew: number;
  chatsClosed: number;
  consultsNew: number;
  consultsDone: number;
  tasksCreated: number;
  tasksDone: number;
  firstReplyMedianSec: number | null;
  firstReplyAvgSec: number | null;
  resolveMedianSec: number | null;
  chatFirstMedianSec: number | null;
  consultHandledMedianSec: number | null;
};

export type SupportStats = {
  range: { key: SupportRangeKey; label: string; days: number; start: string; end: string };
  days: StatsDay[];
  totals: SupportTotals;
  /** وضعیت لحظه‌ای (snapshot) — مستقل از بازه‌ی زمانی. */
  snapshot: {
    openTickets: number;
    answeredTickets: number;
    closedTickets: number;
    openChats: number;
    openConsults: number;
    openTasks: number;
    overdueTasks: number;
  };
  ticketStatus: { value: string; count: number }[];
  ticketPriority: { value: string; count: number }[];
  chatStatus: { value: string; count: number }[];
  consultKind: { value: string; count: number }[];
  consultStatus: { value: string; count: number }[];
  /** SLA اولین پاسخ تیکت‌های ساخته‌شده در بازه. */
  sla: { within1h: number; within4h: number; within24h: number; over24h: number; unanswered: number };
  agents: AgentStat[];
};


/** نقشه‌ی «اولین پاسخ کارشناس» برای تیکت‌های داده‌شده. */
function firstStaffReplyMap(
  ticketIds: Set<string>,
  replies: { ticketId: string; isStaff: boolean; createdAt: Date }[],
): Map<string, number> {
  const map = new Map<string, number>();
  for (const r of replies) {
    if (!r.isStaff || !ticketIds.has(r.ticketId)) continue;
    const ts = r.createdAt.getTime();
    const prev = map.get(r.ticketId);
    if (prev === undefined || ts < prev) map.set(r.ticketId, ts);
  }
  return map;
}

/** نقشه‌ی «اولین پیام کارشناس» برای گفتگوهای داده‌شده. */
function firstStaffMsgMap(
  threadIds: Set<string>,
  msgs: { threadId: string; sender: string; createdAt: Date }[],
): Map<string, number> {
  const map = new Map<string, number>();
  for (const m of msgs) {
    if (m.sender !== "STAFF" || !threadIds.has(m.threadId)) continue;
    const ts = m.createdAt.getTime();
    const prev = map.get(m.threadId);
    if (prev === undefined || ts < prev) map.set(m.threadId, ts);
  }
  return map;
}

/**
 * KPIهای خام یک بازه — برای دوره‌ی جاری و دوره‌ی قبل صدا زده می‌شود تا
 * درصد تغییر (delta) هر KPI محاسبه شود.
 */
export async function getSupportTotals(start: Date, end: Date): Promise<SupportTotals> {
  const [ticketRows, replyRows, chatRows, msgRows, consultRows, taskRows] = await Promise.all([
    db
      .select({
        id: supportTickets.id,
        createdAt: supportTickets.createdAt,
        closedAt: supportTickets.closedAt,
      })
      .from(supportTickets)
      .where(and(gte(supportTickets.createdAt, start), lt(supportTickets.createdAt, end))),
    db
      .select({
        ticketId: ticketReplies.ticketId,
        createdAt: ticketReplies.createdAt,
        isStaff: ticketReplies.isStaff,
      })
      .from(ticketReplies)
      .where(gte(ticketReplies.createdAt, start)),
    db
      .select({ id: chatThreads.id, createdAt: chatThreads.createdAt, status: chatThreads.status })
      .from(chatThreads)
      .where(and(gte(chatThreads.createdAt, start), lt(chatThreads.createdAt, end))),
    db
      .select({
        threadId: chatMessages.threadId,
        createdAt: chatMessages.createdAt,
        sender: chatMessages.sender,
      })
      .from(chatMessages)
      .where(gte(chatMessages.createdAt, start)),
    db
      .select({
        id: consultationRequests.id,
        createdAt: consultationRequests.createdAt,
        handledAt: consultationRequests.handledAt,
      })
      .from(consultationRequests)
      .where(
        and(gte(consultationRequests.createdAt, start), lt(consultationRequests.createdAt, end)),
      ),
    db
      .select({
        id: tasks.id,
        status: tasks.status,
        createdAt: tasks.createdAt,
        updatedAt: tasks.updatedAt,
      })
      .from(tasks)
      .where(and(gte(tasks.createdAt, start), lt(tasks.createdAt, end))),
  ]);

  const ticketIds = new Set(ticketRows.map((t) => t.id));
  const firstReply = firstStaffReplyMap(ticketIds, replyRows);

  const firstReplySecs: number[] = [];
  for (const t of ticketRows) {
    const fr = firstReply.get(t.id);
    if (fr !== undefined) firstReplySecs.push(Math.max(0, Math.round((fr - t.createdAt.getTime()) / 1000)));
  }
  const resolveSecs: number[] = [];
  for (const t of ticketRows) {
    if (t.closedAt) {
      resolveSecs.push(Math.max(0, Math.round((t.closedAt.getTime() - t.createdAt.getTime()) / 1000)));
    }
  }

  const threadIds = new Set(chatRows.map((c) => c.id));
  const firstMsg = firstStaffMsgMap(threadIds, msgRows);
  const chatFirstSecs: number[] = [];
  for (const c of chatRows) {
    const fr = firstMsg.get(c.id);
    if (fr !== undefined) chatFirstSecs.push(Math.max(0, Math.round((fr - c.createdAt.getTime()) / 1000)));
  }

  const consultHandledSecs = consultRows
    .filter((c) => c.handledAt)
    .map((c) => Math.max(0, Math.round((c.handledAt!.getTime() - c.createdAt.getTime()) / 1000)));

  const staffReplies = replyRows.filter((r) => r.isStaff).length;
  const tasksDone = taskRows.filter((t) => t.status === "DONE" && t.updatedAt >= start).length;

  return {
    ticketsNew: ticketRows.length,
    ticketsClosed: ticketRows.filter((t) => t.closedAt && t.closedAt >= start && t.closedAt <= end).length,
    ticketsReplies: staffReplies,
    chatsNew: chatRows.length,
    chatsClosed: chatRows.filter((c) => c.status === "CLOSED").length,
    consultsNew: consultRows.length,
    consultsDone: consultRows.filter((c) => c.handledAt && c.handledAt >= start).length,
    tasksCreated: taskRows.length,
    tasksDone,
    firstReplyMedianSec: median(firstReplySecs),
    firstReplyAvgSec: avg(firstReplySecs),
    resolveMedianSec: median(resolveSecs),
    chatFirstMedianSec: median(chatFirstSecs),
    consultHandledMedianSec: median(consultHandledSecs),
  };
}

/** آمار کامل یک بازه — منبع تغذیه‌ی صفحه‌ی /support/stats. */
export async function getSupportStats(range: SupportRange): Promise<SupportStats> {
  const { start, end } = range;

  const [
    ticketRows,
    replyRows,
    chatRows,
    consultRows,
    doneTaskRows,
    openTaskRows,
    pointRows,
    ticketStatusRows,
    ticketPriorityRows,
    chatStatusRows,
    totals,
    newTaskRows,
  ] = await Promise.all([
    db
      .select({
        id: supportTickets.id,
        status: supportTickets.status,
        priority: supportTickets.priority,
        createdAt: supportTickets.createdAt,
        closedAt: supportTickets.closedAt,
      })
      .from(supportTickets)
      .where(and(gte(supportTickets.createdAt, start), lt(supportTickets.createdAt, end))),
    db
      .select({
        ticketId: ticketReplies.ticketId,
        senderId: ticketReplies.senderId,
        isStaff: ticketReplies.isStaff,
        createdAt: ticketReplies.createdAt,
      })
      .from(ticketReplies)
      .where(gte(ticketReplies.createdAt, start)),
    db
      .select({ id: chatThreads.id, status: chatThreads.status, createdAt: chatThreads.createdAt })
      .from(chatThreads)
      .where(and(gte(chatThreads.createdAt, start), lt(chatThreads.createdAt, end))),
    db
      .select({
        id: consultationRequests.id,
        status: consultationRequests.status,
        serviceKind: consultationRequests.serviceKind,
        createdAt: consultationRequests.createdAt,
        handledAt: consultationRequests.handledAt,
      })
      .from(consultationRequests)
      .where(and(gte(consultationRequests.createdAt, start), lt(consultationRequests.createdAt, end))),
    // تسک‌هایی که «در این بازه تمام شده‌اند» — updatedAt نزدیک‌ترین فیلد به «پایان کار»
    db
      .select({ assignedTo: tasks.assignedTo, updatedAt: tasks.updatedAt })
      .from(tasks)
      .where(and(eq(tasks.status, "DONE"), gte(tasks.updatedAt, start), lt(tasks.updatedAt, end))),
    // وضعیت لحظه‌ای: تسک‌های باز (برای شمارشگر و عقب‌افتاده‌ها)
    db
      .select({ dueAt: tasks.dueAt })
      .from(tasks)
      .where(inArray(tasks.status, ["PENDING", "IN_PROGRESS", "IN_REVIEW"]))
      .limit(2000),
    db
      .select({ userId: teamPointEntries.userId, points: teamPointEntries.points })
      .from(teamPointEntries)
      .where(gte(teamPointEntries.createdAt, start)),
    // شکست کل تیکت‌ها بر اساس وضعیت فعلی (snapshot کل)
    db.select({ status: supportTickets.status, n: count() }).from(supportTickets).groupBy(supportTickets.status),
    // اولویت تیکت‌های ساخته‌شده در بازه
    db
      .select({ priority: supportTickets.priority })
      .from(supportTickets)
      .where(and(gte(supportTickets.createdAt, start), lt(supportTickets.createdAt, end))),
    // وضعیت کل گفتگوها (snapshot)
    db.select({ status: chatThreads.status, n: count() }).from(chatThreads).groupBy(chatThreads.status),
    getSupportTotals(start, end),
    // تسک‌های ساخته‌شده در بازه (برای سری روزانه)
    db
      .select({ createdAt: tasks.createdAt })
      .from(tasks)
      .where(and(gte(tasks.createdAt, start), lt(tasks.createdAt, end))),
  ]);

  /* ------------------------------ سری روزانه ------------------------------ */
  const dayKeys = listDayKeys(start, end);
  const dayMap = new Map<string, StatsDay>(
    dayKeys.map((k) => [
      k,
      {
        date: k,
        newTickets: 0,
        closedTickets: 0,
        newChats: 0,
        newConsults: 0,
        newTasks: 0,
        tasksDone: 0,
        firstReplySec: null,
        chatFirstReplySec: null,
      },
    ]),
  );

  for (const t of ticketRows) {
    const d = dayMap.get(dayKey(t.createdAt));
    if (d) d.newTickets++;
    if (t.closedAt) {
      const dc = dayMap.get(dayKey(t.closedAt));
      if (dc) dc.closedTickets++;
    }
  }
  for (const c of chatRows) {
    const d = dayMap.get(dayKey(c.createdAt));
    if (d) d.newChats++;
  }
  for (const c of consultRows) {
    const d = dayMap.get(dayKey(c.createdAt));
    if (d) d.newConsults++;
  }
  for (const t of doneTaskRows) {
    const d = dayMap.get(dayKey(t.updatedAt));
    if (d) d.tasksDone++;
  }
  for (const t of newTaskRows) {
    const d = dayMap.get(dayKey(t.createdAt));
    if (d) d.newTasks++;
  }

  /* ------------------ اولین پاسخ تیکت/چت به تفکیک روز ------------------- */
  const ticketIds = new Set(ticketRows.map((t) => t.id));
  const ticketById = new Map(ticketRows.map((t) => [t.id, t]));
  const firstReply = firstStaffReplyMap(ticketIds, replyRows);
  const replySecsByDay = new Map<string, number[]>();
  for (const [ticketId, ts] of firstReply) {
    const ticket = ticketById.get(ticketId);
    if (!ticket) continue;
    const key = dayKey(ticket.createdAt);
    const list = replySecsByDay.get(key) ?? [];
    list.push(Math.max(0, Math.round((ts - ticket.createdAt.getTime()) / 1000)));
    replySecsByDay.set(key, list);
  }

  const threadIds = new Set(chatRows.map((c) => c.id));
  const threadById = new Map(chatRows.map((c) => [c.id, c]));
  const chatMsgs = await db
    .select({ threadId: chatMessages.threadId, sender: chatMessages.sender, createdAt: chatMessages.createdAt })
    .from(chatMessages)
    .where(gte(chatMessages.createdAt, start));
  const firstMsg = firstStaffMsgMap(threadIds, chatMsgs);
  const chatSecsByDay = new Map<string, number[]>();
  for (const [threadId, ts] of firstMsg) {
    const thread = threadById.get(threadId);
    if (!thread) continue;
    const key = dayKey(thread.createdAt);
    const list = chatSecsByDay.get(key) ?? [];
    list.push(Math.max(0, Math.round((ts - thread.createdAt.getTime()) / 1000)));
    chatSecsByDay.set(key, list);
  }

  for (const [key, list] of replySecsByDay) {
    const d = dayMap.get(key);
    if (d) d.firstReplySec = median(list);
  }
  for (const [key, list] of chatSecsByDay) {
    const d = dayMap.get(key);
    if (d) d.chatFirstReplySec = median(list);
  }

  /* --------------------------------- SLA --------------------------------- */
  const sla = { within1h: 0, within4h: 0, within24h: 0, over24h: 0, unanswered: 0 };
  for (const t of ticketRows) {
    const fr = firstReply.get(t.id);
    if (fr === undefined) {
      sla.unanswered++;
      continue;
    }
    const hours = (fr - t.createdAt.getTime()) / 3_600_000;
    if (hours <= 1) sla.within1h++;
    else if (hours <= 4) sla.within4h++;
    else if (hours <= 24) sla.within24h++;
    else sla.over24h++;
  }

  /* ------------------------- عملکرد اعضای تیم --------------------------- */
  const staffRepliesByUser = new Map<string, { replies: number; tickets: Set<string> }>();
  for (const r of replyRows) {
    if (!r.isStaff) continue;
    const entry = staffRepliesByUser.get(r.senderId) ?? { replies: 0, tickets: new Set<string>() };
    entry.replies++;
    entry.tickets.add(r.ticketId);
    staffRepliesByUser.set(r.senderId, entry);
  }

  const tasksDoneByUser = new Map<string, number>();
  for (const t of doneTaskRows) {
    if (!t.assignedTo) continue;
    tasksDoneByUser.set(t.assignedTo, (tasksDoneByUser.get(t.assignedTo) ?? 0) + 1);
  }

  const pointsByUser = new Map<string, number>();
  for (const p of pointRows) {
    pointsByUser.set(p.userId, (pointsByUser.get(p.userId) ?? 0) + p.points);
  }

  const involvedIds = new Set<string>([
    ...staffRepliesByUser.keys(),
    ...tasksDoneByUser.keys(),
    ...pointsByUser.keys(),
  ]);
  const involvedUsers =
    involvedIds.size > 0
      ? await db.select({ id: users.id, name: users.name, role: users.role }).from(users).where(inArray(users.id, [...involvedIds]))
      : [];

  const agents: AgentStat[] = involvedUsers
    .map((u) => ({
      userId: u.id,
      name: u.name,
      role: u.role,
      replies: staffRepliesByUser.get(u.id)?.replies ?? 0,
      ticketsHandled: staffRepliesByUser.get(u.id)?.tickets.size ?? 0,
      tasksDone: tasksDoneByUser.get(u.id) ?? 0,
      points: pointsByUser.get(u.id) ?? 0,
    }))
    .sort((a, b) => b.replies + b.tasksDone - (a.replies + a.tasksDone));

  /* -------------------------- وضعیت لحظه‌ای ----------------------------- */
  const statusMap = new Map(ticketStatusRows.map((s) => [s.status, s.n]));
  const chatStatusMap = new Map(chatStatusRows.map((s) => [s.status, s.n]));
  const now = Date.now();

  return {
    range: {
      key: range.key,
      label: range.label,
      days: range.days,
      start: start.toISOString(),
      end: end.toISOString(),
    },
    days: dayKeys.map((k) => dayMap.get(k)!),
    totals,
    snapshot: {
      openTickets: statusMap.get("OPEN") ?? 0,
      answeredTickets: statusMap.get("ANSWERED") ?? 0,
      closedTickets: statusMap.get("CLOSED") ?? 0,
      openChats: [...chatStatusMap.entries()].filter(([s]) => s !== "CLOSED").reduce((a, [, n]) => a + n, 0),
      openConsults: consultRows.filter((c) => c.status === "NEW").length,
      openTasks: openTaskRows.length,
      overdueTasks: openTaskRows.filter((t) => t.dueAt && new Date(t.dueAt).getTime() < now).length,
    },
    ticketStatus: ticketStatusRows.map((s) => ({ value: s.status, count: s.n })).sort((a, b) => b.count - a.count),
    ticketPriority: tally(ticketPriorityRows.map((p) => p.priority)),
    chatStatus: chatStatusRows.map((s) => ({ value: s.status, count: s.n })).sort((a, b) => b.count - a.count),
    consultKind: tally(consultRows.map((c) => c.serviceKind)),
    consultStatus: tally(consultRows.map((c) => c.status)),
    sla,
    agents,
  };
}
