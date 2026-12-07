import { requireTasksWorkspace } from "@/lib/auth";
import TasksWorkspaceView from "@/components/panels/TasksWorkspaceView";

export const dynamic = "force-dynamic";

export const metadata = { title: "تسک‌ها | پنل پشتیبانی" };

type SearchParams = Promise<{ tab?: string }>;

/**
 * تسک‌ها داخل پنل پشتیبانی (نسخه ۲.۰.۳): سفارش‌ها، تیکت‌ها، چت‌ها و مشاوره‌های
 * تازه همه به‌صورت خودکار این‌جا تسک می‌شوند — با همان تخته کانبان/تقویم ادمین.
 */
export default async function SupportTasksPage({ searchParams }: { searchParams: SearchParams }) {
  const me = await requireTasksWorkspace();
  return <TasksWorkspaceView me={me} searchParams={searchParams} base="/support/tasks" />;
}
