import { and, eq, sql } from "drizzle-orm";

import { db } from "@/db";
import { adminNotificationReads, adminNotifications } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { isSameOriginRequest, readJsonBody } from "@/lib/request-guard";

export const dynamic = "force-dynamic";

/**
 * علامت‌گذاری خوانده‌شدن اعلان برای کاربر جاری.
 * body: { id } برای یک اعلان، یا { all: true } برای همه‌ی اعلان‌های خوانده‌نشده.
 * ثبت در admin_notification_reads idempotent است (PK مرکب، تکراری رد می‌شود).
 */
export async function POST(request: Request) {
  const user = await getCurrentUser();
  // نسخه ۲.۰.۳ — پنل پشتیبانی هم اعلان دارد؛ نقش SUPPORT مجاز شد.
  if (!user || (user.role !== "ADMIN" && user.role !== "OWNER" && user.role !== "SUPPORT")) {
    return Response.json({ ok: false, error: "FORBIDDEN" }, { status: 403 });
  }

  // نسخه ۳.۲.۲ — این POST کوکی‌محور است؛ Origin باید صریحاً همان سایت باشد و
  // بدنه‌ی JSON سقف داشته باشد (قبلاً هر حجمی کامل خوانده می‌شد).
  if (!isSameOriginRequest(request)) {
    return Response.json({ ok: false, error: "FORBIDDEN" }, { status: 403 });
  }

  try {
    const parsed = await readJsonBody<{ id?: string; all?: boolean }>(request, 8 * 1024);
    if (!parsed.ok) return Response.json({ ok: false, error: "PAYLOAD_TOO_LARGE" }, { status: 413 });
    const body = parsed.data;

    if (body.all) {
      // همه‌ی اعلان‌های خوانده‌نشده را در یک INSERT ... SELECT علامت می‌زنیم.
      await db.execute(sql`
        INSERT INTO "admin_notification_reads" ("notification_id", "user_id")
        SELECT n."id", ${user.id}
        FROM "admin_notifications" n
        WHERE NOT EXISTS (
          SELECT 1 FROM "admin_notification_reads" r
          WHERE r."notification_id" = n."id" AND r."user_id" = ${user.id}
        )
        ON CONFLICT DO NOTHING
      `);
      return Response.json({ ok: true });
    }

    if (body.id) {
      // مطمئن می‌شویم اعلان واقعا وجود دارد تا ردیف بی‌معنا ثبت نشود.
      const exists = (
        await db
          .select({ id: adminNotifications.id })
          .from(adminNotifications)
          .where(eq(adminNotifications.id, body.id))
          .limit(1)
      )[0];
      if (!exists) return Response.json({ ok: false, error: "NOT_FOUND" }, { status: 404 });

      await db
        .insert(adminNotificationReads)
        .values({ notificationId: body.id, userId: user.id })
        .onConflictDoNothing();
      return Response.json({ ok: true });
    }

    return Response.json({ ok: false, error: "BAD_REQUEST" }, { status: 400 });
  } catch (error) {
    console.error("[notifications] mark-read failed", error);
    return Response.json({ ok: false, error: "INTERNAL" }, { status: 500 });
  }
}

/** حذف وضعیت خوانده‌شدن (برای اعلان دستی «علامت‌گذاری به‌عنوان خوانده‌نشده») — به‌ندرت لازم است. */
export async function DELETE(request: Request) {
  const user = await getCurrentUser();
  if (!user || (user.role !== "ADMIN" && user.role !== "OWNER" && user.role !== "SUPPORT")) {
    return Response.json({ ok: false, error: "FORBIDDEN" }, { status: 403 });
  }
  if (!isSameOriginRequest(request)) {
    return Response.json({ ok: false, error: "FORBIDDEN" }, { status: 403 });
  }
  const url = new URL(request.url);
  const id = url.searchParams.get("id");
  if (!id) return Response.json({ ok: false, error: "BAD_REQUEST" }, { status: 400 });
  await db
    .delete(adminNotificationReads)
    .where(and(eq(adminNotificationReads.notificationId, id), eq(adminNotificationReads.userId, user.id)));
  return Response.json({ ok: true });
}
