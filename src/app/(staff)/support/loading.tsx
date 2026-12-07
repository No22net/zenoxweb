import PageSkeleton from "@/components/PageSkeleton";

/**
 * لودینگ مسیرهای پنل پشتیبانی — هم‌الگوی لودینگ سایت و ادمین (نسخه ۲.۵).
 * صفحات پنل پشتیبانی force-dynamic و سنگین‌اند؛ این اسکلت فیدبک فوری می‌دهد
 * تا ناوبری بین بخش‌های پنل لحظه‌ی «هیچ‌چیز» نداشته باشد.
 */
export default function Loading() {
  return <PageSkeleton />;
}
