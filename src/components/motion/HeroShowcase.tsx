"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import Icon from "@/components/Icon";
import { CoverMedia, isGradientCover } from "@/components/CoverImage";

/**
 * هاست واقعی سایت برای نوار آدرس ماکاپ مرورگر — از همان env عمومی که
 * sitemap/robots می‌خوانند. قبلاً این‌جا `demo.zenoxweb.ir` نوشته شده بود که
 * یک دامنه‌ی نمایشی و ناموجود بود؛ کاربر آدرس را می‌خواند و فکر می‌کرد لینک
 * واقعی است، در حالی که هیچ صفحه‌ای پشت آن نبود.
 */
const SITE_HOST = (() => {
  try {
    return new URL(process.env.NEXT_PUBLIC_SITE_URL || "https://zenoxweb.ir").host;
  } catch {
    return "zenoxweb.ir";
  }
})();

export type HeroTemplate = {
  id: string;
  slug: string;
  title: string;
  description: string;
  coverImage: string;
  techStack: string[];
};

/**
 * هیرو صفحه اصلی — نسخه ۳.۲ «یک‌بار دانلود، همیشه کش».
 *
 * تغییر مهم: کاورها دیگر با next/image رندر نمی‌شوند و با تغییر اسلاید از نو
 * mount نمی‌شوند. همه‌ی اسلایدها یک‌بار در DOM می‌مانند و فقط opacity عوض
 * می‌شود؛ بنابراین مرورگر هر تصویر را دقیقاً یک‌بار می‌گیرد. آدرس مستقیم
 * /uploads/... (WebP از قبل ریسایز‌شده) با هدر immutable سرو می‌شود و دیگر
 * از مسیر /_next/image دارای query و Vary:Accept رد نمی‌شود.
 *
 * قبلاً کل ماکاپ و تایتر با motion کتابخانه‌ای رندر می‌شد (tilt فنری ماوس،
 * AnimatePresence، KineticTitle کلمه‌به‌کلمه) و باندل JS سنگینی به اولین
 * لود صفحه اصلی اضافه می‌کرد. الان:
 *  - ورود متن‌ها با همان کلاس `rv` مشترک سایت (CSS خالص + observer سبک).
 *  - چرخش نمونه‌کارها با یک setInterval ساده و ترنزیشن CSS (بدون AnimatePresence).
 *  - حذف tilt پارالاکس ماوس و افکت مگنتی (جزئیات تزئینی؛ هزینه‌شان باندل سنگین بود).
 * نتیجه: هیرو در اولین paint کامل دیده می‌شود و هیچ باندل انیمیشنی مسیر
 * رندر را بلاک نمی‌کند.
 */
function BrowserMockup({ templates }: { templates: HeroTemplate[] }) {
  const [index, setIndex] = useState(0);
  // نسخه ۳.۵ — فقط اسلاید اول در HTML سرور است. بقیه بعد از `load` (و در
  // زمان بیکاری مرورگر) mount می‌شوند؛ تا آن لحظه هیچ درخواست تصویری دیگر با
  // تصویر LCP رقابت نمی‌کند. تعداد mount‌شده با کلیک کاربر هم بالا می‌رود.
  const [mountedCount, setMountedCount] = useState(1);
  const [offscreen, setOffscreen] = useState(false);
  const [hidden, setHidden] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  const active = templates[index];
  const paused = offscreen || hidden || reducedMotion;

  // سوارکردن اسلایدهای ۲ تا ۵ بعد از اینکه صفحه و تصویر اول کامل شدند.
  useEffect(() => {
    if (templates.length <= 1) return;
    let cancelled = false;
    const promote = () => {
      if (cancelled) return;
      const run = () => {
        if (!cancelled) setMountedCount(templates.length);
      };
      if (typeof window.requestIdleCallback === "function") {
        window.requestIdleCallback(run, { timeout: 2000 });
      } else {
        window.setTimeout(run, 250);
      }
    };
    if (document.readyState === "complete") promote();
    else window.addEventListener("load", promote, { once: true });
    return () => {
      cancelled = true;
      window.removeEventListener("load", promote);
    };
  }, [templates.length]);

  // چرخش خودکار فقط وقتی همه‌ی اسلایدها آماده‌اند، هیرو در دید است، تب فعال
  // است و کاربر reduced-motion نخواسته. (قبلاً چرخش در همان ۴٫۵ ثانیه‌ی اول
  // شروع می‌شد و هر اسلاید تازه یک کاندید LCP جدید می‌ساخت.)
  useEffect(() => {
    if (paused || mountedCount < templates.length || templates.length <= 1) return;
    // چرخش خودکار هر ۴٫۵ ثانیه، با یک تأخیر کوتاه پس از mount.
    let interval: number | undefined;
    const start = window.setTimeout(() => {
      interval = window.setInterval(() => setIndex((i) => (i + 1) % templates.length), 4500);
    }, 4500);
    return () => {
      window.clearTimeout(start);
      if (interval !== undefined) window.clearInterval(interval);
    };
  }, [paused, mountedCount, templates.length]);

  // توقف چرخش وقتی هیرو از دید خارج می‌شود یا تب پنهان است.
  useEffect(() => {
    const el = rootRef.current;
    if (!el) return;
    setReducedMotion(window.matchMedia("(prefers-reduced-motion: reduce)").matches);
    const onVisibility = () => setHidden(document.hidden);
    onVisibility();
    document.addEventListener("visibilitychange", onVisibility);
    let io: IntersectionObserver | undefined;
    if (typeof IntersectionObserver !== "undefined") {
      io = new IntersectionObserver(([entry]) => setOffscreen(!entry.isIntersecting), {
        rootMargin: "120px 0px",
      });
      io.observe(el);
    }
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      io?.disconnect();
    };
  }, []);

  const goTo = (i: number) => {
    setIndex(i);
    // اگر کاربر پیش از پایان لود روی نقطه‌ی بعدی کلیک کرد، همان تصویر فوراً
    // سوار می‌شود (کلیک، اولویت کاربر است).
    setMountedCount((c) => Math.max(c, i + 1));
  };

  // حالت خالی — وقتی هنوز هیچ نمونه‌کاری منتشر نشده، به‌جای حذف کامل ماکاپ
  // یک ماکاپ «در انتظار نمونه‌کار» با پیام راهنما نمایش داده می‌شود.
  if (!active) {
    return (
      <div className="space-y-4">
        <div className="overflow-hidden rounded-lg border border-dashed border-[var(--border-strong)] bg-[var(--bg-raised)] shadow-[var(--shadow-2)]">
          <div className="flex items-center gap-3 border-b border-[var(--border-subtle)] bg-[var(--bg-sunken)] px-4 py-2.5" dir="ltr">
            <div className="flex gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-[#e0564e]" />
              <span className="h-2.5 w-2.5 rounded-full bg-[#e2b03c]" />
              <span className="h-2.5 w-2.5 rounded-full bg-[#57ba63]" />
            </div>
            <div className="min-w-0 flex-1 truncate rounded bg-[var(--bg-base)] px-3 py-1 text-center font-mono text-[10px] text-[var(--text-tertiary)]">
              {SITE_HOST}/ideas
            </div>
          </div>
          <div className="grid aspect-[16/10] place-items-center bg-[linear-gradient(135deg,#e4e2db,#c9d2f0)] dark:bg-[linear-gradient(135deg,#1a2032,#232b45)]">
            <div className="px-6 text-center">
              <span className="material-symbols text-4xl text-[var(--text-tertiary)]" aria-hidden>
                web_traffic
              </span>
              <p className="mt-3 text-sm font-bold text-[var(--text-primary)]">به‌زودی: نمونه‌کارهای واقعی تیم</p>
              <p className="mx-auto mt-1.5 max-w-xs text-[11px] leading-6 text-[var(--text-secondary)]">
                این‌جا پروژه‌هایی که طراحی می‌کنیم — سایت، لوگو، بنر و اتوماسیون — به‌صورت چرخشی نمایش داده می‌شود.
              </p>
              <Link href="/consultation" className="btn btn-primary mt-4 !px-5 !py-2 text-xs">
                پروژه‌ی بعدی مال تو باش
              </Link>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4" ref={rootRef}>
      <div className="relative">
        <Link
          href={`/ideas/${active.slug}`}
          /* نسخه ۳.۵ — aria-label حذف شد: متن دیده‌شده‌ی لینک (عنوان، توضیح و
             نوار آدرس ماکاپ) با آن یکی نبود و WCAG 2.5.3 را رد می‌کرد. نام
             دسترس‌پذیر حالا از خود محتوا می‌آید و همان عنوان را هم شامل می‌شود. */
          className="group block overflow-hidden rounded-lg border border-[var(--border-strong)] bg-[var(--bg-raised)] shadow-[var(--shadow-2)] outline-none transition hover:border-[var(--brand)] focus-visible:ring-2 focus-visible:ring-[var(--brand)]"
        >
          {/* نوار بالای مرورگر با دات‌ها و نوار آدرس */}
          <div className="flex items-center gap-3 border-b border-[var(--border-subtle)] bg-[var(--bg-sunken)] px-4 py-2.5" dir="ltr">
            <div className="flex gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-[#e0564e]" />
              <span className="h-2.5 w-2.5 rounded-full bg-[#e2b03c]" />
              <span className="h-2.5 w-2.5 rounded-full bg-[#57ba63]" />
            </div>
            <div className="min-w-0 flex-1 truncate rounded bg-[var(--bg-base)] px-3 py-1 text-center font-mono text-[10px] text-[var(--text-tertiary)]">
              {SITE_HOST}/ideas/{active.slug}
            </div>
          </div>

          {/* «صفحه‌ی سایت» — همه‌ی کاورها یک‌بار رندر می‌شوند و فقط opacity
              عوض می‌شود. هیچ key/remount‌ای در کار نیست، پس نه تصویر از نو
              دانلود می‌شود و نه لحظه‌ی خالی/پرش دیده می‌شود. */}
          <div className="relative aspect-[16/10] overflow-hidden transition-transform duration-500 ease-out group-hover:scale-[1.02]">
            {templates.slice(0, Math.min(mountedCount, templates.length)).map((t, i) => (
              <div
                key={t.id}
                aria-hidden={i !== index}
                className={`absolute inset-0 transition-opacity duration-500 ease-out ${
                  i === index ? "opacity-100" : "opacity-0"
                }`}
              >
                {i === 0 ? (
                  // اسلاید اول: تنها تصویر LCP صفحه — عمداً <img> با eager و
                  // fetchPriority=high تا کشف و دادهٔ تصویر در HTML اولیه باشد.
                  <CoverMedia
                    src={t.coverImage}
                    alt={t.title}
                    eager
                    priority="high"
                    className="absolute inset-0 h-full w-full object-cover"
                  />
                ) : t.coverImage && !isGradientCover(t.coverImage) ? (
                  // نسخه ۳.۵ — اسلایدهای بعدی عمداً background-image هستند، نه
                  // <img>: هر <img> تازه‌ای که با چرخش opacity بگیرد یک کاندید
                  // LCP **جدید** می‌شود و LCP را به ثانیهٔ چرخش آخر می‌برد
                  // (همین دقیقاً ریشهٔ LCP ۱۴٫۵ ثانیه‌ای بود: ۴٫۵s × ۳ اسلاید +
                  // تأخیر شبکه). background در محاسبهٔ LCP شمرده نمی‌شود، پس
                  // اسلاید اول همان LCP می‌ماند. ظاهر و رفتار چرخش تغییری ندارد.
                  // همچنان فقط بعد از load/idle سوار می‌شوند (mountedCount).
                  <div
                    role="img"
                    aria-label={t.title}
                    className="absolute inset-0 bg-cover bg-center"
                    style={{ backgroundImage: `url("${t.coverImage}")` }}
                  />
                ) : (
                  <CoverMedia
                    src={t.coverImage}
                    alt={t.title}
                    className="absolute inset-0 h-full w-full object-cover"
                  />
                )}
              </div>
            ))}

            {/* نسخه ۳.۵ — نمونه‌کار بدون اسکرین‌شات (کاور گرادیانی یا خالی):
                قبلاً فقط یک مستطیل رنگی خالی دیده می‌شد و در نصب تازه/پیش‌نمایش
                محلی شبیه «تصویر لود نشده» به نظر می‌رسید. این اسکلت سبک، حس
                یک پیش‌نمایش واقعی می‌دهد؛ برای نمونه‌کارهای دارای تصویر هیچ
                چیزی رندر نمی‌شود و ظاهر تولید دست‌نخورده می‌ماند. */}
            {(!active.coverImage || isGradientCover(active.coverImage)) && (
              <div aria-hidden className="pointer-events-none absolute inset-0 px-5 pb-24 pt-14 sm:px-7">
                <div className="flex h-full flex-col gap-2.5">
                  <span className="h-2 w-24 rounded-full bg-white/45" />
                  <span className="h-2.5 w-3/5 rounded-full bg-white/55" />
                  <span className="h-2.5 w-2/5 rounded-full bg-white/35" />
                  <div className="mt-auto grid grid-cols-3 gap-2.5">
                    <span className="h-12 rounded-md bg-white/30" />
                    <span className="h-12 rounded-md bg-white/22" />
                    <span className="h-12 rounded-md bg-white/16" />
                  </div>
                </div>
              </div>
            )}

            {/* نوار ساده‌ی شبیه‌سازی هدر قالب */}
            <div className="absolute inset-x-0 top-0 flex items-center justify-between bg-black/25 px-4 py-2.5 backdrop-blur-[2px]">
              <span className="h-2 w-14 rounded-full bg-[var(--bg-raised)]" />
              <span className="h-2 w-8 rounded-full bg-white/40" />
            </div>
            {/* خط تیتر و توضیح ثبت‌شده‌ی نمونه‌کار — چیپ‌ها با توکن‌های تم
                (نه bg سفید ثابت) تا در دارک‌مود هم متن خوانا بماند. */}
            <div className="absolute bottom-4 right-5 max-w-[75%] space-y-2">
              <span className="display block w-fit rounded bg-[var(--bg-raised)]/95 px-3 py-1 text-sm text-[var(--text-primary)] shadow-md ring-1 ring-black/10 dark:ring-white/10">
                {active.title}
              </span>
              {active.description && (
                <span className="block rounded bg-[var(--bg-raised)]/90 px-3 py-1 text-[11px] leading-5 text-[var(--text-primary)] backdrop-blur-[2px] shadow-sm ring-1 ring-black/10 dark:ring-white/10">
                  {active.description.length > 90
                    ? `${active.description.slice(0, 90)}…`
                    : active.description}
                </span>
              )}
            </div>
          </div>
        </Link>

        {/* لایه‌ی سایه‌ی عمق زیر ماکاپ */}
        <div aria-hidden className="absolute inset-x-8 -bottom-4 h-6 rounded-full bg-black/10 blur-xl dark:bg-black/40" />
      </div>

      {/* سوئیچر قالب‌ها — نسخه ۳.۵: هر دکمه یک ناحیه‌ی لمسی ۲۴×۲۴ دارد
          (WCAG 2.5.8) ولی میله‌ی دیداری همان ۶px قبلی است؛ ظاهر عوض نمی‌شود.
          role=tablist حذف شد چون تب‌پنل واقعی وجود ندارد؛ aria-pressed
          معنای درست‌تری برای «کدام اسلاید فعال است» می‌دهد. */}
      <div className="flex items-center justify-center" role="group" aria-label="نمایش قالب‌ها">
        {templates.map((t, i) => (
          <button
            key={t.id}
            type="button"
            aria-pressed={i === index}
            aria-label={t.title}
            onClick={() => goTo(i)}
            className="grid h-6 w-6 place-items-center"
          >
            {/* نسخه ۳.۵ — باگ چیدمان: پیل فعال `w-8` (۳۲px) بود ولی اسلات
                هر دکمه `w-6` (۲۴px)؛ در نتیجه میله‌ی بنفش از جای خودش بیرون
                می‌زد و بین نقطه‌ها می‌افتاد (دقیقاً چیزی که مالک دید). حالا
                پیل فعال دقیقاً به اندازه‌ی اسلات است: بدون سرریز، بدون جابه‌جایی
                و فاصله‌ی بقیه‌ی نقطه‌ها هم دست‌نخورده می‌ماند. */}
            <span
              className={`block h-1.5 rounded-full transition-all duration-300 ${
                i === index ? "w-6 bg-[var(--brand)]" : "w-3 bg-[var(--border-strong)] hover:bg-[var(--text-tertiary)]"
              }`}
            />
          </button>
        ))}
      </div>
    </div>
  );
}

export default function HeroShowcase({
  badgeText,
  title,
  subtitle,
  ctaText,
  ctaLink,
  checkIcon,
  templates,
}: {
  badgeText: string;
  title: string;
  subtitle: string;
  ctaText: string;
  ctaLink: string;
  checkIcon: string;
  templates: HeroTemplate[];
}) {
  return (
    <section className="grid items-center gap-10 pt-8 lg:grid-cols-[1.05fr_1fr] lg:gap-12 lg:pt-14">
      {/* ستون متن — تایپ درشت ادیتوریال. ورود عناصر با کلاس rv مشترک (CSS خالص). */}
      <div className="space-y-7">
        {/* suppressHydrationWarning روی عناصر rv: reveal observer پیش از هیدریشن
            کلاس rv-in را روی عناصر viewport می‌گذارد و React 19 بدون این صفت
            ارور هیدریشن (بَج «Issues») ثبت می‌کند. تغییر عمدی است ⇒ سطح همان
            عنصر ساکت می‌شود، نه فرزندان. */}
        <p className="rv rv-delay-8 eyebrow" suppressHydrationWarning>{badgeText}</p>

        <h1 className="display text-[1.9rem] leading-[1.3] text-[var(--text-primary)] sm:text-4xl lg:text-5xl xl:text-[3.4rem] xl:leading-[1.25]">
          {title}
        </h1>

        <p
          className="rv rv-delay-10 max-w-xl text-sm leading-8 text-[var(--text-secondary)] md:text-base md:leading-9"
          suppressHydrationWarning
        >
          {subtitle}
        </p>

        <div className="rv rv-delay-50 flex flex-wrap items-center gap-3" suppressHydrationWarning>
          <Link href={ctaLink} className="btn btn-primary btn-shine !px-7 !py-3 text-base">
            {ctaText}
          </Link>
          <Link href="/blog" className="btn btn-ghost !px-6 !py-3">
            مطالعه وبلاگ
          </Link>
        </div>

        <hr className="rv rv-delay-60 hairline" suppressHydrationWarning />

        <div
          // pt-3 (۱۲px): فاصله‌ی تنفس بین خط جداکننده و این ردیف؛ نسخه‌ی
          // قبلی pt-1 بود و مالک گفت ردیف به خط چسبیده است.
          className="rv rv-delay-70 flex flex-wrap gap-x-6 gap-y-2 pt-3 text-xs text-[var(--text-secondary)]"
          suppressHydrationWarning
        >
          <span className="inline-flex items-center gap-1.5">
            <Icon src={checkIcon} size={14} /> تحویل بین ۱۰ تا ۲۱ روز
          </span>
          <span className="inline-flex items-center gap-1.5">
            <Icon src={checkIcon} size={14} /> پیش‌فاکتور شفاف قبل از پرداخت
          </span>
          <span className="inline-flex items-center gap-1.5">
            <Icon src={checkIcon} size={14} /> میزبانی و پشتیبانی
          </span>
        </div>
      </div>

      {/* ستون ماکاپ — قالب‌های واقعی دیتابیس.
          data-hero-stage نقطه‌ی نشانه برای موون ورودی «از طرح تا ساخت»
          (StudioBuildIntro) است: کل صحنه در پایانش دقیقاً روی همین کادر داک
          می‌شود. نسخه ۳.۲.۴ — عمداً بدون rv: این ستون تصویر LCP است و
          نباید تا اجرای observer/hydration با opacity 0 پنهان بماند. */}
      <div data-hero-stage>
        <BrowserMockup templates={templates} />
      </div>
    </section>
  );
}

/** تیکر زیر هیرو — مثل زیرنویس تلویزیون از چپ به راست حرکت می‌کند (CSS خالص،
 *  pause روی hover). محتوا دو بار رندر می‌شود تا حلقه انیمیشن بی‌درز باشد. */
export function HeroMarquee({ items }: { items: string[] }) {
  const doubled = [...items, ...items];
  return (
    <div className="marquee border-y py-4" aria-hidden>
      <div className="marquee-track">
        {doubled.map((item, i) => (
          <span key={i} className="flex shrink-0 items-center gap-3 text-sm font-medium text-[var(--text-tertiary)]">
            <span className="h-1 w-1 rounded-full bg-[var(--brand)]" />
            {item}
          </span>
        ))}
      </div>
    </div>
  );
}
