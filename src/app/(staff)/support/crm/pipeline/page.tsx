import { requireCrmWorkspace } from "@/lib/auth";
import CrmPipelineView from "@/components/panels/CrmPipelineView";

export const dynamic = "force-dynamic";

export const metadata = { title: "پایپ‌لاین فروش | پنل پشتیبانی" };

export default async function SupportCrmPipelinePage() {
  await requireCrmWorkspace();
  return <CrmPipelineView base="/support/crm" />;
}
