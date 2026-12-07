import PageSkeleton from "@/components/PageSkeleton";

/**
 * لودینگ پنل ادمین — هم‌الگوی لودینگ سایت؛ صفحات پنل همگی force-dynamic
 * و سنگین‌ترند، پس فیدبک فوری اسکلت حس سرعت را حفظ می‌کند.
 */
export default function Loading() {
  return <PageSkeleton />;
}
