import type { CSSProperties } from "react";

/**
 * رندر مشترک کاور — نسخه ۳.۲ (یک فایل برای همه‌ی کاورها)
 *
 * ستون cover_image در دیتابیس دو نوع مقدار دارد:
 *  - URL عکس آپلودی (/uploads/...) یا آدرس بیرونی → <img>
 *  - رشته‌ی CSS گرادیان (linear-gradient/radial-gradient؛ مقادیر seed و
 *    کارت‌های بدون عکس) → background، چون در <img src> عکس می‌شکند.
 *
 * چرا CoverMedia و نه next/image؟
 *  - آپلودها از قبل با sharp به WebP و حداکثر ۹۶۰px تبدیل شده‌اند؛ عبور دوباره
 *    از optimizer فقط re-encode و یک URL دارای query + Vary:Accept می‌سازد که
 *    کش CDN/مرورگر را تکه‌تکه می‌کند. همین باعث می‌شد عکس‌های هیرو «هر بار از
 *    نو» دانلود شوند.
 *  - آدرس مستقیم /uploads با نام UUID تغییرناپذیر است و هدر immutable دارد؛
 *    یعنی مرورگر و CDN یک‌بار می‌گیرند و بعد فقط ۳۰۴ می‌گیرند.
 *
 * استفاده‌کننده‌ها: HeroShowcase، PortfolioCard، کارت‌های صفحه‌ی اصلی.
 */
export function isGradientCover(value: string): boolean {
  return value.startsWith("linear-gradient(") || value.startsWith("radial-gradient(");
}

/** style پس‌زمینه برای گرادیان (وقتی مقدار گرادیان است)؛ برای عکس null. */
export function gradientStyle(value: string): CSSProperties | null {
  if (!isGradientCover(value)) return null;
  return { background: value };
}

/** پس‌زمینه‌ی مؤثر: گرادیان صریح، یا گرادیان پیش‌فرض وقتی آدرسی نیست. */
export function coverBackground(value: string): { background: string } {
  if (!value) return { background: "linear-gradient(135deg,#e4e2db,#c9d2f0)" };
  if (isGradientCover(value)) return { background: value };
  return { background: "linear-gradient(135deg,#e4e2db,#c9d2f0)" };
}

export function CoverMedia({
  src,
  alt,
  className,
  style,
  eager = false,
  priority,
  gradientClassName,
  fit = "cover",
  width,
}: {
  src: string;
  alt: string;
  /** برای <img> روی خود تگ و برای گرادیان روی div اعمال می‌شود */
  className?: string;
  style?: CSSProperties;
  /** تصویر LCP (اولین کاور هیرو) — eager + fetchPriority high */
  eager?: boolean;
  /**
   * نسخه ۳.۵ — اولویت شبکه‌ی صریح. برای تصویر LCP «high» و برای تصاویری که
   * بعد از load سوار می‌شوند «low» می‌دهیم تا هیچ‌کدام جای تصویر اصلی را
   * در صف شبکه نگیرند.
   */
  priority?: "high" | "low";
  /** کلاس اضافی فقط برای حالت گرادیان (وقتی ظاهر باید متفاوت باشد) */
  gradientClassName?: string;
  /**
   * نسخه ۳.۶ — نحوه‌ی جا گرفتن تصویر در قاب.
   *
   * پیش‌فرض `cover` است (هیرو و کارت‌های نمونه‌کار: پرکردن کامل قاب). برای
   * کاور مقاله `contain` می‌دهیم تا هیچ بخشی از تصویر بریده نشود؛ پیش از این
   * قاب ۴:۳ کارت شاخص با `object-cover` کناره‌های عکس‌های ۳:۲ و ۱.۹:۱ را
   * می‌برید و در صفحه‌ی مقاله هم تصویرهای بلند کل صفحه را می‌گرفتند.
   */
  fit?: "cover" | "contain";
  /**
   * نسخه ۴.۰.۱ — عرض نسخه‌ی ریسایزشده برای `/uploads/*` (مثلاً ۹۶۰ برای
   * کارت‌ها). روت تصویر با sharp همان عرض را می‌سازد و immutable کش می‌کند؛
   * تصویر اصلی دست‌نخورده می‌ماند. برای کاور LCP مقدار نگذار تا preload و
   * src دقیقاً یکی بمانند.
   */
  width?: number;
}) {
  const sizedSrc =
    width && src.startsWith("/uploads/")
      ? `${src}${src.includes("?") ? "&" : "?"}w=${width}`
      : src;

  if (!src || isGradientCover(src)) {
    return (
      <div
        aria-hidden={alt ? undefined : true}
        className={`${className ?? ""}${gradientClassName ? ` ${gradientClassName}` : ""}`.trim() || undefined}
        style={{ ...coverBackground(src), ...style }}
      />
    );
  }

  return (
    // eslint-disable-next-line @next/next/no-img-element -- آپلودها از قبل WebP ریسایز شده‌اند؛ next/image فقط re-encode و query اضافه می‌کند
    <img
      src={sizedSrc}
      alt={alt}
      className={className}
      // objectFit به‌صورت inline اعمال می‌شود تا بر کلاس‌های object-cover
      // صدازننده‌ها اولویت داشته باشد (کلاس‌ها همیشه بازنویسی‌پذیر می‌مانند).
      style={fit === "contain" ? { ...style, objectFit: "contain" } : style}
      loading={eager ? "eager" : "lazy"}
      decoding="async"
      fetchPriority={priority ?? (eager ? "high" : "auto")}
    />
  );
}
