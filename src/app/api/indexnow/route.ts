import { timingSafeEqual } from "node:crypto";

import { internalRevalidateToken } from "@/lib/internal-revalidate-token";
import { submitIndexNow, submitSitemapToIndexNow } from "@/lib/indexnow";

/**
 * ارسال IndexNow — فقط برای فراخوانی داخلی (deploy.sh و instrument/اکشن‌ها).
 *
 * همان توکن HMAC مشتق‌شده از AUTH_SECRET که endpoint تازه‌سازی ISR استفاده
 * می‌کند؛ راز جدیدی به استقرار اضافه نمی‌شود و از اینترنت بدون توکن نمی‌شود
 * با POST تکراری، سهمیه‌ی IndexNow را سوزاند.
 */
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function authorized(request: Request): boolean {
  const expected = internalRevalidateToken();
  if (!expected) return false;
  const provided = request.headers.get("x-internal-token") ?? "";
  const a = Buffer.from(expected);
  const b = Buffer.from(provided);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function POST(request: Request) {
  if (!internalRevalidateToken()) {
    return Response.json({ ok: false, error: "unconfigured" }, { status: 503 });
  }
  if (!authorized(request)) {
    return Response.json({ ok: false, error: "unauthorized" }, { status: 401 });
  }

  let urls: string[] | undefined;
  try {
    const body = (await request.json()) as { urls?: unknown };
    if (Array.isArray(body?.urls)) {
      urls = body.urls
        .filter((url): url is string => typeof url === "string" && /^https?:\/\//i.test(url))
        .slice(0, 10_000);
    }
  } catch {
    // بدنه‌ی خالی/غیر JSON یعنی «همه‌ی آدرس‌های sitemap».
  }

  const result =
    urls && urls.length > 0 ? await submitIndexNow(urls) : await submitSitemapToIndexNow();

  return Response.json(result, { status: result.ok ? 200 : 502 });
}
