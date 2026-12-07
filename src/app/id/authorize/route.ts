import { NextResponse } from "next/server";

import { getCurrentUser } from "@/lib/auth";
import { rateLimit, tooMany } from "@/lib/rate-limit";
import {
  auditSso,
  createAuthorizationCode,
  getSsoClient,
  isAllowedRedirect,
  zenoxIdIssuer,
} from "@/lib/zenox-id";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const SCOPE = "openid profile email";

function htmlError(status: number, title: string, detail: string): NextResponse {
  return new NextResponse(
    `<!doctype html><html lang="fa" dir="rtl"><meta charset="utf-8"><title>${title}</title>` +
      `<body style="font-family:system-ui;background:#0b0b0f;color:#eee;padding:48px;line-height:2">` +
      `<h1 style="font-size:20px">${title}</h1><p style="color:#aaa">${detail}</p></body></html>`,
    { status, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } },
  );
}

/** کد یک‌بارمصرف نباید در هیچ کشی بماند — حتی اگر matcher پروکسی عوض شود. */
const NO_STORE = { "cache-control": "no-store, no-cache, must-revalidate" } as const;

function errorRedirect(redirectUri: string, state: string, error: string): NextResponse {
  try {
    const url = new URL(redirectUri);
    url.searchParams.set("error", error);
    if (state) url.searchParams.set("state", state);
    return NextResponse.redirect(url, { status: 307, headers: NO_STORE });
  } catch {
    return htmlError(400, "درخواست ورود نامعتبر است", "آدرس بازگشت معتبر نیست.");
  }
}

/**
 * GET /id/authorize — نقطهٔ شروع SSO.
 *
 * اگر کاربر وارد نشده باشد، به `/login?next=…` می‌رود و بعد از ورود دقیقاً به
 * همین مسیر برمی‌گردد. کد فقط برای مشتری فعال صادر می‌شود؛ کارکنان از مسیر
 * کنترل/CRM رد می‌شوند چون آن دو پنل ورود محلی خودشان را دارند.
 */
export async function GET(request: Request): Promise<NextResponse> {
  const limited = rateLimit(request, "sso-authorize", 120);
  if (!limited.ok) return tooMany(limited);

  const url = new URL(request.url);
  const clientId = (url.searchParams.get("client_id") ?? "").trim();
  const client = await getSsoClient(clientId).catch(() => null);
  if (!client) {
    return htmlError(400, "کلاینت ناشناخته است", "این درخواست ورود برای هیچ پنل فعالی ثبت نشده است.");
  }

  const redirectUri = (url.searchParams.get("redirect_uri") ?? "").trim();
  const state = (url.searchParams.get("state") ?? "").trim();
  if (!isAllowedRedirect(client, redirectUri)) {
    return htmlError(400, "آدرس بازگشت مجاز نیست", "redirect_uri با دامنهٔ ثبت‌شدهٔ این کلاینت یکی نیست.");
  }
  if (!state || state.length > 512) {
    return errorRedirect(redirectUri, state, "invalid_state");
  }
  if (url.searchParams.get("response_type") !== "code") {
    return errorRedirect(redirectUri, state, "unsupported_response_type");
  }

  const codeChallenge = (url.searchParams.get("code_challenge") ?? "").trim();
  const method = url.searchParams.get("code_challenge_method");
  if (method !== "S256" || !/^[A-Za-z0-9\-._~]{43,128}$/.test(codeChallenge)) {
    return errorRedirect(redirectUri, state, "invalid_request");
  }

  // nonce اختیاری OIDC — فقط چاپ‌پذیر/بدون کاراکتر کنترلی و حداکثر ۵۱۲
  // کاراکتر؛ همان مقدار در id_token برمی‌گردد تا کلاینت replay را تشخیص دهد.
  const nonce = (url.searchParams.get("nonce") ?? "").trim();
  if (nonce.length > 512 || /[\u0000-\u001f\u007f]/.test(nonce)) {
    return errorRedirect(redirectUri, state, "invalid_request");
  }

  const user = await getCurrentUser();
  if (!user) {
    // مبدأ باید آدرس عمومی Zenox ID باشد، نه Origin درخواست: داخل کانتینر
    // درخواست روی 0.0.0.0 می‌آید و ریدایرکت به آن در مرورگر نامعتبر است.
    const login = new URL("/login", zenoxIdIssuer());
    login.searchParams.set("next", `${url.pathname}${url.search}`);
    return NextResponse.redirect(login, { status: 307, headers: NO_STORE });
  }

  if (!client.allowedRoles.includes(user.role)) {
    await auditSso({ clientId: client.clientId, userId: user.id, event: "authorize.denied", request });
    return errorRedirect(redirectUri, state, "access_denied");
  }

  try {
    const scopeRaw = (url.searchParams.get("scope") ?? SCOPE)
      .split(/\s+/)
      .filter((entry) => ["openid", "profile", "email"].includes(entry));
    const scope = scopeRaw.includes("openid") ? scopeRaw.join(" ") : `openid ${scopeRaw.join(" ")}`.trim();
    const code = await createAuthorizationCode({
      clientId: client.clientId,
      userId: user.id,
      redirectUri,
      codeChallenge,
      nonce,
      scope,
    });
    await auditSso({ clientId: client.clientId, userId: user.id, event: "authorize.issued", request });

    const target = new URL(redirectUri);
    target.searchParams.set("code", code);
    target.searchParams.set("state", state);
    return NextResponse.redirect(target, { status: 307, headers: NO_STORE });
  } catch (error) {
    console.error("[zenox-id] authorize failed", error instanceof Error ? error.message : error);
    return errorRedirect(redirectUri, state, "server_error");
  }
}
