import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { oauthAccounts, users } from "@/db/schema";
import { newId } from "@/lib/auth";

/**
 * لایه‌ی داده‌ی «ورود با گوگل» — نسخه ۳.۶
 *
 * این فایل عمداً هیچ وابستگی‌ای به Auth.js ندارد: منطق دامنه (پیدا کردن/ساخت
 * کاربر، قواعد سخت‌گیرانه‌ی اتصال حساب، فهرست پیوندها و قطع اتصال) در یک
 * جای خالص و قابل‌تست است و `src/auth.ts` فقط آن را صدا می‌زند. بنابراین
 * اگر روزی ارائه‌دهنده‌ی دیگری اضافه شود، همان قواعد بدون تکرار دوباره
 * استفاده می‌شوند.
 *
 * قواعد اتصال (تصمیم مالک):
 *  ۱) اگر این حساب گوگل قبلاً به کاربری وصل شده باشد → همان کاربر، ورود.
 *  ۲) اگر ایمیل گوگل با کاربری که **رمز عبور دارد** یکی باشد → اتصال خودکار
 *     ممنوع. دلیل: در ثبت‌نام فعلی، ایمیل با کد تایید نمی‌شود؛ پس هر کسی که
 *     کنترل آن ایمیل را در گوگل داشته باشد لزوماً صاحب حساب سایت نیست.
 *     کاربر باید اول با رمز وارد شود و از «امنیت حساب» گوگل را وصل کند.
 *  ۳) اگر کاربر موجود رمزی ندارد (حسابی که قبلاً با گوگل ساخته شده) → اتصال
 *     خودکار مجاز است؛ در غیر این صورت آن حساب برای همیشه قفل می‌شد.
 *  ۴) در جریان «اتصال» (کاربر همین حالا وارد است) فقط وقتی وصل می‌شود که
 *     ایمیل گوگل با ایمیل همان حساب یکی باشد.
 */

export type OAuthProvider = "GOOGLE";

export type OAuthLink = {
  id: string;
  userId: string;
  provider: string;
  providerAccountId: string;
  email: string;
};

type DbUser = typeof users.$inferSelect;

export async function findOAuthLink(
  provider: OAuthProvider,
  providerAccountId: string,
): Promise<OAuthLink | null> {
  const rows = await db
    .select({
      id: oauthAccounts.id,
      userId: oauthAccounts.userId,
      provider: oauthAccounts.provider,
      providerAccountId: oauthAccounts.providerAccountId,
      email: oauthAccounts.email,
    })
    .from(oauthAccounts)
    .where(
      and(eq(oauthAccounts.provider, provider), eq(oauthAccounts.providerAccountId, providerAccountId)),
    )
    .limit(1);
  return rows[0] ?? null;
}

/** همه‌ی پیوندهای یک کاربر (برای بخش «امنیت حساب»). */
export async function listOAuthLinks(userId: string) {
  return db
    .select({
      id: oauthAccounts.id,
      provider: oauthAccounts.provider,
      email: oauthAccounts.email,
      createdAt: oauthAccounts.createdAt,
      lastLoginAt: oauthAccounts.lastLoginAt,
    })
    .from(oauthAccounts)
    .where(eq(oauthAccounts.userId, userId));
}

export async function findUserByEmail(email: string): Promise<DbUser | null> {
  const normalized = email.trim().toLowerCase();
  if (!normalized) return null;
  const rows = await db.select().from(users).where(eq(users.email, normalized)).limit(1);
  return rows[0] ?? null;
}

export async function findUserById(id: string): Promise<DbUser | null> {
  const rows = await db.select().from(users).where(eq(users.id, id)).limit(1);
  return rows[0] ?? null;
}

/** آیا این حساب رمز عبور دارد؟ (مبنای قاعده‌ی سخت‌گیرانه‌ی اتصال و قطع اتصال) */
export async function userHasPassword(userId: string): Promise<boolean> {
  const rows = await db
    .select({ passwordHash: users.passwordHash })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);
  return Boolean(rows[0]?.passwordHash);
}

export type CreateOAuthUserInput = {
  name: string;
  email: string;
  provider: OAuthProvider;
  providerAccountId: string;
  emailVerified: boolean;
};

/**
 * ساخت کاربر تازه‌ی OAuth + پیوند، در یک تراکنش.
 * `phone` عمداً NULL است؛ تکمیل آن در /complete-phone انجام می‌شود.
 */
export async function createOAuthUser(input: CreateOAuthUserInput): Promise<DbUser> {
  const id = newId();
  const normalizedEmail = input.email.trim().toLowerCase();
  return db.transaction(async (tx) => {
    const inserted = await tx
      .insert(users)
      .values({
        id,
        name: input.name.trim() || normalizedEmail.split("@")[0] || "کاربر گوگل",
        email: normalizedEmail,
        phone: null,
        phoneVerified: false,
        emailVerified: input.emailVerified,
        passwordHash: null,
        role: "CUSTOMER",
      })
      .returning();
    await tx.insert(oauthAccounts).values({
      id: newId(),
      userId: id,
      provider: input.provider,
      providerAccountId: input.providerAccountId,
      email: normalizedEmail,
      lastLoginAt: new Date(),
    });
    return inserted[0]!;
  });
}

/**
 * اتصال یک حساب ارائه‌دهنده به کاربر موجود.
 * اگر همین حالا به کاربر دیگری وصل باشد، `null` برمی‌گردد (نه خطا) تا فراخوان
 * بتواند پیام «قبلاً به حساب دیگری وصل است» بدهد.
 */
export async function linkOAuthAccount(input: {
  userId: string;
  provider: OAuthProvider;
  providerAccountId: string;
  email: string;
}): Promise<OAuthLink | null> {
  const existing = await findOAuthLink(input.provider, input.providerAccountId);
  if (existing) return existing.userId === input.userId ? existing : null;

  try {
    const inserted = await db
      .insert(oauthAccounts)
      .values({
        id: newId(),
        userId: input.userId,
        provider: input.provider,
        providerAccountId: input.providerAccountId,
        email: input.email.trim().toLowerCase(),
        lastLoginAt: new Date(),
      })
      .returning({
        id: oauthAccounts.id,
        userId: oauthAccounts.userId,
        provider: oauthAccounts.provider,
        providerAccountId: oauthAccounts.providerAccountId,
        email: oauthAccounts.email,
      });
    return inserted[0] ?? null;
  } catch {
    // مسابقه‌ی هم‌زمان روی قید یکتایی: دوباره بخوان.
    return findOAuthLink(input.provider, input.providerAccountId);
  }
}

/** به‌روزرسانی زمان آخرین ورود و ایمیل پیوند (بعد از ورود موفق). */
export async function touchOAuthLogin(
  provider: OAuthProvider,
  providerAccountId: string,
  email: string,
): Promise<void> {
  try {
    await db
      .update(oauthAccounts)
      .set({ lastLoginAt: new Date(), email: email.trim().toLowerCase() })
      .where(
        and(eq(oauthAccounts.provider, provider), eq(oauthAccounts.providerAccountId, providerAccountId)),
      );
  } catch {
    /* ثبت زمان ورود هرگز نباید ورود را بشکند */
  }
}

export type UnlinkResult = "UNLINKED" | "NOT_FOUND" | "LAST_LOGIN_METHOD";

/**
 * قطع اتصال گوگل از حساب.
 *
 * قاعده‌ی امنیتی: اگر این تنها راه ورود کاربر باشد (رمز ندارد و پیوند دیگری
 * هم نیست) قطع اتصال ممنوع است — وگرنه کاربر برای همیشه از حسابش قفل می‌شد.
 */
export async function unlinkOAuthAccount(userId: string, provider: OAuthProvider): Promise<UnlinkResult> {
  const links = await listOAuthLinks(userId);
  const target = links.filter((l) => l.provider === provider);
  if (target.length === 0) return "NOT_FOUND";

  if (links.length <= 1 && !(await userHasPassword(userId))) {
    return "LAST_LOGIN_METHOD";
  }

  await db.delete(oauthAccounts).where(and(eq(oauthAccounts.userId, userId), eq(oauthAccounts.provider, provider)));
  return "UNLINKED";
}
