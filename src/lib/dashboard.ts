import { and, eq, gte, sql } from "drizzle-orm";
import { db } from "@/db";
import { orders, users, siteVisits, templates } from "@/db/schema";
import type { DashboardRange, DashboardData, RevenueBySource } from "./dashboard-range";

// ثابت‌ها و انواع (بدون وابستگی به دیتابیس) از dashboard-range.ts دوباره
// صادر می‌شوند تا کدهایی که قبلاً از src/lib/dashboard ایمپورت می‌کردند
// نشکنند — اما کامپوننت‌های کلاینتی باید مستقیماً از dashboard-range.ts
// ایمپورت کنند تا هرگز به این فایل (که db را می‌آورد) زنجیر نشوند.
export {
  DASHBOARD_RANGES,
  DASHBOARD_RANGE_LABELS,
  sanitizeRange,
  type DashboardRange,
  type DashboardData,
  type RevenueBySource,
} from "./dashboard-range";

const RANGE_DAYS: Record<DashboardRange, number | null> = {
  "7d": 7,
  "30d": 30,
  "90d": 90,
  "365d": 365,
  all: null,
};

function rangeStart(range: DashboardRange): Date | null {
  const days = RANGE_DAYS[range];
  if (days === null) return null;
  return new Date(Date.now() - days * 24 * 60 * 60 * 1000);
}

/** برای نمودارهای روند، انتخاب گروه‌بندی بر اساس روز یا ماه — بازه‌ی طولانی (۱سال/کل) با گروه‌بندی روزانه هزاران نقطه تولید می‌کند که هم کند است هم غیرقابل‌خواندن؛ برای این بازه‌ها ماهانه گروه می‌کنیم. */
function bucketFormat(range: DashboardRange): "day" | "month" {
  return range === "365d" || range === "all" ? "month" : "day";
}

const PRODUCT_TYPE_LABELS: Record<string, string> = {
  TEMPLATE: "طراحی سایت",
  TELEGRAM_BOT: "ربات تلگرامی",
  DEPLOYMENT_ONLY: "فقط دیپلوی",
};

/**
 * آمار کامل داشبورد مدیریت برای یک بازه‌ی زمانی مشخص. همه‌ی کوئری‌ها با
 * Promise.all موازی اجرا می‌شوند تا زمان بارگذاری صفحه به کندترین کوئری
 * محدود شود نه مجموع همه‌شان.
 */
export async function getDashboardData(range: DashboardRange): Promise<DashboardData> {
  const start = rangeStart(range);
  const bucket = bucketFormat(range);
  const bucketSqlOrders = bucket === "day"
    ? sql<string>`to_char(${orders.createdAt}, 'YYYY-MM-DD')`
    : sql<string>`to_char(${orders.createdAt}, 'YYYY-MM')`;
  const bucketSqlUsers = bucket === "day"
    ? sql<string>`to_char(${users.createdAt}, 'YYYY-MM-DD')`
    : sql<string>`to_char(${users.createdAt}, 'YYYY-MM')`;

  const orderDateFilter = start ? gte(orders.createdAt, start) : undefined;
  const userDateFilter = start ? gte(users.createdAt, start) : undefined;
  const visitDateFilter = start ? gte(siteVisits.createdAt, start) : undefined;

  const paidStatusSql = sql`${orders.status} in ('PAID','IN_PROGRESS','DEPLOYED','DELIVERED')`;
  const paidFilter = start ? and(paidStatusSql, orderDateFilter) : paidStatusSql;

  const [
    visitRows,
    customerRows,
    totalOrderRows,
    paidOrderRows,
    revenueRows,
    revenueBySourceRows,
    revenueTrendRows,
    userTrendRows,
    orderTrendRows,
    revenueByPlanRows,
    bestSellerRows,
  ] = await Promise.all([
    db
      .select({ c: sql<number>`count(*)::int` })
      .from(siteVisits)
      .where(visitDateFilter),
    db
      .select({ c: sql<number>`count(*)::int` })
      .from(users)
      .where(userDateFilter ? and(eq(users.role, "CUSTOMER"), userDateFilter) : eq(users.role, "CUSTOMER")),
    db
      .select({ c: sql<number>`count(*)::int` })
      .from(orders)
      .where(orderDateFilter),
    db
      .select({ c: sql<number>`count(*)::int` })
      .from(orders)
      .where(paidFilter),
    db
      .select({ sum: sql<number>`coalesce(sum(${orders.totalPrice}),0)::int` })
      .from(orders)
      .where(paidFilter),
    // درآمد تفکیک‌شده به ازای نوع محصول (طراحی سایت / ربات تلگرامی / فقط دیپلوی).
    // deploymentRevenue همان هزینه‌ی دیپلوی داخل سفارش‌های TEMPLATE است که
    // جدا از قیمت طراحی نگه داشته می‌شود — یعنی این ستون همان «درآمد از دیپلوی»
    // است که کنار «درآمد از سایت» و «درآمد از ربات» نمایش داده می‌شود.
    db
      .select({
        productType: orders.productType,
        revenue: sql<number>`coalesce(sum(${orders.totalPrice}),0)::int`,
        deploymentRevenue: sql<number>`coalesce(sum(${orders.deploymentFee}),0)::int`,
        count: sql<number>`count(*)::int`,
      })
      .from(orders)
      .where(paidFilter)
      .groupBy(orders.productType),
    db
      .select({ bucket: bucketSqlOrders, revenue: sql<number>`coalesce(sum(${orders.totalPrice}),0)::int` })
      .from(orders)
      .where(paidFilter)
      .groupBy(bucketSqlOrders)
      .orderBy(bucketSqlOrders),
    db
      .select({ bucket: bucketSqlUsers, newUsers: sql<number>`count(*)::int` })
      .from(users)
      .where(userDateFilter ? and(eq(users.role, "CUSTOMER"), userDateFilter) : eq(users.role, "CUSTOMER"))
      .groupBy(bucketSqlUsers)
      .orderBy(bucketSqlUsers),
    db
      .select({ bucket: bucketSqlOrders, count: sql<number>`count(*)::int` })
      .from(orders)
      .where(orderDateFilter)
      .groupBy(bucketSqlOrders)
      .orderBy(bucketSqlOrders),
    db
      .select({
        plan: orders.hostingPlanName,
        sum: sql<number>`coalesce(sum(${orders.totalPrice}),0)::int`,
        count: sql<number>`count(*)::int`,
      })
      .from(orders)
      .where(and(paidFilter, sql`${orders.hostingPlanName} <> ''`))
      .groupBy(orders.hostingPlanName),
    db
      .select({
        title: templates.title,
        count: sql<number>`count(*)::int`,
        revenue: sql<number>`coalesce(sum(${orders.totalPrice}),0)::int`,
      })
      .from(orders)
      .innerJoin(templates, eq(orders.templateId, templates.id))
      .where(orderDateFilter)
      .groupBy(templates.title)
      .orderBy(sql`count(*) desc`)
      .limit(5),
  ]);

  const totalOrders = totalOrderRows[0]?.c ?? 0;
  const paidOrders = paidOrderRows[0]?.c ?? 0;
  const revenue = revenueRows[0]?.sum ?? 0;
  const conversionRate = totalOrders > 0 ? ((paidOrders / totalOrders) * 100).toFixed(1) : "0.0";

  const revenueBySource: RevenueBySource[] = revenueBySourceRows.map((r) => ({
    productType: r.productType,
    label: PRODUCT_TYPE_LABELS[r.productType] ?? r.productType,
    // برای سفارش‌های TEMPLATE، هزینه‌ی دیپلوی از قیمت طراحی کم می‌شود تا دو
    // ستون (درآمد سایت / درآمد دیپلوی) هم‌پوشانی نداشته باشند و مجموعشان با
    // درآمد کل برابر باشد.
    revenue: r.productType === "TEMPLATE" ? r.revenue - r.deploymentRevenue : r.revenue,
    deploymentRevenue: r.productType === "DEPLOYMENT_ONLY" ? r.revenue : r.deploymentRevenue,
    count: r.count,
  }));

  return {
    range,
    totals: {
      visits: visitRows[0]?.c ?? 0,
      customers: customerRows[0]?.c ?? 0,
      totalOrders,
      paidOrders,
      revenue,
      conversionRate,
    },
    revenueBySource,
    revenueTrend: revenueTrendRows.map((r) => ({ bucket: r.bucket, revenue: r.revenue })),
    userTrend: userTrendRows.map((r) => ({ bucket: r.bucket, newUsers: r.newUsers })),
    orderTrend: orderTrendRows.map((r) => ({ bucket: r.bucket, count: r.count })),
    revenueByPlan: revenueByPlanRows,
    bestSellers: bestSellerRows,
  };
}
