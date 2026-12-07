import { requireCrmWorkspace } from "@/lib/auth";
import CrmLeadsView from "@/components/panels/CrmLeadsView";

export const dynamic = "force-dynamic";

export const metadata = { title: "سرنخ‌ها | پنل پشتیبانی" };

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export default async function SupportCrmLeadsPage({ searchParams }: { searchParams: SearchParams }) {
  await requireCrmWorkspace();
  return <CrmLeadsView searchParams={searchParams} base="/support/crm" />;
}
