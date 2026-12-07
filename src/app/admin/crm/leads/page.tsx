import { requireCrmWorkspace } from "@/lib/auth";
import CrmLeadsView from "@/components/panels/CrmLeadsView";

export const dynamic = "force-dynamic";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

/** سرنخ‌های CRM پنل ادمین — از نمای مشترک استفاده می‌کند (نسخه ۲.۰.۳). */
export default async function AdminCrmLeadsPage({ searchParams }: { searchParams: SearchParams }) {
  await requireCrmWorkspace();
  return <CrmLeadsView searchParams={searchParams} base="/admin/crm" />;
}
