import Link from "next/link";
import { redirect } from "next/navigation";
import { desc } from "drizzle-orm";
import { db } from "@/db";
import { taskActivityLogs } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { hasAdminPermission } from "@/lib/permissions";
import TasksWorkspaceView from "@/components/panels/TasksWorkspaceView";
import ActivityLogViewer from "./ActivityLogViewer";
import AdminPerformancePanel from "./AdminPerformancePanel";
import TaskSettingsForm from "./TaskSettingsForm";
import { getAdminPerformanceSummary } from "@/lib/tasks";

export const dynamic = "force-dynamic";

type SearchParams = Promise<{ tab?: string }>;

const OWNER_TABS = [
  { key: "logs", label: "لاگ فعالیت" },
  { key: "performance", label: "عملکرد ادمین‌ها" },
  { key: "settings", label: "تنظیمات" },
] as const;

/** فضای‌کاری تسک‌های پنل ادمین — از نمای مشترک استفاده می‌کند (نسخه ۲.۰.۳). */
export default async function AdminTasksPage({ searchParams }: { searchParams: SearchParams }) {
  const me = await getCurrentUser();
  if (!me || !hasAdminPermission(me, "tasks")) redirect("/admin");

  const { tab: tabParam } = await searchParams;
  const isOwner = me.role === "OWNER";
  const tab = isOwner && OWNER_TABS.some((t) => t.key === tabParam) ? tabParam! : "board";

  const activityLogs =
    tab === "logs" && isOwner
      ? (
          await db
            .select({ log: taskActivityLogs })
            .from(taskActivityLogs)
            .orderBy(desc(taskActivityLogs.createdAt))
            .limit(200)
        ).map((r) => r.log)
      : null;
  const performanceSummary = tab === "performance" && isOwner ? await getAdminPerformanceSummary() : null;

  return (
    <div className="space-y-4">
      <TasksWorkspaceView me={me} searchParams={{ tab: tab === "board" ? undefined : tab }} base="/admin/tasks" />

      {/* تب‌های فقط-مالک — جدا از ویوی مشترک چون داده‌های حساس مالک دارند */}
      {isOwner && (
        <div className="glass card flex flex-wrap gap-2 px-4 py-3">
          <span className="text-[11px] font-bold text-[var(--text-tertiary)]">بخش‌های مالک:</span>
          {OWNER_TABS.map((t) => (
            <Link
              key={t.key}
              href={`/admin/tasks?tab=${t.key}`}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                tab === t.key ? "brand-gradient text-[var(--text-invert)]" : "bg-[var(--glass-soft-bg)] text-[var(--text-secondary)] hover:bg-[var(--surface-hover)]"
              }`}
            >
              {t.label}
            </Link>
          ))}
        </div>
      )}

      {tab === "logs" && isOwner && activityLogs && <ActivityLogViewer logs={activityLogs} />}
      {tab === "performance" && isOwner && performanceSummary && <AdminPerformancePanel summary={performanceSummary} />}
      {tab === "settings" && isOwner && <TaskSettingsFormWrapper />}
    </div>
  );
}

async function TaskSettingsFormWrapper() {
  const { getSettings } = await import("@/lib/settings");
  const settings = await getSettings();
  return <TaskSettingsForm settings={settings} />;
}
