"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { usePathname } from "next/navigation";

import Icon from "@/components/Icon";
import LogoutButton from "@/components/LogoutButton";
import ThemeToggle from "@/components/ThemeToggle";
import NotificationCenter from "@/components/admin/NotificationCenter";
import { sanitizeOwnerHtml } from "@/lib/sanitize-html";

export type MobileNavGroup = {
  title: string;
  items: { href: string; label: string; icon: string }[];
};

/**
 * منوی موبایل پنل مدیریت — نسخه ۳.۲.۲
 *
 * ── مشکلی که این کامپوننت حل می‌کند ─────────────────────────────────────
 * قبلاً منوی موبایل یک <details> داخل ستون محتوا بود. دو ایراد داشت که مالک
 * دقیقاً گزارش کرد:
 *   ۱) بازکردنش کل صفحه را به پایین هل می‌داد (چون در جریان عادی صفحه بود و
 *      نه یک لایه‌ی رویی)؛
 *   ۲) با کلیک روی هر آیتم بسته نمی‌شد، پس کاربر بعد از ناوبری همچنان یک
 *      منوی باز وسط صفحه می‌دید.
 *
 * حالا منو یک لایه‌ی fixed روی کل صفحه است (با backdrop)، اسکرول پس‌زمینه را
 * قفل می‌کند، و با هر تغییر مسیر / کلیک روی لینک / Escape / کلیک روی backdrop
 * بسته می‌شود. Portal به document.body تضمین می‌کند هیچ والد overflow/stacking
 * آن را نبُرد.
 */
export default function MobileAdminNav({
  groups,
  siteName,
  logoUrl,
  logoHtml,
  userName,
  userRole,
  avatar,
  menuIcon,
}: {
  groups: MobileNavGroup[];
  siteName: string;
  logoUrl: string;
  logoHtml: string;
  userName: string;
  userRole: string;
  avatar: string;
  menuIcon: string;
}) {
  // دفاع عمقی: حتی اگر روزی این کامپوننت از جای دیگری هم استفاده شد، HTML
  // لوگو پیش از رندر پاک می‌شود.
  const safeLogoHtml = sanitizeOwnerHtml(logoHtml);
  const [open, setOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const pathname = usePathname();

  useEffect(() => setMounted(true), []);

  // هر ناوبری = بستن منو (ریشه‌ی شکایت «خودش بسته نمی‌شود»).
  useEffect(() => {
    setOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = previousOverflow;
    };
  }, [open]);

  const drawer =
    open && mounted
      ? createPortal(
          <div className="fixed inset-0 z-[200] lg:hidden" dir="rtl">
            {/* backdrop — کلیک بیرون = بستن */}
            <button
              type="button"
              aria-label="بستن منو"
              onClick={() => setOpen(false)}
              className="absolute inset-0 h-full w-full cursor-default bg-black/45 backdrop-blur-[2px]"
            />
            <div
              role="dialog"
              aria-modal="true"
              aria-label="منوی پنل مدیریت"
              className="absolute inset-y-0 right-0 flex w-[88%] max-w-xs flex-col border-l border-[var(--border-subtle)] bg-[var(--bg-base)] shadow-2xl"
            >
              <div className="flex items-center justify-between gap-2 border-b border-[var(--border-subtle)] px-4 py-3">
                <span className="text-sm font-extrabold brand-text">{siteName || "ZeNOxWeb"}</span>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  className="grid h-9 w-9 place-items-center rounded-lg border border-[var(--border-subtle)] text-[var(--text-primary)]"
                  aria-label="بستن منو"
                >
                  <Icon src="close" size={18} />
                </button>
              </div>

              <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 py-3">
                {groups.map((group) => (
                  <div key={group.title} className="mb-4">
                    <p className="mb-1.5 px-1 text-[10px] font-black text-[var(--text-tertiary)]">{group.title}</p>
                    <div className="grid grid-cols-2 gap-1.5">
                      {group.items.map((item) => (
                        <Link
                          key={item.href}
                          href={item.href}
                          onClick={() => setOpen(false)}
                          className="flex items-center gap-1.5 rounded-lg bg-[var(--glass-soft-bg)] px-2.5 py-2 text-[11px] leading-5 text-[var(--text-primary)] transition hover:text-[var(--brand)]"
                        >
                          <Icon src={item.icon} size={14} />
                          <span className="min-w-0">{item.label}</span>
                        </Link>
                      ))}
                    </div>
                  </div>
                ))}
              </div>

              <div className="space-y-2 border-t border-[var(--border-subtle)] bg-[var(--bg-raised)]/60 px-4 py-3">
                <div className="flex items-center gap-2">
                  <ThemeToggle className="flex-1 !justify-start !px-2.5" />
                  <NotificationCenter />
                </div>
                <div className="flex items-center gap-2.5 text-xs text-[var(--text-tertiary)]">
                  {avatar ? (
                    // eslint-disable-next-line @next/next/no-img-element -- تصویر پروفایل آپلودی
                    <img src={avatar} alt="" width={30} height={30} className="h-[30px] w-[30px] shrink-0 rounded-full object-cover" />
                  ) : (
                    <span className="grid h-[30px] w-[30px] shrink-0 place-items-center rounded-full bg-[var(--brand)]/10 text-[11px] font-black text-[var(--brand)]">
                      {userName.trim().charAt(0) || "Z"}
                    </span>
                  )}
                  <div className="min-w-0">
                    <p className="truncate text-xs font-bold text-[var(--text-primary)]">{userName}</p>
                    <p className="text-[10px]">{userRole}</p>
                  </div>
                </div>
                <LogoutButton className="btn btn-ghost w-full" />
              </div>
            </div>
          </div>,
          document.body,
        )
      : null;

  return (
    <>
      <div className="glass card flex shrink-0 items-center justify-between gap-2 p-3 lg:hidden">
        <Link href="/admin" className="flex min-w-0 items-center gap-2">
          {safeLogoHtml ? (
            <span className="flex items-center" dangerouslySetInnerHTML={{ __html: safeLogoHtml }} />
          ) : logoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element -- لوگوی آپلودی
            <img src={logoUrl} alt="" width={30} height={30} className="h-[30px] w-[30px] rounded-lg object-contain" />
          ) : (
            <span className="brand-gradient grid h-[30px] w-[30px] place-items-center rounded-lg text-xs font-black text-[var(--text-invert)]">
              Z
            </span>
          )}
          <span className="truncate text-xs font-extrabold text-[var(--text-primary)]">پنل {siteName || "ZeNOxWeb"}</span>
        </Link>

        <div className="flex items-center gap-1.5">
          <NotificationCenter />
          <ThemeToggle />
          <button
            type="button"
            onClick={() => setOpen(true)}
            aria-label="بازکردن منوی پنل"
            aria-expanded={open}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--glass-soft-bg)] px-3 text-xs font-bold text-[var(--text-primary)]"
          >
            <Icon src={menuIcon} size={18} />
            منو
          </button>
        </div>
      </div>
      {drawer}
    </>
  );
}
