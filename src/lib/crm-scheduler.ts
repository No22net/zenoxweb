import { ensureSchema } from "@/lib/migrate";
import { checkCrmReminders } from "@/lib/crm";

/**
 * حلقه‌ی زمان‌بند یادآوری‌های CRM — هم‌الگو با startBackupScheduler در
 * src/lib/backup-scheduler.ts. هر یک ساعت یک‌بار سرنخ‌های بی‌پاسخ و
 * سفارش‌های نزدیک به انقضای هاستینگ/دامنه را چک می‌کند و از طریق بات
 * تلگرام داخلی مالک/ادمین (نه پیامک/ایمیل مشتری) اطلاع می‌دهد.
 */

// فاز ۲: از هر ۱ ساعت به هر ۱۵ دقیقه کاهش یافت تا یادآوری‌های سرسید پیگیری
// (follow_up_at) به‌موقع اطلاع داده شوند — بار کوئری‌ها ناچیز است (ایندکس‌دار).
const CHECK_INTERVAL_MS = 15 * 60 * 1000;

let loopStarted = false;

export function startCrmReminderScheduler(): void {
  if (loopStarted) return;
  loopStarted = true;

  (async () => {
    // یک تاخیر کوتاه اولیه تا سرور کامل بالا بیاید و migration تمام شود
    await new Promise((r) => setTimeout(r, 20_000));
    while (true) {
      try {
        await ensureSchema();
        await checkCrmReminders();
      } catch (error) {
        console.error("[crm] خطای حلقه‌ی زمان‌بند یادآوری‌های CRM:", error);
      }
      await new Promise((r) => setTimeout(r, CHECK_INTERVAL_MS));
    }
  })();
}
