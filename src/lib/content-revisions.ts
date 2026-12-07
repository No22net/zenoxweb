import { and, desc, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { contentRevisions } from "@/db/schema";
import { newId } from "@/lib/auth";
import type { ContentEntityType, RevisionAction, RevisionSnapshot } from "./revision-diff";

/**
 * تاریخچه‌ی نسخه‌های محتوا (وبلاگ و نمونه‌کار) — لایه‌ی دیتابیس.
 *
 * همه‌ی منطق خالص (diff، لیست سفید بازگردانی، برچسب فیلدها) در
 * `revision-diff.ts` است تا بدون دیتابیس هم تست شود؛ این فایل فقط
 * ذخیره/خواندن و هرس نسخه‌ها را انجام می‌دهد و همان API قبلی را می‌دهد.
 *
 * چرا snapshot کامل و نه diff؟ بازگردانی باید دقیقاً همان وضعیت قبلی را
 * برگرداند؛ زنجیره‌ی diff یک تغییر جاافتاده را به نسخه‌ی خراب تبدیل می‌کند.
 * هر آیتم حداکثر CONTENT_REVISION_LIMIT نسخه نگه می‌دارد.
 */

export * from "./revision-diff";

export const CONTENT_REVISION_LIMIT = 20;

export type RevisionRow = {
  id: string;
  entityType: string;
  entityId: string;
  action: string;
  title: string;
  summary: string;
  snapshot: RevisionSnapshot;
  actorName: string;
  createdAt: Date;
};

/**
 * ثبت یک نسخه + هرس نسخه‌های قدیمی. مثل auditLog هرگز throw نمی‌کند: شکست
 * تاریخچه نباید ذخیره‌ی محتوا را بشکند.
 */
export async function recordRevision(params: {
  entityType: ContentEntityType;
  entityId: string;
  action: RevisionAction;
  title?: string;
  summary?: string;
  snapshot: RevisionSnapshot;
  actorId?: string | null;
  actorName?: string;
}): Promise<void> {
  try {
    await db.insert(contentRevisions).values({
      id: newId(),
      entityType: params.entityType,
      entityId: params.entityId,
      action: params.action,
      title: (params.title ?? "").replace(/\s+/g, " ").trim().slice(0, 200),
      summary: (params.summary ?? "").replace(/\s+/g, " ").trim().slice(0, 300),
      snapshot: params.snapshot,
      actorId: params.actorId ?? null,
      actorName: params.actorName ?? "",
    });
    await pruneRevisions(params.entityType, params.entityId);
  } catch (error) {
    console.error("[content-revisions] failed to record revision", error);
  }
}

/** نگه‌داشتن فقط آخرین CONTENT_REVISION_LIMIT نسخه از هر آیتم. */
async function pruneRevisions(entityType: ContentEntityType, entityId: string): Promise<void> {
  try {
    await db.execute(sql`
      DELETE FROM "content_revisions"
      WHERE "entity_type" = ${entityType}
        AND "entity_id" = ${entityId}
        AND "id" NOT IN (
          SELECT "id" FROM "content_revisions"
          WHERE "entity_type" = ${entityType} AND "entity_id" = ${entityId}
          ORDER BY "created_at" DESC
          LIMIT ${CONTENT_REVISION_LIMIT}
        )
    `);
  } catch (error) {
    console.error("[content-revisions] prune failed", error);
  }
}

/** آخرین نسخه‌های یک آیتم (جدیدترین اول). */
export async function listRevisions(
  entityType: ContentEntityType,
  entityId: string,
  limit = 10,
): Promise<RevisionRow[]> {
  if (!entityId) return [];
  const rows = await db
    .select()
    .from(contentRevisions)
    .where(and(eq(contentRevisions.entityType, entityType), eq(contentRevisions.entityId, entityId)))
    .orderBy(desc(contentRevisions.createdAt))
    .limit(Math.min(Math.max(limit, 1), 50));
  return rows.map((row) => ({
    id: row.id,
    entityType: row.entityType,
    entityId: row.entityId,
    action: row.action,
    title: row.title,
    summary: row.summary,
    snapshot: (row.snapshot ?? {}) as RevisionSnapshot,
    actorName: row.actorName,
    createdAt: row.createdAt,
  }));
}

export async function getRevision(id: string): Promise<RevisionRow | null> {
  if (!id) return null;
  const rows = await db.select().from(contentRevisions).where(eq(contentRevisions.id, id)).limit(1);
  const row = rows[0];
  if (!row) return null;
  return {
    id: row.id,
    entityType: row.entityType,
    entityId: row.entityId,
    action: row.action,
    title: row.title,
    summary: row.summary,
    snapshot: (row.snapshot ?? {}) as RevisionSnapshot,
    actorName: row.actorName,
    createdAt: row.createdAt,
  };
}
