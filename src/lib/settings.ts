import { cache } from "react";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { siteSettings } from "@/db/schema";
import { ensureSchema } from "./migrate";
import { ALL_DEFAULT_ICONS, isIconName, UI_ICONS } from "./icons";
import { DEFAULT_PLATFORM_CONTENT } from "./platform-content";
// نسخه ۲.۶ — کش ISR ساعتی برای تنظیمات (بازتولید هر ۱ ساعت؛ تغییرات ادمین با
// revalidatePath/invalidateSettingsCache بلافاصله اعمال می‌شود). لایه‌ی TTL
// کوتاه درون‌حافظه‌ای قبلی حذف شد چون ISR ساعتی جایگزین کامل آن است.
import { unstableCacheHourSafe } from "./isr-cache";
import { revalidateTag, updateTag } from "next/cache";

export type HomeBlockItem = { title: string; text: string; icon?: string };

export type HomeBlock = {
  id: string;
  type: "steps" | "featured" | "stats" | "richtext";
  title: string;
  subtitle: string;
  visible: boolean;
  order: number;
  items: HomeBlockItem[];
};

/**
 * نسخه ۲.۹.۲ — لینک شبکه‌ی اجتماعی حالا یک شناسه‌ی ثابت از کاتالوگ هم دارد تا
 * پنل ادمین بتواند برای هر شبکه چک‌باکس و فیلد لینک بسازد و فوتر بتواند آیکون
 * درستش را نمایش دهد.
 *
 * `enabled` و `key` روی داده‌های قدیمی (که فقط label/url داشتند) وجود ندارند؛
 * parseSocials آن‌ها را مهاجرت می‌دهد تا چیزی از تنظیمات مالک پاک نشود.
 */
export type SocialLink = { key: string; label: string; url: string; enabled: boolean };

/**
 * کاتالوگ شبکه‌های اجتماعی — تنها منبع اینکه پنل چه چیزهایی را پیشنهاد بدهد.
 * نام `icon` حتماً باید در فونت سلف‌هاست Material Symbols موجود باشد، وگرنه
 * به‌جای آیکون، متن خام (مثلاً «photo_camera») نمایش داده می‌شود. اعضای این
 * فهرست عمداً با اندازه‌گیری واقعی فونت انتخاب شده‌اند؛ مثلاً «telegram» در
 * فونت نیست و به همین دلیل برای تلگرام از «send» استفاده شده است.
 */
export const SOCIAL_CATALOG: { key: string; label: string; icon: string; placeholder: string }[] = [
  { key: "instagram", label: "اینستاگرام", icon: "photo_camera", placeholder: "https://instagram.com/…" },
  { key: "linkedin", label: "لینکدین", icon: "work", placeholder: "https://linkedin.com/company/…" },
  { key: "telegram", label: "تلگرام", icon: "send", placeholder: "https://t.me/…" },
  { key: "whatsapp", label: "واتساپ", icon: "chat", placeholder: "https://wa.me/…" },
  { key: "aparat", label: "آپارات", icon: "play_circle", placeholder: "https://aparat.com/…" },
  { key: "youtube", label: "یوتیوب", icon: "smart_display", placeholder: "https://youtube.com/@…" },
  { key: "x", label: "ایکس (توییتر)", icon: "alternate_email", placeholder: "https://x.com/…" },
  { key: "github", label: "گیت‌هاب", icon: "code", placeholder: "https://github.com/…" },
  { key: "pinterest", label: "پینترست", icon: "push_pin", placeholder: "https://pinterest.com/…" },
  { key: "discord", label: "دیسکورد", icon: "forum", placeholder: "https://discord.gg/…" },
  { key: "rubika", label: "روبیکا", icon: "groups", placeholder: "https://rubika.org/…" },
  { key: "rss", label: "خوراک RSS", icon: "rss_feed", placeholder: "https://…" },
  { key: "email", label: "ایمیل", icon: "mail", placeholder: "hello@example.com" },
];

/** آیکون هر شبکه از کاتالوگ؛ برای داده‌های قدیمی/سفارشی null برمی‌گردد. */
export function socialIconFor(key: string): string | null {
  return SOCIAL_CATALOG.find((c) => c.key === key)?.icon ?? null;
}

export type ComparisonRow = {
  feature: string;
  /** true = تیک, false = ضربدر, string = متن دلخواه (مثلا "محدود") */
  us: boolean | string;
  others: boolean | string;
};

export type ComparisonTable = {
  visible: boolean;
  title: string;
  subtitle: string;
  ourLabel: string;
  othersLabel: string;
  rows: ComparisonRow[];
};

export type FaqItem = { id: string; question: string; answer: string };

export type Settings = typeof siteSettings.$inferSelect;

export const SETTINGS_ID = "main";

/**
 * نسخه ۲.۷ — رکورد حداقلی تنظیمات برای حالت «بدون دیتابیس» (فاز build).
 * پر کردن همه‌ی فیلدهای غیر-null لازم است تا prerender صفحات ایستا (مثلا
 * settings.marqueeItems.length در صفحه اصلی) هرگز undefined نگیرد؛ در runtime
 * واقعی رکورد واقعی/seed شده جایگزین می‌شود.
 */
export function minimalSettingsFallback(): Settings {
  return {
    id: SETTINGS_ID,
    siteName: "زنوکس وب",
    logoUrl: "",
    logoDarkUrl: "",
    heroTitle: "",
    heroSubtitle: "",
    heroCtaText: "مشاوره رایگان",
    heroCtaLink: "/consultation",
    enamadImage: "",
    enamadLink: "",
    enamadHtml: "",
    logoHtml: "",
    telegramId: "",
    whatsappNumber: "",
    supportEmail: "",
    supportPhone: "",
    orderNotifyPhone: "",
    address: "",
    socials: [],
    homepageBlocks: DEFAULT_BLOCKS,
    gatewayName: "MOCK",
    gatewayMerchantId: "",
    gatewayEnabled: false,
    checkIconUrl: "",
    crossIconUrl: "",
    iconOverrides: {},
    comparisonTable: DEFAULT_COMPARISON_TABLE,
    faqItems: DEFAULT_FAQ_ITEMS,
    seoTitle: "",
    seoDescription: "",
    seoKeywords: [],
    // نسخه ۳.۲ — سئوی هر صفحه + نقشه‌ی جستجو؛ ساختار در lib/seo-pages.ts
    seoPages: {},
    seoKeywordMap: [],
    googleSiteVerification: "",
    bingSiteVerification: "",
    // نسخه ۳.۳ — پیکربندی فنی سئو (بخش مستقل /admin/seo).
    indexNowKey: "",
    indexNowAutoSubmit: true,
    seoVerificationFiles: [],
    seoRobots: { blockAll: false, extraAllow: [], extraDisallow: [] },
    seoOgImage: "",
    seoTwitterHandle: "",
    seoRobotsText: "",
    portfolioCategories: [],
    portfolioTagRules: [],
    // منسوخ — فیلد UI و نوشتنِ اکشن در این دور حذف شد؛ ستون برای سازگاری DB می‌ماند.
    deploymentBasePrice: 500000,
    // این دور — متن بدنه‌ی «درباره» و «تعرفه»؛ خالی = پیش‌فرض lib/page-content.ts
    aboutContent: {},
    pricingContent: {},
    smsLoginEnabled: false,
    // نسخه ۳.۷ — کلیدهای ورود با گوگل (خالی = خواندن از env)
    googleClientId: "",
    googleClientSecret: "",
    googleLoginEnabled: true,
    marqueeItems: [],
    servicesIntro: "",
    servicesContent: [],
    // نسخه ۴.۰.۰ — صفحات تخصصی خدمات؛ خالی = متن پیش‌فرض lib/service-pages.ts
    servicePages: [],
    partnerLogos: [],
    supportEmailTemplate: "",
    amootTokenMarketing: "",
    amootLineMarketing: "",
    amootTokenOrder: "",
    amootLineOrder: "",
    amootTokenOtp: "",
    smsProviderMarketing: "",
    smsProviderOrder: "",
    smsProviderOtp: "",
    telegramNotifyBotToken: "",
    telegramNotifyChatIds: [],
    contractText: "",
    backupEnabled: false,
    backupEmail: "",
    backupIntervalHours: 24,
    backupLastRunAt: null,
    backupLastStatus: "",
    backupLastError: "",
    backupTelegramBotToken: "",
    backupTelegramBotUsername: "",
    backupTelegramEnabled: false,
    taskAutoOrderImportEnabled: true,
    taskDefaultPriority: 0,
    taskManualCreationEnabled: true,
    taskAdminCancelEnabled: true,
    taskReopenCompletedEnabled: true,
    seoReportNotificationEnabled: false,
    chatEnabled: false,
    chatStatusMessage: "",
    loyaltyPointsPerToman: 10000,
    loyaltyReferralBonusPoints: 50,
    crmUnresponsiveLeadDays: 3,
    controlIntegration: null,
    // نسخه ۲.۱۰ — ظاهر/متن‌های قابل‌کنترل از پنل
    brandColor: "",
    brandColorDark: "",
    pageCopy: {},
    footerNote: "",
    // نسخه ۲.۱۰ — نسخه‌ی دستی سایت (خالی = نسخه‌ی خودکار نام پوشه)
    siteVersion: "",
    // نسخه ۳.۳ — صفحه‌ی زنوکس اکوسیستم (بنر دسکتاپ/موبایل + متن سکشن‌ها)
    platformBannerDesktop: "",
    platformBannerMobile: "",
    platformBannerAlt: "",
    platformBannerHref: "",
    platformContent: DEFAULT_PLATFORM_CONTENT,
    updatedAt: new Date(),
  } as Settings;
}

export const DEFAULT_FAQ_ITEMS: FaqItem[] = [
  {
    id: "faq-1",
    question: "ساخت سایت با ZeNOxWeb چقدر طول می‌کشد؟",
    answer: "معمولاً بین ۱۰ تا ۲۱ روز کاری، بسته به میزان سفارشی‌سازی و نوع خدمت انتخابی شما. یک برنامه‌ی زمانی دقیق همراه پیش‌فاکتور به شما اعلام می‌شود.",
  },
  {
    id: "faq-2",
    question: "آیا هاست و دامنه هم در قیمت گفته‌شده هست؟",
    answer: "بله، قیمت نهایی که در پیش‌فاکتور می‌بینید شامل میزبانی، دامنه (در صورت نیاز) و پشتیبانی اولیه است.",
  },
  {
    id: "faq-3",
    question: "بعد از تحویل سایت، پشتیبانی هم دارید؟",
    answer: "بله، تیم پشتیبانی ZeNOxWeb پس از تحویل هم از طریق تیکت، تلگرام و واتساپ در دسترس شماست.",
  },
];

export const DEFAULT_COMPARISON_TABLE: ComparisonTable = {
  visible: true,
  title: "چرا ZeNOxWeb را انتخاب کنید؟",
  subtitle: "مقایسه‌ی سایت‌ساز ما با روش‌های سنتی ساخت سایت",
  ourLabel: "ZeNOxWeb",
  othersLabel: "روش‌های سنتی",
  rows: [
    { feature: "تحویل سریع (روز به‌جای هفته/ماه)", us: true, others: false },
    { feature: "پنل مدیریت اختصاصی فارسی", us: true, others: false },
    { feature: "میزبانی و دامنه در یک‌جا", us: true, others: "جداگانه" },
    { feature: "پشتیبانی فنی پس از تحویل", us: true, others: "محدود" },
    { feature: "قیمت شفاف با پیش‌فاکتور", us: true, others: false },
    { feature: "بهینه‌سازی سئو از پایه", us: true, others: "محدود" },
  ],
};

export const DEFAULT_BLOCKS: HomeBlock[] = [
  {
    id: "steps",
    type: "steps",
    title: "چطور کار می‌کنیم؟",
    // این دور — متن پیش‌فرض دوران «فروشگاه قالب» (انتخاب قالب/پلن سرور)
    // با روش کار واقعی استودیو جایگزین شد؛ همان چهار مرحله‌ی صفحه‌ی /about.
    subtitle: "چهار مرحله‌ی روشن، از کشف نیاز تا تحویل و انتقال.",
    visible: true,
    order: 1,
    items: [
      { title: "کشف نیاز", text: "قبل از پیشنهاد راه‌حل، مخاطب، هدف تجاری و محدودیت‌ها را می‌پرسیم.", icon: "search" },
      { title: "نقشه و برآورد", text: "محدوده، مراحل، تحویل‌دادنی‌ها و عوامل قیمت مکتوب می‌شود؛ عدد بدون دیدن محدوده اعلام نمی‌کنیم.", icon: "request_quote" },
      { title: "اجرای مرحله‌ای", text: "هر مرحله خروجی قابل‌بررسی دارد و قبل از مرحله‌ی بعد تأیید می‌شود.", icon: "task_alt" },
      { title: "تحویل و انتقال", text: "کد، دیتابیس و مستندات در اختیار مشتری می‌ماند؛ تحویل بدون وابستگی به تیم ما.", icon: "rocket_launch" },
    ],
  },
  {
    id: "featured",
    type: "featured",
    title: "نمونه‌کارهای برتر",
    subtitle: "طرح‌هایی که بیشترین سفارش را داشته‌اند",
    visible: true,
    order: 2,
    items: [],
  },
  {
    id: "stats",
    type: "stats",
    title: "چرا ZeNOxWeb؟",
    subtitle: "اعداد واقعی — مستقیم از دیتابیس",
    visible: true,
    order: 3,
    items: [
      // آمار واقعی با جای‌نگهدار — سرور موقع رندر، اعداد واقعی نمونه‌کارها/
      // سفارش‌های تحویل‌شده/مشتریان را جایگزین می‌کند (src/lib/home-stats.ts).
      // قبلاً اعداد دستی/غیرواقعی (مثل «۱۲۰+») نمایش داده می‌شد.
      // چهار عدد، هر چهارتا از دیتابیس — هیچ ادعای دستی در پیش‌فرض نیست.
      { title: "{{portfolio_count}}", text: "نمونه‌کار منتشرشده", icon: "web" },
      { title: "{{delivered_orders}}", text: "سفارش تحویل‌شده", icon: "task_alt" },
      { title: "{{customers}}", text: "مشتری ثبت‌نام‌شده", icon: "groups" },
      { title: "{{supported_sites}}", text: "سایت تحت پشتیبانی", icon: "verified" },
    ],
  },
  {
    id: "why",
    type: "richtext",
    title: "تکنولوژی روز، سرعت بالا، سئوی حرفه‌ای",
    subtitle:
      "تمام سایت‌های ZeNOxWeb با Next.js و TypeScript ساخته می‌شوند؛ یعنی سرعت لود بالا، امنیت بیشتر و رتبه بهتر در گوگل.",
    visible: true,
    order: 4,
    items: [
      { title: "سئوی تکنیکال", text: "ساختار متادیتا، سرعت و اسکیمای استاندارد برای رتبه بهتر.", icon: "trending_up" },
      { title: "پنل مدیریت اختصاصی", text: "محتوای سایت را بدون دانش فنی خودت مدیریت کن.", icon: "dashboard_customize" },
      { title: "میزبانی مطمئن", text: "سرورهای ابری با آپ‌تایم بالا و بکاپ روزانه.", icon: "cloud_done" },
    ],
  },
];

// با React.cache دورش می‌پیچیم: اگر چند جای مختلف یک صفحه (مثلا هم layout و
// هم خود page) به getSettings() نیاز داشته باشند، در طول *یک* درخواست فقط
// یک‌بار واقعاً به دیتابیس کوئری زده می‌شود (نتیجه بین همه‌ی صداکننده‌ها به
// اشتراک گذاشته می‌شود). لایه‌ی دوم کش ISR ساعتی است (unstableCacheHour):
// بین درخواست‌ها بدون رفت‌وبرگشت DB جواب می‌دهد و بعد از هر ذخیره‌ی ادمین با
// invalidateSettingsCache بلافاصله تازه می‌شود.
export const getSettings = cache(async function getSettings(): Promise<Settings> {
  // تضمین می‌کنیم ساختار دیتابیس به‌روز است تا کوئری روی سرور با ستون‌های جدید شکست نخورد
  // (حین build خطا بلعیده می‌شود — ensureSchema خودش فاز build را تشخیص می‌دهد)
  await ensureSchema().catch(() => undefined);

  return unstableCacheHourSafe("settings:main", async (): Promise<Settings> => {
    try {
      const rows = await db.select().from(siteSettings).where(eq(siteSettings.id, SETTINGS_ID)).limit(1);
      if (rows[0]) return rows[0];
    } catch {
      // table might not exist yet during seeding
    }

    try {
      await db
        .insert(siteSettings)
      .values({
        id: SETTINGS_ID,
        siteName: "زنوکس وب",
        heroTitle: "سایت حرفه‌ای کسب‌وکارت را آماده تحویل بگیر",
        heroSubtitle:
          "ZeNOxWeb قالب‌های آماده و شخصی‌سازی‌شده با Next.js طراحی می‌کند؛ فروشگاهی، رزومه‌ای یا شرکتی — همراه با میزبانی، دامنه و پشتیبانی.",
        telegramId: "zenoxweb",
        whatsappNumber: "989120000000",
        supportEmail: "support@zenoxweb.ir",
        supportPhone: "021-91000000",
        address: "تهران، ایران",
        socials: [
          { label: "اینستاگرام", url: "https://instagram.com/zenoxweb" },
          { label: "لینکدین", url: "https://linkedin.com/company/zenoxweb" },
        ],
        homepageBlocks: DEFAULT_BLOCKS,
        comparisonTable: DEFAULT_COMPARISON_TABLE,
        faqItems: DEFAULT_FAQ_ITEMS,
        seoTitle: "زنوکس وب | طراحی وبسایت حرفه‌ای و سایت اختصاصی",
        seoDescription:
          "زنوکس وب استودیو طراحی وبسایت و سایت اختصاصی است؛ طراحی سایت شرکتی، فروشگاهی و شخصی با Next.js، سرعت بالا، سئوی فنی و تحویل کامل کد. مشاوره رایگان بگیرید.",
        seoKeywords: [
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
      })
      .onConflictDoNothing();
  } catch {
    // ignore
  }

    const rows = await db.select().from(siteSettings).where(eq(siteSettings.id, SETTINGS_ID)).limit(1);
    if (rows[0]) return rows[0];

    // نسخه ۲.۷ — آخرین خط دفاعی: حین build (بدون دیتابیس) یا خطای گذرای
    // runtime، یک رکورد حداقلی برمی‌گردانیم تا prerender صفحات ایستا هرگز
    // قرمز نشود (هم‌الگوی fallback های isr-cache) — در runtime اولین
    // درخواستِ موفق، رکورد واقعی/seed شده جایگزین می‌شود.
    return minimalSettingsFallback();
  }, minimalSettingsFallback());
});

/**
 * نسخه ۲.۹.۱ — باطل‌کردن واقعی کش داده‌های عمومی بعد از هر ذخیره‌ی ادمین.
 *
 * رایگری «سایت خودبه‌خود به نسخه‌های قبلی برمی‌گردد»:
 * `revalidatePath` فقط کشِ مسیر (HTML) را دور می‌ریزد. اما داده‌ای که آن HTML از
 * آن می‌خواند یک لایه‌ی جدا دارد: `unstableCacheHourSafe("settings:main")` و
 * `unstableCacheHourSafe("home-stats:v1")` که با `unstable_cache` کش می‌شوند و
 * فقط با `revalidateTag` (روی همان کلیدی که در isrOptions به‌عنوان tag ثبت شده)
 * یا با گذشت عمرشان باطل می‌گردند.
 *
 * نتیجه‌ی این سوءتفاهم: تابع خالی بود و هر ذخیره‌ی ادمین تا پایان عمر کش
 * (ISR_REVALIDATE_SECONDS = ۴ ساعت) بی‌اثر می‌ماند؛ صفحه دوباره رندر می‌شد ولی
 * از داده‌ی کهنه می‌خواند — یعنی سایت به محتوای قبلی برمی‌گشت. حالا هر ذخیره
 * فوراً هم کش داده و هم (از طریق revalidatePath خودِ actionها) کش مسیر را می‌شکند.
 */
export function invalidateSettingsCache() {
  // کلیدها باید دقیقاً همان tagهایی باشند که در isrOptions(key) ثبت می‌شوند.
  for (const tag of ["settings:main", "home-stats:v1"]) {
    try {
      // در Next 16 داخل Server Action، updateTag «خواندنِ نوشته‌ی خودت» را
      // تضمین می‌کند: همین اکشن بلافاصله داده‌ی تازه را می‌بیند، نه کهنه را.
      updateTag(tag);
    } catch {
      // تنها استثنا: src/lib/backup.ts (ریستور/ایمپورت) از Server Action صدا
      // نمی‌زند و updateTag بیرون از آن خطا می‌دهد. آن‌جا revalidateTag با
      // پروفایل «max» همان باطل‌کردن فوری را می‌دهد.
      revalidateTag(tag, "max");
    }
  }
}

export function parseBlocks(value: unknown): HomeBlock[] {
  if (!Array.isArray(value)) return DEFAULT_BLOCKS;
  return (value as HomeBlock[]).slice().sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
}

export function parseSocials(value: unknown): SocialLink[] {
  if (!Array.isArray(value)) return [];
  // داده‌های نسخه‌های قبل فقط {label,url} داشتند: اینجا به شکل جدید
  // (key/enabled) درمی‌آیند تا هیچ لینکی از تنظیمات مالک گم نشود.
  return (value as Partial<SocialLink>[]).map((row, i) => {
    const label = typeof row?.label === "string" ? row.label : "";
    const url = typeof row?.url === "string" ? row.url : "";
    const known = SOCIAL_CATALOG.find((c) => c.label === label);
    return {
      key: typeof row?.key === "string" && row.key ? row.key : (known?.key ?? `custom-${i}`),
      label: label || known?.label || "شبکه اجتماعی",
      url,
      enabled: row?.enabled !== false && url.trim().length > 0,
    };
  });
}

export function parseComparisonTable(value: unknown): ComparisonTable {
  if (!value || typeof value !== "object" || !("rows" in value)) return DEFAULT_COMPARISON_TABLE;
  return value as ComparisonTable;
}

export function parseFaqItems(value: unknown): FaqItem[] {
  // آرایه‌ی خالی هم مقدار معتبر است (یعنی ادمین عمداً همه سوالات را حذف کرده)
  // — فقط وقتی مقدار اصلاً آرایه نیست (رکورد خیلی قدیمی) به پیش‌فرض برمی‌گردیم.
  if (!Array.isArray(value)) return DEFAULT_FAQ_ITEMS;
  return value as FaqItem[];
}

/** تبدیل رشته‌ی کاما-جدا از پنل تنظیمات به آرایه‌ی کلمات کلیدی سئو (فاصله‌های اضافه و موارد خالی حذف می‌شوند). */
export function parseSeoKeywordsInput(raw: string): string[] {
  return raw
    .split(",")
    .map((k) => k.trim())
    .filter(Boolean);
}

/** آیکون تیک مؤثر: اگر در تنظیمات نام آیکونی ثبت شده باشد همان، وگرنه پیش‌فرض */
export function resolveCheckIcon(settings: Settings): string {
  // نسخه ۳.۶ — فقط «نام معتبر آیکون» پذیرفته می‌شود. آیکون‌های خارج از subset
  // با کلاس material-symbols--full در Icon رندر می‌شوند، پس انتخاب مالک از پنل
  // محدود به subset نیست؛ فقط مقدارهای غیرنام (مثل URL قدیمی) رد می‌شوند.
  const custom = settings.checkIconUrl;
  return custom && isIconName(custom) ? custom : UI_ICONS.checkDefault;
}

/** آیکون ضربدر مؤثر: اگر در تنظیمات نام آیکونی ثبت شده باشد همان، وگرنه پیش‌فرض */
export function resolveCrossIcon(settings: Settings): string {
  const custom = settings.crossIconUrl;
  return custom && isIconName(custom) ? custom : UI_ICONS.crossDefault;
}

export function parseIconOverrides(value: unknown): Record<string, string> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    if (typeof v === "string" && v.trim()) out[k] = v.trim();
  }
  return out;
}

/**
 * نام آیکون Material Symbols مؤثر برای یک کلید ثابت سایت (مثلا "nav_orders"
 * یا "ui_cart"): اگر مالک سایت در تنظیمات چیزی برایش نوشته باشد همان، وگرنه
 * پیش‌فرض کدنویسی‌شده در ALL_DEFAULT_ICONS. کامپوننت‌های سرور که Settings را
 * دم دست دارند (نه فقط یک آیکون خاص) از این تابع به‌جای دسترسی مستقیم به
 * ADMIN_NAV_ICONS/UI_ICONS استفاده می‌کنند تا override احترام گذاشته شود.
 */
export function resolveIcon(settings: Settings, key: string): string {
  const overrides = parseIconOverrides(settings.iconOverrides);
  const fallback = ALL_DEFAULT_ICONS[key] || "";
  const override = overrides[key];
  // نام معتبر حتی اگر در subset نباشد پذیرفته می‌شود؛ Icon آن را با فونت کامل
  // رندر می‌کند. برای سبک‌ماندن صفحه، آیکون‌های پرکاربرد را در subset نگه
  // دارید: npm run icons:build
  if (override && isIconName(override)) return override;
  return fallback;
}
