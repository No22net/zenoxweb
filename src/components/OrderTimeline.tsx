import { faDateTime } from "@/lib/format";
import { StaggerGroup, StaggerItem } from "@/components/motion/primitives";

type OrderEventRow = {
  id: string;
  actorName: string;
  actorRole: string;
  eventType: string;
  description: string;
  createdAt: Date;
};

const ROLE_LABELS: Record<string, string> = {
  CUSTOMER: "مشتری",
  ADMIN: "کارشناس",
  OWNER: "مدیر",
  SYSTEM: "سیستم",
};

const ROLE_COLORS: Record<string, string> = {
  CUSTOMER: "bg-sky-100 dark:bg-sky-500/15 text-sky-700 dark:text-sky-300",
  ADMIN: "bg-indigo-100 dark:bg-indigo-500/15 text-[var(--brand)]",
  OWNER: "bg-violet-100 text-violet-700",
  SYSTEM: "bg-[var(--surface-2)] text-[var(--text-secondary)]",
};

/**
 * تایم‌لاین فعالیت سفارش — هر رویداد (ثبت، صدور پیش‌فاکتور، تایید، پرداخت،
 * تغییر وضعیت و ...) با مشخص‌بودن «چه کسی» و «چه زمانی» نمایش داده می‌شود؛
 * مشابه تاریخچه‌ی سفارش در سایت‌های فروشگاهی. همین کامپوننت هم در پنل مشتری
 * و هم در پنل ادمین استفاده می‌شود تا هر دو طرف یک تصویر شفاف و یکسان از
 * فعالیت‌های سفارش داشته باشند.
 */
export default function OrderTimeline({ events }: { events: OrderEventRow[] }) {
  if (events.length === 0) {
    return <p className="text-xs text-[var(--text-tertiary)]">هنوز فعالیتی برای این سفارش ثبت نشده است.</p>;
  }

  return (
    <StaggerGroup as="ol" className="space-y-3" staggerDelay={0.06}>
      {[...events].reverse().map((event) => (
        <StaggerItem key={event.id} as="li" className="flex gap-3 text-xs">
          <div className="mt-1 h-2 w-2 shrink-0 rounded-full bg-indigo-500" />
          <div className="flex-1 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${ROLE_COLORS[event.actorRole] ?? "bg-[var(--surface-2)] text-[var(--text-secondary)]"}`}>
                {event.actorName || ROLE_LABELS[event.actorRole] || "سیستم"}
              </span>
              <span className="text-[10px] text-[var(--text-tertiary)] dark:text-[var(--text-tertiary)]">{faDateTime(event.createdAt)}</span>
            </div>
            <p className="leading-6 text-[var(--text-primary)]">{event.description}</p>
          </div>
        </StaggerItem>
      ))}
    </StaggerGroup>
  );
}
