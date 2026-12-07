/**
 * محتوای صفحه‌ی «زنوکس اکوسیستم» — سه محصول، یک چرخه.
 *
 * مفهوم تازه (جای «ابزارهای داخلی» و CRM):
 *  • زنوکسوب — ساخت سایت، هویت و کمپین
 *  • زنوکس کنترل — پایش، دیپلوی، بکاپ و هشدار
 *  • زنوکس بکلینک — پروفایل حرفه‌ای، انتشار محتوا در وبلاگ تیم و لینک قابل پایش
 *
 * صفحه‌ی /platform از یک ستون jsonb در site_settings خوانده می‌شود؛ مالک همه‌ی
 * متن‌ها را از تب تنظیمات «زنوکس اکوسیستم» ویرایش می‌کند. مثل `site-copy.ts`:
 *  - این فایل خالص است (بدون دیتابیس/React) تا schema.ts هم بتواند تایپ را
 *    import کند و حلقه‌ی وابستگی ساخته نشود.
 *  - هر فیلد متنی خالی به متن پیش‌فرض طراحی برمی‌گردد؛ یعنی خالی‌کردن یک
 *    فیلد هرگز بخشی از صفحه را ناپدید نمی‌کند.
 *  - اعداد بخش «اعتماد» با توکن‌های واقعی ({{customers}} و…) نوشته می‌شوند تا
 *    هیچ عدد نمایشی/دروغینی روی سایت نرود (src/lib/home-stats.ts).
 */

export type PlatformMetric = { value: string; label: string; icon: string };
export type PlatformFeature = { icon: string; title: string; text: string };
export type PlatformFlowStep = { title: string; text: string };

export type PlatformAudience = {
  icon: string;
  kicker: string;
  title: string;
  text: string;
  points: string[];
  ctaLabel: string;
  ctaHref: string;
};

export type PlatformFaqItem = { q: string; a: string };

export type PlatformContent = {
  /** بج کوچک بالای تیتر هیرو */
  heroBadge: string;
  /** دکمه‌ی اصلی هیرو (اقدام اول) */
  heroPrimaryLabel: string;
  heroPrimaryHref: string;
  /** دکمه‌ی دوم هیرو (کاوش در صفحه) */
  heroSecondaryLabel: string;
  heroSecondaryHref: string;
  /** بج روی خود بنر و کپشن زیر آن */
  bannerBadge: string;
  bannerCaption: string;
  /** نوار اعتماد — مقدارها توکن واقعی می‌پذیرند */
  metrics: PlatformMetric[];
  /** حلقه‌ی اکوسیستم — نمودار سه‌مرحله‌ای بالای محصول‌ها */
  loopTitle: string;
  loopSubtitle: string;
  loopSteps: PlatformFlowStep[];
  /** زنوکس کنترل — محصول زیرساخت (zenoxctl.ir) */
  controlBadge: string;
  controlTitle: string;
  controlSubtitle: string;
  controlText: string;
  controlPoints: string[];
  controlCtaLabel: string;
  controlCtaHref: string;
  controlSecondaryLabel: string;
  controlSecondaryHref: string;
  /** زنوکس بکلینک — پروفایل، انتشار محتوا و لینک قابل پایش (zbacklink.ir) */
  backlinkBadge: string;
  backlinkTitle: string;
  backlinkSubtitle: string;
  backlinkText: string;
  backlinkPoints: string[];
  backlinkCtaLabel: string;
  backlinkCtaHref: string;
  backlinkSecondaryLabel: string;
  backlinkSecondaryHref: string;
  /** ورود یکپارچه‌ی زنوکس (Zenox ID) — یک حساب برای سایت و کنترل؛ بکلینک حساب مستقل دارد */
  loginBadge: string;
  loginTitle: string;
  loginSubtitle: string;
  loginText: string;
  loginPoints: string[];
  loginCtaLabel: string;
  loginCtaHref: string;
  featuresTitle: string;
  featuresSubtitle: string;
  features: PlatformFeature[];
  flowTitle: string;
  flowSubtitle: string;
  flow: PlatformFlowStep[];
  audiencesTitle: string;
  audiencesSubtitle: string;
  audiences: PlatformAudience[];
  toolsTitle: string;
  toolsSubtitle: string;
  faqTitle: string;
  faqSubtitle: string;
  faq: PlatformFaqItem[];
  ctaTitle: string;
  ctaText: string;
  ctaLabel: string;
  ctaHref: string;
};

export const DEFAULT_PLATFORM_CONTENT: PlatformContent = {
  // عمداً نام «زنوکس اکوسیستم» تکرار نمی‌شود؛ همان در ابروی صفحه (pageCopy)
  // هست و تکرارش در بج، تکرارِ بی‌فایده می‌شد.
  heroBadge: "سه محصول، یک چرخه — از ساخت تا دیده‌شدن",
  heroPrimaryLabel: "شروع یک پروژه",
  heroPrimaryHref: "/consultation",
  heroSecondaryLabel: "دیدن محصولات",
  heroSecondaryHref: "#products",
  bannerBadge: "همین حالا در حال اجرا",
  bannerCaption: "هر پروژه‌ای که تحویل می‌دهیم، به همین چرخه وصل است.",
  // هر چهار عدد از دیتابیس همان سرور می‌آیند؛ «۲۴/۷» قبلی یک ادعای ثابت بود
  // و در نوار اعتماد کنار اعداد واقعی، آمار جعلی به نظر می‌رسید.
  metrics: [
    { value: "{{portfolio_count}}", label: "نمونه‌کار منتشرشده", icon: "deployed_code" },
    { value: "{{delivered_orders}}", label: "سفارش تکمیل‌شده", icon: "task_alt" },
    { value: "{{customers}}", label: "مشتری ثبت‌نام‌شده", icon: "groups" },
    { value: "{{supported_sites}}", label: "سایت تحت پشتیبانی", icon: "verified" },
  ],
  loopTitle: "سایتت ساخته می‌شود، زنده می‌ماند، دیده می‌شود",
  loopSubtitle:
    "این سه محصول جدا از هم نیستند؛ یک چرخه‌اند که هر دورش سایت را پایدارتر و دیده‌شدنش را بیشتر می‌کند.",
  loopSteps: [
    {
      title: "ساخت",
      text: "زنوکسوب سایت، هویت و کمپین را می‌سازد — با ساختار فنی درست از روز اول.",
    },
    {
      title: "پایش",
      text: "زنوکس کنترل سایت را زیر نظر می‌گیرد: دسترس‌پذیری، بکاپ و هشدار پیش از شکایت مشتری.",
    },
    {
      title: "رشد",
      text: "زنوکس بکلینک با پروفایل و مقاله‌های واقعی، مسیر دیده‌شدن سایت را می‌سازد؛ لینک تأییدشده هم قابل پایش است.",
    },
  ],
  controlBadge: "زنوکس کنترل — zenoxctl.ir",
  controlTitle: "سایتت را زنده نگه می‌داریم، نه فقط تحویل",
  controlSubtitle: "پایش، دیپلوی و بکاپ از یک پنل — zenoxctl.ir",
  controlText:
    "زنوکس کنترل پنل زیرساخت پروژه‌های ماست: وضعیت سرور، دیتابیس، دیپلوی و خطاها را یک‌جا می‌بینی. اگر سایتی بخوابد یا کند شود، قبل از اینکه مشتری‌ات متوجه شود خبردار می‌شویم و رفعش می‌کنیم.",
  controlPoints: [
    "پایش زنده‌ی سایت، سرور و دیتابیس",
    "بکاپ منظم و بازگشت به نسخه‌ی قبل",
    "هشدار فوری، پیش از شکایت مشتری",
    "تاریخچه‌ی هر رخداد برای گزارش",
  ],
  // طبق تصمیم مالک: هیچ «درخواست دمو»یی در این صفحه نیست؛ اقدام اصلی،
  // بازدید از خود سایت محصول است و اقدام دوم داخل همین صفحه می‌ماند.
  controlCtaLabel: "بازدید از زنوکس کنترل",
  controlCtaHref: "https://zenoxctl.ir",
  controlSecondaryLabel: "دیدن محصولات",
  controlSecondaryHref: "#products",
  // ── زنوکس بکلینک ────────────────────────────────────────────────────────
  // محصول محتوا و لینک؛ جانشین سکشن قبلی CRM در همین صفحه. متن‌ها عمداً با
  // قابلیت‌های واقعی همین محصول (پروفایل، وبلاگ تیم، تأیید مالکیت و dofollow)
  // هم‌خوان‌اند؛ هیچ وعده‌ی رتبه یا گزارشی که وجود ندارد این‌جا نوشته نمی‌شود.
  backlinkBadge: "زنوکس بکلینک — zbacklink.ir",
  backlinkTitle: "پروفایل حرفه‌ای، محتوای واقعی، لینک قابل پایش",
  backlinkSubtitle:
    "پلتفرم عضویت و انتشار در وبلاگ تیم زنوکس — لینک سایتت بعد از تأیید مالکیت dofollow می‌شود",
  backlinkText:
    "حساب می‌سازی، صفحه‌ی عمومی خودت را با معرفی، دسته و سایت کامل می‌کنی و مقاله می‌نویسی. مقاله در وبلاگ واقعی تیم زنوکس منتشر می‌شود، امتیاز و لایک می‌گیرد و لینک سایتت پس از تأیید مالکیت با متاتگ یا DNS در پروفایل و مقاله‌ها فعال می‌شود. مقاله‌ی اول بازبینی می‌شود؛ بعد از تأیید، مقاله‌های بعدی خودکار منتشر می‌شوند. بدون رمز عبور و بدون وعده‌ی رتبه‌ی تضمینی.",
  backlinkPoints: [
    "صفحه‌ی عمومی حرفه‌ای با نشانی /username",
    "انتشار مقاله در وبلاگ واقعی تیم زنوکس",
    "لینک سایت پس از تأیید مالکیت (متاتگ یا DNS) dofollow می‌شود",
    "بدون رمز عبور؛ ثبت‌نام و ورود با کد یک‌بارمصرف پیامکی",
    "بازخورد، لایک و خواننده‌ی واقعی — نه شبکه‌ی لینک",
    "پنل نویسنده برای پیش‌نویس، بازبینی و انتشار",
  ],
  backlinkCtaLabel: "ساخت حساب رایگان",
  backlinkCtaHref: "https://zbacklink.ir/signup",
  backlinkSecondaryLabel: "نحوه کار",
  backlinkSecondaryHref: "https://zbacklink.ir/how-it-works",
  // ── ورود یکپارچه ───────────────────────────────────────────────────────
  // فقط سایت و کنترل زیر Zenox ID هستند؛ بکلینک ورود پیامکی مستقل دارد و
  // ادعای حساب مشترک برایش نوشته نمی‌شود.
  loginBadge: "Zenox ID — یک حساب برای سایت و کنترل",
  loginTitle: "یک بار وارد شو، بدون رمز تکراری",
  loginSubtitle:
    "سایت و زنوکس کنترل یک هویت مشترک دارند؛ زنوکس بکلینک حساب مستقل خودش را با ورود پیامکی دارد.",
  loginText:
    "هویت را فقط سایت اصلی نگه می‌دارد. با همان حساب سایت وارد پنل کنترل می‌شوی؛ رمزت بین دامنه‌ها جابه‌جا نمی‌شود و فقط یک کد یک‌بارمصرف کوتاه‌عمر با امضای دیجیتال رد و بدل می‌شود. زنوکس بکلینک حساب جداگانه می‌سازد و با کد یک‌بارمصرف پیامکی وارد می‌شود — رمز ثابتی هم ندارد.",
  loginPoints: [
    "یک حساب برای سایت و زنوکس کنترل",
    "زنوکس بکلینک: حساب مستقل، ورود با کد پیامکی",
    "بدون رمز مشترک بین دامنه‌ها؛ فقط کد یک‌بارمصرف + PKCE",
    "نقش مشتری و کارکنان جدا و قابل کنترل",
  ],
  loginCtaLabel: "ورود به حساب زنوکس",
  loginCtaHref: "/login",
  featuresTitle: "این چرخه چه فرقی برای کسب‌وکارت می‌کند؟",
  featuresSubtitle:
    "هر محصول یک وظیفه‌ی مشخص دارد؛ با هم یعنی سایت پایدار، دیده‌شدن بیشتر و فروش قابل اندازه‌گیری.",
  features: [
    {
      icon: "monitor_heart",
      title: "سایت همیشه بالا",
      text: "پایش از بیرون و داخل؛ اگر سایتی کند شود یا بخوابد، قبل از مشتری خبردار می‌شویم.",
    },
    {
      icon: "backup",
      title: "بکاپ و بازگشت سریع",
      text: "نسخه‌ی پشتیبان محتوا و دیتابیس طبق برنامه گرفته می‌شود؛ بازگشت به روز قبل یک تصمیم است، نه یک پروژه.",
    },
    {
      icon: "edit_note",
      title: "دیده‌شدن واقعی",
      text: "پروفایل حرفه‌ای و مقاله‌های واقعی در وبلاگ تیم؛ لینک سایت بعد از تأیید مالکیت قابل پایش می‌شود — نه ترفند.",
    },
    {
      icon: "inventory_2",
      title: "سفارش و تحویل شفاف",
      text: "هر سفارش مسیر روشن دارد: پیش‌فاکتور، پرداخت، اجرا و تحویل. هیچ مرحله‌ای گم نمی‌شود.",
    },
    {
      icon: "support_agent",
      title: "پشتیبانی که تاریخچه دارد",
      text: "تیکت‌ها و گفتگوها در صف پشتیبانی می‌مانند و تاریخچه‌ی کاملشان در پنل خودت است.",
    },
    {
      icon: "hub",
      title: "همه‌چیز در دسترس",
      text: "وضعیت سایت، بکاپ‌ها، مقاله‌های بکلینک و سفارش‌ها هر کدام پنل روشن و تاریخچه‌ی خودشان را دارند.",
    },
  ],
  flowTitle: "از ساخت تا دیده‌شدن، در چهار قدم",
  flowSubtitle: "اکوسیستم یک سرویس جدا نیست؛ همان تیمی است که سایتت را ساخته، با یک لایه‌ی اجرایی رویش.",
  flow: [
    {
      title: "سایت ساخته می‌شود",
      text: "طراحی، محتوا و تحویل — با ساختار فنی درست از روز اول.",
    },
    {
      title: "به کنترل وصل می‌شود",
      text: "پایش، بکاپ و هشدار فعال می‌شود؛ از این لحظه قطعی را قبل از مشتری می‌فهمیم.",
    },
    {
      title: "محتوا منتشر می‌شود",
      text: "پروفایل و مقاله در زنوکس بکلینک ساخته می‌شود؛ لینک سایت بعد از تأیید مالکیت dofollow می‌شود.",
    },
    {
      title: "بازخورد و قدم بعدی",
      text: "خواننده، لایک و مقاله‌های بعدی را می‌بینی؛ برای اصلاح فنی و رشد، تیم ما کنارت است.",
    },
  ],
  audiencesTitle: "برای تیم‌ها و برای کسب‌وکارهای شخصی",
  audiencesSubtitle: "یک چرخه، دو زبان: گزارش مدیریتی برای تیم و کار روزمره برای صاحب کسب‌وکار.",
  audiences: [
    {
      icon: "apartment",
      kicker: "تیم‌ها و سازمان‌ها",
      title: "پایداری و گزارش، بدون کار دستی",
      text: "وقتی چند سایت و چند نفر درگیرند، ارزش اکوسیستم در شفافیت است: یک منبع حقیقت برای وضعیت، دسترسی و تاریخچه.",
      points: [
        "پایش مستمر و تاریخچه‌ی رخدادها",
        "دسترسی چندنقشی و ممیزی کارها",
        "گزارش پایداری قابل ارائه به مدیر یا کارفرما",
        "پروفایل شرکت و مقاله‌های تخصصی در زنوکس بکلینک",
      ],
      ctaLabel: "مشاوره برای تیم",
      ctaHref: "/consultation",
    },
    {
      icon: "storefront",
      kicker: "کسب‌وکارهای شخصی",
      title: "دیده‌شدن و خیال راحت، بدون دانش فنی",
      text: "لازم نیست سرور، بکاپ یا اصطلاحات سئو را بشناسی؛ کافی است بدانی کسی هست که زودتر خبردار می‌شود و هر ماه می‌گوید چه چیزی بهتر شد.",
      points: [
        "پنل فارسی و ساده برای مدیریت سایت",
        "پشتیبانی پاسخ‌گو با تاریخچه‌ی کامل",
        "پروفایل و مقاله در زنوکس بکلینک، بدون هزینه‌ی شروع",
        "هزینه‌ی شفاف و قابل پیش‌بینی",
      ],
      ctaLabel: "مشاوره رایگان",
      ctaHref: "/consultation",
    },
  ],
  toolsTitle: "پروژه‌هایی که در همین چرخه‌اند",
  toolsSubtitle: "هر کارت یک پروژه‌ی واقعی است که ساخت، پایش یا انتشار محتوایش با ما انجام شده — نه یک نمونه‌ی نمایشی.",
  faqTitle: "پرسش‌های متداول اکوسیستم",
  faqSubtitle: "اگر جوابت این‌جا نبود، در مشاوره بپرس؛ همان جلسه برای همین است.",
  faq: [
    {
      q: "زنوکس بکلینک دقیقاً چه کاری انجام می‌دهد؟",
      a: "حساب می‌سازی، صفحه‌ی عمومی شخصی یا شرکت را کامل می‌کنی، مقاله می‌نویسی و مقاله‌ات در وبلاگ تیم زنوکس منتشر می‌شود. لینک سایتت هم بعد از تأیید مالکیت در پروفایل و مقاله‌ها فعال می‌شود.",
    },
    {
      q: "لینک سایت من چه زمانی dofollow می‌شود؟",
      a: "بعد از ثبت آدرس سایت و تأیید مالکیت با متاتگ یا رکورد DNS. تا قبل از تأیید، لینک با nofollow منتشر می‌شود تا کیفیت پلتفرم حفظ شود.",
    },
    {
      q: "اولین مقاله‌ام چه زمانی منتشر می‌شود؟",
      a: "مقاله‌ی کاربر جدید به صف بازبینی می‌رود؛ بعد از تأیید ادمین حساب trusted می‌شود و مقاله‌های بعدی خودکار منتشر می‌شوند.",
    },
    {
      q: "برای عضویت چه چیزی لازم است و هزینه دارد؟",
      a: "فقط شماره موبایل؛ ثبت‌نام و ورود با کد یک‌بارمصرف است و رمز ثابتی وجود ندارد. ساخت حساب رایگان است و پروفایل و مقاله از همان ابتدا در دسترس‌اند.",
    },
    {
      q: "تفاوتش با رپورتاژ و شبکه‌ی لینک چیست؟",
      a: "اینجا مقاله با نام خودت در یک وبلاگ واقعی منتشر می‌شود، صفحه‌ی عمومی و بازخورد خواننده دارد و لینک قابل پایش است؛ خبری از لینک انبوه و بی‌نام در شبکه‌های لینک نیست.",
    },
    {
      q: "سئوی تکنیکال هم انجام می‌دهید؟",
      a: "سئوی تکنیکال خدمت جداگانه‌ی استودیو زنوکس‌وب است: کراول، ایندکس، اسکیما و سرعت. زنوکس بکلینک برای محتوا و لینک است و این دو در یک چرخه کنار هم کار می‌کنند.",
    },
  ],
  ctaTitle: "سایتی که ساخته می‌شود باید دیده شود و بماند",
  ctaText:
    "در یک جلسه‌ی کوتاه، وضعیت فعلی سایتت را می‌بینیم و می‌گوییم کدام بخش این چرخه بیشترین اثر را دارد — بدون هزینه و بدون تعهد.",
  ctaLabel: "درخواست مشاوره رایگان",
  ctaHref: "/consultation",
};

/** رشته‌ی امن یا رشته‌ی پیش‌فرض — فیلد خالی صفحه را خالی نمی‌کند */
function text(value: unknown, fallback: string): string {
  return typeof value === "string" && value.trim() ? value : fallback;
}

/** آدرس امن (مسیر داخلی یا http/https) — خالی یعنی پیش‌فرض */
function href(value: unknown, fallback: string): string {
  const raw = typeof value === "string" ? value.trim() : "";
  if (!raw) return fallback;
  if (raw.startsWith("/") && !raw.startsWith("//")) return raw;
  if (raw.startsWith("#")) return raw;
  if (/^https?:\/\//i.test(raw)) return raw;
  return fallback;
}

function list<T>(value: unknown, fallback: T[]): T[] {
  return Array.isArray(value) && value.length > 0 ? (value as T[]) : fallback;
}

function strList(value: unknown, fallback: string[]): string[] {
  const items = Array.isArray(value)
    ? value.map((item) => (typeof item === "string" ? item.trim() : "")).filter(Boolean)
    : [];
  return items.length ? items : fallback;
}

/**
 * پارسر مقاوم — هر ساختار ناقص/خراب به پیش‌فرض برمی‌گردد و هرگز throw نمی‌کند.
 * هم روی داده‌ی دیتابیس (صفحه‌ی عمومی) و هم روی داده‌ی فرم صدا زده می‌شود.
 */
export function parsePlatformContent(value: unknown): PlatformContent {
  let raw: unknown = value;
  if (typeof raw === "string") {
    try {
      raw = JSON.parse(raw);
    } catch {
      return DEFAULT_PLATFORM_CONTENT;
    }
  }
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return DEFAULT_PLATFORM_CONTENT;
  const row = raw as Record<string, unknown>;

  const storedMetrics = Array.isArray(row.metrics) ? row.metrics : [];
  const metrics = storedMetrics
    .map((item) => {
      const entry = (item ?? {}) as Record<string, unknown>;
      return {
        value: text(entry.value, ""),
        label: text(entry.label, ""),
        icon: text(entry.icon, "check"),
      };
    })
    .filter((item) => item.value && item.label);

  const storedFeatures = Array.isArray(row.features) ? row.features : [];
  const features = storedFeatures
    .map((item) => {
      const entry = (item ?? {}) as Record<string, unknown>;
      return {
        icon: text(entry.icon, "hub"),
        title: text(entry.title, ""),
        text: text(entry.text, ""),
      };
    })
    .filter((item) => item.title && item.text);

  const storedFlow = Array.isArray(row.flow) ? row.flow : [];
  const flow = storedFlow
    .map((item) => {
      const entry = (item ?? {}) as Record<string, unknown>;
      return { title: text(entry.title, ""), text: text(entry.text, "") };
    })
    .filter((item) => item.title && item.text);

  const storedLoop = Array.isArray(row.loopSteps) ? row.loopSteps : [];
  const loopSteps = storedLoop
    .map((item) => {
      const entry = (item ?? {}) as Record<string, unknown>;
      return { title: text(entry.title, ""), text: text(entry.text, "") };
    })
    .filter((item) => item.title && item.text);

  const storedAudiences = Array.isArray(row.audiences) ? row.audiences : [];
  const audiences = storedAudiences
    .map((item) => {
      const entry = (item ?? {}) as Record<string, unknown>;
      return {
        icon: text(entry.icon, "groups"),
        kicker: text(entry.kicker, ""),
        title: text(entry.title, ""),
        text: text(entry.text, ""),
        points: strList(entry.points, []),
        ctaLabel: text(entry.ctaLabel, "مشاوره رایگان"),
        ctaHref: href(entry.ctaHref, "/consultation"),
      };
    })
    .filter((item) => item.title && item.text);

  const storedFaq = Array.isArray(row.faq) ? row.faq : [];
  const faq = storedFaq
    .map((item) => {
      const entry = (item ?? {}) as Record<string, unknown>;
      return { q: text(entry.q, ""), a: text(entry.a, "") };
    })
    .filter((item) => item.q && item.a);

  return {
    heroBadge: text(row.heroBadge, DEFAULT_PLATFORM_CONTENT.heroBadge),
    heroPrimaryLabel: text(row.heroPrimaryLabel, DEFAULT_PLATFORM_CONTENT.heroPrimaryLabel),
    heroPrimaryHref: href(row.heroPrimaryHref, DEFAULT_PLATFORM_CONTENT.heroPrimaryHref),
    heroSecondaryLabel: text(row.heroSecondaryLabel, DEFAULT_PLATFORM_CONTENT.heroSecondaryLabel),
    heroSecondaryHref: href(row.heroSecondaryHref, DEFAULT_PLATFORM_CONTENT.heroSecondaryHref),
    bannerBadge: text(row.bannerBadge, DEFAULT_PLATFORM_CONTENT.bannerBadge),
    bannerCaption: text(row.bannerCaption, DEFAULT_PLATFORM_CONTENT.bannerCaption),
    metrics: list(metrics, DEFAULT_PLATFORM_CONTENT.metrics),
    loopTitle: text(row.loopTitle, DEFAULT_PLATFORM_CONTENT.loopTitle),
    loopSubtitle: text(row.loopSubtitle, DEFAULT_PLATFORM_CONTENT.loopSubtitle),
    loopSteps: list(loopSteps, DEFAULT_PLATFORM_CONTENT.loopSteps),
    controlBadge: text(row.controlBadge, DEFAULT_PLATFORM_CONTENT.controlBadge),
    controlTitle: text(row.controlTitle, DEFAULT_PLATFORM_CONTENT.controlTitle),
    controlSubtitle: text(row.controlSubtitle, DEFAULT_PLATFORM_CONTENT.controlSubtitle),
    controlText: text(row.controlText, DEFAULT_PLATFORM_CONTENT.controlText),
    controlPoints: strList(row.controlPoints, DEFAULT_PLATFORM_CONTENT.controlPoints),
    controlCtaLabel: text(row.controlCtaLabel, DEFAULT_PLATFORM_CONTENT.controlCtaLabel),
    controlCtaHref: href(row.controlCtaHref, DEFAULT_PLATFORM_CONTENT.controlCtaHref),
    controlSecondaryLabel: text(
      row.controlSecondaryLabel,
      DEFAULT_PLATFORM_CONTENT.controlSecondaryLabel,
    ),
    controlSecondaryHref: href(
      row.controlSecondaryHref,
      DEFAULT_PLATFORM_CONTENT.controlSecondaryHref,
    ),
    backlinkBadge: text(row.backlinkBadge, DEFAULT_PLATFORM_CONTENT.backlinkBadge),
    backlinkTitle: text(row.backlinkTitle, DEFAULT_PLATFORM_CONTENT.backlinkTitle),
    backlinkSubtitle: text(row.backlinkSubtitle, DEFAULT_PLATFORM_CONTENT.backlinkSubtitle),
    backlinkText: text(row.backlinkText, DEFAULT_PLATFORM_CONTENT.backlinkText),
    backlinkPoints: strList(row.backlinkPoints, DEFAULT_PLATFORM_CONTENT.backlinkPoints),
    backlinkCtaLabel: text(row.backlinkCtaLabel, DEFAULT_PLATFORM_CONTENT.backlinkCtaLabel),
    backlinkCtaHref: href(row.backlinkCtaHref, DEFAULT_PLATFORM_CONTENT.backlinkCtaHref),
    backlinkSecondaryLabel: text(
      row.backlinkSecondaryLabel,
      DEFAULT_PLATFORM_CONTENT.backlinkSecondaryLabel,
    ),
    backlinkSecondaryHref: href(
      row.backlinkSecondaryHref,
      DEFAULT_PLATFORM_CONTENT.backlinkSecondaryHref,
    ),
    loginBadge: text(row.loginBadge, DEFAULT_PLATFORM_CONTENT.loginBadge),
    loginTitle: text(row.loginTitle, DEFAULT_PLATFORM_CONTENT.loginTitle),
    loginSubtitle: text(row.loginSubtitle, DEFAULT_PLATFORM_CONTENT.loginSubtitle),
    loginText: text(row.loginText, DEFAULT_PLATFORM_CONTENT.loginText),
    loginPoints: strList(row.loginPoints, DEFAULT_PLATFORM_CONTENT.loginPoints),
    loginCtaLabel: text(row.loginCtaLabel, DEFAULT_PLATFORM_CONTENT.loginCtaLabel),
    loginCtaHref: href(row.loginCtaHref, DEFAULT_PLATFORM_CONTENT.loginCtaHref),
    featuresTitle: text(row.featuresTitle, DEFAULT_PLATFORM_CONTENT.featuresTitle),
    featuresSubtitle: text(row.featuresSubtitle, DEFAULT_PLATFORM_CONTENT.featuresSubtitle),
    features: list(features, DEFAULT_PLATFORM_CONTENT.features),
    flowTitle: text(row.flowTitle, DEFAULT_PLATFORM_CONTENT.flowTitle),
    flowSubtitle: text(row.flowSubtitle, DEFAULT_PLATFORM_CONTENT.flowSubtitle),
    flow: list(flow, DEFAULT_PLATFORM_CONTENT.flow),
    audiencesTitle: text(row.audiencesTitle, DEFAULT_PLATFORM_CONTENT.audiencesTitle),
    audiencesSubtitle: text(row.audiencesSubtitle, DEFAULT_PLATFORM_CONTENT.audiencesSubtitle),
    audiences: list(audiences, DEFAULT_PLATFORM_CONTENT.audiences),
    toolsTitle: text(row.toolsTitle, DEFAULT_PLATFORM_CONTENT.toolsTitle),
    toolsSubtitle: text(row.toolsSubtitle, DEFAULT_PLATFORM_CONTENT.toolsSubtitle),
    faqTitle: text(row.faqTitle, DEFAULT_PLATFORM_CONTENT.faqTitle),
    faqSubtitle: text(row.faqSubtitle, DEFAULT_PLATFORM_CONTENT.faqSubtitle),
    faq: list(faq, DEFAULT_PLATFORM_CONTENT.faq),
    ctaTitle: text(row.ctaTitle, DEFAULT_PLATFORM_CONTENT.ctaTitle),
    ctaText: text(row.ctaText, DEFAULT_PLATFORM_CONTENT.ctaText),
    ctaLabel: text(row.ctaLabel, DEFAULT_PLATFORM_CONTENT.ctaLabel),
    ctaHref: href(row.ctaHref, DEFAULT_PLATFORM_CONTENT.ctaHref),
  };
}
