/**
 * سیگنال بازخورد اکشن‌ها — ماژول خنثی (نه client و نه server).
 *
 * Server Action برای اعلام «موفق شد با پیام سفارشی» یا «انجام نشد با دلیل»،
 * ToastSignal پرتاب می‌کند. Next.js پیام خطا را به کلاینت می‌برد و
 * ActionToaster آن را به toast سبز/سرخ تبدیل می‌کند.
 *
 * چرا throw؟ اکشن‌های void (فرم‌های <form action={...}>) مقدار برنمی‌گردانند؛
 * تنها کانالِ استاندارد برای رساندن نتیجه به کلاینت در آن مسیر، خطای اکشن است.
 * اکشن‌های قرارداددار ({ ok, error }) می‌توانند مثل قبل همان قرارداد را برگردانند —
 * wrapper کلاینت هر دو را پشتیبانی می‌کند.
 */

const PREFIX = "ZWX:";

export class ToastSignal extends Error {
  readonly kind: "success" | "error";
  constructor(kind: "success" | "error", message: string) {
    super(`${PREFIX}${kind === "success" ? "OK" : "ERR"}:${message}`);
    this.kind = kind;
  }
}

/** تشخیص سیگنال از متن خطای رسیده از سرور. */
export function parseSignalMessage(raw: string): { kind: "success" | "error"; message: string } | null {
  const m = /^ZWX:(OK|ERR):([\s\S]+)$/.exec(raw);
  if (!m) return null;
  return { kind: m[1] === "OK" ? "success" : "error", message: m[2] };
}

/** خطای کاربرپسند برای اکشن‌ها — به‌جای "FORBIDDEN" خام و ... */
export class ActionError extends ToastSignal {
  constructor(message: string) {
    super("error", message);
  }
}

/** اعلام موفقیت با پیام سفارشی از دل اکشن. */
export class ActionSuccess extends ToastSignal {
  constructor(message: string) {
    super("success", message);
  }
}

/**
 * مسیر بازگشتی (توصیه‌شده) به‌جای throw برای اکشن‌ها — نسخه ۲.۸.۷.
 *
 * چرا مهم است؟ پاسخ خطای اکشن (HTTP 500) از سوی کلاینت دوباره فرستاده
 * می‌شود: یک کلیک کاربر تا ۴ بار اجرا می‌شد — یعنی ۴ قسط تکراری، ۴ پیامک
 * تکراری، ۴ سفارش تکراری. با return کردن نتیجه، پاسخ 200 می‌آید، اکشن فقط
 * یک‌بار اجرا می‌شود و همان پیام سفارشی به toast می‌رسد.
 *
 * استفاده در اکشن (بدون throw):
 *   return signalSuccess("قسط حذف شد.");
 *   return signalFailure("قسط یافت نشد.");
 * wrapper کلاینتی (FeedbackForm / runAction) مقدار برگشتی را می‌خواند.
 */
export type ActionResult =
  | { ok: true; message: string }
  | { ok: false; error: string };

export function signalSuccess(message: string): ActionResult {
  return { ok: true, message };
}

export function signalFailure(error: string): ActionResult {
  return { ok: false, error };
}

/** خواندن نتیجه‌ی قراردادی برگشتی از اکشن — اگر نبود null. */
export function readActionResult(value: unknown): ActionResult | null {
  if (!value || typeof value !== "object") return null;
  const v = value as { ok?: unknown; message?: unknown; error?: unknown };
  if (v.ok === true && typeof v.message === "string") {
    return { ok: true, message: v.message };
  }
  if (v.ok === false) {
    // هر دو قرارداد رایج پروژه پشتیبانی می‌شود: { ok, error } و { ok, message }
    const text = typeof v.error === "string" ? v.error : v.message;
    if (typeof text === "string" && text) return { ok: false, error: text };
  }
  return null;
}
