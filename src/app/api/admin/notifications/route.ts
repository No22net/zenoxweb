import { and, desc, eq, sql } from "drizzle-orm";

import { db } from "@/db";
import { adminNotificationReads, adminNotifications } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";

export const dynamic = "force-dynamic";

/**
 * لیست اعلان‌های پنل ادمین + تعداد خوانده‌نشده — با pagination سمت سرور.
 * وضعیت خوانده‌شده به‌ازای کاربر جاری از جدول admin_notification_reads می‌آید.
 */
export async function GET(request: Request) {
  const user = await getCurrentUser();
  // نسخه ۲.۰.۳ — پنل پشتیبانی هم اعلان دارد؛ نقش SUPPORT مجاز شد.
  if (!user || (user.role !== "ADMIN" && user.role !== "OWNER" && user.role !== "SUPPORT")) {
    return Response.json({ ok: false, error: "FORBIDDEN" }, { status: 403 });
  }

  const url = new URL(request.url);
  const page = Math.max(1, Number(url.searchParams.get("page") ?? "1") || 1);
  const pageSize = Math.min(50, Math.max(5, Number(url.searchParams.get("pageSize") ?? "15") || 15));
  const offset = (page - 1) * pageSize;

  try {
    const [items, totalRow, unreadRow] = await Promise.all([
      db
        .select({
          id: adminNotifications.id,
          type: adminNotifications.type,
          title: adminNotifications.title,
          body: adminNotifications.body,
          link: adminNotifications.link,
          refType: adminNotifications.refType,
          refId: adminNotifications.refId,
          actorName: adminNotifications.actorName,
          createdAt: adminNotifications.createdAt,
          readAt: adminNotificationReads.readAt,
        })
        .from(adminNotifications)
        .leftJoin(
          adminNotificationReads,
          and(
            eq(adminNotificationReads.notificationId, adminNotifications.id),
            eq(adminNotificationReads.userId, user.id),
          ),
        )
        .orderBy(desc(adminNotifications.createdAt))
        .limit(pageSize)
        .offset(offset),
      db.select({ count: sql<number>`count(*)::int` }).from(adminNotifications),
      db
        .select({ count: sql<number>`count(*)::int` })
        .from(adminNotifications)
        .leftJoin(
          adminNotificationReads,
          and(
            eq(adminNotificationReads.notificationId, adminNotifications.id),
            eq(adminNotificationReads.userId, user.id),
          ),
        )
        // خوانده‌نشده = بدون ردیف در جدول reads برای این کاربر
        .where(sql`${adminNotificationReads.notificationId} IS NULL`),
    ]);

    return Response.json({
      ok: true,
      items,
      total: totalRow[0]?.count ?? 0,
      unread: unreadRow[0]?.count ?? 0,
      page,
      pageSize,
    });
  } catch (error) {
    console.error("[notifications] list failed", error);
    return Response.json({ ok: false, error: "INTERNAL" }, { status: 500 });
  }
}
