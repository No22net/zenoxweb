import { and, desc, eq, gte, inArray, lte } from "drizzle-orm";
import { db } from "@/db";
import {
  adminAuditLogs,
  teamPointEntries,
  teamPointRules,
  teamMonthlyWinners,
  teamWinnerRuns,
  users,
} from "@/db/schema";
import { newId } from "@/lib/auth";

/**
 * موتور امتیاز تیم (نسخه ۲.۱ — تصمیم مالک):
 *
 * - منبع امتیاز خودکار، لاگ حسابرسی موجود (admin_audit_logs) است؛ یعنی هر
 *   کاری که تیم واقعا انجام داده (پاسخ تیکت، بستن چت، اتمام تسک، جابه‌جایی
 *   معامله CRM و...) بدون تغییر رفتار سایت، امتیاز می‌گیرد.
 * - وزن هر اقدام در جدول team_point_rules نگه‌داری می‌شود و «فقط مالک» از
 *   پنل آن را ویرایش می‌کند (پیش‌فرض‌ها فقط بار اول seed می‌شوند).
 * - امتیاز دستی هم فقط از سوی مالک ثبت می‌شود (MANUAL_AWARD / MANUAL_PENALTY).
 * - برنده هر «ماه شمسی» در اولین چک بعد از پایان دوره، یک‌بار و برای همیشه
 *   در team_monthly_winners ثبت می‌شود.
 */

// --- دوره‌های ماه شمسی -------------------------------------------------------

const PERSIAN_MONTH_NAMES = [
  "فروردین", "اردیبهشت", "خرداد", "تیر", "مرداد", "شهریور",
  "مهر", "آبان", "آذر", "دی", "بهمن", "اسفند",
];

/** تبدیل میلادی به جلالی (الگوریتم استاندارد — بدون وابستگی خارجی). */
export function gregorianToJalali(gy: number, gm: number, gd: number): { jy: number; jm: number; jd: number } {
  const g_d_m = [0, 31, 59, 90, 120, 151, 181, 212, 243, 273, 304, 334];
  let jy = gy <= 1600 ? 0 : 979;
  gy -= gy <= 1600 ? 621 : 1600;
  const gy2 = gm > 2 ? gy + 1 : gy;
  let days =
    365 * gy + Math.floor((gy2 + 3) / 4) - Math.floor((gy2 + 99) / 100) +
    Math.floor((gy2 + 399) / 400) - 80 + gd + g_d_m[gm - 1];
  jy += 33 * Math.floor(days / 12053);
  days %= 12053;
  jy += 4 * Math.floor(days / 1461);
  days %= 1461;
  if (days > 365) {
    jy += Math.floor((days - 1) / 365);
    days = (days - 1) % 365;
  }
  const jm = days < 186 ? 1 + Math.floor(days / 31) : 7 + Math.floor((days - 186) / 30);
  const jd = 1 + (days < 186 ? days % 31 : (days - 186) % 30);
  return { jy, jm, jd };
}

/** دوره شمسی «YYYY-MM» (مثلا ۱۴۰۴-۰۷) برای یک تاریخ. */
export function jalaliPeriod(d: Date): string {
  const { jy, jm } = gregorianToJalali(d.getFullYear(), d.getMonth() + 1, d.getDate());
  return `${jy}-${String(jm).padStart(2, "0")}`;
}

/** برچسب فارسی دوره (مثلا «مهر ۱۴۰۴»). */
export function jalaliPeriodLabel(period: string): string {
  const [y, m] = period.split("-");
  const mi = Number(m) - 1;
  return `${PERSIAN_MONTH_NAMES[mi] ?? m} ${y}`;
}

/** آغاز دوره شمسی به‌صورت Date (میلادی) — از مبدأ جلالی معکوس می‌کنیم. */
export function jalaliPeriodStart(period: string): Date {
  const [yStr, mStr] = period.split("-");
  const jy = Number(yStr);
  const jm = Number(mStr);
  // معکوس جلالی→میلادی (الگوریتم استاندارد)
  let gy = jy <= 979 ? 621 : 1600;
  const jy2 = jy <= 979 ? jy : jy - 979;
  let days =
    365 * jy2 + Math.floor(jy2 / 33) * 8 + Math.floor(((jy2 % 33) + 3) / 4) +
    78 + (jm - 1) * 31;
  if (jm >= 7) days += (jm - 7) * 30 + 6;
  gy += 400 * Math.floor(days / 146097);
  days %= 146097;
  if (days > 36524) {
    gy += 100 * Math.floor(--days / 36524);
    days %= 36524;
    if (days >= 365) days++;
  }
  gy += 4 * Math.floor(days / 1461);
  days %= 1461;
  if (days > 365) {
    gy += Math.floor((days - 1) / 365);
    days = (days - 1) % 365;
  }
  let gd = days + 1;
  const months = [31, gy % 4 === 0 && (gy % 100 !== 0 || gy % 400 === 0) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  let gm = 0;
  while (gm < 12 && gd > months[gm]) {
    gd -= months[gm];
    gm++;
  }
  return new Date(gy, gm, gd - 1 + 1, 0, 0, 0, 0);
}

// --- پیش‌فرض قواعد -----------------------------------------------------------

/**
 * پیش‌فرض وزن اقدام‌ها — هر قاعده‌ی گم‌شده با onConflictDoNothing اضافه می‌شود؛
 * بنابراین نصب‌های موجود هم قاعده‌ی تازه (مثل BLOG_PUBLISHED) را می‌گیرند،
 * ولی وزن/برچسب ویرایش‌شده‌ی مالک هرگز بازنویسی نمی‌شود.
 */
export const DEFAULT_POINT_RULES: { action: string; label: string; points: number }[] = [
  { action: "TICKET_REPLIED", label: "پاسخ به تیکت", points: 2 },
  { action: "TICKET_CLOSED", label: "بستن تیکت", points: 5 },
  { action: "CHAT_REPLIED", label: "پاسخ در چت آنلاین", points: 1 },
  { action: "CHAT_CLOSED", label: "بستن گفتگوی چت", points: 3 },
  { action: "CONSULTATION_STATUS_CHANGED", label: "پیگیری درخواست مشاوره", points: 2 },
  { action: "TASK_COMPLETED", label: "اتمام تسک", points: 10 },
  { action: "TASK_CLAIMED", label: "شروع تسک", points: 1 },
  { action: "TASK_NOTE_ADDED", label: "یادداشت تسک", points: 1 },
  { action: "CRM_LEAD_CREATED", label: "ثبت سرنخ جدید", points: 3 },
  { action: "CRM_LEAD_CONVERTED", label: "تبدیل سرنخ به مشتری", points: 15 },
  { action: "CRM_DEAL_MOVED", label: "پیگیری معامله", points: 2 },
  { action: "CRM_DEAL_CONVERTED", label: "تبدیل معامله به سفارش", points: 25 },
  { action: "ORDER_QUOTE_SET", label: "صدور پیش‌فاکتور", points: 5 },
  { action: "ORDER_STATUS_CHANGED", label: "پیشبرد وضعیت سفارش", points: 3 },
  { action: "PORTFOLIO_CREATED", label: "افزودن نمونه‌کار", points: 5 },
  { action: "PORTFOLIO_UPDATED", label: "به‌روزرسانی نمونه‌کار", points: 2 },
  // نسخه ۳.۷ — امتیاز انتشار مقاله‌ی وبلاگ؛ فقط یک‌بار برای هر مقاله.
  { action: "BLOG_PUBLISHED", label: "انتشار مقاله در وبلاگ", points: 20 },
  // نسخه ۳.۳.۱ — انتشار نمونه‌کار و بازگردانی محتوا (Preview: انتشار = ۵، بازگردانی = ۲)
  { action: "PORTFOLIO_PUBLISHED", label: "انتشار نمونه‌کار", points: 5 },
  { action: "BLOG_RESTORED", label: "بازگردانی نسخه‌ی مقاله", points: 2 },
  { action: "PORTFOLIO_RESTORED", label: "بازگردانی نسخه‌ی نمونه‌کار", points: 2 },
];

// --- قواعد -------------------------------------------------------------------

export async function listPointRules() {
  return db.select().from(teamPointRules).orderBy(teamPointRules.action);
}

export async function ensureDefaultPointRules(): Promise<void> {
  // onConflictDoNothing فقط ردیف‌های گم‌شده را اضافه می‌کند؛ قواعد قبلی و
  // وزن‌های ویرایش‌شده‌ی مالک دست‌نخورده می‌مانند.
  await db
    .insert(teamPointRules)
    .values(DEFAULT_POINT_RULES.map((r) => ({ action: r.action, label: r.label, points: r.points })))
    .onConflictDoNothing();
}

// --- محاسبه امتیاز از لاگ حسابرسی --------------------------------------------

export type StaffScore = {
  userId: string;
  name: string;
  role: string;
  activityCount: number;
  activityPoints: number;
  manualPoints: number;
  totalPoints: number;
  /** امتیاز فقط در یک دوره مشخص (ماه شمسی) */
  periodPoints?: number;
};

/**
 * امتیاز همه اعضای تیم (SUPPORT/ADMIN/OWNER) را برای بازه‌ای از زمان محاسبه
 * می‌کند. manualPoints از جدول رویدادهای دستی می‌آید؛ activityPoints از
 * تطبیق لاگ حسابرسی با قواعد وزن.
 */
export async function computeTeamScores(range?: { from?: Date; to?: Date }): Promise<StaffScore[]> {
  const rules = await db.select().from(teamPointRules).where(eq(teamPointRules.isActive, true));
  const ruleMap = new Map(rules.map((r) => [r.action, r.points]));

  const staff = await db
    .select({ id: users.id, name: users.name, nickname: users.nickname, role: users.role })
    .from(users)
    .where(inArray(users.role, ["OWNER", "ADMIN", "SUPPORT"]));

  const result = new Map<string, StaffScore>(
    staff.map((s) => [
      s.id,
      {
        userId: s.id,
        name: s.nickname.trim() || s.name,
        role: s.role,
        activityCount: 0,
        activityPoints: 0,
        manualPoints: 0,
        totalPoints: 0,
      },
    ]),
  );

  // فعالیت‌های لاگ‌شده در بازه
  const activityConditions = [];
  if (range?.from) activityConditions.push(gte(adminAuditLogs.createdAt, range.from));
  if (range?.to) activityConditions.push(lte(adminAuditLogs.createdAt, range.to));
  const logs = await db
    .select({ actorId: adminAuditLogs.actorId, action: adminAuditLogs.action })
    .from(adminAuditLogs)
    .where(activityConditions.length > 0 ? and(...activityConditions) : undefined);

  for (const log of logs) {
    if (!log.actorId) continue;
    const entry = result.get(log.actorId);
    if (!entry) continue; // فقط اعضای تیم امتیاز می‌گیرند (نه سیستم)
    const pts = ruleMap.get(log.action);
    if (pts === undefined || pts === 0) continue;
    entry.activityCount += 1;
    entry.activityPoints += pts;
  }

  // امتیازهای دستی مالک در بازه
  const manualConditions = [];
  if (range?.from) manualConditions.push(gte(teamPointEntries.createdAt, range.from));
  if (range?.to) manualConditions.push(lte(teamPointEntries.createdAt, range.to));
  const manuals = await db
    .select({ userId: teamPointEntries.userId, points: teamPointEntries.points })
    .from(teamPointEntries)
    .where(manualConditions.length > 0 ? and(...manualConditions) : undefined);

  for (const m of manuals) {
    const entry = result.get(m.userId);
    if (!entry) continue;
    entry.manualPoints += m.points;
  }

  const list = [...result.values()];
  for (const s of list) s.totalPoints = s.activityPoints + s.manualPoints;
  return list.sort((a, b) => b.totalPoints - a.totalPoints || b.activityCount - a.activityCount);
}

// --- امتیاز دستی مالک ---------------------------------------------------------

export async function grantManualPoints(params: {
  targetUserId: string;
  points: number;
  note: string;
  grater: { id: string; name: string };
}): Promise<void> {
  if (params.points === 0) return;
  await db.insert(teamPointEntries).values({
    id: newId(),
    userId: params.targetUserId,
    points: params.points,
    reason: params.points > 0 ? "MANUAL_AWARD" : "MANUAL_PENALTY",
    note: params.note.trim(),
    grantedById: params.grater.id,
    grantedByName: params.grater.name,
  });
}

// --- برنده ماه ---------------------------------------------------------------

/**
 * تعیین برنده دوره‌های گذشته (idempotent): هر دوره‌ای که تمام شده ولی هنوز
 * برنده ندارد، برنده‌اش را محاسبه و ثبت می‌کند. توسط زمان‌بند (بعد از هر
 * تغییر مهم) و همچنین باز شدن صفحه لیدربورد صدا زده می‌شود تا حتی اگر
 * زمان‌بند قطع شده بود، هیچ دوره‌ای بی‌برنده نماند.
 */
export async function settlePastPeriods(): Promise<void> {
  await ensureDefaultPointRules();
  const nowPeriod = jalaliPeriod(new Date());
  const runs = await db.select({ period: teamWinnerRuns.period }).from(teamWinnerRuns);
  const done = new Set(runs.map((r) => r.period));

  // همه دوره‌هایی که از ابتدای داده‌ها تا ماه قبل وجود دارند.
  // نقطه شروع: اولین لاگ حسابرسی (یا اولین امتیاز دستی) — حداقل ماه جاری منهای ۱۲
  const earliest = await db
    .select({ createdAt: adminAuditLogs.createdAt })
    .from(adminAuditLogs)
    .orderBy(adminAuditLogs.createdAt)
    .limit(1);
  const startMs = earliest[0]?.createdAt ? new Date(earliest[0].createdAt).getTime() : Date.now() - 366 * 24 * 3600 * 1000;
  const startPeriod = jalaliPeriod(new Date(startMs));

  // فهرست دوره‌های شمسی بین startPeriod تا ماه قبل از nowPeriod
  const periods: string[] = [];
  let [py, pm] = startPeriod.split("-").map(Number);
  const [ny, nm] = nowPeriod.split("-").map(Number);
  while (py < ny || (py === ny && pm < nm)) {
    periods.push(`${py}-${String(pm).padStart(2, "0")}`);
    pm += 1;
    if (pm > 12) {
      pm = 1;
      py += 1;
    }
  }

  for (const period of periods) {
    if (done.has(period)) continue;
    await settleSinglePeriod(period);
  }
}

async function settleSinglePeriod(period: string): Promise<void> {
  const from = jalaliPeriodStart(period);
  // پایان دوره = آغاز دوره بعدی منهای ۱ میلی‌ثانیه
  const [py, pm] = period.split("-").map(Number);
  const nextPeriod = pm === 12 ? `${py + 1}-01` : `${py}-${String(pm + 1).padStart(2, "0")}`;
  const to = new Date(jalaliPeriodStart(nextPeriod).getTime() - 1);

  const scores = await computeTeamScores({ from, to });
  const ranked = scores.filter((s) => s.totalPoints > 0);
  const winner = ranked[0];
  const runnerUp = ranked[1];

  // idempotent در سطح دیتابیس: period یکتاست؛ اگر هم‌زمان رکورد دیگری ثبت کرد، رد می‌شویم
  try {
    await db.insert(teamWinnerRuns).values({ id: newId(), period, winnerId: winner?.userId ?? null });
  } catch {
    return; // کسی زودتر این دوره را تسویه کرده
  }

  if (winner) {
    await db.insert(teamMonthlyWinners).values({
      id: newId(),
      period,
      userId: winner.userId,
      userNameSnapshot: winner.name,
      totalPoints: winner.totalPoints,
      activityCount: winner.activityCount,
      runnerUpName: runnerUp?.name ?? "",
      runnerUpPoints: runnerUp?.totalPoints ?? 0,
    });
  } else {
    // دوره بی‌فعالیتی — رکورد خالی ثبت می‌شود تا دیگر دوباره بررسی نشود
    await db.insert(teamMonthlyWinners).values({
      id: newId(),
      period,
      userId: null,
      userNameSnapshot: "",
      totalPoints: 0,
      activityCount: 0,
    });
  }
}

/** برنده‌های ثبت‌شده — جدیدترین اول. */
export async function listMonthlyWinners(limit = 24) {
  return db.select().from(teamMonthlyWinners).orderBy(desc(teamMonthlyWinners.period)).limit(limit);
}

/** برنده ماه قبل (برای نمایش ویژه در بالای لیدربورد). */
export async function getLastMonthWinner() {
  const nowPeriod = jalaliPeriod(new Date());
  const [py, pm] = nowPeriod.split("-").map(Number);
  const prev = pm === 1 ? `${py - 1}-12` : `${py}-${String(pm - 1).padStart(2, "0")}`;
  const rows = await db.select().from(teamMonthlyWinners).where(eq(teamMonthlyWinners.period, prev)).limit(1);
  return rows[0] ?? null;
}

// --- کوئری‌های صفحه لیدربورد ---------------------------------------------------

/** امتیاز ماه جاری (زنده) برای نمودار و جدول. */
export async function getCurrentPeriodScores(): Promise<StaffScore[]> {
  const period = jalaliPeriod(new Date());
  const from = jalaliPeriodStart(period);
  const scores = await computeTeamScores({ from });
  for (const s of scores) s.periodPoints = s.totalPoints;
  return scores;
}

/** امتیاز کل از ابتدا (بدون فیلتر زمانی). */
export async function getAllTimeScores(): Promise<StaffScore[]> {
  return computeTeamScores();
}

/**
 * تیک زمان‌بند: هر بار صدا زده می‌شود، دوره‌های تمام‌شده‌ی بدون برنده را
 * تسویه می‌کند. سبک است — معمولا هیچ کاری نمی‌کند.
 */
export async function teamPointsTick(): Promise<void> {
  try {
    await settlePastPeriods();
  } catch (error) {
    console.error("[team-points] settle tick failed:", error);
  }
}

/** جینی ساده برای نمودار recharts — پروفایل امتیاز ۶ ماه اخیر هر عضو. */
export async function getMonthlyTrend(monthsBack = 6): Promise<{ period: string; label: string; [userId: string]: string | number }[]> {
  const periods: string[] = [];
  const [ny, nm] = jalaliPeriod(new Date()).split("-").map(Number);
  for (let i = monthsBack - 1; i >= 0; i--) {
    let y = ny;
    let m = nm - i;
    while (m <= 0) {
      m += 12;
      y -= 1;
    }
    periods.push(`${y}-${String(m).padStart(2, "0")}`);
  }

  const staff = await db
    .select({ id: users.id, name: users.name })
    .from(users)
    .where(inArray(users.role, ["OWNER", "ADMIN", "SUPPORT"]));

  const rows = await Promise.all(
    periods.map(async (period) => {
      const from = jalaliPeriodStart(period);
      const [py, pm] = period.split("-").map(Number);
      const nextPeriod = pm === 12 ? `${py + 1}-01` : `${py}-${String(pm + 1).padStart(2, "0")}`;
      const to = new Date(jalaliPeriodStart(nextPeriod).getTime() - 1);
      const scores = await computeTeamScores({ from, to });
      const row: { period: string; label: string; [userId: string]: string | number } = {
        period,
        label: jalaliPeriodLabel(period),
      };
      for (const s of staff) row[s.id] = scores.find((x) => x.userId === s.id)?.totalPoints ?? 0;
      return row;
    }),
  );
  return rows;
}
