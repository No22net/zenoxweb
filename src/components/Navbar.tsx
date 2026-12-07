"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import ThemeToggle from "./ThemeToggle";
import { useMe } from "@/lib/use-me";
import { resolveLogoSrc } from "@/lib/media";
import { sanitizeOwnerHtml } from "@/lib/sanitize-html";

/**
 * نوار ناوبری ادیتوریال — نوار تختِ کاغذی با خط مویی زیرین.
 *
 * نسخه ۲.۳.۰ — ساده‌سازی رادیکال (رفع شلوغی و تکرار):
 *  - لینک تکراری «مشاوره» از منو حذف شد؛ «مشاوره رایگان» فقط یک‌بار به‌صورت
 *    دکمه‌ی اصلی نوبار دیده می‌شود (دسکتاپ؛ در موبایل همان تب باتم‌بار).
 *
 * نسخه ۲.۵ — تصمیم مالک: وقتی مدیر (ADMIN/OWNER) لاگین کرده باشد، **دو دکمه**
 * بالا نمایش داده می‌شود: «پنل مدیریت» + «پشتیبانی». در دسکتاپ هر دو دیده
 * می‌شوند؛ در موبایل فقط «پشتیبانی» در هدر می‌ماند (تمیز بماند) و «پنل مدیریت»
 * به باتم‌بار موبایل منتقل می‌شود (BottomNav نسخه ۲.۵).
 */
export default function Navbar({
  siteName,
  logoUrl,
  logoDarkUrl,
  logoHtml,
}: {
  siteName: string;
  logoUrl?: string;
  /** لوگوی اختصاصی تم تاریک (اختیاری) — خالی = استفاده از logoUrl در هر دو تم */
  logoDarkUrl?: string;
  /** کد HTML سفارشی لوگو (اولویت بالاتر از تصویر؛ فقط مالک می‌تواند ذخیره‌اش کند) */
  logoHtml?: string;
}) {
  const pathname = usePathname();
  // HTML لوگو از تنظیمات می‌آید؛ پاک‌سازی قبل از dangerouslySetInnerHTML.
  const safeLogoHtml = sanitizeOwnerHtml(logoHtml);
  // نسخه ۲.۵.۱ — هویت از /api/me (کلاینتی)؛ undefined = هنوز در حال لود.
  // پوسته در این حالت سمت مهمان رندر می‌شود تا HTML عمومی قابل کش بماند.
  const user = useMe();

  // IA ۲.۳ — مشاوره از منو حذف شد (دکمه اختصاصی نوبار جای آن را دارد).
  const links = [
    { href: "/", label: "خانه" },
    { href: "/services", label: "خدمات" },
    // نسخه ۴.۰.۰ — صفحهٔ درباره/روش کار به منوی اصلی اضافه شد
    { href: "/about", label: "درباره" },
    { href: "/ideas", label: "نمونه‌کارها" },
    // نسخه ۲.۹.۱ — برچسب نمایشی به «زنوکس اکوسیستم» تغییر کرد (آدرس /platform
    // عمداً دست‌نخورده ماند تا سئو و لینک‌های قبلی آسیب نبینند)
    { href: "/platform", label: "زنوکس اکوسیستم" },
    { href: "/blog", label: "وبلاگ" },
  ];

  const isActive = (href: string) =>
    href === "/" ? pathname === "/" : pathname.startsWith(href);

  // نسخه ۲.۵ — دکمه‌های مقصد هر نقش:
  //   مهمان → «ورود» | مشتری → «حساب من»
  //   ادمین/مالک → «پنل مدیریت» + «پشتیبانی» (دو دکمه)
  //   ادمین پشتیبانی → «پشتیبانی»
  type NavButton = { href: string; label: string; desktopOnly: boolean };
  let account: NavButton | null = null;
  let support: NavButton | null = null;
  if (user) {
    if (user.role === "ADMIN" || user.role === "OWNER") {
      support = { href: "/support", label: "پشتیبانی", desktopOnly: false };
      account = { href: "/admin", label: "پنل مدیریت", desktopOnly: true };
    } else if (user.role === "SUPPORT") {
      support = { href: "/support", label: "پشتیبانی", desktopOnly: false };
    } else {
      account = { href: "/account", label: user.name.split(" ")[0] || "حساب من", desktopOnly: false };
    }
  }

  return (
    <header className="sticky top-0 z-50 border-b bg-[var(--bg-base)]/95 backdrop-blur-sm">
      <nav className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-2 px-3 sm:px-4">
        <div className="flex min-w-0 items-center gap-3 md:gap-4 lg:gap-6">
          <Link href="/" className="flex min-w-0 items-center gap-2.5">
            {safeLogoHtml ? (
              // کد HTML لوگو (اولویت اول، فقط مالک می‌تواند ذخیره‌اش کند)
              <span className="flex shrink-0 items-center" dangerouslySetInnerHTML={{ __html: safeLogoHtml }} />
            ) : logoUrl ? (
              // لوگوی آپلودی واقعی — نسخه‌ی روشن در تم روشن؛ اگر لوگوی تاریک
              // جداگانه تنظیم شده باشد در تم تاریک همان نمایش داده می‌شود،
              // وگرنه همین نسخه‌ی روشن در هر دو تم می‌ماند.
              // eslint-disable-next-line @next/next/no-img-element
              <img src={resolveLogoSrc(logoUrl, 128)} alt={siteName} width={32} height={32} className={`shrink-0 rounded object-contain ${logoDarkUrl ? "dark:hidden" : ""}`} />
            ) : null}
            {!safeLogoHtml && logoUrl && logoDarkUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={resolveLogoSrc(logoDarkUrl, 128)} alt={siteName} aria-hidden="true" width={32} height={32} className="hidden shrink-0 rounded object-contain dark:block" />
            ) : null}
            {!logoHtml && !logoUrl ? (
              // لوگوی رسمی برند — نسخه نیلی در تم روشن، نسخه کاغذی در تم تاریک
              <>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/brand/logo-indigo-64.png" alt={siteName} width={32} height={32} className="shrink-0 dark:hidden" />
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/brand/logo-paper-64.png" alt={siteName} width={32} height={32} className="hidden shrink-0 dark:block" />
              </>
            ) : null}
            {/* نسخه ۲.۸.۳ — سقف عرض نام سایت تا «lg» باقی می‌ماند؛
                در عرض تبلت یک نام بلند جای لینک‌های منو را می‌گیرد و نوار می‌ریزد. */}
            <span className="display max-w-[34vw] truncate text-base sm:max-w-[40vw] sm:text-lg lg:max-w-none">{siteName}</span>
          </Link>

          {/* فاصله‌ی لینک‌ها در تبلت فشرده می‌شود؛ در «lg» به فاصله‌ی کامل می‌رسد. */}
          <div className="hidden items-center gap-4 md:flex lg:gap-6">
            {links.map((l) => (
              <Link
                key={l.href}
                href={l.href}
                data-active={isActive(l.href)}
                aria-current={isActive(l.href) ? "page" : undefined}
                className={`u-link whitespace-nowrap text-sm font-medium transition-colors ${
                  isActive(l.href)
                    ? "text-[var(--text-primary)]"
                    : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                }`}
              >
                {l.label}
              </Link>
            ))}
          </div>
        </div>

        {/* اکشن‌ها: تم + «مشاوره رایگان» (فقط دسکتاپ؛ در موبایل تب باتم‌بار) +
            تک‌دکمه‌ی مقصد کاربر. هیچ تکراری این‌جا رندر نمی‌شود. */}
        <div className="flex shrink-0 items-center gap-2">
          {/* نسخه ۲.۸.۳ — مقیاس فشرده: پیش‌تر همه‌ی دکمه‌های نوبار ارتفاع
            پیش‌فرض `.btn` (~۴۰px) را داشتند و در عرض‌های ۷۶۸ تا ۱۰۲۳ نوار
            می‌ریخت. `btn-nav` هم ارتفاع را به ~۳۰px می‌رساند و هم عرض. */}
          <ThemeToggle className="btn-nav-icon" />
          {/* نسخه ۲.۴ — تیم سایت (مالک/ادمین/پشتیبانی) به «مشاوره رایگان» نیاز
              ندارد؛ این دکمه فقط برای مهمان و مشتری است تا نوبارشان تمیز بماند. */}
          {/* نسخه ۲.۸.۳ — `hidden` تا ۱۰۲۳px: در تبلت جای لینک‌های منو نیست
              و نوار می‌ریخت. ضمناً این کلاس داخل `@layer components` است
              (نسخه ۲.۸.۲) وگرنه `display:inline-flex` خام بر `hidden` می‌برد. */}
          {!(user && (user.role === "OWNER" || user.role === "ADMIN" || user.role === "SUPPORT")) && (
            <Link href="/consultation" className="btn btn-primary btn-nav hidden lg:inline-flex">
              مشاوره رایگان
            </Link>
          )}
          {support ? (
            <Link
              href={support.href}
              className="btn btn-ghost btn-nav"
              aria-label={support.label}
            >
              {support.label}
            </Link>
          ) : null}
          {account ? (
            <Link
              href={account.href}
              className={`btn btn-primary btn-nav ${account.desktopOnly ? "hidden sm:inline-flex" : ""}`}
              aria-label={account.label}
            >
              {account.label}
            </Link>
          ) : (
            <Link
              href="/login"
              className={`btn btn-primary btn-nav ${user === undefined ? "invisible" : ""}`}
            >
              ورود
            </Link>
          )}
        </div>
      </nav>
    </header>
  );
}
