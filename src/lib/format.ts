/**
 * تبدیل ارقام لاتین به فارسی — قاعده‌ی سراسری پنل: همه‌ی اعداد UI فارسی‌اند.
 */
export function toFa(value: number | string): string {
  return String(value).replace(/\d/g, (d) => "۰۱۲۳۴۵۶۷۸۹"[Number(d)]);
}

/**
 * مبلغ ریال/تومان → رشته‌ی فارسی با پسوند «تومان»؛ null → «—».
 */
export function toman(value: number | null | undefined): string {
  if (value === null || value === undefined) return "—";
  // نسخه ۲.۶ — خروجی همیشه با ارقام فارسی (قاعده‌ی سراسری اعداد سایت)
  return `${toFa(new Intl.NumberFormat("en-US").format(value))} تومان`;
}

export function num(value: number | null | undefined): string {
  if (value === null || value === undefined) return "۰";
  // نسخه ۲.۶ — خروجی همیشه با ارقام فارسی
  return toFa(new Intl.NumberFormat("en-US").format(value));
}

/**
 * ثانیه → مدت فارسی خوانا («۴۵ ثانیه»، «۳۵ دقیقه»، «۲٫۵ ساعت»، «۳ روز»).
 * عمداً این‌جا (ماژول مشترک) است تا هم سرور و هم کامپوننت‌های کلاینت
 * بتوانند از آن استفاده کنند — خروجی فایل‌های "use client" از سرور قابل صدا نیست.
 */
export function fmtDuration(sec: number | null | undefined): string {
  if (sec === null || sec === undefined) return "—";
  if (sec < 60) return `${toFa(sec)} ثانیه`;
  if (sec < 3600) {
    const m = Math.round(sec / 60);
    return `${toFa(m)} دقیقه`;
  }
  if (sec < 86_400) {
    const h = sec / 3600;
    return `${toFa(h >= 10 ? Math.round(h) : Math.round(h * 10) / 10)} ساعت`;
  }
  const d = Math.round(sec / 86_400);
  return `${toFa(d)} روز`;
}

export function faDate(value: Date | string | null | undefined): string {
  if (!value) return "—";
  const d = typeof value === "string" ? new Date(value) : value;
  return toFa(
    new Intl.DateTimeFormat("fa-IR", {
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(d),
  );
}

export function faDateTime(value: Date | string | null | undefined): string {
  if (!value) return "—";
  const d = typeof value === "string" ? new Date(value) : value;
  return toFa(
    new Intl.DateTimeFormat("fa-IR", {
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    }).format(d),
  );
}

export const ORDER_STATUS_LABELS: Record<string, string> = {
  AWAITING_QUOTE: "در انتظار پیش‌فاکتور",
  QUOTED: "پیش‌فاکتور صادر شد",
  APPROVED_BY_CUSTOMER: "تایید مشتری - در انتظار پرداخت",
  PAID: "پرداخت شد",
  IN_PROGRESS: "در حال اجرا",
  DEPLOYED: "دیپلوی شد",
  DELIVERED: "تحویل داده شد",
  CANCELLED: "لغو شده",
};

/**
 * «ماه و سال» شمسی برای عبارات اعتمادسازی — مثل «مهر ۱۴۰۳».
 * بدون کتابخانه‌ی جدید: Intl.DateTimeFormat فارسی با month=long.
 */
export function faMonthYear(value: Date | string | null | undefined): string {
  if (!value) return "";
  const d = typeof value === "string" ? new Date(value) : value;
  if (Number.isNaN(d.getTime())) return "";
  return toFa(new Intl.DateTimeFormat("fa-IR", { year: "numeric", month: "long" }).format(d));
}

/**
 * آیا گارانتی (پشتیبانی) یک نمونه‌کار هنوز فعال است؟ — نسخه ۲.۵ (منطق صریح)
 *
 * تصمیم مالک: «خالی یعنی گارانتی داره» غلط است — خالی یعنی «ثبت نشده» و باید
 * در UI هم صریحاً «ثبت نشده» دیده شود. پس:
 *   - بدون تاریخ → false (هرگز «فعال» نمایش داده نمی‌شود)
 *   - تاریخ در آینده → true
 *   - تاریخ گذشته/امروز → false
 */
export function isSupportActive(supportEndDate: Date | string | null | undefined, now: number): boolean {
  if (!supportEndDate) return false;
  const d = typeof supportEndDate === "string" ? new Date(supportEndDate) : supportEndDate;
  if (Number.isNaN(d.getTime())) return false;
  // پایان روزِ تاریخ گارانتی مبنا است (۲۳:۵۹ آن روز هنوز گارانتی‌دار حساب می‌شود)
  const endOfDay = new Date(d);
  endOfDay.setHours(23, 59, 59, 999);
  return endOfDay.getTime() >= now;
}

/**
 * تعداد روز «همکاری با ما» از تاریخ شروع — برای نمایش «{N} روز با ماست».
 * حداقل ۱ (روز شروع خودش هم حساب است). ورودی نامعتبر/خالی → null (نمایش داده نمی‌شود).
 */
export function daysWithUs(serviceStartDate: Date | string | null | undefined, now: number): number | null {
  if (!serviceStartDate) return null;
  const d = typeof serviceStartDate === "string" ? new Date(serviceStartDate) : serviceStartDate;
  if (Number.isNaN(d.getTime())) return null;
  const diffMs = now - d.getTime();
  const days = Math.floor(diffMs / 86_400_000) + 1;
  return days > 0 ? days : 1;
}

/**
 * لنگر «الان» برای محاسبات تاریخ در رندر سروری — در یک تابع پوشانده شده تا
 * کامپوننت‌ها خودشان Date.now (تابع ناخالص) را در بدنه‌ی رندر صدا نزنند و
 * قاعده‌ی purity لینتر برقرار بماند. هر درخواست یک‌بار از نو رندر می‌شود،
 * پس مقدار همیشه تازه است.
 */
export function helperNow(): number {
  return Date.now();
}

export const ORDER_STATUS_FLOW = [
  "AWAITING_QUOTE",
  "QUOTED",
  "APPROVED_BY_CUSTOMER",
  "PAID",
  "IN_PROGRESS",
  "DEPLOYED",
  "DELIVERED",
];

export function statusColor(status: string): string {
  switch (status) {
    case "AWAITING_QUOTE":
      return "bg-amber-100 text-amber-800 border-amber-200";
    case "QUOTED":
      return "bg-sky-100 text-sky-800 border-sky-200";
    case "APPROVED_BY_CUSTOMER":
      return "bg-indigo-100 text-indigo-800 border-indigo-200";
    case "PAID":
      return "bg-emerald-100 text-emerald-800 border-emerald-200";
    case "IN_PROGRESS":
      return "bg-violet-100 text-violet-800 border-violet-200";
    case "DEPLOYED":
      return "bg-teal-100 text-teal-800 border-teal-200";
    case "DELIVERED":
      return "bg-green-100 text-green-800 border-green-200";
    default:
      return "bg-slate-100 text-slate-700 border-slate-200";
  }
}
