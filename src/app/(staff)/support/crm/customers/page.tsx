import { requireCrmWorkspace } from "@/lib/auth";
import CrmCustomersView from "@/components/panels/CrmCustomersView";

export const dynamic = "force-dynamic";

export const metadata = { title: "مشتریان | پنل پشتیبانی" };

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export default async function SupportCrmCustomersPage({ searchParams }: { searchParams: SearchParams }) {
  await requireCrmWorkspace();
  return <CrmCustomersView searchParams={searchParams} base="/support/crm" />;
}
