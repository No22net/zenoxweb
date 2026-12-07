/**
 * نسخه ۳.۴ — قلاب رسمی Next برای خطاهای سرور (`onRequestError`).
 *
 * چرا لازم شد: بدون این قلاب، خطاهایی که Next خودش در لایه‌ی رندر/اکشن می‌گرفت
 * فقط در کنسول می‌ماندند و «مارک زرد/قرمز» کنسول پر می‌شد؛ از جمله خطاهای
 * بی‌معنای قطع اتصال (`aborted`, `ECONNRESET`) که وقتی مرورگر وسط دانلود صفحه
 * یا ناوبری، اتصال را می‌بندد رخ می‌دهند و خطای واقعی سایت نیستند.
 *
 * رفتار: خطاهای کنترلی Next (ریدایرکت/404) و قطع اتصال نادیده گرفته می‌شوند؛
 * بقیه از همان گزارشگر مرکزی در `error_logs` ثبت می‌شوند. این تابع هرگز throw
 * نمی‌کند تا خودش باعث خطای تازه نشود.
 */
import { reportError } from "@/lib/error-reporter";

/** خطاهای اختصاصی Next که «خطای واقعی» نیستند. */
const CONTROL_ERROR = /^NEXT_/;
/** قطع اتصال سمت کلاینت/پروکسی — نه باگ اپ. */
const ABORTED = /\b(aborted|ECONNRESET|ECONNABORTED|EPIPE|socket hang up|UND_ERR_ABORTED)\b/i;

type RequestLike = { path?: string; method?: string };
type ContextLike = {
  routePath?: string;
  routeType?: string;
  renderSource?: string;
};

export async function onRequestError(
  error: unknown,
  request: RequestLike,
  context: ContextLike,
): Promise<void> {
  try {
    const message = error instanceof Error ? error.message : String(error);
    if (CONTROL_ERROR.test(message) || ABORTED.test(message)) return;

    await reportError({
      error,
      source: "API_ROUTE",
      severity: "ERROR",
      path: request.path ?? context.routePath ?? "",
      method: request.method ?? "",
      context: {
        routePath: context.routePath ?? "",
        routeType: context.routeType ?? "",
        renderSource: context.renderSource ?? "",
      },
    });
  } catch {
    /* گزارش خطا هرگز نباید خطای تازه بسازد */
  }
}
