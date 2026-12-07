import { and, desc, eq, gt, sql } from "drizzle-orm";
import { headers } from "next/headers";
import { db } from "@/db";
import { loginAttempts } from "@/db/schema";
import { newId } from "./auth";
import { clientIpFromHeaders } from "./rate-limit";

const WINDOW_MS = 15 * 60 * 1000; // ۱۵ دقیقه
// حداکثر تلاش ناموفق مجاز در بازه‌ی زمانی بالا — هرکدام از این دو محدودیت
// زودتر برسد کافی است تا ورود مسدود شود:
const MAX_ATTEMPTS_PER_IDENTIFIER = 5; // روی یک ایمیل/موبایل خاص (محافظت از آن حساب)
const MAX_ATTEMPTS_PER_IP = 20; // روی یک IP خاص (محافظت در برابر پویش چند حساب از یک منبع)

/** آی‌پی واقعی کاربر را از هدرهای استاندارد reverse proxy (1Panel/nginx) می‌خواند. */
export async function getClientIp(): Promise<string> {
  return clientIpFromHeaders(await headers());
}

/**
 * پیش از تلاش برای ورود، بررسی می‌کند آیا این شناسه یا این IP به‌تازگی بیش از
 * حد مجاز تلاش ناموفق داشته‌اند. بدون این تابع، رمز عبور حساب مالک/ادمین
 * (که دسترسی کامل به سایت دارد) در برابر حدس‌زدن خودکار (brute-force) هیچ
 * محافظتی نداشت.
 */
export async function isLoginRateLimited(identifier: string): Promise<boolean> {
  const ip = await getClientIp();
  const since = new Date(Date.now() - WINDOW_MS);

  const [byIdentifier, byIp] = await Promise.all([
    db
      .select({ c: sql<number>`count(*)::int` })
      .from(loginAttempts)
      .where(
        and(
          eq(loginAttempts.identifier, identifier),
          eq(loginAttempts.success, false),
          gt(loginAttempts.createdAt, since),
        ),
      ),
    db
      .select({ c: sql<number>`count(*)::int` })
      .from(loginAttempts)
      .where(and(eq(loginAttempts.ip, ip), eq(loginAttempts.success, false), gt(loginAttempts.createdAt, since))),
  ]);

  return (byIdentifier[0]?.c ?? 0) >= MAX_ATTEMPTS_PER_IDENTIFIER || (byIp[0]?.c ?? 0) >= MAX_ATTEMPTS_PER_IP;
}

/**
 * نسخه ۲.۴ — آخرین تلاش‌های ورود برای نمایش در پنل مالک (`/admin/sessions`).
 * خواندن سبک: فقط ستون‌های لازم، ترتیب نزولی زمان (ایندکس login_attempts_created_idx).
 */
export async function listLoginAttempts({ limit = 50 }: { limit?: number } = {}) {
  return db
    .select({
      identifier: loginAttempts.identifier,
      ip: loginAttempts.ip,
      success: loginAttempts.success,
      attemptedAt: loginAttempts.createdAt,
    })
    .from(loginAttempts)
    .orderBy(desc(loginAttempts.createdAt))
    .limit(Math.min(Math.max(limit, 1), 200));
}

/** هر تلاش ورود (موفق یا ناموفق) را برای محاسبه‌ی محدودیت بعدی ثبت می‌کند. */
export async function recordLoginAttempt(identifier: string, success: boolean): Promise<void> {
  const ip = await getClientIp();
  await db.insert(loginAttempts).values({ id: newId(), identifier, ip, success });
  // پاکسازی رکوردهای خیلی قدیمی (بیش از ۲۴ ساعت) — چون این جدول فقط برای
  // محدودسازی چند-دقیقه‌ای استفاده می‌شود، نیازی به نگه‌داری طولانی‌مدت نیست؛
  // این کار جای یک cron جدا را می‌گیرد و از رشد نامحدود جدول جلوگیری می‌کند.
  // احتمال ۱٪ اجرا تا سربار insert معمولی مسدود نشود.
  if (Math.random() < 0.01) {
    await db.execute(sql`DELETE FROM "login_attempts" WHERE "created_at" < now() - interval '24 hours'`);
  }
}
