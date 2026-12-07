import { eq } from "drizzle-orm";

import { db } from "@/db";
import { adminUserPrefs } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { isSameOriginRequest, readJsonBody } from "@/lib/request-guard";

export const dynamic = "force-dynamic";

/** تنظیمات per-admin پنل — فاز ۱: فقط صدای اعلان. نسخه ۲.۰.۳: SUPPORT هم مجاز. */
export async function GET() {
  const user = await getCurrentUser();
  if (!user || (user.role !== "ADMIN" && user.role !== "OWNER" && user.role !== "SUPPORT")) {
    return Response.json({ ok: false, error: "FORBIDDEN" }, { status: 403 });
  }
  const row = (await db.select().from(adminUserPrefs).where(eq(adminUserPrefs.userId, user.id)).limit(1))[0];
  return Response.json({ ok: true, prefs: row ?? { soundEnabled: true } });
}

export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user || (user.role !== "ADMIN" && user.role !== "OWNER" && user.role !== "SUPPORT")) {
    return Response.json({ ok: false, error: "FORBIDDEN" }, { status: 403 });
  }
  // نسخه ۳.۲.۲ — درخواست کوکی‌محور: Origin همان سایت + بدنه‌ی محدود.
  if (!isSameOriginRequest(request)) {
    return Response.json({ ok: false, error: "FORBIDDEN" }, { status: 403 });
  }
  try {
    const parsed = await readJsonBody<{ soundEnabled?: boolean }>(request, 4 * 1024);
    if (!parsed.ok) return Response.json({ ok: false, error: "PAYLOAD_TOO_LARGE" }, { status: 413 });
    const body = parsed.data;
    if (typeof body.soundEnabled === "boolean") {
      await db
        .insert(adminUserPrefs)
        .values({ userId: user.id, soundEnabled: body.soundEnabled, updatedAt: new Date() })
        .onConflictDoUpdate({
          target: adminUserPrefs.userId,
          set: { soundEnabled: body.soundEnabled, updatedAt: new Date() },
        });
    }
    return Response.json({ ok: true });
  } catch (error) {
    console.error("[prefs] save failed", error);
    return Response.json({ ok: false, error: "INTERNAL" }, { status: 500 });
  }
}
