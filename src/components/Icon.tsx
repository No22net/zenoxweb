import { isIconInSubset } from "@/lib/icon-subset.generated";

/**
 * جایگزین اموجی‌ها (و قبلاً فایل‌های SVG دستی) در سراسر سایت.
 * از فونت آیکون گوگل (Material Symbols) استفاده می‌کند — `src` دیگر یک مسیر
 * فایل نیست، بلکه نام آیکون گوگل است (مثلاً "shopping_cart"). لیست کامل نام‌ها:
 * https://fonts.google.com/icons
 *
 * رنگ آیکون از currentColor گرفته می‌شود، یعنی با رنگ متن اطرافش هماهنگ
 * می‌ماند و نیازی به تنظیم دستی رنگ نیست.
 */
export default function Icon({
  src,
  alt = "",
  size = 20,
  className = "",
  weight,
  filled = false,
}: {
  /** نام آیکون Material Symbols، مثلاً "shopping_cart" (نه یک مسیر فایل) */
  src: string;
  alt?: string;
  size?: number;
  className?: string;
  /** وزن خط آیکون؛ ۱۰۰ تا ۷۰۰. پیش‌فرض ۴۰۰. */
  weight?: number;
  /** پرشده (true) یا خط‌دار/outline (false، پیش‌فرض) */
  filled?: boolean;
}) {
  if (!src) {
    return <span style={{ width: size, height: size }} className={`inline-block ${className}`} aria-hidden="true" />;
  }
  // نسخه ۳.۶ — گارد «متن خام»: نامی که در subset نیست (انتخاب دلخواه مالک از
  // پنل) با فونت کامل رندر می‌شود، نه با حروف انگلیسی؛ در غیر این صورت حروف
  // a-z داخل subset وجود دارند و مرورگر هیچ fallbackی نمی‌کند. آیکون‌های ثابت
  // سایت در subset هستند و فونت ۱.۳MB را دانلود نمی‌کنند.
  const needsFullFont = !isIconInSubset(src);
  return (
    <span
      className={`material-symbols${needsFullFont ? " material-symbols--full" : ""} inline-block select-none ${className}`}
      style={{
        fontSize: size,
        width: size,
        height: size,
        // لیگاچر فونت آیکون با فاصله‌ی حروف یا تغییر ویژگی‌های فونتوالد
        // می‌شکند و به‌جای گلیف، نام آیکون به‌صورت متن رندر می‌شود. این دو
        // مقدار inline گذاشته شده‌اند تا هیچ قاعده‌ی تایپوگرافی والد (مثل
        // `.eyebrow { letter-spacing }` که بدون لایه است و بر `@layer components`
        // غلبه می‌کند) نتواند آیکون را بشکند.
        letterSpacing: "normal",
        fontVariantLigatures: "normal",
        fontVariationSettings: `"FILL" ${filled ? 1 : 0}, "wght" ${weight ?? 400}, "GRAD" 0, "opsz" ${size}`,
      }}
      aria-hidden={alt ? undefined : "true"}
      role={alt ? "img" : undefined}
      aria-label={alt || undefined}
    >
      {src}
    </span>
  );
}
