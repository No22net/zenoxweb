import { requireCrmWorkspace } from "@/lib/auth";
import CrmCustomerProfileView from "@/components/panels/CrmCustomerProfileView";

export const dynamic = "force-dynamic";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

/** پروفایل مشتری CRM پنل ادمین — از نمای مشترک استفاده می‌کند (نسخه ۲.۰.۳). */
export default async function AdminCustomerProfilePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: SearchParams;
}) {
  await requireCrmWorkspace();
  const { id } = await params;
  return <CrmCustomerProfileView id={id} searchParams={searchParams} base="/admin/crm" />;
}
