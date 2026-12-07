/**
 * انواع، ثابت‌ها و توابع خالص مربوط به تسک‌ها — بدون هیچ وابستگی به دیتابیس یا
 * next/headers. این فایل هم در Server Component/Server Action و هم در
 * Client Component ("use client") قابل import است.
 *
 * نکته: منطق دیتابیسی (query ها، create/claim/complete و ...) در lib/tasks.ts
 * باقی می‌ماند و از این فایل re-export می‌شود تا کد سرور تغییری نکند.
 */

// فاز ۳: وضعیت IN_REVIEW (در بازبینی) به جریان اضافه شد — وضعیت‌های قبلی
// دست‌نخورده‌اند و تسک‌های موجود بدون تغییر می‌مانند.
export type TaskStatus = "PENDING" | "IN_PROGRESS" | "IN_REVIEW" | "DONE" | "CANCELLED";
export type TaskType = "ORDER" | "MANUAL" | "SUPPORT" | "MAINTENANCE" | "SYSTEM" | "CRM";
export type TaskSource = "AUTO_ORDER" | "MANUAL_ADMIN" | "SYSTEM";

export type TaskActivityAction =
  | "TASK_CREATED"
  | "TASK_CLAIMED"
  | "TASK_COMPLETED"
  | "TASK_REOPENED"
  | "TASK_RETURNED_TO_PENDING"
  | "TASK_CANCELLED"
  | "TASK_UNLOCKED"
  | "TASK_REASSIGNED"
  | "NOTE_ADDED"
  | "PRIORITY_CHANGED"
  | "ORDER_AUTO_IMPORTED"
  | "SETTING_UPDATED"
  | "STATUS_CHANGED";

export const TASK_STATUS_LABELS: Record<TaskStatus, string> = {
  PENDING: "بک‌لاگ",
  IN_PROGRESS: "در حال انجام",
  IN_REVIEW: "در بازبینی",
  DONE: "انجام شد",
  CANCELLED: "لغو شده",
};

export const TASK_STATUS_ORDER: TaskStatus[] = ["PENDING", "IN_PROGRESS", "IN_REVIEW", "DONE", "CANCELLED"];

/**
 * رنگ بج وضعیت تسک — نسخه ۲.۵: پالت یکدست برای هر ۵ وضعیت با نسخه‌ی
 * صریح dark: (قبلاً PENDING/IN_PROGRESS/DONE نسخه‌ی تاریک نداشتند و در تم
 * تاریک به‌هم‌ریخته دیده می‌شدند) + رنگ اختصاصی بنفش برای «در بازبینی»
 * (قبلاً به رنگ پیش‌فرض خاکستری می‌افتاد و از بقیه متمایز نبود).
 */
export function taskStatusColor(status: string): string {
  switch (status) {
    case "PENDING":
      return "bg-amber-100 text-amber-800 border-amber-200 dark:bg-amber-500/10 dark:text-amber-300 dark:border-amber-500/30";
    case "IN_PROGRESS":
      return "bg-sky-100 text-sky-800 border-sky-200 dark:bg-sky-500/10 dark:text-sky-300 dark:border-sky-500/30";
    case "IN_REVIEW":
      return "bg-violet-100 text-violet-800 border-violet-200 dark:bg-violet-500/10 dark:text-violet-300 dark:border-violet-500/30";
    case "DONE":
      return "bg-emerald-100 text-emerald-800 border-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-300 dark:border-emerald-500/30";
    case "CANCELLED":
      return "bg-slate-200 text-slate-700 border-slate-300 dark:bg-slate-500/15 dark:text-slate-300 dark:border-slate-500/30";
    default:
      return "bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-500/10 dark:text-slate-300 dark:border-slate-500/30";
  }
}

export const TASK_TYPE_LABELS: Record<TaskType, string> = {
  ORDER: "سفارش",
  MANUAL: "دستی",
  SUPPORT: "پشتیبانی",
  MAINTENANCE: "نگه‌داری",
  SYSTEM: "سیستمی",
  CRM: "پیگیری CRM",
};

export const TASK_SOURCE_LABELS: Record<TaskSource, string> = {
  AUTO_ORDER: "خودکار از سفارش",
  MANUAL_ADMIN: "ساخته‌شده توسط ادمین",
  SYSTEM: "سیستم",
};

export const TASK_ACTIVITY_LABELS: Record<TaskActivityAction, string> = {
  TASK_CREATED: "ساخت تسک",
  TASK_CLAIMED: "شروع تسک (claim)",
  TASK_COMPLETED: "اتمام تسک",
  TASK_REOPENED: "بازگشایی مجدد",
  TASK_RETURNED_TO_PENDING: "بازگشت به صف",
  TASK_CANCELLED: "لغو تسک",
  TASK_UNLOCKED: "باز کردن قفل",
  TASK_REASSIGNED: "واگذاری مجدد",
  NOTE_ADDED: "افزودن یادداشت",
  PRIORITY_CHANGED: "تغییر اولویت",
  ORDER_AUTO_IMPORTED: "ورود خودکار سفارش",
  SETTING_UPDATED: "تغییر تنظیمات",
  STATUS_CHANGED: "تغییر ستون کانبان",
};

export class TaskError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "TaskError";
  }
}

/**
 * گذارهای مجاز وضعیت تسک. DONE/CANCELLED -> PENDING («بازگشایی») فقط برای
 * OWNER مجاز است؛ همین محدودیت این‌جا encode شده تا هیچ مسیر دیگری (حتی با
 * صدازدن مستقیم تابع سرور) نتواند از آن عبور کند.
 */
export const ALLOWED_TRANSITIONS: Record<TaskStatus, TaskStatus[]> = {
  PENDING: ["IN_PROGRESS", "CANCELLED"],
  IN_PROGRESS: ["IN_REVIEW", "DONE", "PENDING", "CANCELLED"],
  IN_REVIEW: ["DONE", "IN_PROGRESS", "PENDING"],
  DONE: ["PENDING"],
  CANCELLED: ["PENDING"],
};

export function assertTransitionAllowed(from: TaskStatus, to: TaskStatus) {
  if (!ALLOWED_TRANSITIONS[from]?.includes(to)) {
    throw new TaskError(ERR_INVALID_TRANSITION);
  }
}

export const ERR_LOCKED = "این تسک در حال حاضر توسط ادمین دیگری در حال انجام است.";
export const ERR_NOT_FOUND = "تسک مورد نظر پیدا نشد.";
export const ERR_NOT_OWNER_OF_TASK = "شما فقط می‌توانید تسک‌های اختصاص‌یافته به خودتان را مدیریت کنید.";
export const ERR_INVALID_TRANSITION = "این تغییر وضعیت برای تسک مجاز نیست.";
export const ERR_REOPEN_DISABLED = "بازگشایی مجدد تسک‌های انجام‌شده/لغوشده در تنظیمات غیرفعال است.";
export const ERR_CANCEL_DISABLED = "لغو تسک توسط ادمین‌های عادی در تنظیمات غیرفعال است.";

/* ==================== فاز ۳: اولویت، تکرار و تقویم ==================== */

/** نمایش اولویت عددی به‌صورت برچسب — ساختار عددی قبلی حفظ شده است. */
export function priorityLabel(priority: number): string {
  if (priority >= 3) return "فوری";
  if (priority === 2) return "بالا";
  if (priority === 1) return "متوسط";
  return "پایین";
}

export function priorityColor(priority: number): string {
  if (priority >= 3) return "bg-rose-100 text-rose-700 border-rose-200 dark:bg-rose-500/10 dark:text-rose-300";
  if (priority === 2) return "bg-amber-100 text-amber-700 border-amber-200 dark:bg-amber-500/10 dark:text-amber-300";
  if (priority === 1) return "bg-sky-100 text-sky-700 border-sky-200 dark:bg-sky-500/10 dark:text-sky-300";
  return "bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-300";
}

/** قاعده‌ی تکرار تسک تکرارشونده (فاز ۳). */
export type RecurrenceRule = {
  freq: "DAILY" | "WEEKLY" | "MONTHLY";
  interval: number; // هر چند روز/هفته/ماه — پیش‌فرض ۱
  weekday?: number; // 0=یکشنبه ... 6=شنبه — فقط WEEKLY
  dayOfMonth?: number; // فقط MONTHLY
};

/**
 * محاسبه‌ی ددلاین نمونه‌ی بعدی تسک تکرارشونده از روی قاعده.
 * مبنا: ددلاین قبلی (اگر بوده) وگرنه زمان اتمام.
 */
export function nextOccurrenceDate(rule: RecurrenceRule, from: Date): Date {
  const interval = Math.max(1, rule.interval || 1);
  const d = new Date(from.getTime());
  switch (rule.freq) {
    case "DAILY":
      d.setDate(d.getDate() + interval);
      break;
    case "WEEKLY": {
      if (typeof rule.weekday === "number") {
        // نزدیک‌ترین روز هفته‌ی هدف بعد از from با فاصله‌ی interval هفته
        const target = rule.weekday;
        let daysAhead = (target - d.getDay() + 7) % 7;
        if (daysAhead === 0) daysAhead = 7 * interval;
        else daysAhead += (interval - 1) * 7;
        d.setDate(d.getDate() + daysAhead);
      } else {
        d.setDate(d.getDate() + 7 * interval);
      }
      break;
    }
    case "MONTHLY": {
      const day = rule.dayOfMonth ?? d.getDate();
      d.setMonth(d.getMonth() + interval);
      // clamp برای ماه‌های کوتاه‌تر (مثلا ۳۱ در اسفند)
      const maxDay = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
      d.setDate(Math.min(day, maxDay));
      break;
    }
  }
  // حفظ ساعت از مبدأ
  d.setHours(from.getHours(), from.getMinutes(), 0, 0);
  return d;
}

/** برچسب فارسی قاعده‌ی تکرار برای نمایش. */
export function recurrenceLabel(rule: RecurrenceRule): string {
  const n = Math.max(1, rule.interval || 1);
  const nFa = toFaDigits(n);
  switch (rule.freq) {
    case "DAILY":
      return n === 1 ? "هر روز" : `هر ${nFa} روز`;
    case "WEEKLY":
      return n === 1 ? "هر هفته" : `هر ${nFa} هفته`;
    case "MONTHLY":
      return n === 1 ? "هر ماه" : `هر ${nFa} ماه`;
  }
}

function toFaDigits(v: number): string {
  return String(v).replace(/\d/g, (d) => "۰۱۲۳۴۵۶۷۸۹"[Number(d)]);
}
