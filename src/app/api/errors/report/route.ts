import { NextResponse, type NextRequest } from "next/server";
import { reportError } from "@/lib/error-reporter";
import { checkRateLimit, clientIpFromRequest } from "@/lib/rate-limit";
import { isSameOriginRequest } from "@/lib/request-guard";

/**
 * نسخه ۲.۴ — دریافت گزارش خطاهای سمت کلاینت (از error.tsx و global-error.tsx).
 * گزارشگر سمت سرور، یوزر/IP/دستگاه را از هدرهای همین درخواست کامل می‌کند.
 *
 * نسخه ۴.۰.۲ — دو بازبینی امنیتی:
 *  ۱) این فایل limiter اختصاصی درون‌حافظه‌ای داشت و IP را از **اولین** مقدار
 *     `x-forwarded-for` می‌خواند؛ یعنی مهاجم با عوض‌کردن همان یک هدر، سقف را
 *     دور می‌زد و می‌توانست `error_logs` را پر کند و برای هر گزارش CRITICAL
 *     (که throttle ندارد) پیام تلگرام بفرستد. حالا از helper مشترک
 *     `clientIpFromRequest` و `checkRateLimit` استفاده می‌شود تا کل زنجیره‌ی
 *     اعتماد IP یک‌جا (و نه per-route) کنترل شود.
 *  ۲) بررسی same-origin هم به `isSameOriginRequest` مشترک منتقل شد؛ نسخه‌ی
 *     محلی، Host خود درخواست را باور می‌کرد.
 */

const WINDOW_MS = 60_000;
const MAX_PER_WINDOW = 30;

/**
 * سقف ۱۶KB برای بدنه — گزارش خطا هرگز به این اندازه نیاز ندارد و بدون سقف،
 * یک درخواست چندمگابایتی حافظه‌ی سرور را مصرف می‌کرد.
 */
const MAX_BODY_BYTES = 16 * 1024;

export async function POST(request: NextRequest) {
  try {
    if (!isSameOriginRequest(request)) {
      return NextResponse.json({ ok: false }, { status: 403 });
    }

    const contentLength = Number(request.headers.get("content-length") ?? "0");
    if (contentLength > MAX_BODY_BYTES) {
      return NextResponse.json({ ok: false }, { status: 413 });
    }

    const ip = clientIpFromRequest(request);
    const limit = checkRateLimit(`errors-report:${ip}`, MAX_PER_WINDOW, WINDOW_MS);
    if (!limit.allowed) {
      return NextResponse.json(
        { ok: false },
        { status: 429, headers: { "retry-after": String(limit.retryAfterSeconds) } },
      );
    }

    // حتی اگر Content-Length نبود/دروغ بود، بدنه را از یک سقف عبور نمی‌دهیم.
    const rawText = await request.text().catch(() => "");
    // سقف بر حسب بایت، نه تعداد کاراکتر: متن فارسی چندبایتی است و `length`
    // می‌توانست بدنه‌ی بزرگ‌تری را از سد ۱۶KB رد کند.
    if (Buffer.byteLength(rawText, "utf8") > MAX_BODY_BYTES) {
      return NextResponse.json({ ok: false }, { status: 413 });
    }
    let parsed: unknown = null;
    try {
      parsed = JSON.parse(rawText);
    } catch {
      parsed = null;
    }

    const body = parsed as {
      message?: string;
      stack?: string;
      digest?: string;
      source?: string;
      severity?: string;
    } | null;

    if (!body?.message) return NextResponse.json({ ok: false }, { status: 400 });

    await reportError({
      error: new Error(String(body.message).slice(0, 500)),
      source: body.source === "GLOBAL_ERROR" ? "GLOBAL_ERROR" : "PAGE_ERROR",
      severity: body.severity === "CRITICAL" ? "CRITICAL" : "ERROR",
      digest: String(body.digest ?? "").slice(0, 64),
      path:
        request.headers
          .get("referer")
          ?.replace(/^https?:\/\/[^/]+/, "")
          .split("?")[0] ?? "",
      context: { clientStack: String(body.stack ?? "").slice(0, 3000) },
    });

    return NextResponse.json({ ok: true });
  } catch {
    // حتی شکست خودِ گزارشگر هم نباید ۵۰۰ بدهد
    return NextResponse.json({ ok: true });
  }
}
