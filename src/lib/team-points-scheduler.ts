import { ensureSchema } from "@/lib/migrate";
import { teamPointsTick } from "@/lib/team-points";

/**
 * حلقه‌ی زمان‌بند امتیاز تیم (نسخه ۲.۱):
 * هر ۶۰ دقیقه یک‌بار چک می‌کند که آیا دوره‌ی شمسی تمام‌شده‌ای بدون برنده
 * مانده است. تسویه خودش idempotent است (یکتای period)، پس حتی اگر کانتینر
 * چندبار ری‌استارت شود هر دوره دقیقا یک‌بار برنده می‌گیرد.
 */

const CHECK_INTERVAL_MS = 60 * 60 * 1000;

let loopStarted = false;

export function startTeamPointsScheduler(): void {
  if (loopStarted) return;
  loopStarted = true;

  (async () => {
    await new Promise((r) => setTimeout(r, 25_000)); // صبر برای migration کامل
    while (true) {
      try {
        await ensureSchema();
        await teamPointsTick();
      } catch (error) {
        console.error("[team-points] خطای حلقه زمان‌بند:", error);
      }
      await new Promise((r) => setTimeout(r, CHECK_INTERVAL_MS));
    }
  })();
}
