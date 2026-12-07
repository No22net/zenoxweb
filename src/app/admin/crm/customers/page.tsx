import { requireCrmWorkspace } from "@/lib/auth";
import CrmCustomersView from "@/components/panels/CrmCustomersView";

export const dynamic = "force-dynamic";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

/** مشتریان CRM پنل ادمین — از نمای مشترک استفاده می‌کند (نسخه ۲.۰.۳). */
export default async function AdminCrmCustomersPage({ searchParams }: { searchParams: SearchParams }) {
  await requireCrmWorkspace();
  return <CrmCustomersView searchParams={searchParams} base="/admin/crm" />;
}
