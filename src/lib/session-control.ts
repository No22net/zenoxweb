import { and, asc, eq, isNull, sql } from "drizzle-orm";
import { headers } from "next/headers";
import { db } from "@/db";
import { userSessions } from "@/db/schema";
import { parseUserAgent } from "@/lib/device";
import { clientIpFromHeaders } from "@/lib/rate-limit";

/**
 * نسخه ۲.۴ — کنترل سشن‌های چند-دستگاهی (تصمیم مالک).
 *
 * قاعده: **هر کاربر حداکثر ۲ سشن فعال هم‌زمان.** لاگین سوم، قدیمی‌ترین سشن
 * (بر اساس آخرین فعالیت) را revoke می‌کند؛ آن دستگاه در اولین درخواست بعدی
 * به صفحه‌ی ورود برمی‌گردد.
 *
 * امنیت: getCurrentUser بعد از خواندن توکن، jti را در user_sessions چک می‌کند؛
 * سشن revoked یعنی کوکی دیگر بی‌اعتبار است — بدون نیاز به تغییر رمز.
 *
 * کارایی: ثبت/چک سشن فقط هنگام لاگین و با after() (پس از پاسخ) انجام می‌شود؛
 * به‌روزرسانی lastSeenAt با throttle ۵ دقیقه‌ای تا سربار درخواست‌های عادی صفر بماند.
 */

export const MAX_ACTIVE_SESSIONS = 2;
/** فاصله‌ی مجاز بین به‌روزرسانی‌های lastSeenAt هر سشن */

/** درخواستِ در حال پردازش: IP + UA + برچسب دستگاه (عمومی — برای اعلان‌های امنیتی) */
export async function currentRequestContext(): Promise<{ ip: string; userAgent: string; deviceLabel: string }> {
  return requestContext();
}

async function requestContext(): Promise<{ ip: string; userAgent: string; deviceLabel: string }> {
  try {
    const h = await headers();
    // همان زنجیره‌ی اعتماد IP پروژه؛ قبلاً اولین XFF (قابل جعل و پشت CDN
    // برابر IP لبه) خوانده می‌شد و در لیست دستگاه‌ها/هشدار ورود ثبت می‌شد.
    const ip = clientIpFromHeaders(h);
    const userAgent = h.get("user-agent") ?? "";
    return { ip, userAgent: userAgent.slice(0, 300), deviceLabel: parseUserAgent(userAgent).label };
  } catch {
    return { ip: "unknown", userAgent: "", deviceLabel: "" };
  }
}

/**
 * ثبت سشن جدید بعد از لاگین موفق و اجرای سقف ۲ دستگاه.
 * خروجی: سشن اخراج‌شده (اگر به سقف خورده) تا در UI پیام مناسب نمایش داده شود.
 * هرگز throw نمی‌کند — شکست کنترل سشن نباید لاگین را بشکند.
 */
export async function registerSession(
  userId: string,
  sessionId: string,
): Promise<{ evicted: { deviceLabel: string; lastSeenAt: Date } | null }> {
  try {
    const ctx = await requestContext();
    await db.insert(userSessions).values({
      id: sessionId,
      userId,
      ip: ctx.ip,
      userAgent: ctx.userAgent,
      deviceLabel: ctx.deviceLabel,
    });

    // سشن‌های فعال فعلی (غیر revoked) به ترتیب قدیمی‌ترین فعالیت
    const active = await db
      .select({ id: userSessions.id, deviceLabel: userSessions.deviceLabel, lastSeenAt: userSessions.lastSeenAt })
      .from(userSessions)
      .where(and(eq(userSessions.userId, userId), isNull(userSessions.revokedAt)))
      .orderBy(asc(userSessions.lastSeenAt));

    if (active.length <= MAX_ACTIVE_SESSIONS) return { evicted: null };

    // سشن‌های مازاد (قدیمی‌ترین‌ها) را اخراج کن — سشن تازه اول لیست قدیمی است
    const excess = active.slice(0, active.length - MAX_ACTIVE_SESSIONS);
    const evicted = excess[0]
      ? { deviceLabel: excess[0].deviceLabel, lastSeenAt: new Date(excess[0].lastSeenAt) }
      : null;
    for (const s of excess) {
      await db
        .update(userSessions)
        .set({ revokedAt: new Date(), revokeReason: "SESSION_LIMIT" })
        .where(eq(userSessions.id, s.id));
    }
    // نسخه ۲.۴ — اعلان تلگرامی اخراج خودکار (به‌صورت پس‌زمینه، خطا-safe)
    try {
      const { alertSessionEvicted } = await import("@/lib/security-alerts");
      const { users } = await import("@/db/schema");
      const uRows = await db.select({ name: users.name }).from(users).where(eq(users.id, userId)).limit(1);
      if (evicted) {
        await alertSessionEvicted({
          userName: uRows[0]?.name ?? "—",
          evictedLabel: evicted.deviceLabel,
          evictedLastSeen: evicted.lastSeenAt,
        });
      }
    } catch {
      /* ignore */
    }
    return { evicted };
  } catch (error) {
    console.error("[session-control] registerSession failed", error);
    return { evicted: null };
  }
}

/** آیا سشنِ jti داده‌شده هنوز معتبر است؟ (برای getCurrentUser) */
export async function isSessionValid(sessionId: string): Promise<boolean> {
  try {
    const rows = await db
      .select({ revokedAt: userSessions.revokedAt })
      .from(userSessions)
      .where(eq(userSessions.id, sessionId))
      .limit(1);
    const s = rows[0];
    // رکورد نبود (سشن‌های قدیمی قبل از این نسخه) = معتبر
    if (!s) return true;
    return s.revokedAt === null;
  } catch {
    return true; // خطای دیتابیس هرگز نباید همه را لاگ‌اوت کند
  }
}

/**
 * اخراج یک سشن مشروط به مالکیت — فقط اگر سشن متعلق به userId باشد revoke می‌شود.
 * برای «خروج این دستگاه» از سمت خود کاربر (حالت non-admin).
 */
export async function revokeSessionForUser(
  sessionId: string,
  userId: string,
  reason: string,
): Promise<boolean> {
  try {
    const result = await db
      .update(userSessions)
      .set({ revokedAt: new Date(), revokeReason: reason })
      .where(
        and(
          eq(userSessions.id, sessionId),
          eq(userSessions.userId, userId),
          isNull(userSessions.revokedAt),
        ),
      )
      .returning({ id: userSessions.id });
    return result.length > 0;
  } catch (error) {
    console.error("[session-control] revokeSessionForUser failed", error);
    return false;
  }
}

/** اخراج دستی یک سشن (از پنل مالک یا «خروج از دستگاه» خود کاربر). */
export async function revokeSession(sessionId: string, reason: string): Promise<void> {
  try {
    await db
      .update(userSessions)
      .set({ revokedAt: new Date(), revokeReason: reason })
      .where(and(eq(userSessions.id, sessionId), isNull(userSessions.revokedAt)));
  } catch (error) {
    console.error("[session-control] revokeSession failed", error);
  }
}

/** خروج از همه‌ی دستگاه‌ها (تغییر رمز و ...) */
export async function revokeAllSessions(userId: string, reason: string, exceptSessionId?: string): Promise<void> {
  try {
    const conditions = [eq(userSessions.userId, userId), isNull(userSessions.revokedAt)];
    if (exceptSessionId) conditions.push(sql`${userSessions.id} <> ${exceptSessionId}`);
    await db
      .update(userSessions)
      .set({ revokedAt: new Date(), revokeReason: reason })
      .where(and(...conditions));
  } catch (error) {
    console.error("[session-control] revokeAllSessions failed", error);
  }
}

/** لیست سشن‌های فعال یک کاربر (برای «دستگاه‌های من») */
export async function listActiveSessions(userId: string) {
  return db
    .select()
    .from(userSessions)
    .where(and(eq(userSessions.userId, userId), isNull(userSessions.revokedAt)))
    .orderBy(asc(userSessions.createdAt));
}
