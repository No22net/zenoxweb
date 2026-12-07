import { eq } from "drizzle-orm";
import { db } from "@/db";
import { siteSettings } from "@/db/schema";
import { SETTINGS_ID } from "@/lib/settings";

/**
 * کلیدهای ورود با گوگل — قابل تنظیم از پنل ادمین (نسخه ۳.۷)
 *
 * ترتیب اولویت:
 *   ۱) ستون‌های `google_client_id` / `google_client_secret` در `site_settings`
 *      (همان چیزی که مالک در «تنظیمات → ورود با گوگل» ذخیره می‌کند)
 *   ۲) متغیرهای محیطی `AUTH_GOOGLE_ID` / `AUTH_GOOGLE_SECRET`
 *
 * دلیل وجود این لایه (به‌جای خواندن مستقیم env در `src/auth.ts`):
 *   • مالک باید بتواند بدون SSH و بدون rebuild فقط از پنل کلید عوض کند.
 *   • خطا در دیتابیس (مثلاً قبل از اجرای مهاجرت) نباید ورود با رمز را خراب
 *     کند؛ در این حالت بی‌صدا به env برمی‌گردیم.
 *   • راز گوگل هرگز به کلاینت نمی‌رود؛ UI فقط «ذخیره شده / ذخیره نشده» را
 *     می‌بیند (نگاه کنید به getGoogleOAuthState).
 *
 * کش کوتاه ۳۰ ثانیه‌ای: هر درخواست Auth.js نباید یک کوئری اضافه بزند، ولی
 * تغییر پنل هم نباید تا ری‌استارت صبر کند — اکشن ذخیره، کش را صریحاً باطل
 * می‌کند و در بدترین حالت ۳۰ ثانیه بعد خودش تازه می‌شود.
 */

export type GoogleOAuthSource = "panel" | "env";

export type GoogleOAuthCredentials = {
  clientId: string;
  clientSecret: string;
  source: GoogleOAuthSource;
};

/** آنچه UI پنل اجازه دارد ببیند — عمداً بدون راز. */
export type GoogleOAuthState = {
  configured: boolean;
  source: "panel" | "env" | "none";
  /** Client ID ذخیره‌شده در پنل (خالی = در پنل ذخیره نشده) */
  panelClientId: string;
  /** آیا در پنل راز ذخیره شده است؟ (خود مقدار هرگز فرستاده نمی‌شود) */
  hasPanelSecret: boolean;
  /** آیا کلید معتبر از env می‌آید؟ */
  envConfigured: boolean;
  /** آیا مالک نمایش دکمه‌ی ورود با گوگل را روشن گذاشته است؟ */
  loginEnabled: boolean;
};

const CACHE_TTL_MS = 30_000;

let cache: { value: GoogleOAuthCredentials | null; expiresAt: number } | null = null;

/**
 * Client ID گوگل با `.apps.googleusercontent.com` تمام می‌شود؛ همین را
 * به‌عنوان اعتبارسنجی پایه می‌گیریم تا یک مقدار اشتباه (مثلاً توکن) بی‌صدا
 * در دیتابیس نماند. env عمداً سخت‌گیرانه چک نمی‌شود تا استقرارهای فعلی نشکنند.
 */
const CLIENT_ID_PATTERN = /^[A-Za-z0-9._-]{10,200}\.apps\.googleusercontent\.com$/;
/** راز گوگل رشته‌ی چاپ‌شدنی بدون فاصله است (معمولاً با GOCSPX- شروع می‌شود). */
const CLIENT_SECRET_PATTERN = /^[\x21-\x7E]{8,200}$/;

export function normalizeGoogleClientId(value: unknown): string {
  return String(value ?? "").trim();
}

export function normalizeGoogleClientSecret(value: unknown): string {
  return String(value ?? "").trim();
}

export function isValidGoogleClientId(value: string): boolean {
  return CLIENT_ID_PATTERN.test(value);
}

export function isValidGoogleClientSecret(value: string): boolean {
  return CLIENT_SECRET_PATTERN.test(value);
}

function envCredentials(): GoogleOAuthCredentials | null {
  const clientId = process.env.AUTH_GOOGLE_ID?.trim() ?? "";
  const clientSecret = process.env.AUTH_GOOGLE_SECRET?.trim() ?? "";
  if (!clientId || !clientSecret) return null;
  return { clientId, clientSecret, source: "env" };
}

/** باطل‌کردن کش — اکشن ذخیره‌ی پنل بعد از هر تغییر صدا می‌زند. */
export function invalidateGoogleOAuthCache(): void {
  cache = null;
}

type SettingsRow = { clientId: string; clientSecret: string; loginEnabled: boolean };

async function readPanelRow(): Promise<SettingsRow> {
  const rows = await db
    .select({
      clientId: siteSettings.googleClientId,
      clientSecret: siteSettings.googleClientSecret,
      loginEnabled: siteSettings.googleLoginEnabled,
    })
    .from(siteSettings)
    .where(eq(siteSettings.id, SETTINGS_ID))
    .limit(1);
  return {
    clientId: rows[0]?.clientId?.trim() ?? "",
    clientSecret: rows[0]?.clientSecret?.trim() ?? "",
    // در نبود ردیف/ستون (مثلاً قبل از مهاجرت) دکمه پنهان نمی‌شود.
    loginEnabled: rows[0]?.loginEnabled ?? true,
  };
}

/**
 * کلید مؤثر ورود با گوگل؛ `null` یعنی ورود با گوگل پیکربندی نشده است.
 * هرگز throw نمی‌کند: خطای دیتابیس → fallback به env.
 */
export async function getGoogleOAuthCredentials(): Promise<GoogleOAuthCredentials | null> {
  if (cache && cache.expiresAt > Date.now()) return cache.value;

  let value: GoogleOAuthCredentials | null = null;
  try {
    const row = await readPanelRow();
    if (row.clientId && row.clientSecret) {
      value = { clientId: row.clientId, clientSecret: row.clientSecret, source: "panel" };
    }
  } catch {
    // دیتابیس در دسترس نیست (مثلاً فاز build) — env تصمیم می‌گیرد.
  }

  if (!value) value = envCredentials();
  cache = { value, expiresAt: Date.now() + CACHE_TTL_MS };
  return value;
}

/** وضعیت قابل‌نمایش در پنل — بدون راز. همیشه تازه خوانده می‌شود. */
export async function getGoogleOAuthState(): Promise<GoogleOAuthState> {
  const envConfigured = envCredentials() !== null;
  try {
    const row = await readPanelRow();
    if (row.clientId && row.clientSecret) {
      return {
        configured: true,
        source: "panel",
        panelClientId: row.clientId,
        hasPanelSecret: true,
        envConfigured,
        loginEnabled: row.loginEnabled,
      };
    }
    return {
      configured: envConfigured,
      source: envConfigured ? "env" : "none",
      panelClientId: row.clientId,
      hasPanelSecret: Boolean(row.clientSecret),
      envConfigured,
      loginEnabled: row.loginEnabled,
    };
  } catch {
    return {
      configured: envConfigured,
      source: envConfigured ? "env" : "none",
      panelClientId: "",
      hasPanelSecret: false,
      envConfigured,
      loginEnabled: true,
    };
  }
}

/** آیا مالک اجازه‌ی نمایش/ورود عادی با گوگل را داده است؟ (فقط نمایش نیست — گارد واقعی) */
export async function isGoogleLoginEnabled(): Promise<boolean> {
  try {
    return (await readPanelRow()).loginEnabled;
  } catch {
    // خطای دیتابیس نباید ورود با گوگل را قفل کند؛ env/کلیدها تصمیم می‌گیرند.
    return true;
  }
}

/**
 * «هم کلید داریم و هم نمایش روشن است» — تنها شرطی که صفحه‌های ورود/ثبت‌نام
 * باید دکمه را نشان دهند. اتصال گوگل به حسابِ واردشده (/account/security)
 * از این شرط استفاده نمی‌کند تا مالک بتواند دکمه‌ی ورود عمومی را خاموش کند
 * بدون اینکه کاربران فعلی نتوانند گوگلشان را وصل/قطع کنند.
 */
export async function isGoogleLoginAvailable(): Promise<boolean> {
  const state = await getGoogleOAuthState();
  return state.configured && state.loginEnabled;
}
