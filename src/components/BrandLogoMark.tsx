import { resolveLogoSrc } from "@/lib/media";

/**
 * نشان لوگو — نسخه ۳.۱ (کامپوننت سروری، صفر JS)
 *
 * قبل از این، منطق «لوگوی آپلودی مالک یا لوگوی رسمی برند؛ نسخه‌ی روشن در تم
 * روشن و نسخه‌ی تاریک در تم تاریک» در **سه جای مختلف** کپی شده بود (کارت
 * خدمات صفحه‌ی اصلی، صفحه‌ی /services و موشن ورودی). هر سه کپی هم فقط
 * `settings.logoUrl` را مستقیم در `<img>` می‌گذاشتند — و همین باعث می‌شد
 * فایل بدنام (PNG با پسوند .jpg) در وایت‌مود باکس **مشکی** بگیرد.
 *
 * حالا یک نقطه‌ی واحد:
 *  - مسیر آپلودی از `resolveLogoSrc` رد می‌شود ⇒ همیشه با MIME واقعی سرو
 *    می‌شود (روت /api/media/logo) و باگ باکس سیاه دیگر ممکن نیست؛
 *  - نداشتن لوگوی تاریک یعنی همان لوگوی روشن در هر دو تم (رفتار قبلی)؛
 *  - نداشتن هر دو یعنی لوگوی رسمی برند (نیلی در روشن، کاغذی در تاریک).
 */
export default function BrandLogoMark({
  logoUrl,
  logoDarkUrl,
  size,
  alt,
  className = "",
}: {
  logoUrl?: string | null;
  logoDarkUrl?: string | null;
  /** اندازه‌ی مربع لوگو به پیکسل (هم width/height و هم کلاس ابعاد) */
  size: number;
  alt: string;
  /** کلاس ابعاد — رشته‌ی کامل Tailwind مثل "h-7 w-7" (نه داینامیک) */
  className: string;
}) {
  // ۱۲۸px: سه‌برابر بزرگ‌ترین جایگاه (۳۲px) — برای DPR ۳ هم شارپ است و
  // نسخه‌ی ۵۱۲×۵۱۲ را باریک می‌کند (جزئیات در resolveLogoSrc).
  const lightSrc = resolveLogoSrc(logoUrl, 128) || "/brand/logo-indigo-64.png";
  const darkSrc = resolveLogoSrc(logoDarkUrl, 128) || (logoUrl ? lightSrc : "/brand/logo-paper-64.png");
  const hasCustomLight = Boolean(logoUrl);
  const hasCustomDark = Boolean(logoUrl && logoDarkUrl);
  // کلاس ابعاد عمداً از بیرون می‌آید (رشته‌ی کامل Tailwind). کلاس‌های داینامیک
  // ساخته‌شده با template literal هرگز در Tailwind v4 کامپایل نمی‌شوند.
  const sizeClass = className;

  return (
    <>
      {/* eslint-disable-next-line @next/next/no-img-element -- لوگو با سایز دقیق؛ next/image اینجا سودی ندارد */}
      <img
        src={lightSrc}
        alt={alt}
        width={size}
        height={size}
        className={`${sizeClass} rounded object-contain ${hasCustomDark ? "dark:hidden" : ""}`}
      />
      {/* نسخه‌ی تاریک فقط وقتی لازم است که لوگوی تاریک جدا وجود داشته باشد
          (اگر خالی باشد همان تصویر بالا در هر دو تم نمایش داده می‌شود و
          رندر دومی لازم نیست — نسخه‌ی قبلی هم همین رفتار را داشت). */}
      {hasCustomDark ? (
        // eslint-disable-next-line @next/next/no-img-element -- نسخه‌ی تم تاریک
        <img
          src={darkSrc}
          alt={alt}
          aria-hidden
          width={size}
          height={size}
          className={`${sizeClass} hidden rounded object-contain dark:block`}
        />
      ) : null}
      {!hasCustomLight ? (
        // لوگوی رسمی برند: نسخه‌ی کاغذی فقط در تم تاریک
        // eslint-disable-next-line @next/next/no-img-element -- لوگوی رسمی برند
        <img
          src="/brand/logo-paper-64.png"
          alt={alt}
          aria-hidden
          width={size}
          height={size}
          className={`${sizeClass} hidden rounded object-contain dark:block`}
        />
      ) : null}
    </>
  );
}
