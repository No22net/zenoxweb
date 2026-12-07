/**
 * Zenox ID — لایهٔ هویت مشترک سایت اصلی و زنوکس کنترل.
 *
 * سایت اصلی مرجع هویت است: کاربر با همان نشست فعلی (`zenox_session`) وارد
 * `/id/authorize` می‌شود، یک کد یک‌بارمصرف می‌گیرد و کلاینت (کنترل) آن کد
 * را در `/id/token` با راز خودش + PKCE عوض می‌کند. هیچ رمز کاربری بین پنل‌ها
 * جابه‌جا نمی‌شود و هیچ کوکی مشترکی بین دامنه‌ها لازم نیست.
 *
 * راز کلاینت‌ها در env می‌ماند (نه دیتابیس)؛ جدول `sso_clients` فقط دامنه‌های
 * مجاز برگشت و نقش‌های مجاز را نگه می‌دارد. کد/توکن‌ها فقط به‌صورت hash
 * ذخیره می‌شوند تا خواندن دیتابیس هم به ورود قابل‌استفاده تبدیل نشود.
 */

import {
  createHash,
  createHmac,
  randomBytes,
  randomUUID,
  timingSafeEqual,
} from "node:crypto";

import { pool } from "@/db";
import { ensureSchema } from "@/lib/migrate";
import { CONTROL_URL, canonicalOrigin } from "@/lib/ecosystem-urls";
import { clientIpFromHeaders } from "@/lib/rate-limit";

export { CONTROL_URL };

// زنوکس بکلینک ورود پیامکی مستقل دارد و به Zenox ID وصل نیست؛ عمداً کلاینتی
// برایش ساخته نمی‌شود تا هیچ ادعای SSO در سایت یا پنل نداشته باشیم.
export const SSO_CLIENT_IDS = ["control"] as const;
export type SsoClientId = (typeof SSO_CLIENT_IDS)[number];

export type SsoClient = {
  clientId: SsoClientId;
  name: string;
  secret: string;
  redirectUris: string[];
  allowedRoles: string[];
};

export type SsoTokenClaims = {
  clientId: SsoClientId;
  userId: string;
  scope: string;
};

const CODE_TTL_SECONDS = 60;
const ACCESS_TTL_SECONDS = 10 * 60;

/** آدرس عمومی خود سایت اصلی — مبنای `iss` و discovery. */
export function zenoxIdIssuer(): string {
  return canonicalOrigin(
    process.env.ZENOX_ID_ISSUER || process.env.NEXT_PUBLIC_SITE_URL,
    "https://zenoxweb.ir",
  );
}

function clientDefinitions(): Record<SsoClientId, Omit<SsoClient, "secret">> {
  return {
    control: {
      clientId: "control",
      name: "زنوکس کنترل",
      redirectUris: [
        process.env.ZENOX_ID_CONTROL_REDIRECT_URI?.trim() ||
          `${CONTROL_URL}/api/auth/zenox/callback`,
      ].filter(Boolean),
      allowedRoles: ["CUSTOMER"],
    },
  };
}

function clientSecret(_clientId: SsoClientId): string {
  return (process.env.ZENOX_ID_CONTROL_SECRET ?? "").trim();
}

/** آیا راز کلاینت به‌اندازهٔ کافی تنظیم شده است؟ (بدون لو دادن مقدار) */
export function isSsoClientConfigured(clientId: SsoClientId): boolean {
  return clientSecret(clientId).length >= 32;
}let clientsSeeded = false;

/** ردیف کلاینت را از env می‌سازد/به‌روز می‌کند؛ enabled را دست نمی‌زند. */
async function ensureClientRows(): Promise<void> {
  if (clientsSeeded) return;
  await ensureSchema();
  const defs = clientDefinitions();
  for (const clientId of SSO_CLIENT_IDS) {
    const def = defs[clientId];
    await pool.query(
      `insert into sso_clients (client_id, name, redirect_uris, allowed_roles, enabled, updated_at)
       values ($1, $2, $3::jsonb, $4::jsonb, true, now())
       on conflict (client_id) do update set
         name = excluded.name,
         redirect_uris = excluded.redirect_uris,
         allowed_roles = excluded.allowed_roles,
         updated_at = now()`,
      [clientId, def.name, JSON.stringify(def.redirectUris), JSON.stringify(def.allowedRoles)],
    );
  }
  clientsSeeded = true;
}

export async function getSsoClient(clientId: string): Promise<SsoClient | null> {
  if (!SSO_CLIENT_IDS.includes(clientId as SsoClientId)) return null;
  const id = clientId as SsoClientId;
  const secret = clientSecret(id);
  if (secret.length < 32) return null;
  await ensureClientRows();
  const result = await pool.query<{
    name: string;
    redirect_uris: unknown;
    allowed_roles: unknown;
    enabled: boolean;
  }>(
    `select name, redirect_uris, allowed_roles, enabled from sso_clients where client_id = $1`,
    [id],
  );
  const row = result.rows[0];
  if (!row || row.enabled === false) return null;
  return {
    clientId: id,
    name: row.name || clientDefinitions()[id].name,
    secret,
    redirectUris: Array.isArray(row.redirect_uris)
      ? row.redirect_uris.filter((entry): entry is string => typeof entry === "string")
      : [],
    allowedRoles: Array.isArray(row.allowed_roles)
      ? row.allowed_roles.filter((entry): entry is string => typeof entry === "string")
      : ["CUSTOMER"],
  };
}

/** تطابق دقیق redirect؛ در تولید فقط https مجاز است. */
export function isAllowedRedirect(client: SsoClient, value: string): boolean {
  const raw = (value ?? "").trim();
  if (!raw || raw.length > 2000) return false;
  if (!client.redirectUris.includes(raw)) return false;
  try {
    const url = new URL(raw);
    if (url.protocol === "https:") return true;
    // http فقط برای localhost. Docker تست محلی با NODE_ENV=production اجرا
    // می‌شود، پس یک opt-in صریح لازم است؛ این پرچم روی دامنهٔ عمومی هیچ اثری
    // ندارد چون hostname همچنان باید localhost/127.0.0.1 باشد.
    const localHttpAllowed =
      process.env.NODE_ENV !== "production" || process.env.ZENOX_ID_ALLOW_LOCALHOST === "true";
    return (
      localHttpAllowed &&
      url.protocol === "http:" &&
      (url.hostname === "localhost" || url.hostname === "127.0.0.1" || url.hostname === "[::1]")
    );
  } catch {
    return false;
  }
}

export function sha256(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

function b64url(value: string): string {
  return Buffer.from(value).toString("base64url");
}

function safeEqual(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

export function randomToken(prefix: string): string {
  return `${prefix}_${randomBytes(32).toString("base64url")}`;
}

export async function createAuthorizationCode(input: {
  clientId: SsoClientId;
  userId: string;
  redirectUri: string;
  codeChallenge: string;
  scope: string;
  /** nonce اختیاری OIDC — حداکثر ۵۱۲ کاراکتر، در authorize اعتبارسنجی می‌شود. */
  nonce?: string;
}): Promise<string> {
  await ensureSchema();
  const code = randomToken("zxc");
  await pool.query(
    `insert into sso_codes (code_hash, client_id, user_id, redirect_uri, code_challenge, nonce, scope, expires_at)
     values ($1, $2, $3, $4, $5, $6, $7, now() + ($8 || ' seconds')::interval)`,
    [
      sha256(code),
      input.clientId,
      input.userId,
      input.redirectUri,
      input.codeChallenge,
      (input.nonce ?? "").slice(0, 512),
      input.scope,
      String(CODE_TTL_SECONDS),
    ],
  );
  // پاک‌سازی فرصت‌طلبانه؛ جدول هرگز بی‌نهایت رشد نمی‌کند.
  await pool.query("delete from sso_codes where expires_at < now() - interval '1 day'").catch(() => undefined);
  return code;
}

export type ConsumedCode = {
  userId: string;
  clientId: string;
  redirectUri: string;
  codeChallenge: string;
  scope: string;
  nonce: string;
};

/**
 * مصرف اتمیک کد؛ replay، کد منقضی، یا کد صادرشده برای کلاینت/redirect دیگر
 * null می‌دهد.
 *
 * نکته‌ی امنیتی (نسخه ۳.۲.۲): قید `client_id` و `redirect_uri` داخل همان
 * UPDATE است، نه بعد از آن. قبلاً هر کلاینتی با دانستن کد می‌توانست کدِ
 * کلاینت دیگر را بسوزاند (cross-client DoS) چون مصرف فقط به hash وابسته بود.
 */
export async function consumeAuthorizationCode(
  code: string,
  clientId: string,
  redirectUri: string,
): Promise<ConsumedCode | null> {
  if (!code || code.length > 300) return null;
  if (!clientId || !redirectUri) return null;
  await ensureSchema();
  const result = await pool.query<{
    user_id: string;
    client_id: string;
    redirect_uri: string;
    code_challenge: string;
    scope: string;
    nonce: string;
  }>(
    `update sso_codes set used_at = now()
      where code_hash = $1 and client_id = $2 and redirect_uri = $3
        and used_at is null and expires_at > now()
      returning user_id, client_id, redirect_uri, code_challenge, scope, nonce`,
    [sha256(code), clientId, redirectUri],
  );
  const row = result.rows[0];
  if (!row) return null;
  return {
    userId: row.user_id,
    clientId: row.client_id,
    redirectUri: row.redirect_uri,
    codeChallenge: row.code_challenge,
    scope: row.scope,
    nonce: row.nonce ?? "",
  };
}

/** PKCE S256 — verifier خام هرگز ذخیره نمی‌شود. */
export function verifyPkce(verifier: string, challenge: string): boolean {
  const value = (verifier ?? "").trim();
  if (!/^[A-Za-z0-9\-._~]{43,128}$/.test(value)) return false;
  const computed = createHash("sha256").update(value).digest("base64url");
  return safeEqual(computed, challenge.trim());
}

export function clientSecretMatches(client: SsoClient, provided: string): boolean {
  return safeEqual(client.secret, (provided ?? "").trim());
}

export async function issueAccessToken(input: {
  clientId: SsoClientId;
  userId: string;
  scope: string;
}): Promise<string> {
  await ensureSchema();
  const token = randomToken("zxa");
  await pool.query(
    `insert into sso_access_tokens (token_hash, client_id, user_id, scope, expires_at)
     values ($1, $2, $3, $4, now() + ($5 || ' seconds')::interval)`,
    [sha256(token), input.clientId, input.userId, input.scope, String(ACCESS_TTL_SECONDS)],
  );
  await pool.query("delete from sso_access_tokens where expires_at < now() - interval '1 day'").catch(() => undefined);
  return token;
}

export async function resolveAccessToken(token: string): Promise<
  | (SsoTokenClaims & {
      email: string;
      name: string;
      phone: string | null;
      role: string;
      emailVerified: boolean;
      isActive: boolean;
    })
  | null
> {
  if (!token || token.length > 300) return null;
  await ensureSchema();
  const result = await pool.query<{
    client_id: string;
    user_id: string;
    scope: string;
    email: string;
    name: string;
    phone: string | null;
    role: string;
    email_verified: boolean;
    is_active: boolean;
  }>(
    // کلاینت غیرفعال یعنی همه‌ی توکن‌های قبلی‌اش هم بی‌اعتبارند — وگرنه
    // خاموش‌کردن کلاینت کنترل تا ۱۰ دقیقه هیچ اثری نداشت.
    `select t.client_id, t.user_id, t.scope, u.email, u.name, u.phone, u.role,
            u.email_verified, u.is_active
       from sso_access_tokens t
       join users u on u.id = t.user_id
       join sso_clients c on c.client_id = t.client_id and c.enabled = true
      where t.token_hash = $1 and t.expires_at > now()
      limit 1`,
    [sha256(token)],
  );
  const row = result.rows[0];
  if (!row) return null;
  return {
    clientId: row.client_id as SsoClientId,
    userId: row.user_id,
    scope: row.scope,
    email: row.email,
    name: row.name,
    phone: row.phone,
    role: row.role,
    emailVerified: Boolean(row.email_verified),
    isActive: row.is_active,
  };
}

/**
 * آیا این کاربر هنوز مجاز است برای این کلاینت توکن بگیرد؟
 *
 * authorize فقط یک‌بار (حداکثر ۶۰ ثانیه قبل) نقش/فعال‌بودن را دیده است؛
 * اگر در همین فاصله کاربر غیرفعال یا نقشش عوض شود، صدور توکن باید متوقف
 * شود — نه اینکه کلاینت ۱۰ دقیقه با `sub` غیرفعال کار کند.
 */
export async function isUserEligibleForClient(
  userId: string,
  client: SsoClient,
): Promise<boolean> {
  await ensureSchema();
  const result = await pool.query<{ role: string; is_active: boolean }>(
    `select role, is_active from users where id = $1 limit 1`,
    [userId],
  );
  const row = result.rows[0];
  if (!row || !row.is_active) return false;
  return client.allowedRoles.includes(row.role);
}

/** id_token امضاشده با راز همان کلاینت (HS256) — کلاینت می‌تواند محلی بررسی کند. */
export function signIdToken(
  clientSecret: string,
  payload: Record<string, unknown>,
): string {
  const head = b64url(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const body = b64url(JSON.stringify(payload));
  const data = `${head}.${body}`;
  const sig = createHmac("sha256", clientSecret).update(data).digest("base64url");
  return `${data}.${sig}`;
}

export function accessTokenTtl(): number {
  return ACCESS_TTL_SECONDS;
}

/**
 * خروج سراسری: به کلاینت‌ها خبر می‌دهد نشست‌های این کاربر را باطل کنند.
 *
 * فراخوانی از `after()` انجام می‌شود تا خروج کاربر منتظر شبکه نماند؛ خطای هر
 * کلاینت هم روی بقیه اثر ندارد. امضا با راز همان کلاینت است تا یک کلاینت
 * نتواند برای دیگری پیام خروج بفرستد.
 */
export async function notifyClientLogout(userId: string): Promise<void> {
  const timestamp = String(Math.floor(Date.now() / 1000));
  const targets: { clientId: SsoClientId; url: string }[] = [
    { clientId: "control", url: `${CONTROL_URL}/api/auth/zenox/logout` },
  ];
  await Promise.allSettled(
    targets
      .filter((target) => isSsoClientConfigured(target.clientId))
      .map(async (target) => {
        const signature = createHmac("sha256", clientSecret(target.clientId))
          .update(`${timestamp}.${userId}`)
          .digest("hex");
        await fetch(target.url, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ sub: userId, timestamp, signature }),
          signal: AbortSignal.timeout(5_000),
        });
      }),
  );
}

export async function revokeUserTokens(userId: string, clientId?: string): Promise<void> {
  await ensureSchema();
  if (clientId) {
    await pool.query("delete from sso_access_tokens where user_id = $1 and client_id = $2", [
      userId,
      clientId,
    ]);
  } else {
    await pool.query("delete from sso_access_tokens where user_id = $1", [userId]);
  }
}

/**
 * IP حسابرسی را به شکل قابل‌اعتماد نرمال می‌کند.
 * `x-forwarded-for` توسط کلاینت قابل جعل است؛ این تابع فقط شکل IPv4-mapped و
 * پورت را یکسان می‌کند تا رکوردها قابل مقایسه بمانند (هرگز مبنای تصمیم امنیتی
 * نیست — تصمیم‌ها بر اساس توکن/راز/نشست گرفته می‌شوند).
 */
function normalizeAuditIp(raw: string): string {
  let ip = raw.trim();
  if (!ip) return "";
  if (ip.startsWith("[")) {
    const end = ip.indexOf("]");
    ip = end === -1 ? ip.slice(1) : ip.slice(1, end);
  } else if ((ip.match(/:/g) || []).length <= 1) {
    const colon = ip.lastIndexOf(":");
    if (colon > 0 && /^\d+$/.test(ip.slice(colon + 1))) ip = ip.slice(0, colon);
  }
  const mapped = /^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/i.exec(ip);
  return (mapped ? mapped[1] : ip).slice(0, 100);
}

/** پاک‌سازی دوره‌ای حسابرسی — حداکثر هر ۶ ساعت، نه در هر نوشتن. */
let lastAuditCleanup = 0;

function cleanupAuditIfDue(): void {
  const now = Date.now();
  if (now - lastAuditCleanup < 6 * 60 * 60 * 1000) return;
  lastAuditCleanup = now;
  void pool
    .query("delete from sso_audit where created_at < now() - interval '90 days'")
    .catch(() => undefined);
}

export async function auditSso(input: {
  clientId: string;
  userId?: string | null;
  event: string;
  request?: Request;
}): Promise<void> {
  try {
    cleanupAuditIfDue();
    const headers = input.request?.headers;
    // همان helper مشترک؛ قبلاً اولین XFF خوانده می‌شد که هم قابل جعل بود و هم
    // پشت CDN، IP لبه را در sso_audit ثبت می‌کرد.
    const ip = normalizeAuditIp(headers ? clientIpFromHeaders(headers) : "");
    const ua = (headers?.get("user-agent") ?? "").slice(0, 300);
    await pool.query(
      `insert into sso_audit (id, client_id, user_id, event, ip, user_agent)
       values ($1, $2, $3, $4, $5, $6)`,
      [randomUUID(), input.clientId.slice(0, 40), input.userId ?? null, input.event.slice(0, 80), ip, ua],
    );
  } catch {
    // حسابرسی هرگز جریان ورود را نمی‌شکند.
  }
}

export function openidConfiguration(): Record<string, unknown> {
  const issuer = zenoxIdIssuer();
  return {
    issuer,
    authorization_endpoint: `${issuer}/id/authorize`,
    token_endpoint: `${issuer}/id/token`,
    userinfo_endpoint: `${issuer}/id/userinfo`,
    // خروج فقط back-channel است (POST با احراز کلاینت)؛ اعلام
    // end_session_endpoint به سبک OIDC کلاینت را به GET اشتباه می‌فرستاد.
    response_types_supported: ["code"],
    grant_types_supported: ["authorization_code"],
    token_endpoint_auth_methods_supported: ["client_secret_basic", "client_secret_post"],
    code_challenge_methods_supported: ["S256"],
    scopes_supported: ["openid", "profile", "email"],
    claims_supported: ["sub", "email", "email_verified", "name", "phone_number", "role", "nonce"],
  };
}
