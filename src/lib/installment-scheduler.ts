import { and, eq, isNotNull, lte, ne, sql } from "drizzle-orm";
import { db } from "@/db";
import { contractInstallments, contracts } from "@/db/schema";
import { ensureSchema } from "@/lib/migrate";
import { notifyInstallmentDue } from "@/lib/contract-notify";

/**
 * نسخه ۲.۹ — زمان‌بند یادآوری سررسید اقساط.
 *
 * هم‌الگوی startCrmReminderScheduler / startBackupScheduler: حلقه‌ی پس‌زمینه‌ی
 * طول‌عمر-برنامه که در instrumentation.ts ثبت می‌شود، هر ۶ ساعت اجرا می‌شود و
 * یک‌بار برای هر قسط (ستون reminder_sent_at) پیام می‌فرستد — بنابراین مشتری
 * بیش از یک پیام برای همان سررسید نمی‌گیرد و اگر تاریخ را عوض کنید دوباره
 * یادآوری ارسال می‌شود (چون reminder_sent_at < due_date می‌شود).
 *
 * پنجره: از ۳ روز مانده به سررسید تا ۷ روز بعد از آن. قسط‌های شناور
 * (due_date خالی) اصلاً وارد این چرخه نمی‌شوند.
 */

const CHECK_INTERVAL_MS = 6 * 60 * 60 * 1000; // هر ۶ ساعت
const LEAD_DAYS = 3;
const GRACE_DAYS = 7;

let loopStarted = false;

export async function checkInstallmentReminders(): Promise<number> {
  const now = new Date();
  const leadFrom = new Date(now.getTime() - GRACE_DAYS * 24 * 60 * 60 * 1000);
  const leadTo = new Date(now.getTime() + LEAD_DAYS * 24 * 60 * 60 * 1000);

  const due = await db
    .select({
      inst: contractInstallments,
      contract: contracts,
    })
    .from(contractInstallments)
    .innerJoin(contracts, eq(contractInstallments.contractId, contracts.id))
    .where(
      and(
        eq(contractInstallments.status, "PENDING"),
        isNotNull(contractInstallments.dueDate),
        // یا هنوز یادآوری نرفته، یا سررسید عوض شده و از آخرین یادآوری گذشته است
        sql`(${contractInstallments.reminderSentAt} IS NULL OR ${contractInstallments.reminderSentAt} < ${contractInstallments.dueDate})`,
        lte(contractInstallments.dueDate, leadTo),
        sql`${contractInstallments.dueDate} >= ${leadFrom}`,
        ne(contracts.status, "CANCELED"),
      ),
    )
    .limit(50);

  let sent = 0;
  for (const row of due) {
    if (!row.inst.dueDate) continue;
    const dueAt = new Date(row.inst.dueDate).getTime();
    const daysLeft = Math.ceil((dueAt - now.getTime()) / (24 * 60 * 60 * 1000));
    try {
      await notifyInstallmentDue({
        contractId: row.inst.contractId,
        installmentId: row.inst.id,
        daysLeft,
      });
      await db
        .update(contractInstallments)
        .set({ reminderSentAt: now, updatedAt: new Date() })
        .where(eq(contractInstallments.id, row.inst.id));
      sent++;
    } catch (error) {
      console.error("[installments] reminder failed", row.inst.id, error);
    }
  }
  return sent;
}

export function startInstallmentScheduler(): void {
  if (loopStarted) return;
  loopStarted = true;

  (async () => {
    // تاخیر اولیه تا سرور و migration کامل بالا بیاید
    await new Promise((r) => setTimeout(r, 30_000));
    while (true) {
      try {
        await ensureSchema();
        const sent = await checkInstallmentReminders();
        if (sent > 0) console.log(`[installments] ${sent} reminder(s) sent`);
      } catch (error) {
        console.error("[installments] خطای حلقه‌ی زمان‌بند اقساط:", error);
      }
      await new Promise((r) => setTimeout(r, CHECK_INTERVAL_MS));
    }
  })();
}
