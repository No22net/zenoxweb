"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import Icon from "@/components/Icon";

export type AccountNavItem = {
  href: string;
  label: string;
  /** نام آیکون Material Symbols (نه کلید resolveIcon — این نوار سفارشی‌سازی‌نشدنی است) */
  icon: string;
  /** اگر true باشد، فقط تطبیق دقیق مسیر باعث فعال‌شدن می‌شود (برای «نمای کلی» که زیرمسیر ندارد) */
  exact?: boolean;
};

/**
 * ناوبری پنل کاربری — هم برای نوار کناری دسکتاپ و هم منوی موبایل استفاده
 * می‌شود (variant تفاوت ظاهری را کنترل می‌کند، منطق فعال‌بودن یکسان است).
 * client component است چون usePathname برای تشخیص تب فعال لازم است؛ خودِ
 * layout سرور کامپوننت می‌ماند.
 */
export default function AccountNav({
  items,
  variant = "desktop",
}: {
  items: AccountNavItem[];
  variant?: "desktop" | "mobile";
}) {
  const pathname = usePathname();

  const isActive = (item: AccountNavItem) =>
    item.exact ? pathname === item.href : pathname === item.href || pathname.startsWith(`${item.href}/`);

  if (variant === "mobile") {
    return (
      <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
        {items.map((item) => {
          const active = isActive(item);
          return (
            <Link
              key={item.href}
              href={item.href}
              className={`flex items-center gap-1.5 rounded-lg px-2.5 py-2 text-xs transition ${
                active ? "bg-[var(--brand)] text-[var(--text-invert)]" : "bg-[var(--glass-soft-bg)] text-[var(--text-primary)]"
              }`}
            >
              <Icon src={item.icon} size={14} />
              {item.label}
            </Link>
          );
        })}
      </div>
    );
  }

  return (
    <nav className="space-y-1">
      {items.map((item) => {
        const active = isActive(item);
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? "page" : undefined}
            className={`flex items-center gap-2 rounded-xl px-3 py-2 text-sm transition ${
              active
                ? "bg-[var(--brand)] font-bold text-[var(--text-invert)] shadow-sm"
                : "text-[var(--text-primary)] hover:bg-[var(--surface-hover)]/80 hover:text-[var(--brand)]"
            }`}
          >
            <Icon src={item.icon} size={18} />
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}
