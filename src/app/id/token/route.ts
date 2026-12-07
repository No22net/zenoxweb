import { NextResponse } from "next/server";

import { rateLimit, tooMany } from "@/lib/rate-limit";
import {
  accessTokenTtl,
  auditSso,
  clientSecretMatches,
  consumeAuthorizationCode,
  getSsoClient,
  isUserEligibleForClient,
  issueAccessToken,
  signIdToken,
  verifyPkce,
  zenoxIdIssuer,
} from "@/lib/zenox-id";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type TokenBody = Record<string, string>;

function jsonError(error: string, description: string, status = 400): NextResponse {
  return NextResponse.json(
    { error, error_description: description },
    { status, headers: { "cache-control": "no-store", pragma: "no-cache" } },
  );
}

/** سقف بدنه — این endpoint فقط چند فیلد کوتاه می‌گیرد؛ بدنه‌ی بزرگ رد می‌شود. */
const MAX_BODY_BYTES = 8 * 1024;

async function readBody(request: Request): Promise<TokenBody | null> {
  const declared = Number(request.headers.get("content-length") ?? "0");
  if (Number.isFinite(declared) && declared > MAX_BODY_BYTES) return null;

  let text: string;
  try {
    text = await request.text();
  } catch {
    return null;
  }
  if (text.length > MAX_BODY_BYTES) return null;

  const type = request.headers.get("content-type") ?? "";
  if (type.includes("application/x-www-form-urlencoded")) {
    return Object.fromEntries(new URLSearchParams(text).entries());
  }
  try {
    const parsed = JSON.parse(text) as Record<string, unknown>;
    return Object.fromEntries(
      Object.entries(parsed).map(([key, value]) => [key, typeof value === "string" ? value : ""]),
    );
  } catch {
    return {};
  }
}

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
 * POST /id/token — تبدیل کد یک‌بارمصرف به access_token.
 *
 * کلاینت‌ها confidential هستند: راز در body یا Basic، و PKCE هم اجباری است.
 * کد قبل از هر بررسی دیگری سوزانده می‌شود؛ درخواست تکراری هرگز موفق نمی‌شود.
 */
export async function POST(request: Request): Promise<NextResponse> {
  const limited = rateLimit(request, "sso-token", 60);
  if (!limited.ok) return tooMany(limited);

  const body = await readBody(request);
  if (!body) return jsonError("invalid_request", "بدنه‌ی درخواست بیش از حد بزرگ است.", 413);

  const basic = basicAuth(request);
  // RFC 6749: ارسال هم‌زمان Basic و client_secret در body یعنی دو روش
  // احراز متناقض — درخواست نامعتبر است، نه اینکه یکی را بی‌صدا انتخاب کنیم.
  if (basic && body.client_secret) {
    return jsonError("invalid_request", "دو روش احراز هویت هم‌زمان مجاز نیست.");
  }
  const clientId = (basic?.clientId ?? body.client_id ?? "").trim();
  const providedSecret = basic?.secret ?? body.client_secret ?? "";

  const client = await getSsoClient(clientId).catch(() => null);
  if (!client) return jsonError("invalid_client", "کلاینت یا راز آن معتبر نیست.", 401);
  if (!clientSecretMatches(client, providedSecret)) {
    await auditSso({ clientId: client.clientId, event: "token.bad_secret", request });
    return jsonError("invalid_client", "کلاینت یا راز آن معتبر نیست.", 401);
  }
  if (body.grant_type !== "authorization_code") {
    return jsonError("unsupported_grant_type", "فقط authorization_code پشتیبانی می‌شود.");
  }

  const code = (body.code ?? "").trim();
  const redirectUri = (body.redirect_uri ?? "").trim();
  const verifier = (body.code_verifier ?? "").trim();
  if (!code) return jsonError("invalid_request", "کد ورود لازم است.");
  if (code.length > 300 || redirectUri.length > 2000 || verifier.length > 200) {
    return jsonError("invalid_request", "طول فیلدهای درخواست بیش از حد مجاز است.");
  }

  // مصرف اتمیک با قید client_id و redirect_uri — کد برای کلاینت دیگری قابل
  // سوزاندن نیست (قبلاً هر دارندۀ راز یکی از کلاینت‌ها می‌توانست این کار را
  // بکند). PKCE بعد از مصرف بررسی می‌شود؛ شکست آن کد را باطل نگه می‌دارد
  // (رفتار استاندارد: کد یک‌بارمصرف است).
  const consumed = await consumeAuthorizationCode(code, client.clientId, redirectUri);
  if (!consumed) {
    await auditSso({ clientId: client.clientId, event: "token.invalid_code", request });
    return jsonError("invalid_grant", "کد ورود منقضی، مصرف‌شده یا متعلق به این کلاینت نیست.");
  }
  if (!verifyPkce(verifier, consumed.codeChallenge)) {
    await auditSso({ clientId: client.clientId, userId: consumed.userId, event: "token.bad_pkce", request });
    return jsonError("invalid_grant", "کد تأیید PKCE معتبر نیست.");
  }

  // کاربر ممکن است در فاصله‌ی authorize تا همین لحظه غیرفعال یا نقشش عوض
  // شده باشد؛ بدون این چک توکن ۱۰ دقیقه‌ای برای حساب غیرفعال صادر می‌شد.
  if (!(await isUserEligibleForClient(consumed.userId, client))) {
    await auditSso({
      clientId: client.clientId,
      userId: consumed.userId,
      event: "token.user_ineligible",
      request,
    });
    return jsonError("invalid_grant", "این حساب برای ورود به پنل انتخاب‌شده مجاز نیست.");
  }

  try {
    const accessToken = await issueAccessToken({
      clientId: client.clientId,
      userId: consumed.userId,
      scope: consumed.scope,
    });
    const now = Math.floor(Date.now() / 1000);
    const idToken = signIdToken(client.secret, {
      iss: zenoxIdIssuer(),
      sub: consumed.userId,
      aud: client.clientId,
      iat: now,
      exp: now + accessTokenTtl(),
      scope: consumed.scope,
      ...(consumed.nonce ? { nonce: consumed.nonce } : {}),
    });
    await auditSso({ clientId: client.clientId, userId: consumed.userId, event: "token.issued", request });
    return NextResponse.json(
      {
        access_token: accessToken,
        token_type: "Bearer",
        expires_in: accessTokenTtl(),
        scope: consumed.scope,
        id_token: idToken,
      },
      { headers: { "cache-control": "no-store", pragma: "no-cache" } },
    );
  } catch (error) {
    console.error("[zenox-id] token failed", error instanceof Error ? error.message : error);
    return jsonError("server_error", "صدور توکن ورود ناموفق بود.", 500);
  }
}
