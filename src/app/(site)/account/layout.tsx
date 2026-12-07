import type { Metadata } from "next";
import type { ReactNode } from "react";
import { eq } from "drizzle-orm";
import { redirect } from "next/navigation";
import { privatePageMetadata } from "@/lib/seo";
import { db } from "@/db";
import { seoProjects } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import AccountNav, { type AccountNavItem } from "@/components/AccountNav";

export const dynamic = "force-dynamic";

// نسخه ۳.۵ — کل پنل کاربری خصوصی است: noindex + بدون canonical.
// (قبلاً هر صفحه‌ی حساب، canonical صفحه‌ی اصلی را از روت ارث می‌برد.)
export const metadata: Metadata = privatePageMetadata("پنل کاربری");

/**
 * آیتم‌های ناوبری پنل کاربری. برخلاف nav پنل ادمین (که آیکون‌هایش از
 * تنظیمات سایت قابل بازتعریف است)، این‌ها آیکون‌های ثابت‌اند — چون این
 * نوار مخصوص خود مشتری است، نه بخشی از برندینگ عمومی سایت که مالک سایت
 * نیاز به سفارشی‌سازی‌اش داشته باشد.
 *
 * توجه مهم: طبق تصمیم فاز‌بندی پروژه، تب «کیف پول» عمداً در این لیست
 * نیست و اضافه نخواهد شد. تب «پروژه‌های سئو من» هم فقط برای مشتریانی که
 * واقعاً حداقل یک پروژه‌ی سئوی فعال دارند نمایش داده می‌شود — برای بقیه‌ی
 * مشتریان (که خدمت سئو نخریده‌اند) این تب اصلاً در ناوبری ظاهر نمی‌شود.
 */
const BASE_ACCOUNT_NAV: AccountNavItem[] = [
  { href: "/account", label: "نمای کلی", icon: "space_dashboard", exact: true },
  { href: "/account/orders", label: "سفارش‌های من", icon: "receipt_long" },
  // نسخه ۲.۹ — قراردادها و اقساط: مبلغ قرارداد، جدول اقساط، دکمه پرداخت و
  // رسیدها. بدون این تب مشتری عملاً هیچ دسترسی‌ای به قراردادش از پنل نداشت.
  { href: "/account/contracts", label: "قراردادها و اقساط من", icon: "handshake" },
  { href: "/account/templates", label: "قالب‌های من", icon: "palette" },
  { href: "/account/loyalty", label: "امتیاز و باشگاه مشتریان", icon: "redeem" },
  { href: "/account/tickets", label: "پشتیبانی", icon: "support_agent" },
  { href: "/account/security", label: "امنیت حساب", icon: "shield_person" },
];

export default async function AccountLayout({ children }: { children: ReactNode }) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const hasSeoProject = (await db.select({ id: seoProjects.id }).from(seoProjects).where(eq(seoProjects.customerId, user.id)).limit(1))
    .length > 0;

  const accountNav: AccountNavItem[] = hasSeoProject
    ? [
        ...BASE_ACCOUNT_NAV.slice(0, 4),
        { href: "/account/seo", label: "پروژه‌های سئو من", icon: "trending_up" },
        ...BASE_ACCOUNT_NAV.slice(4),
      ]
    : BASE_ACCOUNT_NAV;

  return (
    <div className="mx-auto flex w-full max-w-6xl gap-4">
      <aside className="glass card sticky top-4 hidden h-fit w-56 shrink-0 space-y-1 p-4 lg:block">
        <div className="mb-3 px-1">
          <p className="text-sm font-black text-[var(--text-primary)]">حساب کاربری</p>
          <p className="mt-0.5 truncate text-[11px] text-[var(--text-tertiary)]">{user.name}</p>
        </div>
        <AccountNav items={accountNav} />
      </aside>

      {/* `@container`: عرض واقعی همین ستون مبنای چیدمان فرم‌ها است، نه عرض
          viewport — سایدبار ۲۲۴px از عرض کم می‌کند و `md:`/`lg:` قبلی
          ستون‌های تنگ می‌ساخت. */}
      <div className="@container min-w-0 flex-1 space-y-4">
        {/* منوی موبایل — دقیقاً هم‌الگو با منوی موبایل پنل ادمین (details/summary) */}
        <details className="glass card p-3 lg:hidden">
          <summary className="flex cursor-pointer items-center justify-between text-sm font-bold text-[var(--text-primary)]">
            <span>منوی حساب کاربری</span>
            <span className="material-symbols text-lg leading-none">menu</span>
          </summary>
          <div className="mt-3">
            <AccountNav items={accountNav} variant="mobile" />
          </div>
        </details>

        {children}
      </div>
    </div>
  );
}
