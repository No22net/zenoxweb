import Link from "next/link";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { users } from "@/db/schema";
import type { SessionUser } from "@/lib/auth";
import { listArchivedTasks, listOrdersWithTasks, listTasks } from "@/lib/tasks";
import LivePoller from "@/components/LivePoller";
import Icon from "@/components/Icon";
import TaskBoard from "@/components/panels/tasks/TaskBoard";
import NewTaskForm from "@/components/panels/tasks/NewTaskForm";
import TaskCalendar from "@/components/panels/tasks/TaskCalendar";
import OrdersTaskTable from "@/components/panels/tasks/OrdersTaskTable";

export const dynamic = "force-dynamic";

type SearchParams = Promise<{ tab?: string }> | { tab?: string };

const TABS = [
  { key: "board", label: "تخته وضعیت", icon: "view_kanban", ownerOnly: false },
  { key: "calendar", label: "تقویم شمسی", icon: "calendar_month", ownerOnly: false },
  { key: "orders", label: "سفارش‌ها", icon: "receipt_long", ownerOnly: false },
] as const;

/**
 * فضای‌کاری تسک‌ها — نمای مشترک پنل ادمین و پنل پشتیبانی (نسخه ۲.۰.۳).
 * تب‌های فقط-مالک (لاگ/عملکرد/تنظیمات) این‌جا نیستند؛ آنها در پنل ادمین با
 * داده‌های همان صفحه رندر می‌شوند و در پنل پشتیبانی «لاگ فعالیت» جایگزین
 * مستقل خودش را دارد (/support/activity).
 */
export default async function TasksWorkspaceView({
  me,
  searchParams,
  base,
}: {
  me: SessionUser;
  searchParams: SearchParams;
  base: "/admin/tasks" | "/support/tasks";
}) {
  const { tab: tabParam } = await searchParams;
  const visibleTabs = TABS.filter((t) => !t.ownerOnly || me.role === "OWNER");
  const tab: string = visibleTabs.find((t) => t.key === tabParam)?.key ?? "board";
  const isOwner = me.role === "OWNER";
  void base;

  const [allTasks, admins, archivedTasks] = await Promise.all([
    // نسخه ۲.۵ — برد فقط تسک‌های فعال + تمام‌شده‌های زیر ۲۴ ساعت را نشان می‌دهد؛
    // بقیه به بایگانی می‌روند. بایگانی همیشه می‌آید چون برد جدید «ستون لغوشده‌ها»
    // هم دارد (ارتقای کاربری نسخه ۳.۰) و تقویم هم از همان استفاده می‌کند.
    listTasks(),
    db
      .select({ id: users.id, name: users.name, role: users.role })
      .from(users)
      .where(eq(users.isActive, true)),
    listArchivedTasks(),
  ]);
  // نسخه ۲.۰.۳ — پشتیبان‌ها هم قابل انتخاب در واگذاری مجدد هستند.
  const assignableAdmins = admins.filter((a) => a.role === "ADMIN" || a.role === "OWNER" || a.role === "SUPPORT");

  const orderRows = tab === "orders" ? await listOrdersWithTasks() : null;

  return (
    <div className="space-y-4">
      {/* هر ۱۰ ثانیه تخته‌ی تسک‌ها را به‌روز می‌کند تا وقتی کارشناس دیگری یک تسک
          را claim/تکمیل/لغو می‌کند، بدون رفرش دستی روی صفحه‌ی این کارشناس هم دیده شود. */}
      <LivePoller intervalMs={10_000} />

      <div className="glass card p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-black text-[var(--text-primary)]">
              {base === "/support/tasks" ? "تسک‌های پشتیبانی" : "فعالیت ادمین‌ها و تسک‌ها"}
            </h1>
            <p className="mt-1 text-xs text-[var(--text-tertiary)]">
              صف کاری یکپارچه: سفارش‌ها، تیکت‌ها، چت‌ها و مشاوره‌های تازه — همه این‌جا تسک می‌شوند.
              تسک‌های تمام‌شده/لغوشده بعد از ۲۴ ساعت به بایگانی می‌روند و از تب «تقویم شمسی» (کلیک روی روز) قابل دسترسی‌اند.
            </p>
          </div>
          {tab === "board" && <NewTaskForm />}
        </div>

        <div className="mt-4 flex flex-wrap gap-2">
          {visibleTabs.map((t) => (
            <Link
              key={t.key}
              href={`${base}?tab=${t.key}`}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                tab === t.key ? "brand-gradient text-[var(--text-invert)]" : "bg-[var(--glass-soft-bg)] text-[var(--text-secondary)] hover:bg-[var(--surface-hover)]"
              }`}
            >
              <Icon src={t.icon} size={15} />
              {t.label}
            </Link>
          ))}
        </div>
      </div>

      {tab === "board" && (
        <TaskBoard
          tasks={allTasks}
          archivedTasks={archivedTasks}
          currentUserId={me.id}
          isOwner={isOwner}
          assignableAdmins={assignableAdmins}
          base={base}
        />
      )}

      {tab === "calendar" && (
        <TaskCalendar tasks={allTasks} archivedTasks={archivedTasks} isOwner={isOwner} />
      )}

      {tab === "orders" && orderRows && <OrdersTaskTable rows={orderRows} />}

    </div>
  );
}
