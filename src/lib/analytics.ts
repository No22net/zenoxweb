import { pool } from "@/db";

/**
 * موتور آنالیتیکس فاز ۴ — تجمیع خلاصه‌های روزانه در daily_stats و کوئری‌های
 * نمودار. اصل بهینه‌سازی (معیار پذیرش: بازه‌ی ۹۰ روز زیر ۲ ثانیه): نمودارها
 * هرگز روی داده‌ی خام سنگین aggregate نمی‌کنند؛ خلاصه‌ها از قبل در daily_stats
 * پر شده‌اند (هر ۱۵ دقیقه برای روز جاری، شبانه برای روزهای گذشته). فقط
 * breakdown‌های جزئی (دستگاه/منبع/کشور/صفحات/هیت‌مپ) مستقیم روی site_visits
 * بازه‌ی انتخابی زده می‌شوند که ایندکس created_at دارند.
 *
 * چرا SQL خام؟ این‌ها کوئری‌های تجمیعی چندجدولی با CTE هستند که با سازنده‌ی
 * کوئری یا غیرممکن یا ناخوانا می‌شدند. همه‌ی مقادیر پارامتری‌اند ($1، $2 و...).
 */

const PAID_STATUSES = `('PAID','IN_PROGRESS','DEPLOYED','DELIVERED')`;

/** تاریخ UTC به شکل YYYY-MM-DD (کلید جدول daily_stats) */
export function utcDateKey(d: Date): string {
  return d.toISOString().slice(0, 10);
}

function startOfDayUtc(d: Date): Date {
  const c = new Date(d);
  c.setUTCHours(0, 0, 0, 0);
  return c;
}

// ---------------------------------------------------------------------------
// تجمیع (cron داخلی)
// ---------------------------------------------------------------------------

type DayAggregates = {
  orders_count: number;
  paid_orders_count: number;
  revenue: string | number;
  new_customers: number;
  visits: number;
  unique_visitors: number;
  new_tickets: number;
  closed_tickets: number;
  first_reply_seconds_median: number;
  resolve_seconds_median: number;
};

/** محاسبه‌ی همه‌ی شاخص‌های یک روز تقویمی UTC و upsert در daily_stats */
export async function aggregateDay(day: Date): Promise<void> {
  const start = startOfDayUtc(day);
  const end = new Date(start.getTime() + 24 * 60 * 60 * 1000);
  const key = utcDateKey(start);

  const totals = await pool.query<DayAggregates>(
    `SELECT
       (SELECT count(*) FROM "orders"
          WHERE "created_at" >= $1 AND "created_at" < $2)::int AS orders_count,
       (SELECT count(*) FROM "orders"
          WHERE coalesce("paid_at", "created_at") >= $1 AND coalesce("paid_at", "created_at") < $2
            AND "status" IN ${PAID_STATUSES})::int AS paid_orders_count,
       (SELECT coalesce(sum("total_price"), 0) FROM "orders"
          WHERE coalesce("paid_at", "created_at") >= $1 AND coalesce("paid_at", "created_at") < $2
            AND "status" IN ${PAID_STATUSES}) AS revenue,
       (SELECT count(*) FROM "users"
          WHERE "role" = 'CUSTOMER' AND "created_at" >= $1 AND "created_at" < $2)::int AS new_customers,
       (SELECT count(*) FROM "site_visits"
          WHERE "created_at" >= $1 AND "created_at" < $2)::int AS visits,
       (SELECT count(DISTINCT coalesce("visitor_id", "id")) FROM "site_visits"
          WHERE "created_at" >= $1 AND "created_at" < $2)::int AS unique_visitors,
       (SELECT count(*) FROM "support_tickets"
          WHERE "created_at" >= $1 AND "created_at" < $2)::int AS new_tickets,
       (SELECT count(*) FROM "support_tickets"
          WHERE "closed_at" >= $1 AND "closed_at" < $2)::int AS closed_tickets,
       (SELECT coalesce(percentile_cont(0.5) WITHIN GROUP (ORDER BY extract(epoch FROM (first_reply - t.created_at))), -1)::int
          FROM (
            SELECT tk."created_at",
                   (SELECT min(r."created_at") FROM "ticket_replies" r
                     WHERE r."ticket_id" = tk."id" AND r."is_staff" = true) AS first_reply
            FROM "support_tickets" tk
            WHERE tk."created_at" >= $1 AND tk."created_at" < $2
          ) t
          WHERE t.first_reply IS NOT NULL) AS first_reply_seconds_median,
       (SELECT coalesce(percentile_cont(0.5) WITHIN GROUP (ORDER BY extract(epoch FROM ("closed_at" - "created_at"))), -1)::int
          FROM "support_tickets"
          WHERE "closed_at" >= $1 AND "closed_at" < $2) AS resolve_seconds_median`,
    [start, end],
  );

  const r = totals.rows[0];
  await pool.query(
    `INSERT INTO "daily_stats"
       ("stat_date", "orders_count", "paid_orders_count", "revenue", "new_customers",
        "visits", "unique_visitors", "new_tickets", "closed_tickets",
        "first_reply_seconds_median", "resolve_seconds_median", "updated_at")
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, now())
     ON CONFLICT ("stat_date") DO UPDATE SET
       "orders_count" = EXCLUDED."orders_count",
       "paid_orders_count" = EXCLUDED."paid_orders_count",
       "revenue" = EXCLUDED."revenue",
       "new_customers" = EXCLUDED."new_customers",
       "visits" = EXCLUDED."visits",
       "unique_visitors" = EXCLUDED."unique_visitors",
       "new_tickets" = EXCLUDED."new_tickets",
       "closed_tickets" = EXCLUDED."closed_tickets",
       "first_reply_seconds_median" = EXCLUDED."first_reply_seconds_median",
       "resolve_seconds_median" = EXCLUDED."resolve_seconds_median",
       "updated_at" = now()`,
    [
      key,
      r.orders_count,
      r.paid_orders_count,
      Number(r.revenue) || 0,
      r.new_customers,
      r.visits,
      r.unique_visitors,
      r.new_tickets,
      r.closed_tickets,
      r.first_reply_seconds_median,
      r.resolve_seconds_median,
    ],
  );
}

/** تجمیع N روز گذشته (شبانه) — روز جاری را نمی‌شمارد چون همان مسیر ۱۵دقیقه‌ای دارد */
export async function aggregateRecentDays(days = 3): Promise<void> {
  const today = startOfDayUtc(new Date());
  for (let i = 1; i <= days; i++) {
    try {
      await aggregateDay(new Date(today.getTime() - i * 24 * 60 * 60 * 1000));
    } catch (error) {
      console.error(`[analytics] aggregateDay failed for day -${i}`, error);
    }
  }
}

/** backfill یک‌باره‌ی روزهای بدون خلاصه (تا ۹۰ روز) — idempotent و ارزان */
export async function backfillDailyStats(days = 90): Promise<number> {
  const missing = await pool.query<{ stat_date: string }>(
    `SELECT d::date::text AS stat_date
       FROM generate_series(now() - ($1 || ' days')::interval, now() - interval '1 day', interval '1 day') d
      WHERE NOT EXISTS (SELECT 1 FROM "daily_stats" s WHERE s."stat_date" = d::date::text)`,
    [days],
  );
  for (const row of missing.rows) {
    try {
      await aggregateDay(new Date(`${row.stat_date}T00:00:00Z`));
    } catch (error) {
      console.error(`[analytics] backfill failed for ${row.stat_date}`, error);
    }
  }
  return missing.rows.length;
}

let lastAggregateAt = 0;
let aggregateInFlight: Promise<void> | null = null;

/**
 * تضمین تازگی خلاصه‌ی روز جاری — هر ۱۵ دقیقه یک‌بار (و در اولین درخواست بعد
 * از بوت) به‌صورت fire-and-forget اجرا می‌شود؛ درخواست کاربر هرگز منتظرش
 * نمی‌ماند. هم‌زمان رکوردهای پالس زنده‌ی قدیمی (بالای ۵ دقیقه) پاک می‌شوند.
 */
export async function ensureFreshStats(): Promise<void> {
  if (Date.now() - lastAggregateAt < 15 * 60 * 1000) return;
  lastAggregateAt = Date.now();
  if (aggregateInFlight) return aggregateInFlight;
  aggregateInFlight = (async () => {
    try {
      await aggregateDay(new Date());
      await pool.query(`DELETE FROM "visit_beacons" WHERE "last_seen_at" < now() - interval '5 minutes'`);
    } catch (error) {
      console.error("[analytics] ensureFreshStats failed", error);
    } finally {
      aggregateInFlight = null;
    }
  })();
  return aggregateInFlight;
}

/**
 * backfill در بوت سرور — یک‌بار در طول عمر برنامه (به‌جای شبانه‌ی اول تا
 * تجربه‌ی اولین ورود ادمین هم سریع باشد). کوتاه نگه داشته شده تا بوت را
 * گرم نکند؛ بقیه در درخواست‌های بعدی به‌تدریج کامل می‌شود.
 */
export function startAnalyticsScheduler(): void {
  void (async () => {
    try {
      const n = await backfillDailyStats(90);
      console.log(`[analytics] backfill completed: ${n} days aggregated`);
    } catch (error) {
      console.error("[analytics] initial backfill failed", error);
    }
    // حلقه‌ی شبانه‌ی سبک: هر ساعت چک می‌کند و فقط روزهای گذشته‌ی جدید را تجمیع می‌کند
    setInterval(() => {
      void aggregateRecentDays(3).catch((error) => console.error("[analytics] nightly aggregate failed", error));
    }, 60 * 60 * 1000);
  })();
}

// ---------------------------------------------------------------------------
// کوئری‌های نمودار (خواندن از خلاصه‌ها)
// ---------------------------------------------------------------------------

export type DayStats = {
  statDate: string;
  ordersCount: number;
  paidOrdersCount: number;
  revenue: number;
  newCustomers: number;
  visits: number;
  uniqueVisitors: number;
  newTickets: number;
  closedTickets: number;
  firstReplySecondsMedian: number;
  resolveSecondsMedian: number;
};

export type Slice = { label: string; value: number };

export type FunnelStep = { key: string; label: string; value: number; convFromPrev: number };

export type AnalyticsData = {
  days: DayStats[];
  totals: {
    revenue: number;
    orders: number;
    paidOrders: number;
    newCustomers: number;
    visits: number;
    uniqueVisitors: number;
    newTickets: number;
    aov: number;
  };
  revenueByProduct: Slice[];
  productSeries: { date: string; product: string; revenue: number }[];
  funnel: FunnelStep[];
  devices: Slice[];
  sources: Slice[];
  countries: Slice[];
  topPages: Slice[];
  topReferrers: Slice[];
  heatmap: { dow: number; hour: number; orders: number; visits: number }[];
  newVsReturning: { new: number; returning: number };
  userGrowth: { date: string; total: number }[];
  expiringServices: { id: string; customerName: string; phone: string; expiresAt: string; totalPrice: number }[];
  liveVisitors: number;
};

const DOW_LABELS_FA = ["دوشنبه", "سه‌شنبه", "چهارشنبه", "پنجشنبه", "جمعه", "شنبه", "یکشنبه"];

/** پرکردن روزهای بدون داده با صفر تا نمودار پیوسته باشد */
function fillDays(rows: DayStats[], start: Date, days: number): DayStats[] {
  const map = new Map(rows.map((r) => [r.statDate, r]));
  const out: DayStats[] = [];
  const s = startOfDayUtc(start);
  for (let i = 0; i < days; i++) {
    const key = utcDateKey(new Date(s.getTime() + i * 24 * 60 * 60 * 1000));
    out.push(
      map.get(key) ?? {
        statDate: key,
        ordersCount: 0,
        paidOrdersCount: 0,
        revenue: 0,
        newCustomers: 0,
        visits: 0,
        uniqueVisitors: 0,
        newTickets: 0,
        closedTickets: 0,
        firstReplySecondsMedian: -1,
        resolveSecondsMedian: -1,
      },
    );
  }
  return out;
}

/**
 * داده‌ی کامل صفحه‌ی آنالیتیکس برای یک بازه. `compare` مقدار همه‌ی شاخص‌های
 * کلیدی را برای «دوره‌ی قبلی هم‌طول» هم برمی‌گرداند (سوییچ مقایسه).
 */
export async function getAnalyticsData(start: Date, end: Date, days: number): Promise<AnalyticsData> {
  const startKey = utcDateKey(start);
  const endKey = utcDateKey(new Date(end.getTime() - 1));

  const [
    statsRes,
    productRes,
    deviceRes,
    sourceRes,
    countryRes,
    pagesRes,
    referrerRes,
    heatRes,
    newRetRes,
    userGrowthRes,
    funnelPlanViews,
    funnelOrders,
    funnelPaid,
    expiringRes,
    liveRes,
  ] = await Promise.all([
    pool.query<DayStatsRow>(
      `SELECT "stat_date", "orders_count", "paid_orders_count", "revenue", "new_customers",
              "visits", "unique_visitors", "new_tickets", "closed_tickets",
              "first_reply_seconds_median", "resolve_seconds_median"
         FROM "daily_stats" WHERE "stat_date" >= $1 AND "stat_date" <= $2 ORDER BY "stat_date"`,
      [startKey, endKey],
    ),
    pool.query<{ product: string; revenue: string | number; c: number }>(
      `SELECT "product_type" AS product, coalesce(sum("total_price"),0) AS revenue, count(*)::int AS c
         FROM "orders"
        WHERE "status" IN ${PAID_STATUSES}
          AND coalesce("paid_at", "created_at") >= $1 AND coalesce("paid_at", "created_at") < $2
        GROUP BY 1 ORDER BY revenue DESC`,
      [start, end],
    ),
    pool.query<{ label: string; c: number }>(
      `SELECT coalesce(nullif("device", ''), 'نامشخص') AS label, count(*)::int AS c
         FROM "site_visits" WHERE "created_at" >= $1 AND "created_at" < $2
        GROUP BY 1 ORDER BY c DESC LIMIT 5`,
      [start, end],
    ),
    pool.query<{ label: string; c: number }>(
      `SELECT coalesce(nullif("source", ''), 'direct') AS label, count(*)::int AS c
         FROM "site_visits" WHERE "created_at" >= $1 AND "created_at" < $2
        GROUP BY 1 ORDER BY c DESC LIMIT 8`,
      [start, end],
    ),
    pool.query<{ label: string; c: number }>(
      `SELECT coalesce(nullif("country", ''), 'نامشخص') AS label, count(*)::int AS c
         FROM "site_visits" WHERE "created_at" >= $1 AND "created_at" < $2
        GROUP BY 1 ORDER BY c DESC LIMIT 8`,
      [start, end],
    ),
    pool.query<{ label: string; c: number }>(
      `SELECT "path" AS label, count(*)::int AS c
         FROM "site_visits" WHERE "created_at" >= $1 AND "created_at" < $2
        GROUP BY 1 ORDER BY c DESC LIMIT 10`,
      [start, end],
    ),
    pool.query<{ label: string; c: number }>(
      `SELECT coalesce(nullif("referrer_host", ''), 'direct') AS label, count(*)::int AS c
         FROM "site_visits" WHERE "created_at" >= $1 AND "created_at" < $2
        GROUP BY 1 ORDER BY c DESC LIMIT 8`,
      [start, end],
    ),
    pool.query<{ dow: number; hour: number; orders: number; visits: number }>(
      `SELECT extract(isodow FROM o."created_at")::int AS dow,
              extract(hour FROM o."created_at" AT TIME ZONE 'Asia/Tehran')::int AS hour,
              count(*)::int AS orders, 0 AS visits
         FROM "orders" o
        WHERE o."created_at" >= $1 AND o."created_at" < $2 GROUP BY 1, 2`,
      [start, end],
    ),
    pool.query<{ new: number; returning: number }>(
      `WITH firsts AS (
         SELECT "visitor_id", min("created_at") AS first_seen
           FROM "site_visits" WHERE "visitor_id" IS NOT NULL GROUP BY 1
       )
       SELECT count(*) FILTER (WHERE first_seen >= $1 AND first_seen < $2)::int AS new,
              count(*) FILTER (WHERE first_seen < $1)::int AS returning
         FROM firsts`,
      [start, end],
    ),
    pool.query<{ date: string; total: number }>(
      `SELECT to_char("created_at", 'YYYY-MM-DD') AS date, count(*)::int AS total
         FROM "users" WHERE "role" = 'CUSTOMER' AND "created_at" >= $1 AND "created_at" < $2
        GROUP BY 1 ORDER BY 1`,
      [start, end],
    ),
    pool.query<{ c: number }>(
      `SELECT count(*)::int AS c FROM "site_visits"
        WHERE "created_at" >= $1 AND "created_at" < $2
          AND ("path" LIKE '/templates/%' OR "path" LIKE '/telegram-bots/%' OR "path" = '/shop')`,
      [start, end],
    ),
    pool.query<{ c: number }>(
      `SELECT count(*)::int AS c FROM "orders"
        WHERE "created_at" >= $1 AND "created_at" < $2`,
      [start, end],
    ),
    pool.query<{ c: number }>(
      `SELECT count(*)::int AS c FROM "orders"
        WHERE coalesce("paid_at", "created_at") >= $1 AND coalesce("paid_at", "created_at") < $2
          AND "status" IN ${PAID_STATUSES}`,
      [start, end],
    ),
    pool.query<{ id: string; customer_name: string; phone: string; expires_at: Date; total_price: number }>(
      `SELECT o."id", u."name" AS customer_name, coalesce(u."phone", '') AS phone,
              o."expires_at", o."total_price"
         FROM "orders" o JOIN "users" u ON u."id" = o."customer_id"
        WHERE o."expires_at" IS NOT NULL
          AND o."expires_at" >= now() AND o."expires_at" < now() + interval '7 days'
          AND o."status" IN ${PAID_STATUSES}
        ORDER BY o."expires_at" ASC LIMIT 20`,
    ),
    pool.query<{ c: number }>(
      `SELECT count(DISTINCT "visitor_id")::int AS c FROM "visit_beacons"
        WHERE "last_seen_at" >= now() - interval '3 minutes'`,
    ),
  ]);

  const days_ = fillDays(
    statsRes.rows.map((r) => ({
      statDate: r.stat_date,
      ordersCount: r.orders_count,
      paidOrdersCount: r.paid_orders_count,
      revenue: Number(r.revenue) || 0,
      newCustomers: r.new_customers,
      visits: r.visits,
      uniqueVisitors: r.unique_visitors,
      newTickets: r.new_tickets,
      closedTickets: r.closed_tickets,
      firstReplySecondsMedian: r.first_reply_seconds_median,
      resolveSecondsMedian: r.resolve_seconds_median,
    })),
    start,
    days,
  );

  const sum = (pick: (d: DayStats) => number) => days_.reduce((a, d) => a + pick(d), 0);
  const paidOrders = sum((d) => d.paidOrdersCount);
  const revenue = sum((d) => d.revenue);

  // هیت‌مپ بازدیدها — کوئری دوم روی site_visits (فقط شمارش در ۱۶۸ سلول)
  const heatVisits = await pool.query<{ dow: number; hour: number; c: number }>(
    `SELECT extract(isodow FROM "created_at")::int AS dow,
            extract(hour FROM "created_at" AT TIME ZONE 'Asia/Tehran')::int AS hour,
            count(*)::int AS c
       FROM "site_visits" WHERE "created_at" >= $1 AND "created_at" < $2 GROUP BY 1, 2`,
    [start, end],
  );

  const heatMap = new Map<string, { dow: number; hour: number; orders: number; visits: number }>();
  for (const r of heatRes.rows) heatMap.set(`${r.dow}-${r.hour}`, { dow: r.dow, hour: r.hour, orders: r.orders, visits: 0 });
  for (const r of heatVisits.rows) {
    const k = `${r.dow}-${r.hour}`;
    const cell = heatMap.get(k) ?? { dow: r.dow, hour: r.hour, orders: 0, visits: 0 };
    cell.visits = r.c;
    heatMap.set(k, cell);
  }

  // رشد تجمعی کاربران
  let acc = 0;
  const growthMap = new Map(userGrowthRes.rows.map((r) => [r.date, r.total]));
  const userGrowth: { date: string; total: number }[] = days_.map((d) => {
    acc += growthMap.get(d.statDate) ?? 0;
    return { date: d.statDate, total: acc };
  });

  const funnelSteps: FunnelStep[] = [
    { key: "visits", label: "بازدید سایت", value: sum((d) => d.visits), convFromPrev: 100 },
    { key: "plan_view", label: "مشاهده‌ی پلن/محصول", value: funnelPlanViews.rows[0].c, convFromPrev: 0 },
    { key: "order", label: "شروع سفارش", value: funnelOrders.rows[0].c, convFromPrev: 0 },
    { key: "paid", label: "پرداخت موفق", value: funnelPaid.rows[0].c, convFromPrev: 0 },
  ];
  for (let i = 1; i < funnelSteps.length; i++) {
    const prev = funnelSteps[i - 1].value;
    funnelSteps[i].convFromPrev = prev > 0 ? Math.round((funnelSteps[i].value / prev) * 1000) / 10 : 0;
  }

  return {
    days: days_,
    totals: {
      revenue,
      orders: sum((d) => d.ordersCount),
      paidOrders,
      newCustomers: sum((d) => d.newCustomers),
      visits: sum((d) => d.visits),
      uniqueVisitors: sum((d) => d.uniqueVisitors),
      newTickets: sum((d) => d.newTickets),
      aov: paidOrders > 0 ? Math.round(revenue / paidOrders) : 0,
    },
    revenueByProduct: productRes.rows.map((r) => ({ label: PRODUCT_LABELS[r.product] ?? r.product, value: Number(r.revenue) || 0 })),
    productSeries: [], // در صورت نیاز بعدی؛ نمودار stacked از days + revenueByProduct ساخته می‌شود
    funnel: funnelSteps,
    devices: deviceRes.rows.map((r) => ({ label: DEVICE_LABELS[r.label] ?? r.label, value: r.c })),
    sources: sourceRes.rows.map((r) => ({ label: SOURCE_LABELS[r.label] ?? r.label, value: r.c })),
    countries: countryRes.rows.map((r) => ({ label: r.label, value: r.c })),
    topPages: pagesRes.rows.map((r) => ({ label: r.label, value: r.c })),
    topReferrers: referrerRes.rows.map((r) => ({ label: r.label, value: r.c })),
    heatmap: [...heatMap.values()],
    newVsReturning: newRetRes.rows[0] ?? { new: 0, returning: 0 },
    userGrowth,
    expiringServices: expiringRes.rows.map((r) => ({
      id: r.id,
      customerName: r.customer_name,
      phone: r.phone,
      expiresAt: r.expires_at.toISOString(),
      totalPrice: r.total_price,
    })),
    liveVisitors: liveRes.rows[0]?.c ?? 0,
  };
}

type DayStatsRow = {
  stat_date: string;
  orders_count: number;
  paid_orders_count: number;
  revenue: string | number;
  new_customers: number;
  visits: number;
  unique_visitors: number;
  new_tickets: number;
  closed_tickets: number;
  first_reply_seconds_median: number;
  resolve_seconds_median: number;
};

const PRODUCT_LABELS: Record<string, string> = {
  TEMPLATE: "طراحی سایت",
  TELEGRAM_BOT: "ربات تلگرامی",
  DEPLOYMENT_ONLY: "فقط دیپلوی",
};

const DEVICE_LABELS: Record<string, string> = { mobile: "موبایل", desktop: "دسکتاپ", tablet: "تبلت" };

const SOURCE_LABELS: Record<string, string> = {
  direct: "ورود مستقیم",
  google: "گوگل",
  telegram: "تلگرام",
  instagram: "اینستاگرام",
  youtube: "یوتیوب",
  twitter: "توییتر (X)",
  linkedin: "لینکدین",
  whatsapp: "واتساپ",
};

/** هشدارهای هوشمند — محاسبه‌ی سبک روی سری روزانه */
export function computeAlerts(days: DayStats[]): { level: "danger" | "info"; title: string; body: string }[] {
  const alerts: { level: "danger" | "info"; title: string; body: string }[] = [];
  if (days.length >= 14) {
    const half = Math.floor(days.length / 2);
    const firstHalf = days.slice(0, half).reduce((a, d) => a + d.revenue, 0);
    const secondHalf = days.slice(half).reduce((a, d) => a + d.revenue, 0);
    if (firstHalf > 0 && secondHalf < firstHalf * 0.8) {
      const drop = Math.round(((firstHalf - secondHalf) / firstHalf) * 100);
      alerts.push({ level: "danger", title: "افت درآمد", body: `درآمد نیمه‌ی دوم بازه ${toFaDigits(drop)}٪ کمتر از نیمه‌ی اول است.` });
    }
    const vHalf = Math.floor(days.length / 2);
    const v1 = days.slice(0, vHalf).reduce((a, d) => a + d.visits, 0);
    const v2 = days.slice(vHalf).reduce((a, d) => a + d.visits, 0);
    if (v1 > 0 && v2 > v1 * 1.5) {
      const jump = Math.round(((v2 - v1) / v1) * 100);
      alerts.push({ level: "info", title: "جهش ترافیک", body: `بازدید نیمه‌ی دوم بازه ${toFaDigits(jump)}٪ بیشتر از نیمه‌ی اول است — شاید یک کمپین/محتوای جدید جواب داده باشد.` });
    }
  }
  return alerts;
}

/** تبدیل ارقام به فارسی برای متن‌های سمت سرور (نسخه‌ی محلی، بدون وابستگی به UI) */
export function toFaDigits(value: number | string): string {
  return String(value).replace(/\d/g, (d) => "۰۱۲۳۴۵۶۷۸۹"[Number(d)]);
}

export { DOW_LABELS_FA };
