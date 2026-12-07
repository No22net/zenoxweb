import Icon from "@/components/Icon";

/**
 * کارت خلاصه‌ی عددی برای نمای کلی داشبورد (تعداد سفارش، موجودی و ...).
 * طبق DESIGN-GUIDE.md: در فاز حاضر فقط از پالت روشن فعلی استفاده می‌کند؛
 * وقتی فاز Dark Mode اجرا شد، رنگ‌های این فایل هم به‌همراه بقیه‌ی
 * کامپوننت‌ها بازبینی می‌شود، نه جداگانه.
 */
export default function StatCard({
  label,
  value,
  icon,
  tone = "neutral",
}: {
  label: string;
  value: string | number;
  icon: string;
  /** رنگ زمینه‌ی آیکون — برای تمایز بصری سریع بین کارت‌ها */
  tone?: "neutral" | "brand" | "warning" | "success";
}) {
  const toneClasses: Record<string, string> = {
    neutral: "bg-[var(--surface-2)] text-[var(--text-secondary)]",
    brand: "bg-indigo-100 dark:bg-indigo-500/15 text-[var(--brand)]",
    warning: "bg-amber-100 dark:bg-amber-500/15 text-amber-700 dark:text-amber-300",
    success: "bg-emerald-100 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300",
  };

  return (
    <div className="glass card flex items-center gap-3 p-4">
      <span className={`grid h-11 w-11 shrink-0 place-items-center rounded-xl ${toneClasses[tone]}`}>
        <Icon src={icon} size={22} />
      </span>
      <div className="min-w-0">
        <p className="truncate text-lg font-black text-[var(--text-primary)]">{value}</p>
        <p className="truncate text-xs text-[var(--text-tertiary)]">{label}</p>
      </div>
    </div>
  );
}
