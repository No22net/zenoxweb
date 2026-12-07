import type { ReactNode } from "react";
import nextDynamic from "next/dynamic";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";
import BottomNav from "@/components/BottomNav";
import ActionToaster from "@/components/admin/ActionToaster";
import DeferredVisitTracker from "@/components/DeferredVisitTracker";
import StaffGate from "@/components/StaffGate";
import { ParallaxScript, RevealObserverScript } from "@/components/motion/primitives";
import RouteTransition from "@/components/motion/RouteTransition";
import { getSettings, type Settings } from "@/lib/settings";
import { buildBrandStyleOverride } from "@/lib/theme";
import { ensureSeed } from "@/lib/seed";

// کامپوننت‌های غیرحیاتی رندر اولیه — با dynamic import از باندل اولیه خارج
// می‌شوند و بعد از رسیدن HTML به مرورگر لود می‌شوند؛ یعنی اسکریپت چت و ردیاب
// بازدید مسیر رندر اولیه را بلاک نمی‌کند. (نکته‌ی Next 16: ssr:false داخل
// Server Component مجاز نیست — رندر اولیه‌ی این کامپوننت‌ها بی‌ضرر است:
// VisitTracker همیشه null رندر می‌کند و ChatWidget فقط دکمه‌ی شناور است.)
const ChatWidget = nextDynamic(() => import("@/components/ChatWidget"));
// افکت‌های سراسری (نوار پیشرفت + کرسر) برخلاف اسمشان سبک‌اند ولی برندی‌اند نه
// حیاتی — بعد از هیدریشن لود می‌شوند. نسخه ۳.۲: هر دو در یک ماژول‌اند ⇒ یک
// dynamic import و یک chunk کمتر.
const PageEffects = nextDynamic(() => import("@/components/motion/effects"));

/**
 * نسخه ۲.۶ — force-dynamic از layout عمومی حذف شد. seed فقط یک‌بار اجرا می‌شود
 * (ماژول-لول در seed.ts) و getSettings کش ISR ساعتی دارد؛ یعنی این layout
 * دیگر اجبار پویایی لازم ندارد و HTML پوسته‌ی عمومی می‌تواند ایستا/کش‌شده سرو شود.
 */

/**
 * layout عمومی سایت — نسخه ۲.۵.۱ (کش پوسته‌ی عمومی)
 *
 * تغییر کلیدی نسبت به نسخه‌های قبل: `getCurrentUser` از این layout حذف شد.
 * قبلاً نام/نقش کاربر لاگین‌شده سمت سرور خوانده و به Navbar/BottomNav داده
 * می‌شد — و همین، HTML همه‌ی صفحات عمومی را «پرسونال» می‌کرد و کش‌شدن آن را
 * ناممکن (و خطرناک) می‌ساخت؛ همه‌چیز no-store بود و هر بازدید از صفر رندر
 * می‌شد (دلیل اصلی کندی TTFB روی موبایل).
 *
 * حالا HTML عمومی یک «پوسته‌ی بی‌طرف» است:
 *  - هویت کاربر فقط سمت کلاینت (useMe + /api/me) خوانده می‌شود.
 *  - ویجت چت با StaffGate فقط برای مهمان/مشتری رندر می‌شود (تصمیم کلاینتی).
 *  - خروجی سرور برای همه‌ی بازدیدکنندگان یکسان است → قابل کش چندلایه
 *    (هدرهای کش در next.config + middleware مدیریت شده‌اند).
 */
export default async function SiteLayout({ children }: { children: ReactNode }) {
  // seed فقط بار اول لازم است و خودش دیتابیس را آماده میکند؛ هم‌زمان با
  // خواندن تنظیمات اجرا می‌شود تا روی دیتابیس گرم، دو رفت‌وبرگشت سریال
  // به یک موازی تبدیل شود (هر دو نتیجه قبل از رندر منتظر می‌مانند).
  // نسخه ۲.۶ — در build (بدون دیتابیس) seed خطایش بلعیده می‌شود و در
  // runtime اولین درخواست دوباره اجرا می‌شود (seedPromise در مسیر خطا null می‌شود).
  const seedPromise = ensureSeed().catch((error) => {
    console.error("seed failed in layout", error);
  });
  // نسخه ۲.۶ — getSettings ممکن است حین build شکست بخورد (دیتابیس نیست)؛
  // fallback حداقلی تا build قرمز نشود — همان الگوی مقاوم‌سازی generateMetadata.
  const fallback = {
    siteName: "ZeNOxWeb",
    logoUrl: "",
    logoDarkUrl: "",
    logoHtml: "",
    chatEnabled: false,
    chatStatusMessage: "",
  } as Partial<Settings>;
  const settings = (await getSettings().catch(() => null)) ?? (fallback as Settings);
  await seedPromise;

  // نسخه ۲.۱۰ — رنگ برند سفارشی مالک (تب «ظاهر و برندینگ»). اگر تنظیم نشده
  // باشد، رشته‌ی خالی برمی‌گردد و سایت دقیقاً با متغیرهای globals.css کار
  // می‌کند؛ یعنی هیچ بازنویسی‌ای در HTML/کش اضافه نمی‌شود.
  const brandStyle = buildBrandStyleOverride(settings.brandColor, settings.brandColorDark);

  return (
    <>
      {brandStyle && <style id="zenox-brand-override" dangerouslySetInnerHTML={{ __html: brandStyle }} />}
      {/* نسخه ۳.۱ — observer انیمیشن‌های ورود (rv) حالا یک‌بار برای کل سایت
          تزریق می‌شود، نه یک‌بار به‌ازای هر Reveal/StaggerGroup ( که در
          صفحه‌ی اصلی ~۱۵ کپی از همان اسکریپت می‌ساخت). خودِ اسکریپت با
          MutationObserver صفحاتی را که با ناوبری SPA می‌آیند هم پوشش می‌دهد. */}
      <RevealObserverScript />
      {/* نسخه ۳.۱ — پارالاکس سبک (فقط دسکتاپ + بدون reduced-motion). عناصری
          که data-parallax دارند با اسکرول کمی جابه‌جا می‌شوند. */}
      <ParallaxScript />
      {/* نسخه ۳.۵ — ردیاب بازدید بعد از load/idle سوار می‌شود (توضیح در خود کامپوننت) */}
      <DeferredVisitTracker />
      <PageEffects />
      <Navbar
        siteName={settings.siteName}
        logoUrl={settings.logoUrl}
        logoDarkUrl={settings.logoDarkUrl}
        logoHtml={settings.logoHtml}
      />
      {/* توجه: padding-bottom اضافه برای فضای نوار پایین موبایل روی خود
          Footer گذاشته شده (چون Footer همیشه آخرین المان صفحه است)، نه اینجا
          — تا فضای خالی اضافه بین <main> و Footer ایجاد نشود. */}
      {/* نسخه ۳.۱ — ورود نرم محتوا در ناوبری کلاینتی (RouteTransition):
          یک محو + بالا‌آمدن ۳۲۰ms روی محتوای هر صفحه‌ی جدید. هدر/فوتر بیرون
          از این wrapper می‌مانند تا هنگام تعویض صفحه تکان نخورند. */}
      <main className="pt-fade mx-auto w-full max-w-6xl px-3 py-8">
        <RouteTransition>{children}</RouteTransition>
      </main>
      <Footer settings={settings} />
      <BottomNav />
      {/* ویجت چت آنلاین — تنها دکمه‌ی شناور سایت. مهمان هم می‌تواند چت کند؛
          کارکنان در /support می‌بینند.
          کلید فعال/غیرفعال و پیام وضعیت از تنظیمات پنل پشتیبانی می‌آید
          (/support/settings) — نسخه ۲.۰.۲.
          نسخه ۲.۵.۱: مخفی‌سازی برای کارکنان به‌جای سرور با StaffGate (کلاینتی)
          انجام می‌شود تا HTML عمومی پرسونال نشود. */}
      {settings.chatEnabled && (
        <StaffGate>
          <ChatWidget statusMessage={settings.chatStatusMessage} />
        </StaffGate>
      )}
      {/* بازخورد اکشن‌های عمومی (ارسال فرم تماس، تیکت و ... ) */}
      <ActionToaster />
    </>
  );
}
