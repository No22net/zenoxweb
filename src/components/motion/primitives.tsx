import type { ReactNode } from "react";
import { OBSERVER_SCRIPT, PARALLAX_SCRIPT } from "@/lib/inline-scripts";

/**
 * لایه‌ی موشن مشترک سایت — نسخه ۲.۳ «CSS-first».
 *
 * انیمیشن‌های ورود (Reveal/Stagger) دیگر از کتابخانه‌ی motion استفاده نمی‌کنند:
 *  - هم‌الگوی قدیمی: هر بخش یک‌بار با ورود به viewport از حالت fade-up ظاهر می‌شود.
 *  - پیاده‌سازی جدید: کلاس CSS خالص `rv` + یک IntersectionObserver سبک و مشترک
 *    (فقط در مرورگر، بدون هیچ کتابخانه‌ای) که کلاس `rv-in` را اضافه می‌کند.
 *  - **محتوای اولیه هرگز به JS وابسته نیست**: حالت پنهان فقط وقتی اعمال می‌شود که
 *    JS واقعاً در حال اجراست (`html.js-ready`)؛ بدون JS یا با باندل دیر، همه‌چیز
 *    فوراً نمایان است. یعنی باگ «نوبار می‌آید ولی بقیه‌ی صفحه دیر» از ریشه حذف شد —
 *    دیگر نیازی به ContentRescueScript و MotionRescue نیست.
 *  - observer یک‌بار در layout سایت تزریق می‌شود (نسخه ۳.۱) — نه یک‌بار در هر
 *    Reveal؛ صفحه‌ی اصلی قبلاً ~۱۵ کپی از همان اسکریپت داشت.
 *  - reduced-motion: انیمیشن در globals.css برای prefers-reduced-motion غیرفعال است.
 *  - هیچ state یا هوک کلاینتی در رندر سرور نیست — این کامپوننت‌ها سروری‌اند و
 *    صفر جاوااسکریپت به صفحه اضافه می‌کنند (observer یک اسکریپت inline مشترک است).
 */

/**
 * اسکریپت سبک observer — یک‌بار در هر صفحه از طریق اولین Reveal تزریق می‌شود.
 *
 * نکته‌ی حیاتی انتخابگر: scan باید **هم** .rv و هم .rv-stagger را بگیرد.
 * StaggerGroup روی خودش کلاس rv ندارد (فقط rv-stagger)، در حالی که CSS فرزندانش
 * را با `html.js-ready .rv-stagger > *` در حالت paused نگه می‌دارد. یعنی اگر فقط
 * «.rv:not(.rv-in)» انتخاب شود، هر گرید stagger سایت برای همیشه در opacity:0
 * می‌ماند و اصلاً دیده نمی‌شود. این باگ هنگام فعال‌کردن دوباره‌ی observer کشف شد
 * (تا آن موقع اصلاً تزریق نمی‌شد و به‌طور تصادفی همه‌چیز نمایان بود).
 */

/**
 * اسکریپت observer — **دقیقاً یک‌بار در هر سند** (نسخه ۳.۱).
 *
 * تاریخچه: نسخه ۲.۸ این اسکریپت را داخل خودِ Reveal و StaggerGroup تزریق
 * می‌کرد. صفحه‌ی اصلی حدود ۱۵ Reveal/StaggerGroup دارد، یعنی همان اسکریپت
 * ~۷۰۰ بایتی **۱۵ بار** در HTML تکرار می‌شد (حدود ۱۰KB) و ۱۵ بار هم پارس/اجرا
 * می‌شد؛ هر بار با data-rv-bound همدیگر را رد می‌کردند، ولی هزینه‌ی دانلود و
 * parse پرداخت می‌شد.
 *
 * حالا یک بار در `src/app/(site)/layout.tsx` رندر می‌شود. همان اسکریپت به‌طور
 * درونی یک MutationObserver دارد، پس صفحاتی که با ناوبری SPA می‌آیند (و عناصر
 * .rv تازه دارند) هم بدون تکرار اسکریپت، observer خودشان را می‌گیرند.
 *
 * این کامپوننت سروری است ⇒ هیچ جاوااسکریپتی به باندل کلاینت اضافه نمی‌کند.
 */
export function RevealObserverScript() {
  return <script suppressHydrationWarning dangerouslySetInnerHTML={{ __html: OBSERVER_SCRIPT }} />;
}

/** یک بخش که با ورود به viewport، یک‌بار محو-ظاهر می‌شود (برای سکشن‌های صفحه اصلی). */
export function Reveal({
  children,
  delay = 0,
  className,
  as = "div",
}: {
  children: ReactNode;
  /** تاخیر شروع انیمیشن (ثانیه) — فقط وقتی JS فعال است معنا دارد. */
  delay?: number;
  className?: string;
  as?: "div" | "section";
}) {
  const Comp = as;
  return (
    // suppressHydrationWarning: observer پیش از هیدریشن کلاس rv-in را روی
    // عناصرِ در viewport می‌گذارد؛ React 19 آن را ارور هیدریشن می‌داند.
    <Comp
      className={`rv${delay ? ` rv-delay-${Math.round(delay * 100)}` : ""}${className ? ` ${className}` : ""}`}
      data-rv
      suppressHydrationWarning
    >
      {children}
    </Comp>
  );
}

/** والد stagger: فرزندان مستقیم (StaggerItem) با تاخیر پشت‌سرهم ظاهر می‌شوند. */
export function StaggerGroup({
  children,
  className,
  staggerDelay = 0.08,
  as = "div",
}: {
  children: ReactNode;
  className?: string;
  /** بین هر فرزند (در دسکتاپ؛ در موبایل CSS ثابت است). */
  staggerDelay?: number;
  as?: "div" | "ol" | "ul";
}) {
  const Comp = as;
  return (
    // همان دلیل Reveal: کلاس rv-in پیش از هیدریشن اضافه می‌شود.
    <Comp
      className={`rv-stagger${staggerDelay !== 0.08 ? ` rv-stagger-${Math.round(staggerDelay * 100)}` : ""}${className ? ` ${className}` : ""}`}
      data-rv
      suppressHydrationWarning
    >
      {children}
    </Comp>
  );
}

export function StaggerItem({
  children,
  className,
  as = "div",
}: {
  children: ReactNode;
  className?: string;
  as?: "div" | "li";
}) {
  const Comp = as;
  return <Comp className={className}>{children}</Comp>;
}

/**
 * پارالاکس سبک اسکرولی — نسخه ۳.۲ (به این فایل منتقل شد)
 *
 * هر عنصری که `data-parallax="<عدد>"` داشته باشد (عدد = دامنه‌ی جابه‌جایی به
 * پیکسل) با اسکرول کمی جابه‌جا می‌شود. فقط `--py` نوشته می‌شود و جابه‌جایی در
 * CSS با transform انجام می‌شود ⇒ روی GPU، بدون layout/paint اضافه.
 *
 * چرا اینجا و نه فایل جدا؟ این هم مثل RevealObserverScript یک اسکریپت سروریِ
 * inline و هم‌خانواده است؛ یک فایل کمتر و یک import کمتر در layout.
 *
 * شرایط فعال‌شدن: عرض ≥۱۰۲۴px، بدون prefers-reduced-motion، عنصر در viewport
 * و فقط هنگام اسکرول (idle = صفر کار).
 */

export function ParallaxScript() {
  return <script suppressHydrationWarning dangerouslySetInnerHTML={{ __html: PARALLAX_SCRIPT }} />;
}
