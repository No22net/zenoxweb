"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import Icon from "@/components/Icon";
import { UI_ICONS } from "@/lib/icons";
import { useMe } from "@/lib/use-me";


/**
 * نوار پیمایش پایین صفحه، مخصوص نمای موبایل — دقیقاً مثل نوار تب‌های یک اپ
 * موبایلی بومی (iOS/Android)، همیشه ثابت روی پایین صفحه. فقط زیر breakpoint
 * `sm` نمایش داده می‌شود (`sm:hidden`)؛ در دسکتاپ ناوبری همچنان از Navbar
 * بالای صفحه انجام می‌شود. برای اینکه محتوای صفحه زیر این نوار ثابت پنهان
 * نشود، در (site)/layout.tsx یک padding-bottom معادل ارتفاع این نوار به
 * <main> اضافه شده (فقط در سایز موبایل).
 *
 * نسخه ۲.۳.۰ — ساده‌سازی: انیمیشن‌های motion حذف و به CSS خالص منتقل شد
 * (بدون باندل JS، فعال‌شدن فوری).
 *
 * نسخه ۲.۵ — تصمیم مالک: در موبایل، هدر فقط «پشتیبانی» را نشان می‌دهد و
 * «پنل مدیریت» به باتم‌بار منتقل شد. پس:
 *   ادمین/مالک → تب «پنل مدیریت» → /admin
 *   پشتیبان   → تب «پشتیبانی» → /support
 *   مشتری     → تب «حساب من» → /account
 *
 * نسخه ۲.۵.۱ (کش پوسته‌ی عمومی): user دیگر از سرور نمی‌آید — با هوک useMe
 * (درخواست سبک مشترک با Navbar) بعد از هیدریشن خوانده می‌شود تا HTML عمومی
 * بدون هیچ داده‌ی پرسونال، قابل کش بماند.
 */
export default function BottomNav() {
  const pathname = usePathname();
  const user = useMe();

  // تک‌مقصدی نقش‌ها — هم‌الگوی Navbar نسخه ۲.۳:
  const accountTab: { href: string; label: string; icon: string; match: (p: string) => boolean } = user
    ? user.role === "SUPPORT"
      ? { href: "/support", label: "پشتیبانی", icon: UI_ICONS.account, match: (p: string) => p.startsWith("/support") }
      : user.role === "ADMIN" || user.role === "OWNER"
        ? { href: "/admin", label: "پنل مدیریت", icon: UI_ICONS.account, match: (p: string) => p.startsWith("/admin") }
        : { href: "/account", label: "حساب من", icon: UI_ICONS.account, match: (p: string) => p.startsWith("/account") }
    : { href: "/blog", label: "وبلاگ", icon: UI_ICONS.article, match: (p: string) => p.startsWith("/blog") };

  // IA ۲.۳ — مشاوره به‌جای سبد؛ نمونه‌کار به‌جای فروشگاه
  // نسخه ۲.۴ — تب «مشاوره» فقط برای مهمان/مشتری؛ تیم سایت (مالک/ادمین/پشتیبانی)
  // به آن نیاز ندارد و به‌جایش «وبلاگ» نمایش داده می‌شود تا همیشه ۵ تب کامل بماند.
  const isStaff = Boolean(user && (user.role === "OWNER" || user.role === "ADMIN" || user.role === "SUPPORT"));
  const tabs = [
    { href: "/", label: "خانه", icon: UI_ICONS.home, match: (p: string) => p === "/" },
    { href: "/ideas", label: "نمونه‌کار", icon: UI_ICONS.shop, match: (p: string) => p.startsWith("/ideas") || p.startsWith("/templates") },
    // نسخه ۲.۶ — تب «پلتفرم» در باتم‌بار (موبایل): بخش مجزای زنوکس پلتفرم
    { href: "/platform", label: "اکوسیستم", icon: "grid_view", match: (p: string) => p.startsWith("/platform") },
    { href: "/services", label: "خدمات", icon: UI_ICONS.blog, match: (p: string) => p.startsWith("/services") || p.startsWith("/deploy") },
    isStaff
      ? { href: "/blog", label: "وبلاگ", icon: UI_ICONS.article, match: (p: string) => p.startsWith("/blog") }
      : { href: "/consultation", label: "مشاوره", icon: UI_ICONS.cart, match: (p: string) => p.startsWith("/consultation") },
    accountTab,
  ];

  return (
    <nav
      className="fixed inset-x-0 bottom-0 z-40 border-t bg-[var(--bg-base)] pb-[env(safe-area-inset-bottom)] sm:hidden"
      aria-label="پیمایش اصلی"
    >
      <div className="mx-auto flex max-w-md items-stretch justify-between px-1">
        {tabs.map((tab) => {
          const active = tab.match(pathname);
          return (
            <Link
              key={tab.href}
              href={tab.href}
              aria-current={active ? "page" : undefined}
              className={`relative flex flex-1 flex-col items-center gap-1 py-2.5 text-[10px] font-bold transition-colors ${
                active ? "text-[var(--brand)]" : "text-[var(--text-tertiary)]"
              }`}
            >
              <span className={`block transition-transform duration-200 ${active ? "scale-110" : "opacity-60"}`}>
                <Icon src={tab.icon} size={22} />
              </span>
              {tab.label}
              {active && <span className="absolute bottom-0.5 h-1 w-1 rounded-full bg-[var(--brand)]" />}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
