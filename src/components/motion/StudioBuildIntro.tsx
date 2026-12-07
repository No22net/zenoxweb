import { cloneElement } from "react";
import type { ReactElement } from "react";
import { toFa } from "@/lib/format";
import { resolveLogoSrc } from "@/lib/media";
import { INTRO_GATE_SCRIPT, SPLASH_DOCK_SCRIPT } from "@/lib/inline-scripts";

/** نگه‌داشتن API قبلی برای صفحه‌ی اصلی (که فقط تزریق‌کننده را import می‌کند). */
export { SPLASH_DOCK_SCRIPT };


/**
 * موون ورودی «از طرح تا ساخت» — نسخه ۲.۸ (Server Component، صفر جاوااسکریپت).
 *
 * ایده: انیمیشن *درباره‌ی* سایت نیست، خودش یک سایت را می‌سازد.
 *  ۱) لوگوی واقعی برند وسط بوم می‌آید و «می‌کوبد» (ضربه)؛ یک حلقه‌ی مویی یک‌بار
 *     دورش موج می‌زند و محو می‌شود.
 *  ۲) لوگو به جای لوگوی نوار ابزارِ وایرفریم پرواز می‌کند و از همان‌جا خط‌های
 *     نقشه، خط‌به‌خط کشیده می‌شوند (stroke-dashoffset نرمال‌شده با pathLength).
 *  ۳) محتوای واقعی هیرو داخل وایرفریم می‌نشیند: عنوان، زیرعنوان و پنج خدمت
 *     واقعی سایت — و هم‌زمان بلوک‌های خالی نقشه محو می‌شوند.
 *  ۴) کل صحنه روی ماکاپ هیرو داک می‌شود و محو می‌گردد؛ پایانش همان هیروی
 *     واقعی است، نه یک افکت تزئینی که گم می‌شود.
 *
 * ── چرا این نسخه یک Server Component است ──
 * نسخه ۲.۹ با useState(false) + useEffect mount می‌شد؛ یعنی تا رسیدن جاوااسکریپت
 * و هیدریشن اصلاً در HTML نبود. نتیجه‌ی قابل مشاهده: هیرو اول paint می‌شد و بعد
 * لایه رویش می‌افتاد — همان «اول یک‌مقدار لود، بعد موون». حالا markup همین
 * کامپوننت مستقیم در HTML سرور می‌نشیند، پس لایه در **اولین paint** حاضر است.
 * تایم‌لاین کامل با @keyframes در globals.css است؛ همین یعنی:
 *  - بدون هیچ باندل/استیت کلاینتی در مسیر رندر صفحه‌ی اصلی؛
 *  - بدون JS هم کامل اجرا می‌شود و خودش محو می‌شود (sb-layer/sb-gone)؛
 *  - تنها کاری که اسکریپت اختیاری SplashDockScript انجام می‌دهد، اندازه‌گیری
 *    جای هیرو برای داکِ دقیق است؛ بدون آن، مختصات پیش‌فرض CSS (داک به مرکز) است.
 *
 * ── راست‌به‌چپ ──
 * سایت همیشه <html dir="rtl"> است. کادرهای نقشه در مختصات SVG از سمت راست شروع
 * می‌شوند (ستون متن) و ماکاپ‌ها سمت چپ — یعنی همان چیدمان دو ستونی هیرو.
 *
 * ── چرا دو وایرفریم (عریض + عمودی) ──
 * نسخه ۲.۹ روی همه‌ی صفحه‌ها نسبت 16/9 داشت. روی گوشی ۳۹۰px کارت ۳۵۹×۲۰۲ می‌شد
 * و ستون متنی ۱۴۶px ارتفاع داشت در حالی که محتوا ≈۲۳۷px می‌خواست ⇒ متن از کارت
 * بیرون می‌زد. زیر ۷۶۸px حالا کارت 3/4 **عمودی** است و وایرفریم مخصوص خودش را
 * دارد؛ واحد cqw (container query) هم اندازه‌ی متن را به عرض کارت گره می‌زند تا
 * در هیچ عرضی نتواند از کادر بیرون بزند. جزئیات اندازه‌گیری در globals.css.
 */

export type IntroService = { icon: string; title: string; text?: string };

export type StudioBuildIntroProps = {
  title: string;
  subtitle: string;
  services: IntroService[];
  /** لوگوی روشن (نسخه‌ی ۶۴px). اگر خالی باشد، لوگوی رسمی برند استفاده می‌شود. */
  logoSrc?: string | null;
  /** لوگوی تم تاریک؛ اگر خالی باشد نسخه‌ی «paper» رسمی می‌آید. */
  logoDarkSrc?: string | null;
  /** متن جایگزین لوگو — نام برند؛ برای گزارش alt خالی بینگ. */
  logoAlt?: string;
};

/**
 * گیت موشن ورودی — عمداً inline و همراه خود HTML.
 *
 * نسخه ۳.۱ این تصمیم را داخل `public/theme-init.js` گذاشته بود؛ آن فایل یک
 * ساعت (و در CDN ممکن است بیشتر) کش می‌شود و بعد از دیپلوی، نسخه‌ی کهنه‌اش
 * `data-intro` را ست نمی‌کرد ⇒ لایه‌ی موشن هرگز دیده نمی‌شد. حالا تصمیم
 * «پخش/نپخش» با خود صفحه سفر می‌کند: نه کش CDN، نه هیدریشن، نه ترتیب اسکریپت
 * نمی‌تواند آن را خراب کند.
 *
 * قواعد:
 *  • یک‌بار در هر تب (sessionStorage) — رفتار تأییدشده‌ی مالک.
 *  • prefers-reduced-motion همیشه خاموش.
 *  • ?motion=0 خاموش، ?motion=1 پخش اجباری (برای تست/اسکرین‌شات).
 *  • صفت را قبل از پارس شدن لایه ست می‌کند (اسکریپت بالاتر از لایه است) و
 *    پس از پایان تایم‌لاین برمی‌دارد.
 */

/** نشانگر ویژه‌ی کارت «لوگو»: به‌جای آیکون فونتی، خودِ لوگو. */
const LOGO_BRAND = "LOGO_BRAND";

const DEFAULT_LOGO = "/brand/logo-indigo-64.png";
const DEFAULT_LOGO_DARK = "/brand/logo-paper-64.png";

/** گام زمانی ورود خدمت‌ها (میلی‌ثانیه) — از زمان‌بندی CSS در globals.css. */
const SERVICE_STEP = 70;
const SERVICE_START = 950;

/* ── نقشه‌ی وایرفریم ──────────────────────────────────────────────────────
   d    — تاخیر شروع رسم خط (میلی‌ثانیه)، خط‌به‌خط آبشاری
   tone — «accent» برای جای لوگو، «soft» برای سه‌نقطه‌ی پنجره
   fade — شکل‌هایی که جای‌شان محتوای واقعی می‌آید و بعد محو می‌شوند
   روی همه‌ی شکل‌ها pathLength="1" گذاشته می‌شود، یعنی dashoffset نرمال‌شده
   است و برای هر شکل (مستطیل بلند یا دایره‌ی کوچک) یکسان جواب می‌دهد.
   -------------------------------------------------------------------- */
type WireShape = {
  d: number;
  /** عناصر SVG (rect/line/circle) — تایپ پروپسی pathLength را بپذیرد. */
  shape: ReactElement<{ pathLength?: number }>;
  tone?: "accent" | "soft";
  fade?: boolean;
};

/** دسکتاپ — viewBox ۴۰۰×۲۲۵ (۱۶:۹)، همان نقشه‌ی نسخه‌ی قبل. */
const WIRE_WIDE: WireShape[] = [
  // کادر بیرونی صفحه
  { d: 260, shape: <rect x={6} y={6} width={388} height={213} rx={10} /> },
  // جداکننده‌ی نوار بالا
  { d: 300, shape: <line x1={6} y1={34} x2={394} y2={34} /> },
  // سه نقطه‌ی پنجره، سمت چپ نوار (inline-end در RTL)
  { d: 320, tone: "soft", shape: <circle cx={20} cy={20} r={3.5} /> },
  { d: 335, tone: "soft", shape: <circle cx={32} cy={20} r={3.5} /> },
  { d: 350, tone: "soft", shape: <circle cx={44} cy={20} r={3.5} /> },
  // جای لوگو در نوار، سمت راست (inline-start) — لوگو به این کادر پرواز می‌کند
  { d: 330, tone: "accent", shape: <rect x={352} y={12} width={30} height={16} rx={4} /> },
  // بلوک‌های خالیِ نقشه؛ محتوای واقعی جایشان می‌نشیند و بعد محو می‌شوند
  { d: 420, fade: true, shape: <rect x={150} y={56} width={224} height={14} rx={3} /> },
  { d: 470, fade: true, shape: <rect x={196} y={80} width={178} height={7} rx={2.5} /> },
  { d: 510, fade: true, shape: <rect x={232} y={92} width={142} height={7} rx={2.5} /> },
  { d: 560, shape: <line x1={196} y1={112} x2={380} y2={112} /> },
  { d: 600, fade: true, shape: <rect x={300} y={121} width={80} height={6} rx={2} /> },
  { d: 640, fade: true, shape: <rect x={300} y={133} width={80} height={6} rx={2} /> },
  { d: 680, fade: true, shape: <rect x={300} y={145} width={80} height={6} rx={2} /> },
  { d: 720, fade: true, shape: <rect x={300} y={157} width={80} height={6} rx={2} /> },
  { d: 760, fade: true, shape: <rect x={300} y={169} width={80} height={6} rx={2} /> },
  // ستون ماکاپ سمت چپ — همان جایی که کل صحنه داک می‌شود (می‌ماند، محو نمی‌شود)
  { d: 600, shape: <rect x={24} y={52} width={86} height={44} rx={5} /> },
  { d: 660, shape: <rect x={24} y={104} width={86} height={44} rx={5} /> },
  { d: 720, shape: <rect x={24} y={156} width={86} height={44} rx={5} /> },
];

/** موبایل — viewBox ۳۰۰×۳۷۵ (۴:۵)، کارت عمودی. ستون متن x=118..262 (سمت راست)، ماکاپ‌ها x=28..90 (سمت چپ). */
const WIRE_TALL: WireShape[] = [
  // کادر بیرونی صفحه
  { d: 260, shape: <rect x={6} y={6} width={288} height={363} rx={18} /> },
  // جداکننده‌ی نوار بالا
  { d: 300, shape: <line x1={6} y1={44} x2={294} y2={44} /> },
  // سه نقطه‌ی پنجره
  { d: 320, tone: "soft", shape: <circle cx={24} cy={26} r={3.5} /> },
  { d: 335, tone: "soft", shape: <circle cx={36} cy={26} r={3.5} /> },
  { d: 350, tone: "soft", shape: <circle cx={48} cy={26} r={3.5} /> },
  // جای لوگو در نوار — هدف پرواز لوگو
  { d: 330, tone: "accent", shape: <rect x={228} y={18} width={44} height={14} rx={4} /> },
  // بلوک‌های خالیِ نقشه (جای محتوای واقعی)
  { d: 420, fade: true, shape: <rect x={132} y={82} width={140} height={13} rx={3.5} /> },
  { d: 470, fade: true, shape: <rect x={110} y={104} width={162} height={7} rx={2.5} /> },
  { d: 510, fade: true, shape: <rect x={124} y={118} width={148} height={7} rx={2.5} /> },
  { d: 560, shape: <line x1={34} y1={142} x2={266} y2={142} /> },
  { d: 600, fade: true, shape: <rect x={118} y={158} width={144} height={10} rx={2.5} /> },
  { d: 640, fade: true, shape: <rect x={118} y={180} width={144} height={10} rx={2.5} /> },
  { d: 680, fade: true, shape: <rect x={118} y={202} width={144} height={10} rx={2.5} /> },
  { d: 720, fade: true, shape: <rect x={118} y={224} width={144} height={10} rx={2.5} /> },
  { d: 760, fade: true, shape: <rect x={118} y={246} width={144} height={10} rx={2.5} /> },
  // دو ماکاپ سمت چپ — همان جایی که کل صحنه داک می‌شود
  { d: 600, shape: <rect x={28} y={154} width={62} height={50} rx={6} /> },
  { d: 660, shape: <rect x={28} y={216} width={62} height={50} rx={6} /> },
  // نوار کنش پایین
  { d: 800, tone: "soft", shape: <rect x={110} y={290} width={152} height={18} rx={9} /> },
];

/**
 * اسکریپت اختیاری داک — تنها جاوااسکریپتِ این موون.
 *
 * کارش فقط اندازه‌گیری است: جای هیروی واقعی را می‌خواند و بردار حرکت را در
 * متغیرهای CSS می‌نویسد. اگر اجرا نشود، مقادیر پیش‌فرض globals.css (داک به
 * مرکز صفحه) استفاده می‌شود و پایان موون همچنان درست است.
 *
 * چرا این‌جا (بلافاصله بعد از HeroShowcase) و نه داخل خود لایه: در زمان اجرای
 * این اسکریپت، هیرو هنوز در DOM نیست مگر اینکه قبل از آن پارس شده باشد؛ با
 * قرارگیری بعد از هیرو، اندازه‌گیری به هر دو عنصر دسترسی دارد.
 *
 * چرا چند تلاش: اسکریپت در جریان parse اجرا می‌شود و ممکن است هنوز نه layout
 * حساب شده باشد و نه عناصرش به دست آمده باشند (در تست، اولین تلاش کل ابعاد را
 * صفر برگرداند). بنابراین بلافاصله، در rAF بعدی، با تایمر کوتاه، و در
 * DOMContentLoaded و load هم امتحان می‌کند — همه به‌مراتب پیش از شروع داک
 * (۱.۲۵ ثانیه). تا وقتی ابعاد معتبر نشده باشد هیچ متغیری نوشته نمی‌شود تا
 * پرش دیده نشود.
 */

/** نقطه‌ی تزریق اسکریپت داک — بلافاصله بعد از هیرو در page.tsx.
 *
 *  اینجا `suppressHydrationWarning` لازم است: React در حالت سرور <script> را
 *  به‌صورت HTML خام در جریان می‌نویسد (پس در جریان parse اجرا می‌شود و مختصات
 *  داک پیش از شروعش در ۱.۲۵ ثانیه آماده است) و در سمت کلاینت هم دوباره آن را
 *  هیدریت نمی‌کند — یعنی نه ارور «script tag while rendering» می‌دهد و نه
 *  دوباره اجرا می‌شود. */
export function SplashDockScript() {
  return <script suppressHydrationWarning dangerouslySetInnerHTML={{ __html: SPLASH_DOCK_SCRIPT }} />;
}

function Wireframe({ shapes, variant }: { shapes: WireShape[]; variant: "wide" | "tall" }) {
  const vb = variant === "wide" ? "0 0 400 225" : "0 0 300 375";
  return (
    <svg className={`sb-wire sb-wire-${variant}`} viewBox={vb} aria-hidden="true" focusable="false">
      {/* pathLength="1" روی خودِ شکل لازم است (نه روی <g>) تا dashoffset
          نرمال‌شده شود؛ انیمیشن از <g> به فرزند ارث می‌رسد. */}
      {shapes.map((s, i) => (
        <g
          key={i}
          className={`sb-draw${s.tone ? ` sb-draw-${s.tone}` : ""}${s.fade ? " sb-draw-fade" : ""}`}
          // ضریب --sb-k (۰.۶۲۵) تایم‌لاین را از ۱.۶s به ۱.۰s جمع می‌کند؛
          // خود اعداد طراحی دست‌نخورده‌اند تا تنظیم دوباره ساده بماند.
          style={{ animationDelay: `calc(${s.d}ms * var(--sb-k, 0.625))` }}
        >
          {cloneElement(s.shape, { pathLength: 1 })}
        </g>
      ))}
    </svg>
  );
}

export default function StudioBuildIntro({
  title,
  subtitle,
  services,
  logoSrc,
  logoDarkSrc,
  logoAlt = "ZeNOxWeb",
}: StudioBuildIntroProps) {
  return (
    <>
      {/* گیت پیش از لایه: در جریان parse و قبل از اولین paint اجرا می‌شود.
          suppressHydrationWarning مثل SplashDockScript — React این اسکریپت را
          فقط به‌صورت HTML سرور می‌نویسد و دوباره اجرا/هیدریت نمی‌کند. */}
      <script suppressHydrationWarning dangerouslySetInnerHTML={{ __html: INTRO_GATE_SCRIPT }} />
    <div className="sb-layer" aria-hidden="true">
      {/* ── ضرب ۲ و ۳: وایرفریم کشیده می‌شود و محتوا داخلش می‌نشیند ─────── */}
      {/* suppressHydrationWarning: SplashDockScript پیش از هیدریشن متغیرهای
          --dock-x/--dock-y را روی همین عنصر می‌نویسد (اندازه‌گیری جای هیرو)؛
          React 19 بدون این صفت ارور هیدریشن روی style ثبت می‌کند. */}
      <div className="sb-stage" data-sb-stage suppressHydrationWarning>
        {/* ── ضرب ۱: لوگو می‌آید و قاب را می‌کوبد ──────────────────────
            فرزندِ خودِ کارت است تا بردار پروازش با cqw و بدون اندازه‌گیری
            DOM حساب شود (توضیح کامل در globals.css).
            نسخه ۳.۱ — هر دو نسخه از resolveLogoSrc رد می‌شوند: این همان جایی
            بود که لوگوی بدنام (PNG با پسوند jpg) در وایت‌مود باکس سیاه
            می‌گرفت. */}
        <div className="sb-logo" data-sb-logo>
          <span className="sb-ring" />
          {/* eslint-disable-next-line @next/next/no-img-element -- لوگوی ۶۴px برند، در هدر همان صفحه لود می‌شود */}
          <img
            src={resolveLogoSrc(logoSrc, 128) || DEFAULT_LOGO}
            alt={logoAlt}
            width={64}
            height={64}
            className="sb-logo-img dark:hidden"
          />
          {/* eslint-disable-next-line @next/next/no-img-element -- نسخه‌ی تم تاریک */}
          <img
            src={resolveLogoSrc(logoDarkSrc, 128) || DEFAULT_LOGO_DARK}
            alt={logoAlt}
            width={64}
            height={64}
            className="sb-logo-img hidden dark:block"
          />
        </div>

        {/* جای لوگو در نوار — هدف پرواز لوگو (فقط برای اندازه‌گیری، بی‌استایل) */}
        <span className="sb-slot" data-sb-slot />

        <Wireframe shapes={WIRE_WIDE} variant="wide" />
        <Wireframe shapes={WIRE_TALL} variant="tall" />

        {/* بلوک‌های خالی نقشه با کلاس sb-draw-fade محو می‌شوند (CSS)، نه اینجا */}
        <div className="sb-body">
          <div className="sb-title display">{title}</div>
          <div className="sb-sub">{subtitle}</div>
          <ul className="sb-services">
            {services.map((s, i) => (
              <li
                key={`${s.icon}-${i}`}
                className="sb-svc"
                style={{ animationDelay: `calc(${SERVICE_START + i * SERVICE_STEP}ms * var(--sb-k, 0.625))` }}
              >
                <span className="sb-svc-num">{toFa(String(i + 1).padStart(2, "0"))}</span>
                <span className="sb-svc-icon">
                  {s.icon === LOGO_BRAND ? (
                    <>
                      {/* eslint-disable-next-line @next/next/no-img-element -- لوگوی رسمی برند */}
                      <img src={resolveLogoSrc(logoSrc, 128) || DEFAULT_LOGO} alt={logoAlt} width={16} height={16} className="dark:hidden" />
                      {/* eslint-disable-next-line @next/next/no-img-element -- نسخه‌ی تم تاریک */}
                      <img src={resolveLogoSrc(logoDarkSrc, 128) || DEFAULT_LOGO_DARK} alt={logoAlt} width={16} height={16} className="hidden dark:block" />
                    </>
                  ) : (
                    <span className="material-symbols" aria-hidden="true">
                      {s.icon}
                    </span>
                  )}
                </span>
                <span className="sb-svc-title">{s.title}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
    </>
  );
}