import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { users } from "@/db/schema";

/**
 * پروفایل عمومی اعضای تیم — نسخه ۳.۷
 *
 * چرا جدا از `auth.ts`؟
 *  - صفحه‌ی مقاله فقط باید چهار فیلد عمومی را بگیرد؛ نه رمز، نه ایمیل و نه
 *    دسترسی‌ها. جداکردن این کوئری یک گارد ساده در برابر «لو رفتن فیلد
 *    اشتباهی» در آینده است.
 *  - `displayName` یک قاعده‌ی واحد است: اسم مستعار اگر پر باشد، وگرنه نام
 *    واقعی. همه‌ی نمایش‌ها (وبلاگ، لیدربورد، سایدبار) از همین تابع می‌آیند.
 */

export type StaffDisplayUser = {
  name: string;
  nickname?: string | null;
};

export type PublicStaffProfile = {
  id: string;
  name: string;
  nickname: string;
  avatar: string;
  jobTitle: string;
  bio: string;
};

/** نام نمایشی عمومی: اسم مستعار، وگرنه نام کامل حساب. */
export function displayName(user: StaffDisplayUser): string {
  return user.nickname?.trim() || user.name.trim() || "تیم زنوکس";
}

/**
 * پروفایل عمومی یک نویسنده/عضو تیم.
 * فقط کاربران فعال با نقش‌های OWNER/ADMIN/SUPPORT برمی‌گردند؛ مشتری هرگز
 * نمی‌تواند از این مسیر به عنوان نویسنده نمایش داده شود.
 */
export async function getPublicStaffProfile(userId: string): Promise<PublicStaffProfile | null> {
  if (!userId) return null;
  const rows = await db
    .select({
      id: users.id,
      name: users.name,
      nickname: users.nickname,
      avatar: users.avatar,
      jobTitle: users.jobTitle,
      bio: users.bio,
    })
    .from(users)
    .where(
      and(
        eq(users.id, userId),
        eq(users.isActive, true),
        inArray(users.role, ["OWNER", "ADMIN", "SUPPORT"]),
      ),
    )
    .limit(1);
  const user = rows[0];
  if (!user) return null;
  return {
    id: user.id,
    name: displayName(user),
    nickname: user.nickname.trim(),
    avatar: user.avatar,
    jobTitle: user.jobTitle.trim(),
    bio: user.bio.trim(),
  };
}
