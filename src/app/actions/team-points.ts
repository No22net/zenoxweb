"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { db } from "@/db";
import { teamPointRules } from "@/db/schema";
import { requireOwner } from "@/lib/auth";
import { auditLogInBackground } from "@/lib/audit";
import { grantManualPoints, settlePastPeriods } from "@/lib/team-points";

/**
 * اکشن‌های ماژول امتیاز تیم — نسخه ۲.۱
 * طبق تصمیم مالک: ویرایش وزن اقدام‌ها و دادن امتیاز دستی فقط مالک سایت است.
 */

export async function updatePointRuleAction(formData: FormData): Promise<void> {
  await requireOwner();
  const action = String(formData.get("action") ?? "").trim();
  if (!action) return;
  const points = Number(formData.get("points") ?? "0");
  const isActive = formData.get("isActive") === "on";
  const label = String(formData.get("label") ?? "").trim();

  await db
    .update(teamPointRules)
    .set({ points: Number.isFinite(points) ? Math.max(-100, Math.min(100, Math.trunc(points))) : 0, isActive, label, updatedAt: new Date() })
    .where(eq(teamPointRules.action, action));

  auditLogInBackground({
    action: "TEAM_POINT_RULE_UPDATED",
    entityType: "team_points",
    entityId: action,
    details: { label: "تغییر وزن امتیاز تیم", action, points, isActive },
  });

  revalidatePath("/support/leaderboard");
}

export async function grantManualPointsAction(formData: FormData): Promise<void> {
  const owner = await requireOwner();
  const userId = String(formData.get("userId") ?? "").trim();
  const points = Number(formData.get("points") ?? "0");
  const note = String(formData.get("note") ?? "");
  if (!userId || !Number.isFinite(points) || points === 0) return;

  await grantManualPoints({
    targetUserId: userId,
    points: Math.max(-999, Math.min(999, Math.trunc(points))),
    note,
    grater: { id: owner.id, name: owner.name },
  });

  auditLogInBackground({
    action: "TEAM_POINTS_MANUAL_GRANTED",
    entityType: "team_points",
    entityId: userId,
    details: { label: points > 0 ? "امتیاز دستی (پاداش)" : "امتیاز دستی (جریمه)", points, note },
  });

  revalidatePath("/support/leaderboard");
}

/** تسویه دستی دوره‌های بدون برنده — معمولا خودکار انجام می‌شود؛ این برای تست/تسویه فوری مالک است. */
export async function settleWinnersNowAction(): Promise<void> {
  await requireOwner();
  await settlePastPeriods();
  revalidatePath("/support/leaderboard");
}
