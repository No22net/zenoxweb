import { requireCrmWorkspace } from "@/lib/auth";
import CrmDashboardView from "@/components/panels/CrmDashboardView";

export const dynamic = "force-dynamic";

/** داشبورد CRM پنل ادمین — از نمای مشترک استفاده می‌کند (نسخه ۲.۰.۳). */
export default async function AdminCrmDashboardPage() {
  const me = await requireCrmWorkspace();
  return <CrmDashboardView me={me} base="/admin/crm" />;
}
