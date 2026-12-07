import type { Metadata } from "next";
import Link from "next/link";
import { preload } from "react-dom";
import { ArrowLink, SectionHead, IndexNum } from "@/components/editorial";
import { CoverMedia } from "@/components/CoverImage";
import HeroShowcase, { HeroMarquee } from "@/components/motion/HeroShowcase";
import SectionRail from "@/components/motion/SectionRail";
import StudioBuildIntro, { SplashDockScript } from "@/components/motion/StudioBuildIntro";
import BrandLogoMark from "@/components/BrandLogoMark";
import { Reveal, StaggerGroup, StaggerItem } from "@/components/motion/primitives";
import { AnimatedCounter } from "@/components/motion/animated-counter";
import { getPublishedPortfolioLite, getPublishedEcosystemLite, getSupportedWebsitesLite, type SupportedWebsiteItem, type EcosystemItem } from "@/lib/queries-v2";
import { buildPageMetadata } from "@/lib/seo";
import { getSettings, minimalSettingsFallback, parseBlocks } from "@/lib/settings";
import { applyHomeStatTokens, readHomeStatValues } from "@/lib/home-stats";
import { pickShowcaseItems } from "@/lib/showcase-rotation";
import { daysWithUs, faMonthYear, toFa, helperNow } from "@/lib/format";

/**
 * نسخه ۲.۶ — صفحه اصلی ایستا شد: حذف force-dynamic و اتکا به کش ISR ساعتی
 * داده‌ها (unstable_cache در queries-v2/home-stats). HTML پوسته حالا در build
 * تولید و تا ۱ ساعت سرو می‌شود؛ بعد از هر ذخیره‌ی ادمین revalidatePath("/")
 * آن را بلافاصله تازه می‌کند. (تصمیم مالک برای سرعت لود شدید.)
 */

/**
 * صفحه اصلی ۲.۰ — «استودیوی دیجیتال»:
 * هیرو با نمایش زنده‌ی نمونه‌کارها + خدمات پنج‌گانه + نمونه‌کارهای منتخب +
 * مراحل همکاری + CTA مشاوره. همه‌ی متن‌های اصلی از تنظیمات قابل ویرایش‌اند.
 */

const SERVICE_HIGHLIGHTS = [
  { icon: "language", title: "وب‌سایت", text: "سایت اختصاصی سریع و سئوشده", href: "/services" },
  { icon: "trending_up", title: "ارتقای کسب‌وکار", text: "رشد بر اساس داده و قیف فروش", href: "/services" },
  { icon: "precision_manufacturing", title: "اتوماسیون", text: "خودکارسازی فرآیندها", href: "/services" },
  // سئوی تکنیکال خدمت خود استودیو است، نه قابلیت پلتفرم بکلینک؛ پس به صفحه‌ی
  // خدمات می‌رود تا ادعای نادرست درباره‌ی محصول نسازیم.
  { icon: "query_stats", title: "سئوی تکنیکال", text: "ساختار، سرعت و ایندکس درست", href: "/services" },
  // نشانگر خاص: کارت لوگو به‌جای آیکون Material، تصویر لوگوی خود سایت را می‌گیرد.
  // طبق درخواست مالک، لوگو و بنر یک کارت شدند و همین کارت آخرین جایگاه را دارد.
  { icon: "LOGO_BRAND", title: "لوگو و بنر", text: "هویت بصری و کمپین، یک زبان", href: "/services" },
];

/**
 * نسخه ۳.۵ — متای صفحه‌ی اصلی از روت layout به همین‌جا منتقل شد.
 *
 * چرا؟ متادیتای Next از والد به فرزند ارث می‌رسد؛ هر صفحه‌ای که canonical یا
 * robots خودش را نداشته باشد، مقدار home را می‌گرفت (login/register/account/
 * payment همه canonical خانه می‌شدند). تعریف متای خانه در صفحه‌ی خودش، این
 * نشت را از ریشه می‌بندد.
 *
 * title به‌صورت absolute می‌آید تا قالب «%s | زنوکس وب» دوباره به عنوان خانه
 * نچسبد.
 */
export async function generateMetadata(): Promise<Metadata> {
  const settings = (await getSettings().catch(() => null)) ?? minimalSettingsFallback();
  const page = buildPageMetadata("home", settings);
  const title = typeof page.title === "string" ? page.title : (settings.siteName || "زنوکس وب");
  return { ...page, title: { absolute: title } };
}

export default async function HomePage() {
  // نکته‌ی سردبوت (نسخه ۲.۰.۳): getSettings() خودش ensureSchema/seed را تضمین
  // می‌کند؛ پس بقیه‌ی کوئری‌ها عمداً بعد از آن (موازی با هم) اجرا می‌شوند تا
  // در اولین درخواستِ بعد از deploy، کوئری‌های صفحه هرگز با در حال-مهاجرت‌بودن
  // دیتابیس مسابقه ندهند (در بوت گرم هر سه هم‌زمان‌اند و هزینه‌ای اضافه ندارند).
  const settings = await getSettings();
  const [portfolio, supportedWebsites, ecosystemSites, statValues] = await Promise.all([
    getPublishedPortfolioLite(),
    // نسخه ۲.۳ — ویترین «سایت‌های دارای پشتیبانی»: فقط نمونه‌کارهای وب‌سایتِ
    // دارای تاریخ شروع همکاری و پشتیبانی فعال (کوئری سبک با ایندکس جزئی).
    getSupportedWebsitesLite(),
    // نسخه ۲.۷ — سایت‌های عضو «زنوکس اکوسیستم» (تیک اکوسیستم در پنل): فقط
    // در سکشن اکوسیستم همین صفحه نمایش داده می‌شوند؛ با همان کش ISR ساعتی
    // بقیه‌ی ویترین‌ها — کاملاً ایستا، بدون هیچ درخواست زنده.
    getPublishedEcosystemLite(),
    // آمار واقعی بلوک «آمار و اعتمادسازی» (نسخه ۲.۰.۲): جای‌نگهدارهای
    // {{portfolio_count}} و {{delivered_orders}} و {{customers}} و
    // {{supported_sites}} با اعداد واقعی همین دیتابیس جایگزین می‌شوند —
    // به‌جای اعداد دستی/غیرواقعی پنل.
    readHomeStatValues(),
  ]);
  const blocks = parseBlocks(settings.homepageBlocks).filter((b) => b.visible);

  // نمایش زنده‌ی هیرو: هر ۱۲ ساعت ۵ نمونه‌کارِ رندوم از میان نمونه‌کارهای
  // منتشرشده (انتخاب دانه‌دار — همه‌ی بازدیدکننده‌ها در یک پنجره همان ۵ نمونه
  // را می‌بینند). توضیح هر نمونه همان متن ثبت‌شده در پنل است.
  const heroItems = pickShowcaseItems(portfolio).map((p) => ({
    id: p.id,
    slug: p.slug,
    title: p.title,
    description: p.summary,
    coverImage: p.coverImage,
    techStack: p.tags,
  }));

  // نسخه ۳.۲ — اولین کاور هیرو LCP صفحه است؛ آدرس مستقیم /uploads را preload
  // می‌کنیم تا کشف تصویر به پارس شدن کلاینت وابسته نباشد.
  const firstCover = heroItems[0]?.coverImage ?? "";
  if (firstCover.startsWith("/uploads/")) {
    preload(firstCover, { as: "image", fetchPriority: "high" });
  }

  // تیکر زیر هیرو (زیرنویس تلویزیونی، چپ به راست): خدمات + تکنولوژی‌ها.
  // کامل از پنل قابل ویرایش است: تنظیمات ← تنظیمات استودیو ← تیکر زیر هیرو.
  const marquee =
    settings.marqueeItems.length > 0
      ? settings.marqueeItems
      : [
          "طراحی وب‌سایت",
          "طراحی لوگو",
          "طراحی بنر",
          "اتوماسیون",
          "ارتقای کسب‌وکار",
          "سئوی تکنیکال",
          "بکلینک",
          "Next.js",
          "React",
          "TypeScript",
          "Tailwind CSS",
          "PostgreSQL",
          "سئوی فنی",
          "پشتیبانی واقعی",
        ];

  const statsBlock = blocks.find((b) => b.type === "stats");
  const stepsBlock = blocks.find((b) => b.type === "steps");

  // شماره‌ی سکشن‌ها پویا. دو سکشن شرطی‌اند («کارهای انجام‌شده» و «آمار») و
  // عنوان/زیرعنوان هیرو یک‌جا محاسبه می‌شوند تا موون ورودی و خودِ هیرو دقیقاً
  // یک متن ببینند — وگرنه هرکدام جداگانه fallback خودش را می‌گذارند و اختلاف
  // می‌افتد.
  const heroTitle = settings.heroTitle || "برند آنلاین تو، از ایده تا اجرا";
  const heroSubtitle =
    settings.heroSubtitle ||
    "تیم ما سایت، لوگو، بنر و اتوماسیون کسب‌وکارت را طراحی می‌کند — یک جلسه مشاوره رایگان بگیر و مسیر اجرا را شفاف ببین.";
  // لوگوی موون ورودی: اگر مالک لوگوی اختصاصی نداده باشد، خود کامپوننت به لوگوی
  // رسمی برند برمی‌گردد (مثل Navbar و پنل خدمات).
  const introLogo = settings.logoUrl || undefined;
  const introLogoDark = settings.logoUrl && settings.logoDarkUrl ? settings.logoDarkUrl : undefined;

  // اگر مالک آن‌ها را در پنل خاموش کند، شماره‌ی hardcodeشده‌ی قبلی می‌پرید
  // (۰۱ → ۰۳). این شمارنده فقط برای سکشن‌هایی که واقعاً رندر می‌شوند یکی
  // اضافه می‌کند، پس ردیف همیشه بدون وقفه و با ارقام فارسی است.
  let secNo = 0;
  const secIndex = () => toFa(String(++secNo).padStart(2, "0"));

  return (
    <div>
      {/* موون ورودی «از طرح تا ساخت» — نسخه ۲.۸. حالا یک Server Component است و
          مستقیم در HTML سرور می‌نشیند، یعنی لایه در **اولین paint** حاضر است و
          دیگر «اول هیرو لود می‌شود، بعد موون رویش می‌افتد» رخ نمی‌دهد. کل تایم‌لاین
          CSS خالص است (globals.css) و خودش محو می‌شود؛ اسکریپت داک پایین صفحه
          فقط مختصات هیرو را می‌سنجد. عنوان و زیرعنوانِ همان هیرو را می‌گیرد
          (بدون کوئری اضافه) و در پایان دقیقاً روی ماکاپ هیرو داک می‌شود. */}
      <StudioBuildIntro
        title={heroTitle}
        subtitle={heroSubtitle}
        services={SERVICE_HIGHLIGHTS}
        logoSrc={introLogo}
        logoDarkSrc={introLogoDark}
        logoAlt={settings.siteName || "ZeNOxWeb"}
      />
      <SectionRail />
      <HeroShowcase
        badgeText="استودیوی دیجیتال زنوکس"
        title={heroTitle}
        subtitle={heroSubtitle}
        ctaText={settings.heroCtaText || "مشاوره رایگان"}
        ctaLink={settings.heroCtaLink || "/consultation"}
        checkIcon="check_circle"
        templates={heroItems}
      />
      {/* اسکریپت اختیاری داک — بعد از هیرو تزریق می‌شود تا در لحظه‌ی اجرا هر دو
          عنصر قابل اندازه‌گیری باشند. بدون آن، داک به مرکز صفحه انجام می‌شود. */}
      <SplashDockScript />

      <div className="mt-12">
        <HeroMarquee items={marquee} />
      </div>

      {/* خدمات — ردیف‌های خطی پنج‌گانه. کارت «لوگو» به‌جای آیکون فونتی،
          لوگوی رسمی خود سایت را نشان می‌دهد (مطابق درخواست مالک؛ نسخه‌ی
          کاغذی در تم تاریک مثل Navbar تا روی زمینه‌ی تیره خوانا بماند). */}
      <section className="section" data-rail="خدمات">
        <Reveal>
          <SectionHead
            index={secIndex()}
            title="کارهایی که برایت می‌کنیم"
            subtitle="پنج تخصص، یک تیم — هر کدام را جدا سفارش بده یا پکیج کامل بگیر."
          />
        </Reveal>
        <StaggerGroup className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
          {SERVICE_HIGHLIGHTS.map((s, i) => (
            <StaggerItem key={s.title}>
              <Link
                href={s.href}
                className="group card block h-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-raised)] p-5 transition hover-lift"
              >
                <div className="flex items-center justify-between">
                  {s.icon === "LOGO_BRAND" ? (
                    // نشان لوگو — نسخه ۳.۱: منطق تکراری سه صفحه در یک
                    // کامپوننت مشترک جمع شد و مسیر آپلود از روت امن رد می‌شود
                    // (رفع باگ باکس سیاه لوگو در وایت‌مود).
                    <BrandLogoMark
                      logoUrl={settings.logoUrl}
                      logoDarkUrl={settings.logoDarkUrl}
                      size={28}
                      alt="لوگو و هویت بصری"
                      className="h-7 w-7"
                    />
                  ) : (
                    <span className="material-symbols text-2xl text-[var(--brand)]" aria-hidden>
                      {s.icon}
                    </span>
                  )}
                  <IndexNum n={i + 1} />
                </div>
                <h3 className="mt-4 text-sm font-bold text-[var(--text-primary)]">{s.title}</h3>
                <p className="mt-1.5 text-xs leading-6 text-[var(--text-secondary)]">{s.text}</p>
              </Link>
            </StaggerItem>
          ))}
        </StaggerGroup>
      </section>

      {/* کارهای انجام‌شده — نسخه ۲.۳: فقط سایت‌های دارای پشتیبانی فعال ما.
          روی هر کارت عدد واقعی «از فلان ماه با ماست» (از تاریخ شروع همکاری
          ثبت‌شده در پنل) نمایش داده می‌شود؛ اگر هیچ سایت واجد شرایطی نباشد
          کل بخش مخفی می‌شود تا عدد نمایشی هرگز دروغ نگوید. */}
      {supportedWebsites.length > 0 && (
        <section className="section" data-rail="نمونه‌کارها">
          <Reveal>
            <SectionHead
              index={secIndex()}
              title="کارهای انجام‌شده"
              subtitle="سایت‌هایی که همین حالا پشتیبانی‌شان با ماست — با ماه واقعی شروع همکاری."
            />
          </Reveal>
          <StaggerGroup className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {supportedWebsites.slice(0, 6).map((site) => (
              <StaggerItem key={site.id}>
                <SupportedWebsiteCard site={site} />
              </StaggerItem>
            ))}
          </StaggerGroup>
          <Reveal className="mt-8 text-center" delay={0.1}>
            <ArrowLink href="/ideas">همه نمونه‌کارها و ایده‌ها</ArrowLink>
          </Reveal>
        </section>
      )}

      {/* زنوکس اکوسیستم — نسخه ۲.۸: بازموضعیتی. این سکشن دیگر «ارتقای سطح
          خدمات» نمی‌فروشد؛ تعریف درستش این است: زنوکس اکوسیستم مجموعهٔ ابزارهایی
          است که **ما** ساخته‌ایم تا خدماتی که به شما می‌دهیم بهتر و سریع‌تر و
          مطمئن‌تر باشد. کارت‌ها همان ابزارهای واقعی‌اند و لینک مستقیم به
          /platform می‌دهند (نوار، منوی پایین موبایل و فوتر از قبل دارند).
          سایت‌های عضو (تیک اکوسیستم در پنل نمونه‌کارها) فقط همین‌جا نمایش داده
          می‌شوند. کاملاً ایستا (کش ISR). */}
      <section className="section" data-rail="اکوسیستم">
        <Reveal>
          <SectionHead
            index={secIndex()}
            title="زنوکس اکوسیستم"
            subtitle="سه محصول، یک چرخه: سایتت را می‌سازیم، زنده نگه می‌داریم و محتوایش را جایی واقعی منتشر می‌کنیم."
          />
        </Reveal>
        <StaggerGroup className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <StaggerItem>
            <EcosystemProductCard
              icon="monitor_heart"
              title="زنوکس کنترل"
              domain="zenoxctl.ir"
              text="اگر سایتی بخوابد، قبل از مشتری خبردار می‌شوی."
              href="/platform#control"
            />
          </StaggerItem>
          <StaggerItem>
            <EcosystemProductCard
              icon="query_stats"
              title="زنوکس بکلینک"
              domain="zbacklink.ir"
              text="پروفایل حرفه‌ای، محتوای واقعی، لینک قابل پایش."
              href="/platform#backlink"
            />
          </StaggerItem>
          <StaggerItem>
            <EcosystemProductCard
              icon="language"
              title="زنوکس‌وب"
              domain="zenoxweb.ir"
              text="سایت، هویت و کمپین — یک تیم، یک زبان برند."
              href="/services"
            />
          </StaggerItem>
        </StaggerGroup>
        <Reveal className="mt-6 flex flex-wrap items-center gap-x-2 gap-y-2 text-[11px] font-bold text-[var(--text-tertiary)]">
          <span>ساخته می‌شود</span>
          <span className="material-symbols text-sm" aria-hidden>arrow_back</span>
          <span>پایش می‌شود</span>
          <span className="material-symbols text-sm" aria-hidden>arrow_back</span>
          <span>دیده می‌شود</span>
        </Reveal>
        <Reveal className="mt-8" delay={0.1}>
          <ArrowLink href="/platform">همه‌ی اکوسیستم زنوکس</ArrowLink>
        </Reveal>
        {ecosystemSites.length > 0 && (
          <>
          <p className="mt-10 text-[11px] font-bold text-[var(--text-tertiary)]">
            سایت‌هایی که در همین چرخه‌اند
          </p>
          <StaggerGroup className="mt-4 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {ecosystemSites.slice(0, 6).map((site) => (
              <StaggerItem key={site.id}>
                <EcosystemSiteCard site={site} />
              </StaggerItem>
            ))}
          </StaggerGroup>
          </>
        )}
      </section>

      {/* آمار واقعی (در صورت وجود بلوک از پنل) — جای‌نگهدارها با اعداد واقعی
          نمونه‌کارها/سفارش‌های تحویل‌شده/مشتریان جایگزین می‌شوند (نسخه ۲.۰.۲). */}
      {statsBlock && (
        <section className="section" data-rail="آمار">
          <Reveal>
            <SectionHead
              index={secIndex()}
              title={applyHomeStatTokens(statsBlock.title, statValues)}
              subtitle={applyHomeStatTokens(statsBlock.subtitle, statValues)}
            />
          </Reveal>
          <Reveal delay={0.08} className="mt-8">
            <dl className="grid overflow-hidden rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-raised)] sm:grid-cols-2 lg:grid-cols-4">
              {statsBlock.items.map((item, i) => (
                <div
                  key={item.title}
                  className={`p-6 text-center ${i > 0 ? "border-t sm:border-t-0 sm:border-r" : ""} border-[var(--border-subtle)] max-sm:first:border-t-0 lg:[&:nth-child(odd)]:sm:border-r-0 lg:[&:not(:first-child)]:sm:border-r`}
                >
                  <dd className="stat-number text-3xl brand-text">
                    <AnimatedCounter text={applyHomeStatTokens(item.title, statValues)} />
                  </dd>
                  <dt className="mt-1.5 text-xs text-[var(--text-secondary)]">
                    {applyHomeStatTokens(item.text, statValues)}
                  </dt>
                </div>
              ))}
            </dl>
          </Reveal>
        </section>
      )}

      {/* مراحل همکاری */}
      <section className="section" data-rail="همکاری">
        <Reveal>
          <SectionHead
            index={secIndex()}
            title={stepsBlock?.title || "مسیر همکاری"}
            subtitle={stepsBlock?.subtitle || "از اولین تماس تا تحویل — شفاف و مرحله‌به‌مرحله."}
          />
        </Reveal>
        <StaggerGroup className="mt-10 max-w-2xl space-y-8">
          {(stepsBlock?.items || [
            { title: "مشاوره رایگان", text: "ایده‌ات را می‌شنویم و مسیر اجرا را مشخص می‌کنیم.", icon: "call" },
            { title: "پیشنهاد و قرارداد", text: "پروپوزال شفاف با فاکتور و قرارداد PDF برای تایید تو.", icon: "description" },
            { title: "طراحی و اجرا", text: "طراحی، بازخورد تو، و پیاده‌سازی نهایی — مرحله‌به‌مرحله.", icon: "draw" },
            { title: "تحویل و همراهی", text: "آموزش، پشتیبانی و ارتقای بعدی — ما می‌مانیم.", icon: "verified" },
          ]).map((item, index) => (
            <StaggerItem key={item.title} className="step-line flex gap-5">
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full border border-[var(--border-strong)] bg-[var(--bg-raised)] text-xs font-bold text-[var(--brand)]">
                {index + 1}
              </span>
              <div className="pt-1">
                <h3 className="text-sm font-bold text-[var(--text-primary)]">{item.title}</h3>
                <p className="mt-1 text-xs leading-7 text-[var(--text-secondary)]">{item.text}</p>
              </div>
            </StaggerItem>
          ))}
        </StaggerGroup>
      </section>

      {/* CTA پایانی */}
      <Reveal as="section" className="mb-4 mt-8 rounded-lg bg-[var(--text-primary)] px-6 py-14 text-center sm:px-10">
        <h2 className="display mx-auto max-w-3xl text-balance text-2xl text-[var(--text-invert)] sm:text-3xl md:text-4xl">شروعش با یک گفتگو ساده است</h2>
        <p className="mx-auto mt-4 max-w-xl text-sm leading-8 text-[var(--text-invert)] opacity-80">
          فرم مشاوره را پر کن — کمتر از یک دقیقه. کارشناس ما تماس می‌گیرد و همه‌چیز از همان‌جا روشن می‌شود.
        </p>
        <Link
          href="/consultation"
          className="btn mt-7 !border-[var(--bg-base)] !bg-[var(--bg-base)] !px-8 !py-3 text-base !text-[var(--text-primary)] hover:!border-[var(--brand)] hover:!bg-[var(--brand)] hover:!text-[var(--text-invert)]"
        >
          درخواست مشاوره رایگان
        </Link>
      </Reveal>
    </div>
  );
}

/**
 * کارت محصول «زنوکس اکوسیستم» — کامپوننت سروری بدون JS.
 * مفهوم تازه: اکوسیستم سه محصول است، نه چند ابزار عمومی؛ پس کارت نام محصول،
 * دامنه و یک جمله‌ی ارزش می‌دهد و به معرفی همان محصول در /platform وصل است.
 */
function EcosystemProductCard({
  icon,
  title,
  domain,
  text,
  href,
}: {
  icon: string;
  title: string;
  domain: string;
  text: string;
  href: string;
}) {
  return (
    <Link
      href={href}
      className="tool-card card group relative flex h-full flex-col overflow-hidden rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-raised)] p-5 transition hover-lift"
    >
      <div className="flex items-start justify-between gap-2">
        <span className="material-symbols text-2xl text-[var(--brand)]" aria-hidden>
          {icon}
        </span>
        <span
          className="material-symbols text-base text-[var(--text-tertiary)] transition-transform group-hover:-translate-x-0.5"
          aria-hidden
        >
          arrow_back
        </span>
      </div>
      <h3 className="mt-3 text-sm font-bold text-[var(--text-primary)]">{title}</h3>
      <p dir="ltr" className="mt-1 text-left font-mono text-[10px] text-[var(--text-tertiary)]">
        {domain}
      </p>
      <p className="mt-2 text-xs leading-6 text-[var(--text-secondary)]">{text}</p>
    </Link>
  );
}

/**
 * کارت «سایت عضو زنوکس اکوسیستم» — نسخه ۲.۷. کامپوننت سروری (بدون JS):
 * بج واقعی «از فلان ماه با ماست» از تاریخ شروع همکاری + نشان عضویت اکوسیستم.
 * لینک جزئیات همان صفحه‌ی نمونه‌کار است — این آیتم‌ها فقط در همین سکشن دیده می‌شوند.
 */
function EcosystemSiteCard({ site }: { site: EcosystemItem }) {
  return (
    <article className="group card overflow-hidden border border-[var(--border-subtle)] bg-[var(--bg-raised)] hover-lift">
      <Link href={`/ideas/${site.slug}`} className="relative block aspect-[16/10] w-full overflow-hidden">
        <CoverMedia
          src={site.coverImage}
          alt={site.title}
          width={960}
          className="img-zoom absolute inset-0 h-full w-full object-cover transition-transform duration-300"
        />
        {/* نشان عضویت اکوسیستم — تمایز با بج «منتخب» کارت پشتیبانی */}
        <span className="absolute right-3 top-3 flex items-center gap-1 rounded-full bg-[var(--brand)] px-2.5 py-1 text-[10px] font-bold text-[var(--text-invert)] shadow-sm">
          <span className="material-symbols text-xs" aria-hidden>
            hub
          </span>
          زنوکس اکوسیستم
        </span>
        {site.serviceStartDate && (
          <span className="absolute bottom-3 right-3 rounded-full bg-[var(--bg-raised)]/95 px-2.5 py-1 text-[10px] font-bold text-[var(--text-primary)]">
            از {faMonthYear(site.serviceStartDate)} با ماست
          </span>
        )}
      </Link>
      <div className="space-y-2 p-5">
        <Link href={`/ideas/${site.slug}`} className="u-link text-base font-bold text-[var(--text-primary)]">
          {site.title}
        </Link>
        {site.summary && <p className="line-clamp-2 text-xs leading-6 text-[var(--text-secondary)]">{site.summary}</p>}
        {site.domain && (
          <a
            href={`https://${site.domain}`}
            target="_blank"
            rel="noreferrer nofollow"
            dir="ltr"
            className="inline-flex items-center gap-1 text-[11px] font-bold text-[var(--brand)] hover:underline"
          >
            <span className="material-symbols text-sm" aria-hidden>
              language
            </span>
            {site.domain}
          </a>
        )}
      </div>
    </article>
  );
}

/**
 * کارت «سایت دارای پشتیبانی» ویترین صفحه اصلی — نسخه ۲.۳.
 * کامپوننت سروری (بدون JS): بج واقعی «از فلان ماه با ماست» از تاریخ شروع
 * همکاری ثبت‌شده در پنل ساخته می‌شود؛ دامنه (اگر ثبت شده) لینک مستقیم است.
 */
function SupportedWebsiteCard({ site }: { site: SupportedWebsiteItem }) {
  return (
    <article className="group card overflow-hidden border border-[var(--border-subtle)] bg-[var(--bg-raised)] hover-lift">
      <Link href={`/ideas/${site.slug}`} className="relative block aspect-[16/10] w-full overflow-hidden">
        <CoverMedia
          src={site.coverImage}
          alt={site.title}
          width={960}
          className="img-zoom absolute inset-0 h-full w-full object-cover transition-transform duration-300"
        />
        {/* بج واقعی ماه شروع همکاری — اعتمادسازی با عدد درست، نه ادعا.
            نسخه ۲.۵: تعداد روز «همکاری با ما» هم کنار ماه شروع نمایش داده
            می‌شود تا بازدیدکننده هم تاریخ شروع را ببیند و هم مدت واقعی آن. */}
        <span className="absolute bottom-3 right-3 rounded-full bg-[var(--brand)] px-2.5 py-1 text-[10px] font-bold text-[var(--text-invert)] shadow-sm">
          از {faMonthYear(site.serviceStartDate)} با ماست
          {(() => {
            const days = daysWithUs(site.serviceStartDate, helperNow());
            return days ? ` · ${toFa(days)} روز همکاری` : "";
          })()}
        </span>
        {site.isFeatured && (
          <span className="absolute right-3 top-3 rounded-sm bg-[var(--bg-raised)]/95 px-2 py-0.5 text-[10px] font-bold text-[var(--text-primary)]">
            منتخب
          </span>
        )}
      </Link>
      <div className="space-y-2 p-5">
        <Link href={`/ideas/${site.slug}`} className="u-link text-base font-bold text-[var(--text-primary)]">
          {site.title}
        </Link>
        {site.summary && <p className="line-clamp-2 text-xs leading-6 text-[var(--text-secondary)]">{site.summary}</p>}
        {site.domain && (
          <a
            href={`https://${site.domain}`}
            target="_blank"
            rel="noreferrer nofollow"
            dir="ltr"
            className="inline-flex items-center gap-1 text-[11px] font-bold text-[var(--brand)] hover:underline"
          >
            <span className="material-symbols text-sm" aria-hidden>
              language
            </span>
            {site.domain}
          </a>
        )}
      </div>
    </article>
  );
}
