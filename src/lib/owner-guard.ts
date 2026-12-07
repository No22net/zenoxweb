/**
 * نسخه ۳.۴ — محافظ مالک اصلی سایت.
 *
 * تصمیم مالک: «مالک کل در هیچ شرایطی حذف نشود» و «قابلیت حذف یا غیرفعال‌سازی
 * ادمین اصلی حذف شود». این ماژول تنها مرجع تشخیص «مالک اصلی» است تا همه‌ی
 * اکشن‌های حساس (حذف، غیرفعال‌سازی، فعال‌سازی) یک قاعده‌ی واحد را اجرا کنند —
 * نه چند چک پراکنده که یکی‌شان فراموش شود.
 *
 * مالک اصلی = **قدیمی‌ترین حساب با نقش OWNER** (بر اساس createdAt). این تعریف
 * بدون ستون جدید در دیتابیس کار می‌کند، با promote شدن یک OWNER تازه عوض نمی‌شود
 * و بعد از ری‌استارت هم ثابت است. حساب‌های OWNER دیگر (اگر مالک دومی اضافه کند)
 * حذف نمی‌شوند (تا مالکیت سایت اشتباهی از بین نرود؛ برای برداشتن نقش، اول
 * باید demote شود) ولی می‌توانند غیرفعال شوند.
 */
import { asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { users } from "@/db/schema";

/** پیام یکسان — عمداً جزئیات داخلی نمی‌دهد. */
export const PRIMARY_OWNER_LOCKED_MESSAGE =
  "حساب مالک اصلی سایت محافظت‌شده است و قابل حذف، غیرفعال‌سازی یا تغییر نقش نیست.";

/** نوع عملیاتی که روی حساب کاربر انجام می‌شود و باید محافظت شود. */
export type GuardAction = "delete" | "deactivate" | "activate";

/** دلیل مسدودسازی — برای لاگ حسابرسی، نه برای نمایش به کاربر. */
export type GuardReason = "PRIMARY_OWNER" | "OWNER_ROLE" | null;

export type GuardDecision = {
  /** آیا این عملیات مجاز است؟ */
  allowed: boolean;
  /** اگر مسدود شد، چرا؟ (null یعنی یا مجاز است یا کاربر وجود ندارد) */
  reason: GuardReason;
  /** اطلاعات کاربر هدف (برای لاگ و پیام). اگر کاربر وجود نداشته باشد null. */
  target: { id: string; name: string; role: string; isActive: boolean } | null;
};

/** شناسه‌ی مالک اصلی؛ اگر هنوز هیچ OWNERی وجود ندارد null. */
export async function getPrimaryOwnerId(): Promise<string | null> {
  const rows = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.role, "OWNER"))
    // ترتیب قطعی: قدیمی‌ترین ساخت؛ در تساوی (مهاجرت/واردکردن دستی) شناسه
    // به‌عنوان تای‌بریکر تا نتیجه بین درخواست‌ها ثابت بماند.
    .orderBy(asc(users.createdAt), asc(users.id))
    .limit(1);
  return rows[0]?.id ?? null;
}

/** آیا این کاربر «مالک اصلی» است؟ (همان حسابی که هرگز نباید حذف/غیرفعال شود) */
export async function isPrimaryOwner(userId: string): Promise<boolean> {
  if (!userId) return false;
  const primaryId = await getPrimaryOwnerId();
  return Boolean(primaryId && primaryId === userId);
}

/**
 * تصمیم نهایی درباره‌ی یک عملیات روی حساب کاربر — تنها نقطه‌ی تصمیم‌گیری.
 *
 * قاعده:
 *  - `delete`      → مالک اصلی هرگز، و هیچ OWNER دیگری هم حذف نمی‌شود.
 *  - `deactivate`  → مالک اصلی هرگز غیرفعال نمی‌شود.
 *  - `activate`    → همیشه مجاز (فعال‌سازیِ دوباره‌ی مالک اصلی بی‌خطر است و
 *                    راه نجاتِ حالتی است که حسابش قبلاً غیرفعال شده باشد).
 */
export async function evaluateOwnerGuard(
  userId: string,
  action: GuardAction,
): Promise<GuardDecision> {
  if (!userId) return { allowed: false, reason: null, target: null };
  const rows = await db
    .select({ id: users.id, name: users.name, role: users.role, isActive: users.isActive })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);
  const target = rows[0] ?? null;
  if (!target) return { allowed: false, reason: null, target: null };

  const isPrimary = await isPrimaryOwner(userId);

  if (action === "delete") {
    if (isPrimary) return { allowed: false, reason: "PRIMARY_OWNER", target };
    // هر OWNER دیگری هم حذف نمی‌شود تا مالکیت سایت (حتی با اشتباه) از بین نرود.
    if (target.role === "OWNER") return { allowed: false, reason: "OWNER_ROLE", target };
    return { allowed: true, reason: null, target };
  }

  if (action === "deactivate" && isPrimary) {
    return { allowed: false, reason: "PRIMARY_OWNER", target };
  }

  return { allowed: true, reason: null, target };
}
