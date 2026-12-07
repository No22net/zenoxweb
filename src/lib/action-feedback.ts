"use client";

import { emitError, emitPending, emitSuccess } from "@/lib/ui-feedback";
import { parseSignalMessage, readActionResult } from "@/lib/action-signals";

/**
 * Wrapper بازخورددار برای فراخوانی Server Actionها از کد سمت کلاینت.
 *
 * الگوی استفاده:
 *   const res = await runAction("ثبت تیکت", () => createTicketAction(...), { pending: false });
 *
 * رفتار:
 *  - toast «در حال انجام...» (کهربایی) بلافاصله نمایش داده می‌شود (قابل خاموشی).
 *  - اگر اکشن resolve شد → toast سبز «<label> انجام شد».
 *  - اگر اکشن قرارداد { ok: false, error } برگرداند → toast سرخ با همان error.
 *  - اگر اکشن ToastSignal پرتاب کند → همان پیام (برای موفقیت با متن سفارشی
 *    یا خطاهایی که سرور خودش متن کاملشان را می‌سازد).
 *  - خطای دیگر (network/500/...) → toast سرخ «<label> انجام نشد».
 *
 * برای فرم‌های <form action={...}> (اکشن‌های void) از runVoidAction استفاده
 * کنید؛ چون Next.js در مسیر فرم، خطای اکشن را به کلاینت منتقل نمی‌کند، اعلان
 * «در حال انجام» نمایش داده می‌شود و بعد از revalidate/refresh صفحه باقی
 * می‌ماند تا اکشن تمام شود؛ نتیجه‌ی نهایی از طریق ActionStateForm اعتبارسنجی
 * قرارداد { ok, error } را نشان می‌دهد.
 */

type OkErr = { ok: boolean; error?: string };

async function runAction<T>(
  label: string,
  fn: () => Promise<T>,
  opts: { pending?: boolean } = {},
): Promise<T> {
  const withPending = opts.pending !== false;
  if (withPending) emitPending(`در حال انجام: ${label}...`);

  try {
    const result = await fn();
    // قرارداد برگشتی ({ ok, message } | { ok, error }) — بدون نیاز به throw
    // و در نتیجه بدون پاسخ خطای 500 که باعث اجرای چندباره‌ی اکشن می‌شد.
    const signal = readActionResult(result);
    if (signal) {
      if (signal.ok) {
        if (withPending) emitSuccess(signal.message);
      } else {
        emitError(signal.error);
      }
      return result;
    }
    if (withPending) emitSuccess(`${label} انجام شد.`);
    return result;
  } catch (raw) {
    const text = raw instanceof Error ? raw.message : String(raw);
    const signal = parseSignalMessage(text);
    if (signal) {
      if (signal.kind === "success") emitSuccess(signal.message);
      else emitError(signal.message);
    } else {
      emitError(`${label} انجام نشد.`);
    }
    throw raw;
  }
}

/** اکشن قرارداددار ({ ok, error }) — پیام خطای سرور را مستقیم نشان می‌دهد. */
export async function runCheckedAction<T extends OkErr>(
  label: string,
  fn: () => Promise<T>,
  opts: { pending?: boolean } = {},
): Promise<T> {
  const res = await runAction(label, fn, opts);
  // اگر اکشن خودش از مسیر قراردادی خطا را اعلام کرده باشد، قبلاً toast شده.
  if (!readActionResult(res) && !res.ok && res.error) emitError(res.error);
  return res;
}

/** اکشن void/فرمی — بدون تفسیر نتیجه. */
export async function runVoidAction(label: string, fn: () => Promise<unknown>, opts: { pending?: boolean } = {}) {
  return runAction(label, fn, opts);
}

export { emitError, emitPending, emitSuccess };
