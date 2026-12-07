import Link from "next/link";
import { safeCopyHref } from "@/lib/site-copy";

/**
 * بنر هیروی صفحه‌ی زنوکس اکوسیستم — نسخه ۳.۳.
 *
 * چرا `<picture>` و دو منبع؟ مالک از پنل دو بنر جدا می‌گذارد: یکی افقی برای
 * دسکتاپ و یکی عمودی برای موبایل. مرورگر خودش فقط منبع مناسب همان اندازه را
 * دانلود می‌کند (بدون JS، بدون next/image و بدون query optimizer — طبق قانون
 * تصاویر پروژه، آدرس مستقیم /uploads برای کش طولانی CDN).
 *
 * سه حالت داده:
 *  ۱) هر دو بنر → موبایل زیر md، دسکتاپ از md به بالا.
 *  ۲) فقط یکی → همان برای هر دو اندازه استفاده می‌شود (صفحه هرگز خالی نمی‌ماند).
 *  ۳) هیچ‌کدام → پلیس‌هولدر گرافیکی CSS/SVG که خودِ مفهوم اکوسیستم را نشان
 *     می‌دهد؛ نه تصویر شکسته و نه جای خالی.
 *
 * نسبت‌ابعاد قاب ثابت است تا تصویر هنگام لود، چیدمان را جابه‌جا نکند (CLS).
 */
export default function PlatformBanner({
  desktop,
  mobile,
  alt,
  href,
  badge,
  caption,
  siteName,
}: {
  desktop: string;
  mobile: string;
  alt: string;
  href: string;
  badge: string;
  caption: string;
  siteName: string;
}) {
  const desktopSrc = desktop || mobile;
  const mobileSrc = mobile || desktop;
  const hasImage = Boolean(desktopSrc || mobileSrc);
  const safeHref = safeCopyHref(href);
  const label = alt.trim() || `${siteName} — زنوکس اکوسیستم`;

  const media = hasImage ? (
    <picture>
      <source media="(min-width: 768px)" srcSet={desktopSrc} />
      {/* آدرس آپلود سرور؛ عمداً بدون بهینه‌ساز — قانون تصاویر پروژه */}
      <img
        src={mobileSrc}
        alt={label}
        loading="eager"
        fetchPriority="high"
        decoding="async"
        className="absolute inset-0 h-full w-full object-cover"
      />
    </picture>
  ) : (
    <EcosystemPlaceholder />
  );

  return (
    <figure className="space-y-3">
      <div
        data-parallax="10"
        // اسکریپت پارالاکس پیش از hydration `--py` را ست می‌کند (نسخه ۳.۴)
        suppressHydrationWarning
        className="parallax-layer relative aspect-[4/3] w-full overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-2)] sm:aspect-[16/11]"
      >
        {safeHref ? (
          safeHref.startsWith("/") ? (
            <Link href={safeHref} className="block h-full w-full">
              {media}
            </Link>
          ) : (
            <a
              href={safeHref}
              target="_blank"
              rel="noreferrer"
              className="block h-full w-full"
            >
              {media}
            </a>
          )
        ) : (
          media
        )}

        {badge.trim() && (
          <span className="pointer-events-none absolute right-3 top-3 inline-flex items-center gap-1.5 rounded-full bg-[var(--bg-raised)]/95 px-2.5 py-1 text-[11px] font-bold text-[var(--text-secondary)] backdrop-blur-sm">
            <span className="pulse-dot" aria-hidden />
            {badge}
          </span>
        )}
      </div>
      {caption.trim() && (
        <figcaption className="text-center text-xs leading-6 text-[var(--text-tertiary)]">
          {caption}
        </figcaption>
      )}
    </figure>
  );
}

/**
 * پلیس‌هولدر «نقشه‌ی اکوسیستم» — وقتی هنوز بنری آپلود نشده است.
 * کاملاً CSS/آیکون: یک گره‌ی مرکزی (hub) و چهار گره‌ی اطراف با خطوط مویی،
 * روی شبکه‌ی نقطه‌ای. هیچ متنی ندارد تا با متن‌های قابل‌ویرایش قاطی نشود.
 */
function EcosystemPlaceholder() {
  const nodes = [
    { icon: "monitor_heart", position: "right-4 top-4" },
    { icon: "notifications_active", position: "left-4 top-4" },
    { icon: "inventory_2", position: "right-4 bottom-4" },
    { icon: "support_agent", position: "left-4 bottom-4" },
  ] as const;

  return (
    <div className="absolute inset-0" aria-hidden>
      {/* شبکه‌ی نقطه‌ای پس‌زمینه */}
      <div className="absolute inset-0 opacity-60 [background-image:radial-gradient(circle_at_1px_1px,var(--border-strong)_1px,transparent_0)] [background-size:20px_20px]" />
      {/* خطوط اتصال مویی */}
      <div className="absolute left-1/2 top-6 bottom-6 w-px -translate-x-1/2 bg-[var(--border-subtle)]" />
      <div className="absolute top-1/2 right-6 left-6 h-px -translate-y-1/2 bg-[var(--border-subtle)]" />
      {/* گره‌ی مرکزی */}
      <div className="absolute left-1/2 top-1/2 grid h-16 w-16 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full border border-[var(--brand)] bg-[var(--brand-soft)]">
        <span className="material-symbols text-2xl text-[var(--brand)]">hub</span>
      </div>
      {/* گره‌های اطراف */}
      {nodes.map((node) => (
        <div
          key={node.icon}
          className={`absolute grid h-11 w-11 place-items-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-raised)] ${node.position}`}
        >
          <span className="material-symbols text-lg text-[var(--text-secondary)]">{node.icon}</span>
        </div>
      ))}
    </div>
  );
}
