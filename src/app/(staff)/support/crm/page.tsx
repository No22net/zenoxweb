import { requireCrmWorkspace } from "@/lib/auth";
import CrmDashboardView from "@/components/panels/CrmDashboardView";

export const dynamic = "force-dynamic";

export const metadata = { title: "مدیریت مشتریان (CRM) | پنل پشتیبانی" };

/**
 * CRM داخل پنل پشتیبانی (نسخه ۲.۰.۳ — بازسازی کامل طبق تصمیم مالک):
 * دیگر لینک به /admin نیست؛ همان نمای کامل CRM با گارد پشتیبانی همین‌جا رندر می‌شود.
 */
export default async function SupportCrmPage() {
  const me = await requireCrmWorkspace();
  return <CrmDashboardView me={me} base="/support/crm" />;
}
