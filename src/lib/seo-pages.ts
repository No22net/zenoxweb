/**
 * سئوی هر صفحه + نقشه‌ی جستجو — نسخه ۳.۲
 *
 * چرا یک فایل جدا؟
 *  - این ماژول کاملاً خالص است (بدون دیتابیس/تنظیمات) تا هم schema.ts بتواند
 *    فقط *تایپ* را import کند و هم کامپوننت‌های کلاینتی پنل بدون کشیدن کد سرور
 *    از آن استفاده کنند.
 *  - کاتالوگ صفحات، متن‌های پیش‌فرض فعلی و پارسر مقاوم همه این‌جا هستند؛ هیچ
 *    جای دیگری لیست صفحات یا منطق fallback تکرار نمی‌شود.
 *
 * رفتار سازگار با قبل: هر فیلد خالی در پنل به همان مقدار پیش‌فرض فعلی سایت
 * برمی‌گردد (متن‌های metadata همه‌ی صفحات دقیقاً از همین‌جا آمده‌اند). بنابراین
 * فعال‌کردن این قابلیت هیچ متای موجودی را عوض نمی‌کند.
 */

export type SeoPageKey =
  | "home"
  | "services"
  | "ideas"
  | "blog"
  | "faq"
  | "platform"
  | "consultation"
  | "contact"
  // نسخه ۳.۳ — صفحات حقوقی هم مثل بقیه از پنل سئو مدیریت می‌شوند.
  | "privacy"
  | "terms"
  // نسخه ۴.۰.۰ — صفحات تخصصی خدمات، درباره و تعرفه (فاز ۱)
  | "serviceWebDesign"
  | "serviceSeo"
  | "serviceBrand"
  | "serviceBanner"
  | "serviceAutomation"
  | "serviceSupport"
  | "about"
  | "pricing";

/** گروه‌بندی نمایشی صفحات در پنل سئو (بدون اثر روی رندر). */
export type SeoPageGroup = "core" | "service" | "legal";

export type SeoPageEntry = {
  title: string;
  description: string;
  keywords: string[];
  /** خالی = مسیر پیش‌فرض همان صفحه. فقط مسیر داخلی یا http/https پذیرفته می‌شود. */
  canonical: string;
  /** تصویر اشتراک‌گذاری (OG) — آدرس داخلی یا بیرونی. خالی = تصویر پیش‌فرض. */
  ogImage: string;
  /** عنوان کارت شبکه‌های اجتماعی؛ خالی = همان title. */
  ogTitle: string;
  /** توضیح کارت شبکه‌های اجتماعی؛ خالی = همان description. */
  ogDescription: string;
  noindex: boolean;
  /** nofollow مستقل از noindex — صفحه دیده شود ولی لینک‌هایش دنبال نشوند. */
  nofollow: boolean;
};

export type SeoPages = Partial<Record<SeoPageKey, Partial<SeoPageEntry>>>;

export type SeoKeywordIntent = "informational" | "commercial" | "transactional" | "navigational";
export type SeoKeywordPriority = "high" | "medium" | "low";

/** یک ردیف «عبارت جستجو → صفحه‌ی مقصد»؛ برای هدف‌گیری چند جستجوی مختلف. */
export type SeoKeywordTarget = {
  id: string;
  query: string;
  page: SeoPageKey;
  intent: SeoKeywordIntent;
  priority: SeoKeywordPriority;
  notes: string;
};

/** کاتالوگ واحد صفحات عمومی — منبع پنل، متادیتا و revalidate. */
export const SEO_PAGES: {
  key: SeoPageKey;
  path: string;
  label: string;
  hint: string;
  group: SeoPageGroup;
}[] = [
  { key: "home", path: "/", label: "صفحه اصلی", group: "core", hint: "عنوان/توضیح عمومی سایت؛ اگر خالی باشد از تنظیمات سئوی عمومی استفاده می‌شود." },
  { key: "services", path: "/services", label: "خدمات", group: "core", hint: "هدف اصلی جستجوهای «طراحی وبسایت»، «طراحی وبسایت اختصاصی»، «طراحی لوگو» و «اتوماسیون»." },
  { key: "ideas", path: "/ideas", label: "نمونه‌کارها", group: "core", hint: "برای جستجوهای «نمونه کار طراحی سایت» و اعتمادسازی." },
  { key: "blog", path: "/blog", label: "وبلاگ", group: "core", hint: "مقالات آموزشی و جستجوهای اطلاعاتی (informational)." },
  { key: "faq", path: "/faq", label: "سوالات متداول", group: "core", hint: "برای کوئری‌های «قیمت»، «چقدر طول می‌کشد» و تردیدهای خرید." },
  { key: "platform", path: "/platform", label: "زنوکس اکوسیستم", group: "core", hint: "ابزارهای داخلی/اکوسیستم و جستجوهای برند." },
  { key: "consultation", path: "/consultation", label: "مشاوره آنلاین", group: "core", hint: "هدف جستجوهای تراکنشی مثل «مشاوره رایگان طراحی سایت»." },
  { key: "contact", path: "/contact", label: "تماس با ما", group: "core", hint: "جستجوهای ناوبری‌شده (navigational) و برند." },
  { key: "privacy", path: "/privacy", label: "حریم خصوصی", group: "legal", hint: "صفحه‌ی ایندکس‌پذیر حقوقی؛ گوگل برای OAuth به آدرس پایدار حریم خصوصی نیاز دارد." },
  { key: "terms", path: "/terms", label: "قوانین و شرایط", group: "legal", hint: "صفحه‌ی ایندکس‌پذیر حقوقی؛ در سایتمپ هم هست." },
  // نسخه ۴.۰.۰ — هر خدمت صفحه‌ی هدف مستقل خودش را دارد تا دو صفحه برای یک
  // نیت جست‌وجو با هم رقابت نکنند.
  { key: "serviceWebDesign", path: "/services/web-design", label: "طراحی سایت", group: "service", hint: "هدف جستجوهای «طراحی سایت اختصاصی»، «طراحی سایت شرکتی» و «طراحی سایت با Next.js»." },
  { key: "serviceSeo", path: "/services/seo", label: "سئو و رشد ارگانیک", group: "service", hint: "هدف جستجوهای «سئو تکنیکال»، «خدمات سئو» و «بهینه‌سازی سایت»." },
  { key: "serviceBrand", path: "/services/brand-identity", label: "لوگو و هویت بصری", group: "service", hint: "هدف جستجوهای «طراحی لوگو» و «هویت بصری برند»." },
  { key: "serviceBanner", path: "/services/banner", label: "طراحی بنر", group: "service", hint: "هدف جستجوهای «طراحی بنر سایت» و «بنر تبلیغاتی»." },
  { key: "serviceAutomation", path: "/services/automation", label: "اتوماسیون و ربات", group: "service", hint: "هدف جستجوهای «اتوماسیون کسب‌وکار» و «ربات تلگرام»." },
  { key: "serviceSupport", path: "/services/support", label: "پشتیبانی و نگهداری", group: "service", hint: "هدف جستجوهای «پشتیبانی سایت» و «نگهداری سایت»." },
  { key: "about", path: "/about", label: "درباره زنوکس وب", group: "core", hint: "جستجوهای برند و اعتمادسازی درباره‌ی روش کار تیم." },
  { key: "pricing", path: "/pricing", label: "تعرفه و عوامل قیمت", group: "core", hint: "جستجوهای «قیمت طراحی سایت» و عوامل مؤثر بر هزینه — بدون عدد غیرواقعی." },
];

/** متن‌های پیش‌فرض متای صفحات — برند فارسی «زنوکس وب» و عبارت‌های هدف. */
export const SEO_PAGE_DEFAULTS: Record<SeoPageKey, SeoPageEntry> = {
  home: {
    title: "زنوکس وب | طراحی وبسایت حرفه‌ای و سایت اختصاصی",
    description:
      "زنوکس وب استودیو طراحی وبسایت و سایت اختصاصی است؛ طراحی سایت شرکتی، فروشگاهی و شخصی با Next.js، سرعت بالا، سئوی فنی و تحویل کامل کد. مشاوره رایگان بگیرید.",
    keywords: [
      "طراحی وبسایت",
      "طراحی وبسایت اختصاصی",
      "طراحی سایت اختصاصی",
      "طراحی سایت با Next.js",
      "طراحی سایت شرکتی",
      "طراحی فروشگاه اینترنتی",
      "استودیو طراحی وب",
      "زنوکس وب",
      "سئو تکنیکال",
    ],
    canonical: "/",
    ogImage: "",
    ogTitle: "",
    ogDescription: "",
    noindex: false,
    nofollow: false,
  },
  services: {
    title: "طراحی وبسایت اختصاصی، لوگو و اتوماسیون",
    description:
      "خدمات زنوکس وب: طراحی وبسایت اختصاصی و سایت شرکتی با Next.js، طراحی لوگو و هویت بصری، بنر کمپین، سئوی فنی و اتوماسیون کسب‌وکار.",
    keywords: ["طراحی وبسایت اختصاصی", "طراحی وبسایت", "طراحی سایت شرکتی", "طراحی سایت با Next.js", "طراحی لوگو", "هویت بصری", "اتوماسیون کسب و کار"],
    canonical: "/services",
    ogImage: "",
    ogTitle: "",
    ogDescription: "",
    noindex: false,
    nofollow: false,
  },
  ideas: {
    title: "نمونه‌کارهای طراحی وبسایت و ایده‌های طراحی",
    description:
      "نمونه‌کارهای زنوکس وب در طراحی وبسایت اختصاصی، سایت شرکتی و فروشگاهی، لوگو و اتوماسیون؛ ایده بگیرید و پروژه مشابه سفارش دهید.",
    keywords: ["نمونه کار طراحی سایت", "طراحی وبسایت اختصاصی", "پورتفولیو طراحی وب", "طراحی لوگو"],
    canonical: "/ideas",
    ogImage: "",
    ogTitle: "",
    ogDescription: "",
    noindex: false,
    nofollow: false,
  },
  blog: {
    title: "وبلاگ طراحی سایت و رشد کسب‌وکار آنلاین",
    description: "مقالات تخصصی زنوکس وب درباره طراحی وبسایت اختصاصی و سایت با Next.js، سئو، سرعت، امنیت و رشد کسب‌وکار آنلاین؛ راهنماهای کاربردی.",
    keywords: ["وبلاگ زنوکس وب", "طراحی وبسایت اختصاصی", "طراحی سایت با Next.js", "سئو"],
    canonical: "/blog",
    ogImage: "",
    ogTitle: "",
    ogDescription: "",
    noindex: false,
    nofollow: false,
  },
  faq: {
    title: "سوالات متداول طراحی سایت، قیمت و پشتیبانی",
    description: "پاسخ سوالات متداول درباره طراحی وبسایت اختصاصی، قیمت و مراحل اجرا، تحویل و پشتیبانی سایت؛ قبل از سفارش پروژه، پاسخ‌ها را از زنوکس وب ببینید.",
    keywords: ["سوالات متداول طراحی سایت", "قیمت طراحی سایت", "پشتیبانی سایت", "زنوکس وب"],
    canonical: "/faq",
    ogImage: "",
    ogTitle: "",
    ogDescription: "",
    noindex: false,
    nofollow: false,
  },
  platform: {
    title: "زنوکس اکوسیستم | ساخت، پایش و رشد سایت زیر یک سقف",
    description:
      "زنوکس اکوسیستم سه محصول دارد: زنوکس وب برای ساخت سایت و هویت، زنوکس کنترل برای پایش و بکاپ، و زنوکس بکلینک برای ساخت پروفایل حرفه‌ای، انتشار مقاله در وبلاگ تیم و دریافت لینک قابل پایش. یک چرخه — از ساخت تا دیده‌شدن.",
    keywords: [
      "زنوکس اکوسیستم",
      "زنوکس بکلینک",
      "وبلاگ تیم زنوکس",
      "پروفایل حرفه‌ای",
      "دریافت بکلینک",
      "زنوکس کنترل",
    ],
    canonical: "/platform",
    ogImage: "",
    ogTitle: "",
    ogDescription: "",
    noindex: false,
    nofollow: false,
  },
  consultation: {
    title: "مشاوره آنلاین رایگان طراحی سایت",
    description:
      "درخواست مشاوره رایگان طراحی وبسایت اختصاصی، لوگو، بنر و اتوماسیون کسب‌وکار؛ کارشناسان زنوکس وب مسیر پروژه و قیمت را شفاف توضیح می‌دهند.",
    keywords: ["مشاوره طراحی سایت", "مشاوره رایگان طراحی وبسایت", "طراحی وبسایت اختصاصی", "زنوکس وب"],
    canonical: "/consultation",
    ogImage: "",
    ogTitle: "",
    ogDescription: "",
    noindex: false,
    nofollow: false,
  },
  contact: {
    title: "تماس با زنوکس وب و مشاوره پروژه",
    description: "برای مشاوره پروژه طراحی وبسایت اختصاصی، لوگو، بنر یا اتوماسیون با زنوکس وب در تماس باشید؛ فرم تماس، تلفن، ایمیل و راه‌های ارتباط مستقیم.",
    keywords: ["تماس با ما", "مشاوره پروژه", "زنوکس وب"],
    canonical: "/contact",
    ogImage: "",
    ogTitle: "",
    ogDescription: "",
    noindex: false,
    nofollow: false,
  },
  // نسخه ۳.۳ — متن‌های پیش‌فرض همان متادیتای فعلی صفحه‌های حقوقی؛ افزودنشان
  // به پنل هیچ متای موجودی را عوض نمی‌کند.
  privacy: {
    title: "حریم خصوصی",
    description:
      "توضیح داده‌هایی که زنوکس وب جمع می‌کند، دلیل جمع‌آوری، نحوه‌ی نگهداری، کوکی‌ها، ورود با گوگل و حق‌های کاربر.",
    keywords: ["حریم خصوصی", "کوکی", "حفاظت از داده", "زنوکس وب"],
    canonical: "/privacy",
    ogImage: "",
    ogTitle: "",
    ogDescription: "",
    noindex: false,
    nofollow: false,
  },
  terms: {
    title: "قوانین و شرایط",
    description:
      "شرایط استفاده از خدمات زنوکس وب: حساب کاربری، سفارش و پیش‌فاکتور، پرداخت، تحویل، مالکیت معنوی و بازگشت وجه.",
    keywords: ["قوانین و شرایط", "شرایط استفاده", "بازگشت وجه", "زنوکس وب"],
    canonical: "/terms",
    ogImage: "",
    ogTitle: "",
    ogDescription: "",
    noindex: false,
    nofollow: false,
  },
  // ── صفحات تخصصی خدمات (نسخه ۴.۰.۰) ────────────────────────────────────
  serviceWebDesign: {
    title: "طراحی سایت اختصاصی",
    description:
      "طراحی و توسعه سایت شرکتی، فروشگاهی و وب‌اپلیکیشن با Next.js؛ ساختار سئو، سرعت و تحویل کامل کد و دیتابیس.",
    keywords: ["طراحی سایت اختصاصی", "طراحی سایت شرکتی", "طراحی سایت با Next.js", "طراحی فروشگاه اینترنتی"],
    canonical: "/services/web-design",
    ogImage: "",
    ogTitle: "",
    ogDescription: "",
    noindex: false,
    nofollow: false,
  },
  serviceSeo: {
    title: "سئو و رشد ارگانیک",
    description:
      "ممیزی فنی، تحقیق کلیدواژه، بهینه‌سازی محتوا و پایش ماهانه؛ سئو به‌عنوان فرایند رشد با گزارش شفاف و بدون وعده‌ی رتبه.",
    keywords: ["سئو تکنیکال", "خدمات سئو", "بهینه‌سازی سایت", "تحقیق کلمات کلیدی"],
    canonical: "/services/seo",
    ogImage: "",
    ogTitle: "",
    ogDescription: "",
    noindex: false,
    nofollow: false,
  },
  serviceBrand: {
    title: "طراحی لوگو و هویت بصری",
    description:
      "لوگوی اختصاصی، پالت رنگ، تایپوگرافی و راهنمای استفاده؛ هویت بصری یکدست برای وب، چاپ و کمپین.",
    keywords: ["طراحی لوگو", "هویت بصری", "طراحی برند", "پالت رنگ برند"],
    canonical: "/services/brand-identity",
    ogImage: "",
    ogTitle: "",
    ogDescription: "",
    noindex: false,
    nofollow: false,
  },
  serviceBanner: {
    title: "طراحی بنر و کمپین",
    description:
      "بنر صفحه‌ی اصلی، کاور و پست شبکه‌های اجتماعی با پیام روشن و ابعاد درست؛ هم‌خوان با هویت بصری برند.",
    keywords: ["طراحی بنر", "بنر تبلیغاتی", "بنر شبکه اجتماعی", "طراحی کاور"],
    canonical: "/services/banner",
    ogImage: "",
    ogTitle: "",
    ogDescription: "",
    noindex: false,
    nofollow: false,
  },
  serviceAutomation: {
    title: "اتوماسیون و ربات تلگرام",
    description:
      "خودکارسازی فرایندهای تکراری، ربات تلگرام، اتصال API و داشبورد گزارش؛ با لاگ، هشدار خطا و کنترل انسانی.",
    keywords: ["اتوماسیون کسب و کار", "ربات تلگرام", "اتصال API", "داشبورد مدیریتی"],
    canonical: "/services/automation",
    ogImage: "",
    ogTitle: "",
    ogDescription: "",
    noindex: false,
    nofollow: false,
  },
  serviceSupport: {
    title: "پشتیبانی و نگهداری سایت",
    description:
      "بهبود فنی، بهینه‌سازی سرعت، به‌روزرسانی امنیتی، بک‌آپ آزمون‌شده و پایش دسترس‌پذیری با گزارش شفاف.",
    keywords: ["پشتیبانی سایت", "نگهداری سایت", "بهینه سازی سرعت سایت", "امنیت سایت"],
    canonical: "/services/support",
    ogImage: "",
    ogTitle: "",
    ogDescription: "",
    noindex: false,
    nofollow: false,
  },
  about: {
    title: "درباره زنوکس وب و روش کار",
    description:
      "روش کار تیم زنوکس وب: کشف نیاز، طراحی، اجرا و تحویل شفاف — بدون ادعای اثبات‌نشده درباره تعداد اعضا یا سابقه.",
    keywords: ["زنوکس وب", "درباره زنوکس", "تیم طراحی سایت", "روش همکاری"],
    canonical: "/about",
    ogImage: "",
    ogTitle: "",
    ogDescription: "",
    noindex: false,
    nofollow: false,
  },
  pricing: {
    title: "عوامل مؤثر بر قیمت پروژه",
    description:
      "چه چیزی قیمت طراحی سایت، سئو و هویت بصری را تعیین می‌کند؛ بدون عدد غیرواقعی و با درخواست برآورد اختصاصی.",
    keywords: ["قیمت طراحی سایت", "هزینه طراحی سایت", "تعرفه سئو", "برآورد پروژه وب"],
    canonical: "/pricing",
    ogImage: "",
    ogTitle: "",
    ogDescription: "",
    noindex: false,
    nofollow: false,
  },
};

export const SEO_INTENTS: { key: SeoKeywordIntent; label: string }[] = [
  { key: "informational", label: "اطلاعاتی (چیست/چطور)" },
  { key: "commercial", label: "مقایسه‌ای/تجاری (بهترین، قیمت)" },
  { key: "transactional", label: "تراکنشی (سفارش/مشاوره)" },
  { key: "navigational", label: "ناوبری/برند" },
];

export const SEO_PRIORITIES: { key: SeoKeywordPriority; label: string }[] = [
  { key: "high", label: "بالا" },
  { key: "medium", label: "متوسط" },
  { key: "low", label: "پایین" },
];

/**
 * پیش‌فرض نیت/اولویت هر صفحه — هم پنل و هم همگام‌سازی متا از همین منبع
 * استفاده می‌کنند تا عبارت تازه در نقشه با مقدار درست ثبت شود.
 */
export const SEO_PAGE_KEYWORD_DEFAULTS: Partial<
  Record<SeoPageKey, { intent: SeoKeywordIntent; priority: SeoKeywordPriority }>
> = {
  services: { intent: "commercial", priority: "high" },
  ideas: { intent: "commercial", priority: "high" },
  consultation: { intent: "transactional", priority: "high" },
  blog: { intent: "informational", priority: "medium" },
  faq: { intent: "informational", priority: "medium" },
  contact: { intent: "navigational", priority: "low" },
  privacy: { intent: "navigational", priority: "low" },
  terms: { intent: "navigational", priority: "low" },
  serviceWebDesign: { intent: "commercial", priority: "high" },
  serviceSeo: { intent: "commercial", priority: "high" },
  serviceBrand: { intent: "commercial", priority: "high" },
  serviceBanner: { intent: "commercial", priority: "medium" },
  serviceAutomation: { intent: "commercial", priority: "high" },
  serviceSupport: { intent: "commercial", priority: "medium" },
  about: { intent: "navigational", priority: "medium" },
  pricing: { intent: "commercial", priority: "high" },
};

const PAGE_KEYS = new Set<string>(SEO_PAGES.map((p) => p.key));

function newKeywordTargetId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) return crypto.randomUUID();
  return `kw-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

function asString(value: unknown, max: number): string {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

function asKeywords(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value
      .filter((v): v is string => typeof v === "string")
      .map((v) => v.trim())
      .filter(Boolean)
      .slice(0, 40);
  }
  if (typeof value === "string") return splitKeywords(value);
  return [];
}

/** «a, b، c» → آرایه‌ی تمیز و یکتا (هم کاما انگلیسی و هم ویرگول فارسی). */
export function splitKeywords(value: string): string[] {
  return Array.from(
    new Set(
      value
        .split(/[,\n،]/)
        .map((v) => v.trim())
        .filter(Boolean),
    ),
  ).slice(0, 40);
}

/** پارسر مقاوم سئوی صفحات — هر ورودی نامعتبر/ناقص را بی‌صدا نادیده می‌گیرد. */
export function parseSeoPages(value: unknown): SeoPages {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const raw = value as Record<string, unknown>;
  const out: SeoPages = {};
  for (const { key } of SEO_PAGES) {
    const entry = raw[key];
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) continue;
    const row = entry as Record<string, unknown>;
    const parsed: Partial<SeoPageEntry> = {};
    const title = asString(row.title, 120);
    const description = asString(row.description, 320);
    const canonical = asString(row.canonical, 300);
    const ogImage = asString(row.ogImage, 500);
    const ogTitle = asString(row.ogTitle, 120);
    const ogDescription = asString(row.ogDescription, 320);
    const keywords = asKeywords(row.keywords);
    if (title) parsed.title = title;
    if (description) parsed.description = description;
    if (canonical) parsed.canonical = canonical;
    if (ogImage) parsed.ogImage = ogImage;
    if (ogTitle) parsed.ogTitle = ogTitle;
    if (ogDescription) parsed.ogDescription = ogDescription;
    if (keywords.length > 0) parsed.keywords = keywords;
    if (row.noindex === true) parsed.noindex = true;
    if (row.nofollow === true) parsed.nofollow = true;
    if (Object.keys(parsed).length > 0) out[key] = parsed;
  }
  return out;
}

/** مقدار مؤثر یک صفحه: override پنل + متن پیش‌فرض خودِ همان صفحه. */
export function resolveSeoPage(value: unknown, key: SeoPageKey): SeoPageEntry {
  const saved = parseSeoPages(value)[key] ?? {};
  const def = SEO_PAGE_DEFAULTS[key];
  return {
    title: saved.title || def.title,
    description: saved.description || def.description,
    keywords: saved.keywords && saved.keywords.length > 0 ? saved.keywords : def.keywords,
    canonical: saved.canonical || def.canonical,
    ogImage: saved.ogImage || def.ogImage,
    ogTitle: saved.ogTitle || def.ogTitle,
    ogDescription: saved.ogDescription || def.ogDescription,
    noindex: saved.noindex === true,
    nofollow: saved.nofollow === true,
  };
}

/** پارسر مقاوم نقشه‌ی جستجو (JSON ذخیره‌شده در ستون jsonb). */
export function parseKeywordTargets(value: unknown): SeoKeywordTarget[] {
  let raw: unknown = value;
  if (typeof value === "string") {
    try {
      raw = JSON.parse(value);
    } catch {
      return [];
    }
  }
  if (!Array.isArray(raw)) return [];
  const intents = new Set(SEO_INTENTS.map((i) => i.key));
  const priorities = new Set(SEO_PRIORITIES.map((p) => p.key));
  return raw
    .flatMap((row, index) => {
      if (!row || typeof row !== "object" || Array.isArray(row)) return [];
      const r = row as Record<string, unknown>;
      const query = asString(r.query, 120);
      if (!query) return [];
      const page = typeof r.page === "string" && PAGE_KEYS.has(r.page) ? (r.page as SeoPageKey) : "home";
      const intent =
        typeof r.intent === "string" && intents.has(r.intent as SeoKeywordIntent)
          ? (r.intent as SeoKeywordIntent)
          : "commercial";
      const priority =
        typeof r.priority === "string" && priorities.has(r.priority as SeoKeywordPriority)
          ? (r.priority as SeoKeywordPriority)
          : "medium";
      const id = typeof r.id === "string" && r.id ? r.id.slice(0, 80) : `kw-${index}`;
      return [{ id, query, page, intent, priority, notes: asString(r.notes, 240) }];
    })
    .slice(0, 100);
}

/** کلیدواژه‌های خودکار یک صفحه از روی نقشه‌ی جستجو. */
export function keywordMapForPage(targets: readonly SeoKeywordTarget[], key: SeoPageKey): string[] {
  return targets.filter((t) => t.page === key).map((t) => t.query);
}

/**
 * کلیدواژه‌های دستی «متای صفحات» را به نقشه‌ی جستجو اضافه می‌کند.
 *
 * چرا در سرور؟ چون دو تب جدا ذخیره می‌شوند و مالک انتظار دارد بعد از ذخیره‌ی
 * متا، همان عبارت‌ها در تب نقشه هم دیده شوند. ردیف‌های موجود دست‌نخورده
 * می‌مانند و فقط عبارت تکراری (در همان صفحه و بدون حساسیت به حروف) اضافه
 * نمی‌شود؛ سقف نقشه هم همان سقف parseKeywordTargets (۱۰۰) است.
 */
export function mergePageKeywordsIntoTargets(
  pages: SeoPages,
  targets: readonly SeoKeywordTarget[],
): SeoKeywordTarget[] {
  const next = [...targets];
  const seen = new Set(
    next.map((target) => `${target.page}::${target.query.trim().toLowerCase()}`),
  );

  for (const page of SEO_PAGES) {
    const defaults = SEO_PAGE_KEYWORD_DEFAULTS[page.key] ?? {
      intent: "commercial" as const,
      priority: "medium" as const,
    };
    for (const raw of pages[page.key]?.keywords ?? []) {
      const query = raw.replace(/\s+/g, " ").trim();
      if (!query) continue;
      const key = `${page.key}::${query.toLowerCase()}`;
      if (seen.has(key)) continue;
      seen.add(key);
      next.push({
        id: newKeywordTargetId(),
        query,
        page: page.key,
        intent: defaults.intent,
        priority: defaults.priority,
        notes: "",
      });
      if (next.length >= 100) return next;
    }
  }

  return next;
}

/** ادغام و یکتاسازی کلیدواژه‌ها با حفظ ترتیب. */
export function mergeKeywords(...lists: (readonly string[] | undefined)[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const list of lists) {
    for (const item of list ?? []) {
      const clean = item.trim();
      if (!clean || seen.has(clean)) continue;
      seen.add(clean);
      out.push(clean);
    }
  }
  return out.slice(0, 60);
}
