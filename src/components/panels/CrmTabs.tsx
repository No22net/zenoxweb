import Link from "next/link";
import Icon from "@/components/Icon";

export type CrmSection = "dashboard" | "leads" | "pipeline" | "customers";

const TABS: { key: CrmSection; label: string; icon: string; path: string }[] = [
  { key: "dashboard", label: "داشبورد", icon: "space_dashboard", path: "" },
  { key: "leads", label: "سرنخ‌ها", icon: "filter_alt", path: "/leads" },
  { key: "pipeline", label: "پایپ‌لاین فروش", icon: "waterfall_chart", path: "/pipeline" },
  { key: "customers", label: "مشتریان", icon: "groups", path: "/customers" },
];

/**
 * ناوبری یکپارچه‌ی CRM — نسخه ۳.۰ (ارتقای کاربردی):
 * قبلاً فقط داشبورد چهار دکمه‌ی پراکنده داشت و از صفحه‌ی سرنخ‌ها/مشتریان/
 * پایپ‌لاین راهی برای رفتن به بخش‌های دیگر نبود (باید از سایدبار برمی‌گشتید).
 * حالا هر زیرصفحه همین نوار تب‌ها را با نشان فعال دارد — هم‌الگوی تب‌های
 * فضای‌کاری تسک‌ها. برای پنل ادمین و پنل پشتیبانی با prop یکسان کار می‌کند.
 */
export default function CrmTabs({ base, active }: { base: "/admin/crm" | "/support/crm"; active: CrmSection }) {
  return (
    <nav className="glass card flex flex-wrap items-center gap-1.5 p-3" aria-label="بخش‌های CRM">
      {TABS.map((t) => {
        const isActive = active === t.key;
        return (
          <Link
            key={t.key}
            href={`${base}${t.path}`}
            aria-current={isActive ? "page" : undefined}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-bold transition ${
              isActive
                ? "bg-[var(--brand)] text-[var(--text-invert)]"
                : "text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]"
            }`}
          >
            <Icon src={t.icon} size={15} />
            {t.label}
          </Link>
        );
      })}
    </nav>
  );
}
