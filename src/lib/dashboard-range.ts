/**
 * این فایل عمداً از هرگونه ایمپورت مربوط به دیتابیس (@/db, drizzle-orm, pg)
 * خالی است. DashboardRangePicker یک کامپوننت کلاینتی است و اگر این ثابت‌ها
 * را مستقیماً از src/lib/dashboard.ts می‌خواند (که db را ایمپورت می‌کند)،
 * باندلر هنگام build سعی می‌کند ماژول pg را برای مرورگر هم resolve کند و
 * روی ماژول‌های Node-only مثل net/tls/fs/dns شکست می‌خورد. با جدا نگه‌داشتن
 * این ثابت‌ها در یک فایل مستقل، کامپوننت کلاینت هرگز به db.ts زنجیر نمی‌شود.
 */
export const DASHBOARD_RANGES = ["7d", "30d", "90d", "365d", "all"] as const;
export type DashboardRange = (typeof DASHBOARD_RANGES)[number];

export const DASHBOARD_RANGE_LABELS: Record<DashboardRange, string> = {
  "7d": "۷ روز اخیر",
  "30d": "۳۰ روز اخیر",
  "90d": "۳ ماه اخیر",
  "365d": "۱ سال اخیر",
  all: "کل بازه",
};

export function sanitizeRange(input: string | undefined | null): DashboardRange {
  return (DASHBOARD_RANGES as readonly string[]).includes(input ?? "")
    ? (input as DashboardRange)
    : "30d";
}

// انواع (type) داده‌ی داشبورد هم عمداً این‌جا هستند، نه در dashboard.ts —
// چون DashboardCharts.tsx (کامپوننت کلاینتی) به این‌ها نیاز دارد و اگر از
// dashboard.ts می‌آمدند، کل زنجیره‌ی db/pg را هم به باندل مرورگر می‌کشاندند.
export type RevenueBySource = {
  productType: string;
  label: string;
  revenue: number;
  deploymentRevenue: number;
  count: number;
};

export type DashboardData = {
  range: DashboardRange;
  totals: {
    visits: number;
    customers: number;
    totalOrders: number;
    paidOrders: number;
    revenue: number;
    conversionRate: string;
  };
  revenueBySource: RevenueBySource[];
  revenueTrend: { bucket: string; revenue: number }[];
  userTrend: { bucket: string; newUsers: number }[];
  orderTrend: { bucket: string; count: number }[];
  revenueByPlan: { plan: string; sum: number; count: number }[];
  bestSellers: { title: string; count: number; revenue: number }[];
};
