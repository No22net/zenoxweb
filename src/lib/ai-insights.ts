import { desc, gte, and, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { aiInsights, orders, users, supportTickets, dailyStats, siteVisits } from "@/db/schema";
import { newId } from "@/lib/auth";
import { chatCompletion, isAiConfigured } from "@/lib/zai";
import { ensureSchema } from "@/lib/migrate";

/**
 * «چک‌آپ هوشمند داشبورد» (تصمیم مالک، نسخه ۲.۱):
 * هر ۴ ساعت یک اسنپ‌شات از وضعیت سایت گرفته می‌شود (سفارش‌های تازه، پرداخت‌ها،
 * تیکت‌های باز، بازدیدها، روند ۱۴ روزه) و به glm-5.3 داده می‌شود تا تغییرات
 * مهم را خلاصه کند و پیشنهاد عملی بدهد. خروجی در جدول ai_insights ثبت و در
 * پنل ادمین نمایش داده می‌شود.
 */

const DAILY_CHECK_INTERVAL_MS = 4 * 60 * 60 * 1000; // ۴ ساعت

export type DashboardSnapshot = {
  last4h: {
    newOrders: number;
    paidOrders: number;
    revenue: number;
    newUsers: number;
    visits: number;
    newTickets: number;
  };
  openTickets: number;
  urgentTickets: number;
  pendingTasksVisible: number;
  trend14d: { date: string; visits: number; orders: number; revenue: number; tickets: number }[];
};

/** اسنپ‌شات وضعیت سایت — همه کوئری‌ها موازی و سبک. */
export async function collectDashboardSnapshot(): Promise<DashboardSnapshot> {
  const fourHoursAgo = new Date(Date.now() - 4 * 3600 * 1000);
  const fourteenDaysAgo = new Date(Date.now() - 14 * 24 * 3600 * 1000);
  const paidSql = sql`${orders.status} in ('PAID','IN_PROGRESS','DEPLOYED','DELIVERED')`;

  const [
    newOrdersRow,
    paidRow,
    revenueRow,
    newUsersRow,
    visitsRow,
    newTicketsRow,
    openTicketsRow,
    urgentTicketsRow,
    trendRows,
  ] = await Promise.all([
    db.select({ c: sql<number>`count(*)::int` }).from(orders).where(gte(orders.createdAt, fourHoursAgo)),
    db.select({ c: sql<number>`count(*)::int` }).from(orders).where(and(gte(orders.createdAt, fourHoursAgo), paidSql)),
    db.select({ s: sql<number>`coalesce(sum(${orders.totalPrice}),0)::int` }).from(orders).where(and(gte(orders.createdAt, fourHoursAgo), paidSql)),
    db.select({ c: sql<number>`count(*)::int` }).from(users).where(and(gte(users.createdAt, fourHoursAgo), eq(users.role, "CUSTOMER"))),
    db.select({ c: sql<number>`count(*)::int` }).from(siteVisits).where(gte(siteVisits.createdAt, fourHoursAgo)),
    db.select({ c: sql<number>`count(*)::int` }).from(supportTickets).where(gte(supportTickets.createdAt, fourHoursAgo)),
    db.select({ c: sql<number>`count(*)::int` }).from(supportTickets).where(sql`${supportTickets.status} in ('OPEN','ANSWERED')`),
    db.select({ c: sql<number>`count(*)::int` }).from(supportTickets).where(eq(supportTickets.priority, "URGENT")),
    db.select().from(dailyStats).where(gte(dailyStats.statDate, fourteenDaysAgo.toISOString().slice(0, 10))),
  ]);

  return {
    last4h: {
      newOrders: newOrdersRow[0]?.c ?? 0,
      paidOrders: paidRow[0]?.c ?? 0,
      revenue: revenueRow[0]?.s ?? 0,
      newUsers: newUsersRow[0]?.c ?? 0,
      visits: visitsRow[0]?.c ?? 0,
      newTickets: newTicketsRow[0]?.c ?? 0,
    },
    openTickets: openTicketsRow[0]?.c ?? 0,
    urgentTickets: urgentTicketsRow[0]?.c ?? 0,
    pendingTasksVisible: 0,
    trend14d: trendRows
      .sort((a, b) => a.statDate.localeCompare(b.statDate))
      .map((r) => ({ date: r.statDate, visits: r.visits, orders: r.ordersCount, revenue: r.revenue, tickets: r.newTickets })),
  };
}

function buildInsightPrompt(snapshot: DashboardSnapshot): string {
  return [
    "شما دستیار تحلیل کسب‌وکار «ZeNOxWeb» (استودیو طراحی سایت و ربات تلگرام در ایران) هستید.",
    "این اسنپ‌شات ۴ ساعته و روند ۱۴ روزه‌ی سایت است (JSON):",
    JSON.stringify(snapshot),
    "",
    "خروجی را دقیقاً به‌صورت JSON معتبر و فقط JSON برگردانید با ساختار:",
    '{"summary": "حداکثر ۳ جمله فارسی درباره مهم‌ترین تغییرات/نکات", "recommendations": ["پیشنهاد ۱", "پیشنهاد ۲", "پیشنهاد ۳"]}',
    "پیشنهادها باید عملی و کوتاه باشند (مثلا پیگیری تیکت‌های فوری، فرصت فروش، نکته بازاریابی).",
    "اگر عددی مطلقا صفر است، درباره آن جزئیات نسازید؛ روی نکات واقعی تمرکز کنید.",
  ].join("\n");
}

export type AiInsightResult = {
  ok: boolean;
  insightId?: string;
  error?: string;
  summary?: string;
  recommendations?: string[];
};

/** یک اجرای کامل چک ۴ ساعته — هم توسط زمان‌بند و هم دستی از پنل. */
export async function runDashboardInsight(model?: string): Promise<AiInsightResult> {
  await ensureSchema();
  const usedModel = model ?? "";
  if (!isAiConfigured()) {
    await recordFailedInsight(usedModel, "هیچ کلید هوش مصنوعی تنظیم نشده است.");
    return { ok: false, error: "کلید هوش مصنوعی تنظیم نشده است (ZAI_API_KEYS یا QWEN_API_KEYS)." };
  }

  try {
    const snapshot = await collectDashboardSnapshot();
    const res = await chatCompletion({
      model,
      temperature: 0.4,
      // مدل‌های GLM thinking هستند؛ بخشی از توکن‌ها به reasoning می‌رود —
      // سقف باید به‌قدر کافی بالا باشد که خودِ جواب JSON هم جا شود.
      maxTokens: 1600,
      messages: [
        { role: "system", content: "تو یک تحلیلگر کسب‌وکار فارسی‌زبان دقیق و کوتاه‌گوی هستی. فقط JSON معتبر می‌دهی." },
        { role: "user", content: buildInsightPrompt(snapshot) },
      ],
    });

    if (!res.ok) {
      await recordFailedInsight(usedModel, res.error);
      return { ok: false, error: res.error };
    }

    const parsed = parseInsight(res.content);
    if (!parsed) {
      await recordFailedInsight(usedModel, "پاسخ مدل JSON معتبر نبود.");
      return { ok: false, error: "پاسخ مدل JSON معتبر نبود." };
    }

    const insightId = newId();
    await db.insert(aiInsights).values({
      id: insightId,
      kind: "DASHBOARD_CHECK",
      // مدل واقعی که پاسخ داده — ممکن است بعد از سوییچ خودکار با درخواست
      // اولیه فرق داشته باشد (مثلا glm-5.3 پر شد و glm-5.3-flash جواب داد)
      model: res.usedModel,
      summary: parsed.summary,
      recommendations: JSON.stringify(parsed.recommendations),
      promptTokens: res.promptTokens,
      completionTokens: res.completionTokens,
      durationMs: res.durationMs,
      status: "SUCCESS",
    });
    return { ok: true, insightId, summary: parsed.summary, recommendations: parsed.recommendations };
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    await recordFailedInsight(usedModel, msg);
    return { ok: false, error: msg };
  }
}

function parseInsight(content: string): { summary: string; recommendations: string[] } | null {
  try {
    // مدل گاهی JSON را در ```json ... ``` می‌پیچد — استخراج مقاوم
    const match = content.match(/\{[\s\S]*\}/);
    if (!match) return null;
    const parsed = JSON.parse(match[0]) as { summary?: string; recommendations?: unknown };
    const recommendations = Array.isArray(parsed.recommendations)
      ? parsed.recommendations.filter((r): r is string => typeof r === "string").slice(0, 6)
      : [];
    if (!parsed.summary) return null;
    return { summary: parsed.summary, recommendations };
  } catch {
    return null;
  }
}

async function recordFailedInsight(model: string, message: string): Promise<void> {
  try {
    await db.insert(aiInsights).values({
      id: newId(),
      kind: "DASHBOARD_CHECK",
      model,
      summary: "",
      recommendations: "[]",
      status: "FAILED",
      errorMessage: message.slice(0, 500),
    });
  } catch (error) {
    console.error("[ai-insights] ثبت خطای بررسی ناموفق بود:", error);
  }
}

/** گزارش‌های اخیر برای صفحه پنل. */
export async function getRecentInsights(limit = 20) {
  return db.select().from(aiInsights).orderBy(desc(aiInsights.createdAt)).limit(limit);
}

/** آخرین گزارش موفق — برای ویجت داشبورد اصلی. */
export async function getLatestInsight() {
  const rows = await db
    .select()
    .from(aiInsights)
    .where(eq(aiInsights.status, "SUCCESS"))
    .orderBy(desc(aiInsights.createdAt))
    .limit(1);
  return rows[0] ?? null;
}

// ------------------- زمان‌بند (یک‌بار در بوت سرور شروع می‌شود) -------------------

let loopStarted = false;

export function startAiInsightScheduler(): void {
  if (loopStarted) return;
  loopStarted = true;

  (async () => {
    // کمی صبر تا migration و دیتابیس کامل بالا بیاید
    await new Promise((r) => setTimeout(r, 20_000));
    while (true) {
      try {
        const last = await db.select().from(aiInsights).orderBy(desc(aiInsights.createdAt)).limit(1);
        const lastMs = last[0]?.createdAt ? new Date(last[0].createdAt).getTime() : 0;
        if (Date.now() - lastMs >= DAILY_CHECK_INTERVAL_MS) {
          console.log("[ai-insights] زمان چک ۴ ساعته‌ی داشبورد رسیده — در حال اجرا...");
          await runDashboardInsight();
        }
      } catch (error) {
        console.error("[ai-insights] خطای حلقه زمان‌بند:", error);
      }
      await new Promise((r) => setTimeout(r, 10 * 60 * 1000)); // هر ۱۰ دقیقه چک شود آیا ۴ ساعت گذشته
    }
  })();
}
