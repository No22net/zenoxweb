import { createHash, createHmac, randomBytes, randomUUID, scryptSync, timingSafeEqual } from "node:crypto";
import { cache } from "react";
import { cookies, headers } from "next/headers";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { users } from "@/db/schema";
import { type AdminPermission, hasAdminPermission, sanitizePermissions } from "@/lib/permissions";

export type Role = "OWNER" | "ADMIN" | "SUPPORT" | "CUSTOMER";

export type SessionUser = {
  id: string;
  name: string;
  /** نسخه ۳.۷ — اسم مستعار/پروفایل عمومی (خالی = name نمایش داده شود). */
  nickname: string;
  jobTitle: string;
  bio: string;
  avatar: string;
  email: string;
  /** نسخه ۳.۶ — کاربر تازه‌ی گوگل قبل از تکمیل شماره، phone = null دارد. */
  phone: string | null;
  role: Role;
  phoneVerified: boolean;
  emailVerified: boolean;
  /** انصراف از پیامک تبلیغاتی — پیامک تراکنشی/OTP را تحت تأثیر قرار نمی‌دهد. */
  smsMarketingOptOut: boolean;
  /** فقط برای role=ADMIN معنا دارد؛ برای OWNER/CUSTOMER همیشه خالی است (OWNER نیازی ندارد چون به‌طور کامل دسترسی دارد). */
  permissions: AdminPermission[];
};

const COOKIE_NAME = "zenox_session";

/**
 * کوکی همراه سشن — «نشان من‌بودن HTML» (رفع باگ امنیتی لاگین مشترک روی یک IP).
 *
 * مشکل: وقتی یک لایه‌ی کش (کلودفلیر Cache Everything، کش صفحه‌ی 1Panel و...)
 * HTML صفحه‌ی لاگین‌شده‌ی کاربر A را کش کند، مرورگر کاربر B (مثلاً از همان
 * شبکه‌ی مودم) همان HTML را می‌بیند — یعنی به‌ظاهر «با ورود من، حساب کاربر
 * دیگری روی همه‌ی دستگاه‌های شبکه باز شده». سشن واقعی (کوکی httpOnly) هرگز
 * بین دستگاه‌ها منتقل نمی‌شود؛ مشکل صرفاً HTML کش‌شده است.
 *
 * راه‌حل چندلایه‌ی این نسخه:
 *  ۱) هدرهای سخت ضدکش در proxy.ts + next.config.ts (لایه‌ی پیش‌گیرانه)
 *  ۲) این کوکی hint: مقدارش فقط یک هش کوتاه از id کاربر است (نه خود id، نه
 *     هیچ داده‌ی حساسی) و در root layout به‌صورت data-attribute رندر می‌شود.
 *     CacheGuard (کامپوننت کلاینت) مقدار کوکی را با آن مقایسه می‌کند؛ اگر
 *     HTML کاربر دیگری رسیده باشد، صفحه یک‌بار hard-reload می‌شود تا نسخه‌ی
 *     درست از سرور سرو شود (لایه‌ی خود-ترمیم برای وقتی که لایه‌ی کش اشتباه
 *     پیکربندی شده باشد).
 */
export const UID_HINT_COOKIE = "zenox_uid_hint";

/** هش کوتاه و یک‌طرفه‌ی id کاربر برای کوکی hint — قابل‌تطبیق، غیرحساس. */
export function userIdHint(userId: string): string {
  return createHmac("sha256", SECRET).update(`uid-hint:${userId}`).digest("hex").slice(0, 16);
}

/** حداقل طول راز نشست — کمتر از این، شکستن امضای HMAC عملی است. */
export const MIN_AUTH_SECRET_LENGTH = 32;

/**
 * هش SHA-256 رازهایی که در فایل نمونه/بسته‌ی منتشرشده لو رفته‌اند.
 *
 * نسخه ۳.۲.۲ — در `.env.example` و بسته‌ی `deliverables` یک AUTH_SECRET
 * واقعی منتشر شده بود؛ همان مقدار در `.env` سرور هم بود. با آن راز، هر کسی
 * می‌توانست کوکی سشن جعل کند و کد OTP را آفلاین بشمارد. خودِ مقدار عمداً
 * این‌جا نوشته نمی‌شود (تا دوباره در سورس کپی نشود)؛ فقط هش آن برای
 * مقایسه نگه داشته می‌شود. اگر سروری با این مقدار بالا بیاید، اجرا متوقف
 * می‌شود تا مالک آن را بچرخاند.
 */
const COMPROMISED_AUTH_SECRET_SHA256 = new Set([
  "7d70d779d456ee1e989a927aceb373144106aa1b19be8716ce5ba70817e732f4",
]);

function assertUsableAuthSecret(secret: string): string {
  const value = secret.trim();
  if (value.length < MIN_AUTH_SECRET_LENGTH) {
    throw new Error(
      `AUTH_SECRET باید حداقل ${MIN_AUTH_SECRET_LENGTH} کاراکتر باشد. یک مقدار تصادفی بسازید: openssl rand -hex 32`,
    );
  }
  const digest = createHash("sha256").update(value, "utf8").digest("hex");
  if (COMPROMISED_AUTH_SECRET_SHA256.has(digest)) {
    throw new Error(
      "AUTH_SECRET همان مقدار منتشرشده در .env.example/بسته‌ی قبلی است و امن نیست. " +
        "برای جلوگیری از جعل سشن و شکستن OTP، آن را با یک مقدار تازه عوض کنید: openssl rand -hex 32",
    );
  }
  return value;
}

function resolveAuthSecret(): string {
  // NEXT_PHASE را خود Next.js فقط در زمان build برابر
  // "phase-production-build" ست می‌کند (در سرور واقعی هنگام `node server.js`
  // این متغیر وجود ندارد). این فایل هم مثل src/db/index.ts در زنجیره‌ی
  // importهای layout ریشه قرار دارد، پس حتی در روت‌های force-dynamic هم در
  // زمان build یک‌بار اجرا می‌شود. throw کردن این‌جا در زمان build (که
  // AUTH_SECRET واقعی هنوز در دسترس نیست) باعث شکست کل `next build` می‌شود.
  if (process.env.NEXT_PHASE === "phase-production-build") {
    return "zenoxweb-build-phase-placeholder-not-used-at-runtime";
  }

  const secret = process.env.AUTH_SECRET || process.env.NEXTAUTH_SECRET;
  if (secret) return assertUsableAuthSecret(secret);

  if (process.env.NODE_ENV === "production") {
    // در پروداکشن (سرور واقعی) هرگز نباید بدون AUTH_SECRET اجرا شود؛ در غیر
    // این صورت هرکسی که این مقدار پیش‌فرض را بداند می‌تواند توکن ورود جعل
    // کند و وارد حساب هر کاربری شود.
    throw new Error(
      "AUTH_SECRET تنظیم نشده است. قبل از اجرای پروداکشن، یک مقدار تصادفی و طولانی برای AUTH_SECRET در .env تنظیم کنید.",
    );
  }
  return "zenoxweb-dev-secret-do-not-use-in-production";
}

/** همان راز مؤثر نشست — برای OTP/توکن‌های امضاشده، تا همه یک منبع داشته باشند. */
export function resolveSessionSecret(): string {
  return resolveAuthSecret();
}

const SECRET = resolveAuthSecret();

/* ────────────────────────── رمز عبور ──────────────────────────
 * نسخه ۳.۴ — هش نسخه‌دار و قوی‌تر.
 *
 * قبلاً با پیش‌فرض Node (N=16384) هش می‌شد. N همان هزینه‌ی حافظه/زمان است و
 * مقدار پیش‌فرض Node پایین‌تر از توصیه‌ی OWASP (2^17) است. حالا:
 *   scrypt$1$<N>$<r>$<p>$<salt>$<hash>
 * با N=65536، r=8، p=1 → هر هش ۶۴ مگابایت حافظه می‌خواهد و شکستن آفلاین را
 * چند برابر گران‌تر می‌کند.
 *
 * هش‌های قدیمی (قالب `salt:hash`) همچنان معتبر می‌مانند و در اولین ورود موفق،
 * با `needsRehash` بی‌صدا به قالب تازه ارتقا می‌یابند — یعنی هیچ کاربری بعد از
 * این تغییر قفل نمی‌شود.
 */
const SCRYPT_N = 65536;
const SCRYPT_R = 8;
const SCRYPT_P = 1;
const SCRYPT_KEYLEN = 64;
/** حافظه‌ی مجاز برای scrypt؛ باید از 128*N*r بیشتر باشد (~۶۴MB + سربار). */
const SCRYPT_MAXMEM = 128 * 1024 * 1024;
/** پارامترهای قالب قدیمی (پیش‌فرض Node) — فقط برای تأیید هش‌های موجود. */
const LEGACY_N = 16384;

/**
 * سقف طول رمز ورودی. scrypt عمداً کند است؛ بدون سقف، یک رشته‌ی چندمگابایتی
 * (که با bodySizeLimit پیش‌فرض ۱MB هم جا می‌شود) می‌تواند CPU سرور را بخورد.
 * در لایه‌ی اکشن‌ها همین عدد پیام خطای فارسی هم می‌دهد.
 */
export const MAX_PASSWORD_LENGTH = 200;
/** حداقل طول رمز جدید (مطابق سیاست فعلی سایت). */
export const MIN_PASSWORD_LENGTH = 8;

type ParsedHash = { n: number; r: number; p: number; salt: string; hash: string };

function runScrypt(password: string, salt: string, n: number, r: number, p: number, keylen: number): Buffer {
  return scryptSync(password, salt, keylen, { N: n, r, p, maxmem: SCRYPT_MAXMEM });
}

function parseHash(stored: string): ParsedHash | null {
  // قالب تازه: scrypt$1$N$r$p$salt$hash
  if (stored.startsWith("scrypt$")) {
    const parts = stored.split("$");
    if (parts.length !== 7) return null;
    const [, , n, r, p, salt, hash] = parts;
    const nums = [Number(n), Number(r), Number(p)];
    if (nums.some((v) => !Number.isFinite(v) || v <= 0)) return null;
    if (!/^[0-9a-f]{16,}$/i.test(salt) || !/^[0-9a-f]{32,}$/i.test(hash)) return null;
    return { n: nums[0], r: nums[1], p: nums[2], salt, hash };
  }
  // قالب قدیمی: <salt>:<hash> با پارامترهای پیش‌فرض Node
  if (stored.includes(":")) {
    const [salt, hash] = stored.split(":");
    if (!salt || !hash) return null;
    return { n: LEGACY_N, r: 8, p: 1, salt, hash };
  }
  return null;
}

export function hashPassword(password: string): string {
  const salt = randomBytes(16).toString("hex");
  const hash = runScrypt(password.slice(0, MAX_PASSWORD_LENGTH), salt, SCRYPT_N, SCRYPT_R, SCRYPT_P, SCRYPT_KEYLEN).toString("hex");
  return `scrypt$1$${SCRYPT_N}$${SCRYPT_R}$${SCRYPT_P}$${salt}$${hash}`;
}

export function verifyPassword(password: string, stored: string | null): boolean {
  if (!stored) return false;
  const parsed = parseHash(stored);
  if (!parsed) return false;
  try {
    const candidate = runScrypt(
      password.slice(0, MAX_PASSWORD_LENGTH),
      parsed.salt,
      parsed.n,
      parsed.r,
      parsed.p,
      parsed.hash.length / 2,
    );
    const original = Buffer.from(parsed.hash, "hex");
    if (candidate.length !== original.length) return false;
    return timingSafeEqual(candidate, original);
  } catch {
    return false;
  }
}

/**
 * آیا هش ذخیره‌شده قدیمی/ضعیف‌تر از پارامترهای فعلی است؟ (پس از ورود موفق،
 * دوباره هش می‌شود — مهاجرت تدریجی و بدون قطعی.)
 */
export function needsRehash(stored: string | null): boolean {
  if (!stored) return false;
  const parsed = parseHash(stored);
  if (!parsed) return true;
  return (
    !stored.startsWith("scrypt$") ||
    parsed.n < SCRYPT_N ||
    parsed.r < SCRYPT_R ||
    parsed.p < SCRYPT_P ||
    parsed.salt.length < 32 ||
    parsed.hash.length < 128
  );
}

/**
 * هش ساختگی برای «کاربر وجود ندارد» — تا زمان پاسخ ورود، وجود یا نبود حساب را
 * لو ندهد (timing / user enumeration). یک‌بار ساخته و کش می‌شود.
 */
let dummyHash: string | null = null;
export function verifyDummyPassword(password: string): void {
  if (!dummyHash) dummyHash = hashPassword("zenox-dummy-password-for-timing");
  verifyPassword(password, dummyHash);
}

function b64url(input: Buffer | string): string {
  return Buffer.from(input)
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

function sign(data: string): string {
  return b64url(createHmac("sha256", SECRET).update(data).digest());
}

/**
 * مقایسه‌ی زمان‌ثابت دو رشته (نسخه ۳.۴). مقایسه‌ی `!==` در `readToken` طول و
 * محتوای امضا را بایت‌به‌بایت تا اولین اختلاف بررسی می‌کند و از نظر تئوری
 * امکان اندازه‌گیری زمان برای حدس بایت‌های امضا را می‌دهد.
 */
function safeEqual(a: string, b: string): boolean {
  const ab = Buffer.from(a, "utf8");
  const bb = Buffer.from(b, "utf8");
  if (ab.length !== bb.length) return false;
  return timingSafeEqual(ab, bb);
}

export function createToken(payload: Record<string, unknown>, days = 30): string {
  const body = {
    ...payload,
    exp: Math.floor(Date.now() / 1000) + days * 24 * 60 * 60,
    // نسخه ۲.۴ (رفع باگ): اگر caller شناسه‌ی سشن (jti) داده باشد باید همان
    // در توکن بماند — قبلاً randomUUID() بی‌قید و شرط آن را بازنویسی می‌کرد
    // و چون id رکورد user_sessions با jti کوکی یکی نمی‌شد، اخراج سشن
    // (سقف ۲ دستگاه / اخراج از پنل) هرگز اعمال نمی‌شد.
    ...(typeof payload.jti === "string" && payload.jti ? {} : { jti: randomUUID() }),
  };
  const head = b64url(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const data = `${head}.${b64url(JSON.stringify(body))}`;
  return `${data}.${sign(data)}`;
}

export function readToken(token: string): Record<string, unknown> | null {
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  const data = `${parts[0]}.${parts[1]}`;
  // نسخه ۳.۴ — مقایسه‌ی زمان‌ثابت (قبلاً !== بود)
  if (!safeEqual(sign(data), parts[2])) return null;
  try {
    const payload = JSON.parse(Buffer.from(parts[1], "base64").toString("utf8"));
    if (typeof payload.exp === "number" && payload.exp < Math.floor(Date.now() / 1000)) return null;
    return payload as Record<string, unknown>;
  } catch {
    return null;
  }
}

export async function setSessionCookie(userId: string) {
  const store = await cookies();
  // در Docker محلی، production با http://localhost اجرا می‌شود. کوکی Secure
  // روی HTTP عملاً ارسال نمی‌شود؛ فقط برای host محلی آن را غیرفعال می‌کنیم و
  // روی دامنهٔ واقعی همان قاعدهٔ سخت‌گیرانهٔ قبل باقی می‌ماند.
  const host = (await headers()).get("host") ?? "";
  const localHost = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i.test(host);
  const secure = process.env.NODE_ENV === "production" && !localHost;
  // نسخه ۲.۴ — jti = شناسه‌ی سشن در جدول user_sessions؛ کنترل ۲ دستگاه و
  // اخراج به همین شناسه وصل است.
  const sessionId = randomUUID();
  store.set(COOKIE_NAME, createToken({ sub: userId, jti: sessionId }), {
    httpOnly: true,
    sameSite: "lax",
    secure,
    path: "/",
    maxAge: 60 * 60 * 24 * 30,
  });
  // کوکی همراه (قابل‌خواندن از JS) — کلید کش مشترک /api/me در شخصی‌سازی
  // کلاینتی (useMe/client-me): تغییرش یعنی ورود/خروج جدید رخ داده.
  store.set(UID_HINT_COOKIE, userIdHint(userId), {
    httpOnly: false,
    sameSite: "lax",
    secure,
    path: "/",
    maxAge: 60 * 60 * 24 * 30,
  });
  // ثبت سشن + اجرای سقف ۲ دستگاه — بعد از پاسخ تا لاگین کند نشود.
  const { registerSession } = await import("@/lib/session-control");
  const { evicted } = await registerSession(userId, sessionId);
  return { sessionId, evicted };
}

export async function clearSessionCookie() {
  const store = await cookies();
  store.delete(COOKIE_NAME);
  store.delete(UID_HINT_COOKIE);
}

// با React.cache: در طول یک درخواست، حتی اگر چند کامپوننت جدا (مثلا layout و
// چند بخش از یک صفحه) به کاربر جاری نیاز داشته باشند، سشن فقط یک‌بار از کوکی
// خوانده و فقط یک کوئری به دیتابیس زده می‌شود.
export const getCurrentUser = cache(async function getCurrentUser(): Promise<SessionUser | null> {
  try {
    const store = await cookies();
    const token = store.get(COOKIE_NAME)?.value;
    if (!token) return null;
    const payload = readToken(token);
    const userId = payload?.sub;
    if (typeof userId !== "string") return null;
    // نسخه ۳.۲.۲ — هر توکن نشست باید شناسه‌ی سشن (jti) داشته باشد.
    // پیش از این، توکن بدون jti («قالب قدیمی») پذیرفته می‌شد؛ یعنی یک توکن
    // جعلی/مسروقه هرگز قابل ابطال نبود و سقف ۲ دستگاه را دور می‌زد.
    // حالا نبودِ jti صریحاً بی‌اعتبار است (چرخش AUTH_SECRET هم سشن‌های قدیمی
    // را یک‌بار باطل می‌کند، پس این سخت‌گیری چیزی را نمی‌شکند).
    const jti = payload?.jti;
    if (typeof jti !== "string" || !jti) return null;
    const { isSessionValid } = await import("@/lib/session-control");
    const valid = await isSessionValid(jti);
    if (!valid) return null;
    const rows = await db.select().from(users).where(eq(users.id, userId)).limit(1);
    const user = rows[0];
    if (!user || !user.isActive) return null;
    return {
      id: user.id,
      name: user.name,
      nickname: user.nickname,
      jobTitle: user.jobTitle,
      bio: user.bio,
      avatar: user.avatar,
      email: user.email,
      phone: user.phone,
      role: user.role as Role,
      phoneVerified: user.phoneVerified,
      emailVerified: user.emailVerified,
      smsMarketingOptOut: user.smsMarketingOptOut,
      permissions: sanitizePermissions(user.permissions),
    };
  } catch {
    return null;
  }
});

export async function requireUser(): Promise<SessionUser> {
  const user = await getCurrentUser();
  if (!user) throw new Error("UNAUTHENTICATED");
  return user;
}

export async function requireStaff(): Promise<SessionUser> {
  const user = await requireUser();
  if (user.role !== "ADMIN" && user.role !== "OWNER") throw new Error("FORBIDDEN");
  return user;
}

/**
 * کارکنان پشتیبانی — نقش SUPPORT فقط به پنل /support دسترسی دارد (نه ادمین
 * کامل). ادمین/مالک هم به‌طور طبیعی به پنل پشتیبانی دسترسی دارند.
 */
export async function requireSupportAgent(): Promise<SessionUser> {
  const user = await requireUser();
  if (user.role !== "SUPPORT" && user.role !== "ADMIN" && user.role !== "OWNER") {
    throw new Error("FORBIDDEN");
  }
  return user;
}

/**
 * گارد فضای‌کاری CRM در پنل پشتیبانی (و ادمین) — تصمیم مالک (نسخه ۲.۰.۳):
 * همه‌ی اعضای تیم پشتیبانی (SUPPORT/ADMIN/OWNER) به CRM دسترسی کامل دارند؛
 * فقط تنظیمات CRM (مراحل پایپ‌لاین و صف بی‌پاسخ) با requireOwner جدا محافظت
 * می‌شود. ADMIN بدون دسترسی "crm" هم از این مسیر عبور می‌کند چون فضای‌کاری
 * پشتیبانی یکپارچه است — عملیات‌های حساس‌تر CRM (تبدیل به سفارش و مراحل) در
 * خودِ اکشن‌ها چک سخت‌گیرانه دارند.
 */
export async function requireCrmWorkspace(): Promise<SessionUser> {
  return requireSupportAgent();
}

/**
 * گارد فضای‌کاری تسک‌ها — همان دسترسی CRM: SUPPORT/ADMIN/OWNER. overrideها
 * (بازگشایی/قفل‌گشایی/واگذاری) مستقلاً فقط OWNER می‌مانند (رجوع کنید به
 * requireTaskOverride در src/lib/tasks.ts).
 */
export async function requireTasksWorkspace(): Promise<SessionUser> {
  return requireSupportAgent();
}

export async function requireOwner(): Promise<SessionUser> {
  const user = await requireUser();
  if (user.role !== "OWNER") throw new Error("FORBIDDEN");
  return user;
}

/**
 * فضای کاری قراردادها — همان منطق CRM/تسک‌ها: تیم پشتیبانی (SUPPORT)، ادمین
 * با دسترسی «سفارش/فروش» (orders) و مالک. هدف (نسخه ۲.۸.۷): رسیدگی روزمره‌ی
 * قرارداد در /support انجام شود و /admin هم برای مالک باقی بماند؛ بنابراین
 * هر دو مسیر از همین یک گارد استفاده می‌کنند.
 *
 * نکته‌ی امنیتی: عملیات پولی (ثبت پرداخت دستی، تسویه کامل، لغو قرارداد) از
 * این گارد جدا نیست و همچنان requireOwner دارد.
 */
export function canAccessContractWorkspace(user: SessionUser): boolean {
  return (
    user.role === "OWNER" ||
    user.role === "SUPPORT" ||
    hasAdminPermission(user, "orders")
  );
}

export async function requireContractWorkspace(): Promise<SessionUser> {
  const user = await requireUser();
  if (!canAccessContractWorkspace(user)) throw new Error("FORBIDDEN");
  return user;
}

/**
 * برای اکشن‌های بخش‌های قابل‌واگذاری (سفارش، پشتیبانی، نمونه‌کار، وبلاگ و...):
 * کاربر باید staff باشد و علاوه‌بر آن یا OWNER باشد یا این permission خاص را
 * داشته باشد. بدون این چک، یک ادمینی که owner فقط دسترسی «پشتیبانی» به او
 * داده، صرفاً با فراخوانی مستقیم یک server action (نه از طریق UI که مخفی شده)
 * می‌توانست هر عملیات دیگری (مثلا حذف نمونه‌کار) را هم انجام دهد — چون خود
 * requireStaff تفاوتی بین ADMINها قائل نمی‌شود.
 */
export async function requirePermission(permission: AdminPermission): Promise<SessionUser> {
  const user = await requireStaff();
  if (!hasAdminPermission(user, permission)) throw new Error("FORBIDDEN");
  return user;
}

export function newId(): string {
  return randomUUID();
}
