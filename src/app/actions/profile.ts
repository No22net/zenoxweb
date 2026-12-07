"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { db } from "@/db";
import { blogPosts, users } from "@/db/schema";
import { requireSupportAgent } from "@/lib/auth";
import { auditLogInBackground } from "@/lib/audit";
import { safeUploadFileName } from "@/lib/media";
import { signalFailure, signalSuccess, type ActionResult } from "@/lib/action-signals";

/**
 * ویرایش پروفایل عمومی عضو تیم — نسخه ۳.۷
 *
 * قواعد امنیتی:
 *  - فقط خود کاربر به‌روز می‌شود؛ هیچ id‌ای از فرم خوانده نمی‌شود.
 *  - نقش SUPPORT/ADMIN/OWNER از requireSupportAgent می‌آید؛ مشتری رد می‌شود.
 *  - آواتار فقط از آپلود محلی `/uploads/...` پذیرفته می‌شود (نه URL بیرونی).
 *  - همه‌ی متن‌ها محدود و از کاراکترهای کنترلی پاک می‌شوند؛ خروجی در React
 *    به‌صورت متن رندر می‌شود، نه HTML.
 *  - تغییر اسم مستعار، snapshot نام نویسنده در همه‌ی مقاله‌های همان حساب را
 *    هم به‌روز می‌کند تا فهرست/RSS/سئو با پروفایل هماهنگ بماند.
 */

function cleanText(value: FormDataEntryValue | null, max: number, multiline = false): string {
  const raw = String(value ?? "");
  const withoutControls = multiline
    ? raw.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "")
    : raw.replace(/[\u0000-\u001F\u007F]/g, " ");
  return withoutControls.replace(/[ \t]+/g, " ").trim().slice(0, max).trim();
}

export async function updateStaffProfileAction(formData: FormData): Promise<ActionResult> {
  const me = await requireSupportAgent();

  const nickname = cleanText(formData.get("nickname"), 40);
  const jobTitle = cleanText(formData.get("jobTitle"), 60);
  const bio = cleanText(formData.get("bio"), 400, true);
  const avatarRemoved = formData.get("avatarRemoved") === "on";
  const avatarFromForm = cleanText(formData.get("avatar"), 300);

  const existing = (
    await db.select({ avatar: users.avatar }).from(users).where(eq(users.id, me.id)).limit(1)
  )[0];

  let avatar = existing?.avatar ?? "";
  if (avatarRemoved) {
    avatar = "";
  } else if (avatarFromForm) {
    const fileName = safeUploadFileName(avatarFromForm);
    if (!fileName) {
      return signalFailure("تصویر پروفایل باید از آپلود داخلی سایت انتخاب شود.");
    }
    avatar = `/uploads/${fileName}`;
  }

  const publicName = nickname || me.name;

  await db.transaction(async (tx) => {
    await tx
      .update(users)
      .set({ nickname, jobTitle, bio, avatar })
      .where(eq(users.id, me.id));
    // فقط مقاله‌هایی که به همین حساب وصل‌اند؛ مقاله‌های قدیمی بدون authorId
    // دست‌نخورده می‌مانند.
    await tx.update(blogPosts).set({ authorName: publicName }).where(eq(blogPosts.authorId, me.id));
  });

  auditLogInBackground({
    actorId: me.id,
    actorName: publicName,
    action: "STAFF_PROFILE_UPDATED",
    entityType: "user",
    entityId: me.id,
    details: {
      label: "به‌روزرسانی پروفایل عمومی",
      nicknameChanged: nickname !== me.nickname,
      avatarChanged: avatar !== (existing?.avatar ?? ""),
    },
  });

  revalidatePath("/admin/profile");
  revalidatePath("/support/profile");
  // نام نویسنده در همه‌ی صفحات وبلاگ (فهرست، مقاله، RSS و سئو) تازه شود.
  revalidatePath("/blog", "layout");
  revalidatePath("/support/leaderboard");
  revalidatePath("/admin");
  revalidatePath("/support");

  return signalSuccess("پروفایل عمومی به‌روز شد.");
}
