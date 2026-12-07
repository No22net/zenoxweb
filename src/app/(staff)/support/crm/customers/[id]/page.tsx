import { requireCrmWorkspace } from "@/lib/auth";
import CrmCustomerProfileView from "@/components/panels/CrmCustomerProfileView";

export const dynamic = "force-dynamic";

export const metadata = { title: "پروفایل مشتری | پنل پشتیبانی" };

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export default async function SupportCustomerProfilePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: SearchParams;
}) {
  await requireCrmWorkspace();
  const { id } = await params;
  return <CrmCustomerProfileView id={id} searchParams={searchParams} base="/support/crm" />;
}
