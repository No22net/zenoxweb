import type { Metadata } from "next";
import type { ReactNode } from "react";
import Link from "next/link";
import { privatePageMetadata } from "@/lib/seo";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { ensureSchema } from "@/lib/migrate";
import ActionToaster from "@/components/admin/ActionToaster";
import SupportRealtimeProvider from "@/providers/SupportRealtimeProvider";
import ScrollPane from "@/components/admin/ScrollPane";
import { resolveLogoSrc } from "@/lib/media";

export const dynamic = "force-dynamic";

// نسخه ۳.۵ — پنل پشتیبانی خصوصی است: noindex + بدون canonical.
export const metadata: Metadata = privatePageMetadata("پنل پشتیبانی");

/**
 * پنل پشتیبانی — فضای کاری مستقل از ادمین:
 * - نقش SUPPORT فقط همین‌جا را می‌بیند
 * - ادمین/مالک هم دسترسی کامل دارند
 * - از این‌جا به چت، مشاوره‌ها، فاکتور/قرارداد و تیکت‌ها می‌رسد.
 * - نسخه ۲.۰.۳ (تصمیم مالک): CRM و تسک‌ها و لاگ فعالیت «داخل همین پنل»
 *   بازسازی شدند (/support/crm* و /support/tasks و /support/activity) —
 *   دیگر هیچ لینک بیرونی به /admin وجود ندارد.
 *   نقش SUPPORT: همه را می‌بیند به‌جز تنظیمات و لاگ فعالیت (خروجی مدیریتی).
 */
export default async function SupportLayout({ children }: { children: ReactNode }) {
  await ensureSchema();
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (user.role !== "SUPPORT" && user.role !== "ADMIN" && user.role !== "OWNER") redirect("/account");
  const isAdminLevel = user.role === "ADMIN" || user.role === "OWNER";

  const nav = [
    { href: "/support", label: "میز کار", icon: "space_dashboard" },
    { href: "/support/tasks", label: "تسک‌ها", icon: "checklist" },
    { href: "/support/crm", label: "CRM", icon: "handshake" },
    // نسخه ۲.۱ — قهرمانان تیم: همه اعضای تیم لیدربورد را می‌بینند (تصمیم مالک)
    { href: "/support/leaderboard", label: "قهرمانان تیم", icon: "trophy" },
    { href: "/support/chat", label: "چت آنلاین", icon: "chat" },
    { href: "/support/consultations", label: "درخواست‌های مشاوره", icon: "support_agent" },
    { href: "/support/contracts", label: "قراردادها", icon: "contract" },
    { href: "/support/billing", label: "فاکتور و قرارداد", icon: "receipt_long" },
    { href: "/support/tickets", label: "تیکت‌ها", icon: "confirmation_number" },
    // آمار و گزارش‌های پشتیبانی (نسخه ۱.۰) — برای همه‌ی اعضای تیم؛ داده‌ی مالی ندارد.
    { href: "/support/stats", label: "آمار و گزارش‌ها", icon: "monitoring" },
    // نسخه ۳.۷ — پروفایل عمومی همه‌ی اعضای تیم (اسم مستعار/عکس/بیو/عنوان).
    { href: "/support/profile", label: "پروفایل من", icon: "person" },
    // لاگ فعالیت تیم — فقط ادمین/مالک (خروجی مدیریتی، تصمیم ۲.۰.۳).
    ...(isAdminLevel ? [{ href: "/support/activity", label: "لاگ فعالیت", icon: "history" }] : []),
    // تنظیمات پنل پشتیبانی (چت/الگوی تیکت/CRM) — نسخه ۲.۰.۲؛ نقش SUPPORT به
    // صفحه دسترسی ندارد (در خود صفحه هم چک می‌شود) پس لینکش را نمی‌بینیم.
    ...(isAdminLevel ? [{ href: "/support/settings", label: "تنظیمات", icon: "tune" }] : []),
  ];

  return (
    <SupportRealtimeProvider>
      {/* نسخه ۳.۱ — همان الگوی پنل ادمین: سایدبار و محتوا هرکدام اسکرول
          مستقل دارند؛ ارتفاع پوسته قفل است تا اسکرول دوتایی نداشته باشیم. */}
      <div className="mx-auto flex h-dvh max-w-7xl gap-6 overflow-hidden px-4 py-6">
      {/* سایدبار */}
      <aside className="relative z-30 hidden h-full w-56 shrink-0 space-y-1 overflow-y-auto overscroll-contain pb-4 md:block">
        <div className="mb-4 space-y-1 border-b border-[var(--border-subtle)] pb-4">
          <p className="eyebrow">پنل پشتیبانی</p>
          <div className="flex items-center gap-2.5">
            {user.avatar ? (
              // eslint-disable-next-line @next/next/no-img-element -- تصویر پروفایل آپلودی واقعی
              <img
                src={resolveLogoSrc(user.avatar)}
                alt=""
                width={34}
                height={34}
                className="h-[34px] w-[34px] shrink-0 rounded-full object-cover"
              />
            ) : (
              <span className="grid h-[34px] w-[34px] shrink-0 place-items-center rounded-full bg-[var(--brand)]/10 text-xs font-black text-[var(--brand)]">
                {(user.nickname || user.name).trim().charAt(0) || "Z"}
              </span>
            )}
            <div className="min-w-0">
              <p className="truncate text-sm font-bold text-[var(--text-primary)]">{user.nickname || user.name}</p>
              <p className="text-[10px] text-[var(--text-tertiary)]">
                {user.role === "SUPPORT" ? "کارشناس پشتیبانی" : user.role === "OWNER" ? "مالک" : "مدیر"}
              </p>
            </div>
          </div>
        </div>
        <nav className="space-y-1">
          {nav.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className="flex items-center gap-2.5 rounded px-3 py-2 text-sm text-[var(--text-secondary)] transition hover:bg-[var(--surface-2)] hover:text-[var(--text-primary)]"
            >
              <span className="material-symbols text-lg" aria-hidden>{item.icon}</span>
              {item.label}
            </Link>
          ))}
        </nav>
      </aside>

      <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-4">
        {/* ناوبری موبایل — بیرون از ناحیه‌ی اسکرول تا همیشه در دسترس بماند */}
        <div className="flex shrink-0 gap-2 overflow-x-auto pb-1 md:hidden">
          {nav.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className="shrink-0 rounded border border-[var(--border-subtle)] px-3 py-1.5 text-xs font-bold text-[var(--text-secondary)]"
            >
              {item.label}
            </Link>
          ))}
        </div>
        <ScrollPane>{children}</ScrollPane>
      </div>
      </div>
      {/* بازخورد اکشن‌ها — نسخه ۲.۵: پنل پشتیبانی هم مثل ادمین برای همه‌ی
          دکمه‌ها اعلان «در حال انجام / انجام شد / انجام نشد» دارد. */}
      <ActionToaster />
    </SupportRealtimeProvider>
  );
}
