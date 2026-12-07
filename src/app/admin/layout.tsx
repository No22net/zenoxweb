import type { Metadata } from "next";
import type { ReactNode } from "react";
import Link from "next/link";
import { privatePageMetadata } from "@/lib/seo";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { hasAdminPermission, type AdminPermission } from "@/lib/permissions";
import LogoutButton from "@/components/LogoutButton";
import { ensureSeed } from "@/lib/seed";
import { getSettings, resolveIcon } from "@/lib/settings";
import Icon from "@/components/Icon";
import ThemeToggle from "@/components/ThemeToggle";
import { AdminRealtimeProvider } from "@/providers/AdminRealtimeProvider";
import ActionToaster from "@/components/admin/ActionToaster";
import NotificationCenter from "@/components/admin/NotificationCenter";
import ScrollPane from "@/components/admin/ScrollPane";
import MobileAdminNav from "@/components/admin/MobileAdminNav";
import { resolveLogoSrc } from "@/lib/media";
import { sanitizeOwnerHtml } from "@/lib/sanitize-html";

export const dynamic = "force-dynamic";

// نسخه ۳.۵ — پنل مدیریت نه در سایتمپ است نه باید ایندکس شود؛ علاوه بر robots.txt
// یک متای صریح هم می‌گذاریم تا حتی اگر رباتی robots.txt را نادیده بگیرد
// (یا مسیر از پارامترهای query کشف شود) صفحه noindex بماند.
export const metadata: Metadata = privatePageMetadata("پنل مدیریت");

/**
 * نسخه ۲.۲.۰ — منوی پنل به ۵ گروه آکاردئونی سازمان‌دهی شد (قبلاً ۲۳ آیتم
 * تخت بود). هر گروه یک <details> بومی است — بدون JS، بدون مشکل هیدریشن و
 * با پشتیبانی کامل کیبورد. گروه‌ها به‌صورت پیش‌فرض بازند در دسکتاپ تا
 * ناوبری سریع بماند؛ گروه بسته‌شده در <details open> کاربر با محدودیت
 * querystring حفظ نمی‌شود (چون ناوبری‌ها sticky هستند و باز/بسته کردن
 * پرتکرار است، سادگی اولویت دارد).
 */

const nav: {
  href: string;
  label: string;
  iconKey: string;
  ownerOnly?: boolean;
  /** یک مجوز یا چند مجوز جایگزین (هر کدام کافی است) */
  permission?: AdminPermission | AdminPermission[];
}[] = [
  { href: "/admin", label: "داشبورد", iconKey: "nav_dashboard" },
  // نسخه ۲.۱ — دستیار هوشمند z.ai (گزارش ۴ ساعته + متاساز) — گارد صفحه: orders یا OWNER
  { href: "/admin/ai", label: "دستیار هوشمند", iconKey: "nav_dashboard", permission: "orders" },
  { href: "/admin/orders", label: "سفارش‌ها", iconKey: "nav_orders", permission: "orders" },
  // نسخه ۲.۹ — جریان فروش قراردادی: ثبت قرارداد + اقساط و داشبورد مالی
  { href: "/admin/contracts", label: "قراردادها و اقساط", iconKey: "nav_orders", permission: "orders" },
  { href: "/admin/finance", label: "داشبورد مالی", iconKey: "nav_payments", ownerOnly: true },
  { href: "/admin/crm", label: "مدیریت مشتریان (CRM)", iconKey: "nav_crm", permission: "crm" },
  { href: "/admin/loyalty", label: "امتیاز و باشگاه مشتریان", iconKey: "nav_loyalty", permission: "loyalty" },
  { href: "/admin/payments", label: "مالی و تراکنش‌ها", iconKey: "nav_payments", ownerOnly: true },
  { href: "/admin/templates", label: "نمونه‌کارها", iconKey: "nav_templates", permission: "templates" },
  { href: "/admin/telegram-bots", label: "ربات‌های تلگرامی", iconKey: "nav_telegramBots", permission: "telegram_bots" },
  { href: "/admin/addon-services", label: "خدمات اضافه", iconKey: "nav_addonServices", permission: "addon_services" },
  { href: "/admin/blog", label: "وبلاگ", iconKey: "nav_blog", permission: "blog" },
  // نسخه ۳.۳ — سئو از تنظیمات جدا شد و بخش مستقل خودش را دارد.
  { href: "/admin/seo", label: "سئو و ایندکس", iconKey: "nav_seo", permission: ["seo", "settings"] },
  { href: "/admin/settings", label: "تنظیمات سایت", iconKey: "nav_settings", permission: "settings" },
  { href: "/admin/contact-messages", label: "پیام‌های تماس", iconKey: "nav_support", permission: "contact_messages" },
  { href: "/support/tickets", label: "تیکت‌ها", iconKey: "nav_support", permission: "support" },
  { href: "/admin/marketing", label: "پیام تبلیغاتی", iconKey: "nav_marketing", permission: "marketing" },
  { href: "/admin/notifications", label: "اطلاع‌رسانی و لاگ پیام‌ها", iconKey: "nav_notifications", ownerOnly: true },
  { href: "/admin/connections", label: "اتصالات و API", iconKey: "nav_connections", ownerOnly: true },
  { href: "/admin/users", label: "کاربران و ادمین‌ها", iconKey: "nav_users", ownerOnly: true },
  { href: "/admin/audit", label: "لاگ حسابرسی", iconKey: "nav_audit", permission: "audit" },
  // بخش مستقل «آپدیت و بک‌آپ» — فقط مالک (همان سطح دسترسی اکشن‌های بک‌آپ)
  { href: "/admin/backup", label: "آپدیت و بک‌آپ", iconKey: "nav_settings", ownerOnly: true },
  { href: "/admin/tasks", label: "فعالیت و تسک‌ها", iconKey: "nav_tasks", permission: "tasks" },
  { href: "/admin/analytics", label: "مرکز آنالیتیکس", iconKey: "nav_analytics", permission: "analytics" },
  // نسخه ۲.۴ — ارور-چک و کنترل دستگاه‌ها: فقط مالک (گارد خود صفحه هم OWNER است)
  { href: "/admin/error-logs", label: "لاگ خطاها (ارور-چک)", iconKey: "nav_notifications", ownerOnly: true },
  { href: "/admin/sessions", label: "کنترل دستگاه‌ها", iconKey: "nav_security", ownerOnly: true },
  // نسخه ۳.۷ — پروفایل عمومی همه‌ی اعضای تیم (اسم مستعار/عکس/بیو/عنوان).
  { href: "/admin/profile", label: "پروفایل من", iconKey: "nav_users" },
  { href: "/account/security", label: "امنیت حساب من", iconKey: "nav_security" },
];

const groups: {
  title: string;
  /** گروه‌های owner-only کل هم نمایش داده نمی‌شوند برای غیر OWNER */
  ownerOnly?: boolean;
  /** href آیتم‌ها — عمداً با شناسه (href) نه ایندکس، تا اضافه‌شدن آیتم جدید
   *  به‌میانه‌ی فهرست باعث جابه‌جایی گروه‌ها نشود (باگ ایندکس‌محور قبلی). */
  items: string[];
}[] = [
  { title: "اصلی", items: ["/admin", "/admin/ai"] },
  {
    title: "فروش و مشتریان",
    items: ["/admin/orders", "/admin/contracts", "/admin/finance", "/admin/crm", "/admin/loyalty", "/admin/payments"],
  },
  {
    title: "محتوا",
    items: ["/admin/templates", "/admin/telegram-bots", "/admin/addon-services", "/admin/blog", "/admin/seo", "/admin/settings"],
  },
  {
    title: "ارتباطات",
    items: ["/admin/contact-messages", "/support/tickets", "/admin/marketing", "/admin/notifications"],
  },
  {
    title: "سیستم",
    items: [
      "/admin/connections",
      "/admin/users",
      "/admin/audit",
      "/admin/backup",
      "/admin/tasks",
      "/admin/analytics",
      "/admin/error-logs",
      "/admin/sessions",
      "/admin/profile",
      "/account/security",
    ],
  },
];

export default async function AdminLayout({ children }: { children: ReactNode }) {
  await ensureSeed();
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  // نقش SUPPORT فضای کاری خودش را دارد (/support) — ریدایرکت به همان‌جا، نه حساب کاربری.
  if (user.role === "SUPPORT") redirect("/support");
  if (user.role !== "ADMIN" && user.role !== "OWNER") redirect("/account");
  const settings = await getSettings();
  // HTML لوگو از تنظیمات می‌آید؛ پیش از dangerouslySetInnerHTML پاک می‌شود
  // (حذف script/on*) — توضیح در lib/sanitize-html.ts.
  const safeLogoHtml = sanitizeOwnerHtml(settings.logoHtml);

  // آیتم‌های ناوبری فقط بر اساس دسترسی واقعی کاربر نمایش داده می‌شوند: اگر
  // ownerOnly است باید OWNER باشد، اگر permission دارد باید آن دسترسی را
  // داشته باشد (یا OWNER باشد)، در غیر این صورت (مثل داشبورد/امنیت حساب) برای
  // همه‌ی staff نمایش داده می‌شود. توجه: این فیلتر فقط UI را تمیز نگه می‌دارد؛
  // محافظت واقعی هرکدام در خودِ صفحه (getCurrentUser + hasAdminPermission) و
  // در server action مربوطه (requirePermission) هم تکرار شده است.
  const canSee = (n: { ownerOnly?: boolean; permission?: AdminPermission | AdminPermission[] }) => {
    if (n.ownerOnly) return user.role === "OWNER";
    if (n.permission) {
      const list = Array.isArray(n.permission) ? n.permission : [n.permission];
      return list.some((permission) => hasAdminPermission(user, permission));
    }
    return true;
  };

  const visibleGroups = groups
    .map((g) => ({
      title: g.title,
      ownerOnly: g.ownerOnly,
      items: g.items
        .map((href) => nav.find((n) => n.href === href))
        .filter((n): n is (typeof nav)[number] => Boolean(n))
        .filter(canSee),
    }))
    .filter((g) => g.items.length > 0);

  const renderLink = (n: { href: string; label: string; iconKey: string }) => (
    <Link
      key={n.href}
      href={n.href}
      className="flex items-center gap-2 rounded-xl px-3 py-2 text-sm text-[var(--text-primary)] transition hover:bg-[var(--surface-hover)]/80 hover:text-[var(--brand)]"
    >
      <Icon src={resolveIcon(settings, n.iconKey)} size={18} />
      {n.label}
    </Link>
  );

  return (
    <AdminRealtimeProvider>
      {/* نسخه ۳.۱ — پوسته‌ی دو-اسکروله: ارتفاع صفحه قفل است و فقط سایدبار و
          ناحیه‌ی محتوا جداگانه اسکرول می‌شوند (درخواست مالک: «قسمت‌های عادی یک
          اسکرول جدا و قسمت بازشده یک اسکرول جدا»). `overflow-hidden` روی این
          پوسته مانع اسکرول دوتایی می‌شود. */}
      <div className="mx-auto flex h-dvh w-full max-w-7xl gap-4 overflow-hidden p-2.5 sm:p-4">
      <aside className="glass card relative z-30 hidden w-60 shrink-0 space-y-1 overflow-y-auto overscroll-contain p-4 lg:block">
        <Link href="/" className="mb-4 flex items-center justify-between gap-2">
          <span className="flex items-center gap-2">
            {safeLogoHtml ? (
              // کد HTML لوگو (اولویت اول؛ فقط مالک می‌تواند ذخیره‌اش کند)
              <span className="flex items-center" dangerouslySetInnerHTML={{ __html: safeLogoHtml }} />
            ) : settings.logoUrl ? (
              // eslint-disable-next-line @next/next/no-img-element -- لوگوی آپلودی واقعی (نه آیکون فونت)
              <img
                src={resolveLogoSrc(settings.logoUrl)}
                alt={settings.siteName}
                width={36}
                height={36}
                className="rounded-xl object-contain"
              />
            ) : (
              <span className="brand-gradient grid h-9 w-9 place-items-center rounded-xl text-sm font-black text-[var(--text-invert)]">
                Z
              </span>
            )}
            <span className="text-base font-extrabold brand-text">پنل {settings.siteName || "ZeNOxWeb"}</span>
          </span>
        </Link>
        <div className="mb-2 flex items-center gap-2">
          <NotificationCenter />
          <ThemeToggle className="flex-1 !justify-start !px-2.5" />
        </div>
        {visibleGroups.map((g) => (
          <details key={g.title} open className="group/nav">
            <summary className="flex cursor-pointer select-none items-center justify-between rounded-lg px-2 py-1.5 text-[11px] font-black text-[var(--text-tertiary)] transition hover:text-[var(--text-primary)]">
              {g.title}
              <span className="material-symbols text-sm transition group-open/nav:rotate-180" aria-hidden>
                expand_more
              </span>
            </summary>
            <div className="mb-1 space-y-0.5 border-r border-[var(--border-subtle-soft)] pe-1 ps-2">
              {g.items.map(renderLink)}
            </div>
          </details>
        ))}
        <div className="mt-4 flex items-center gap-2.5 border-t border-[var(--border-subtle)] pt-3 text-xs text-[var(--text-tertiary)]">
          {user.avatar ? (
            // eslint-disable-next-line @next/next/no-img-element -- تصویر پروفایل آپلودی واقعی
            <img
              src={resolveLogoSrc(user.avatar)}
              alt=""
              width={30}
              height={30}
              className="h-[30px] w-[30px] shrink-0 rounded-full object-cover"
            />
          ) : (
            <span className="grid h-[30px] w-[30px] shrink-0 place-items-center rounded-full bg-[var(--brand)]/10 text-[11px] font-black text-[var(--brand)]">
              {(user.nickname || user.name).trim().charAt(0) || "Z"}
            </span>
          )}
          <div className="min-w-0">
            <p className="truncate text-xs font-bold text-[var(--text-primary)]">{user.nickname || user.name}</p>
            <p className="text-[10px] text-[var(--text-tertiary)]">{user.role === "OWNER" ? "مالک" : "ادمین"}</p>
          </div>
        </div>
        <div className="mt-2">
          <LogoutButton className="btn btn-ghost w-full" />
        </div>
      </aside>

      {/* ستون محتوا: منوی موبایل یک لایه‌ی رویی (drawer) است که روی کل صفحه
          می‌نشیند، صفحه را پایین نمی‌دهد و با هر ناوبری خودش بسته می‌شود. */}
      <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-4">
        <MobileAdminNav
          groups={visibleGroups.map((g) => ({
            title: g.title,
            items: g.items.map((n) => ({
              href: n.href,
              label: n.label,
              icon: resolveIcon(settings, n.iconKey),
            })),
          }))}
          siteName={settings.siteName}
          logoUrl={settings.logoUrl ? resolveLogoSrc(settings.logoUrl) : ""}
          logoHtml={safeLogoHtml}
          userName={user.nickname || user.name}
          userRole={user.role === "OWNER" ? "مالک" : "ادمین"}
          avatar={user.avatar ? resolveLogoSrc(user.avatar) : ""}
          menuIcon={resolveIcon(settings, "ui_menu")}
        />
        <ScrollPane className="space-y-4">{children}</ScrollPane>
      </div>
      {/* بازخورد اکشن‌ها: در حال انجام / موفق / انجام نشد (فاز ۱.۳.۳) */}
      <ActionToaster />
    </div>
    </AdminRealtimeProvider>
  );
}
