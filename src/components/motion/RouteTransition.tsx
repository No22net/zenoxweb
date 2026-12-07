"use client";

import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

/**
 * ورود نرم محتوای صفحه در ناوبری کلاینتی — نسخه ۳.۱
 *
 * ناوبری App Router بین صفحات «آنی» است؛ همین آنی‌بودن باعث می‌شود سایت کمی
 * خشک به نظر برسد. این کامپوننت با تغییر `pathname` یک بار کلاس `route-enter`
 * را دوباره اجرا می‌کند (انیمیشن کوتاه ۳۲۰ms محو + بالا‌آمدن ملایم).
 *
 * چرا این روش و نه View Transitions بومی؟
 *  • `document.startViewTransition` برای ناوبری‌های Next به قلاب‌زدن روی
 *    کلیک همه‌ی لینک‌ها نیاز دارد (preventDefault + router.push) که رفتار
 *    prefetch/scroll را خراب می‌کند؛ این نسخه از Next هم
 *    `experimental.viewTransition` را ندارد.
 *  • پس همان بومی View Transition فقط جایی به‌کار می‌رود که واقعاً بی‌ریسک و
 *    باارزش است: عوض‌کردن تم در ThemeToggle (cross-fade، با fallback کامل).
 *  • این wrapper هیچ رهگیری‌ای روی کلیک‌ها نمی‌کند، فقط یک انیمیشن CSS روی
 *    محتوا می‌گذارد — صفر ریسک برای ناوبری، صفر بایت جاوااسکریپت اضافه
 *    (فقط همان کلاینتی‌بودنِ لازم برای خواندن pathname).
 *
 * ⚠️ نسخه ۳.۲ — انیمیشن این wrapper عمداً **فقط opacity** است. قبلاً
 * translateY هم داشت و با fill-mode:both یک transform دائمی روی این والد
 * می‌گذاشت؛ هر transform روی والد، containing block فرزندان position:fixed
 * می‌شود. نتیجه: لایه‌ی موشن ورودی (که داخل page رندر می‌شود) به کادر <main>
 * محدود شد، ۵۲۱۹px بلند شد و استیجش بیرون از viewport افتاد — یعنی «جای
 * موشن می‌آید ولی چیزی دیده نمی‌شود». اگر روزی حرکت عمودی خواستید، آن را به
 * یک فرزندِ داخلی بدهید، نه به این والد.
 */
export default function RouteTransition({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  return (
    // key = pathname: React با تغییر مسیر، wrapper را از نو mount می‌کند و
    // انیمیشن CSS دوباره شروع می‌شود. (بدون key، انیمیشن یک‌بار اجرا و تمام
    // می‌شد و صفحه‌های بعدی بدون ورود نرم می‌آمدند.)
    <div key={pathname} className="route-enter">
      {children}
    </div>
  );
}
