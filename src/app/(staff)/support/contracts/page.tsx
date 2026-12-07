import AdminContractsPage from "@/app/admin/contracts/page";

export const dynamic = "force-dynamic";

export const metadata = { title: "قراردادها | فضای کاری پشتیبانی" };

/**
 * فضای کاری پشتیبانی — همان صفحه‌ی قراردادهای ادمین با همان گارد و داده.
 * پیاده‌سازی واحد مانده تا قرارداد/قسط/لینک در هر دو مسیر یکسان رفتار کند؛
 * پراپ workspace باعث می‌شود لینک‌های داخل صفحه به /support/contracts بروند.
 */
export default function SupportContractsPage() {
  return <AdminContractsPage workspace="support" />;
}
