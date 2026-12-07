import { requireCrmWorkspace } from "@/lib/auth";
import CrmPipelineView from "@/components/panels/CrmPipelineView";

export const dynamic = "force-dynamic";

/** پایپ‌لاین CRM پنل ادمین — از نمای مشترک استفاده می‌کند (نسخه ۲.۰.۳). */
export default async function AdminCrmPipelinePage() {
  await requireCrmWorkspace();
  return <CrmPipelineView base="/admin/crm" />;
}
