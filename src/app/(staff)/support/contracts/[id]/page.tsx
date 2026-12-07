import AdminContractDetailPage from "@/app/admin/contracts/[id]/page";

export const dynamic = "force-dynamic";

export const metadata = { title: "جزئیات قرارداد | فضای کاری پشتیبانی" };

/**
 * جزئیات قرارداد در فضای کاری پشتیبانی — همان صفحه‌ی ادمین (یک پیاده‌سازی،
 * دو ورودی). پراپ workspace لینک‌های داخل صفحه را به /support/contracts می‌برد؛
 * عملیات پولی داخل صفحه همچنان فقط برای مالک فعال می‌ماند.
 */
export default function SupportContractDetailPage(props: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  return <AdminContractDetailPage {...props} workspace="support" />;
}
