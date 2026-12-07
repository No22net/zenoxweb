import { NextResponse } from "next/server";

import { rateLimit, tooMany } from "@/lib/rate-limit";
import { auditSso, clientSecretMatches, getSsoClient, revokeUserTokens } from "@/lib/zenox-id";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function basicAuth(request: Request): { clientId: string; secret: string } | null {
  const header = request.headers.get("authorization") ?? "";
  if (!header.toLowerCase().startsWith("basic ")) return null;
  try {
    const decoded = Buffer.from(header.slice(6).trim(), "base64").toString("utf8");
    const index = decoded.indexOf(":");
    if (index < 0) return null;
    return { clientId: decoded.slice(0, index), secret: decoded.slice(index + 1) };
  } catch {
    return null;
  }
}

/**
 * POST /id/logout — ابطال access tokenهای یک کاربر.
 *
 * ورودی: `{ sub }` با احراز کلاینت (Basic یا client_id/client_secret در body).
 * خروجی همیشه 200 است تا فراخوانی back-channel در کلاینت‌ها گیر نکند؛ خود
 * عملیات محدود به کاربر و کلاینت احرازشده است.
 */
/** سقف بدنه — این endpoint فقط `sub` و احراز کلاینت را می‌گیرد. */
const MAX_BODY_BYTES = 8 * 1024;
// شناسه‌ی کاربران UUID است، ولی نصب‌های قدیمی/داده‌های تست ممکن است شناسه‌ی
// کوتاه داشته باشند؛ الگوی امن (بدون فاصله/کاراکتر کنترلی) به‌جای UUID اجباری.
const SUB_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;

export async function POST(request: Request): Promise<NextResponse> {
  const limited = rateLimit(request, "sso-logout", 30);
  if (!limited.ok) return tooMany(limited);

  const declared = Number(request.headers.get("content-length") ?? "0");
  if (Number.isFinite(declared) && declared > MAX_BODY_BYTES) {
    return NextResponse.json(
      { ok: false, error: "body_too_large" },
      { status: 413, headers: { "cache-control": "no-store" } },
    );
  }

  const basic = basicAuth(request);
  let body: Record<string, string> = {};
  try {
    const text = await request.text();
    if (text.length > MAX_BODY_BYTES) {
      return NextResponse.json(
        { ok: false, error: "body_too_large" },
        { status: 413, headers: { "cache-control": "no-store" } },
      );
    }
    body = text ? (JSON.parse(text) as Record<string, string>) : {};
  } catch {
    body = {};
  }
  const clientId = (basic?.clientId ?? body.client_id ?? "").trim();
  const secret = basic?.secret ?? body.client_secret ?? "";
  const client = await getSsoClient(clientId).catch(() => null);
  if (!client || !clientSecretMatches(client, secret)) {
    return NextResponse.json({ ok: false }, { status: 401, headers: { "cache-control": "no-store" } });
  }
  const sub = (body.sub ?? "").trim();
  // `sub` همان UUID کاربر سایت است؛ مقدار آزاد نه (ورودی بزرگ/ناشناخته).
  if (sub && !SUB_PATTERN.test(sub)) {
    return NextResponse.json(
      { ok: false, error: "invalid_sub" },
      { status: 400, headers: { "cache-control": "no-store" } },
    );
  }
  if (sub) {
    await revokeUserTokens(sub, client.clientId).catch(() => undefined);
    await auditSso({
      clientId: client.clientId,
      userId: sub,
      event: "logout.revoked",
      request,
    });
  }
  return NextResponse.json({ ok: true }, { headers: { "cache-control": "no-store" } });
}
