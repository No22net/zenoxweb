import { db } from "@/db";
import { adminAuditLogs } from "@/db/schema";
import { newId } from "@/lib/auth";

/**
 * لاگ حسابرسی ادمین (فاز ۵) — ثبت append-only اکشن‌های مهم: تغییر قیمت، حذف،
 * تغییر وضعیت، تغییر دسترسی‌ها.
 *
 * قرارداد هم‌الگوی notifyAdminsInBackground: هرگز throw نمی‌کند و هرگز اکشن
 * اصلی را کند/متوقف نمی‌کند؛ حسابرسی مزیت است، نه بخشی از تراکنش اصلی.
 */
export async function auditLog(entry: {
  actorId?: string | null;
  actorName?: string;
  action: string;
  entityType?: string;
  entityId?: string | null;
  details?: Record<string, unknown>;
}): Promise<void> {
  try {
    await db.insert(adminAuditLogs).values({
      id: newId(),
      actorId: entry.actorId ?? null,
      actorName: entry.actorName ?? "",
      action: entry.action,
      entityType: entry.entityType ?? "",
      entityId: entry.entityId ?? null,
      details: entry.details ?? null,
    });
  } catch (error) {
    console.error("[audit] failed to write audit log", error);
  }
}

/** نسخه‌ی fire-and-forget برای فراخوانی در اکشن‌های سرور */
export function auditLogInBackground(entry: Parameters<typeof auditLog>[0]): void {
  void auditLog(entry);
}
