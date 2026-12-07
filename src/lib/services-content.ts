/**
 * محتوای صفحه‌ی خدمات — پنج خدمت ثابت، متن و تصویر قابل ویرایش.
 *
 * چرا این فایل؟ قبلاً عنوان/توضیح پنج خدمت داخل خود صفحه hardcode بود و هیچ
 * جای پنل قابل ویرایش نبود. حالا هر خدمت یک رکورد پایدار دارد (id ثابت) و
 * مالک می‌تواند متن، تصویر، نکته‌ها و متای سئو را از «تنظیمات → خدمات» یا
 * «سئو → سئوی خدمات» ویرایش کند. idها عمداً ثابت‌اند تا تغییر عنوان، ترتیب یا
 * لینک‌ها را نشکند.
 *
 * این فایل خالص است (بدون دیتابیس/React) تا schema.ts هم بتواند تایپش را
 * import کند. هر فیلد خالی به پیش‌فرض برمی‌گردد؛ خالی‌کردن یک فیلد هرگز بخشی
 * از صفحه را ناپدید نمی‌کند. تصویر تنها فیلدی است که خالی‌بودنش یعنی «بدون
 * تصویر» (بخش تصویر در صفحه رندر نمی‌شود).
 */

export type ServiceContent = {
  /** شناسه‌ی پایدار — هرگز از پنل تغییر نمی‌کند */
  id: string;
  title: string;
  summary: string;
  /** نام آیکون Material Symbols */
  icon: string;
  /** توضیح بلند؛ پاراگراف‌ها با خط خالی جدا می‌شوند */
  details: string;
  highlights: string[];
  /** آدرس تصویر آپلودی (/uploads/...) یا https */
  image: string;
  imageAlt: string;
  /** نسخه‌های واکنش‌گرای همان آپلود؛ خالی = فقط تصویر اصلی */
  imageSrcSet: string;
  imageWidth: number;
  imageHeight: number;
  seoTitle: string;
  seoDescription: string;
};

export type PartnerLogo = { url: string; alt: string };

export const DEFAULT_SERVICES_CONTENT: ServiceContent[] = [
  {
    id: "web",
    title: "طراحی وب‌سایت اختصاصی",
    icon: "language",
    summary:
      "از سایت شرکتی تا فروشگاه آنلاین — با Next.js، سریع، امن و سئوشده. سایتت مالک کد و دیتای خودت می‌شوی.",
    details:
      "کار را با جلسه‌ی کشف شروع می‌کنیم: مخاطب، هدف صفحه‌ها و کاری که کاربر باید انجام بدهد. بعد نقشه‌ی سایت و مسیر کاربر مشخص می‌شود، طراحی اختصاصی تأیید می‌شود و پیاده‌سازی با Next.js انجام می‌گیرد.\n\nسرعت، ساختار سئو، نسخه‌ی موبایل و دسترسی‌پذیری از روز اول در ساختار دیده می‌شوند؛ نه بعد از تحویل. در پایان، کد و دیتابیس در اختیار خودت است و همه‌چیز را با مستندات تحویل می‌گیری.",
    highlights: [
      "طراحی اختصاصی، نه قالب آماده",
      "ساختار فنی و سئوی پایه از روز اول",
      "تحویل کد، دیتابیس و مستندات به خودت",
    ],
    image: "",
    imageAlt: "",
    imageSrcSet: "",
    imageWidth: 0,
    imageHeight: 0,
    seoTitle: "طراحی وب‌سایت اختصاصی و سریع | زنوکس وب",
    seoDescription:
      "طراحی سایت شرکتی، فروشگاهی و شخصی با Next.js؛ سریع، امن، موبایل‌پسند و آماده‌ی سئو. کد و دیتابیس در اختیار خودتان.",
  },
  {
    id: "brand",
    title: "لوگو، هویت بصری و بنر",
    icon: "LOGO_BRAND",
    summary:
      "لوگو، پالت رنگی و فونت سازمانی کنار بنرهای کمپین — هویتی که از کارت ویزیت تا تبلیغات یکدست می‌ماند.",
    details:
      "هویت بصری فقط یک لوگو نیست؛ مجموعه‌ای از تصمیم‌هاست که برند را در هر اندازه و هر کانال قابل‌شناسایی نگه می‌دارد. لوگو، پالت رنگ، فونت، فاصله‌ها و قواعد استفاده را در یک راهنمای کوتاه جمع می‌کنیم.\n\nبنرهای کمپین هم بر همین مبنا ساخته می‌شوند تا تبلیغ اینستاگرام، بنر سایت و کارت ویزیت یک زبان مشترک داشته باشند. فایل‌های نهایی در فرمت‌های چاپ و وب تحویل داده می‌شوند.",
    highlights: [
      "لوگوی اختصاصی با نسخه‌های وب و چاپ",
      "پالت رنگ، فونت و قواعد استفاده",
      "بنر کمپین هم‌خانواده با هویت برند",
    ],
    image: "",
    imageAlt: "",
    imageSrcSet: "",
    imageWidth: 0,
    imageHeight: 0,
    seoTitle: "طراحی لوگو، هویت بصری و بنر | زنوکس وب",
    seoDescription:
      "طراحی لوگوی اختصاصی، پالت رنگ، فونت سازمانی و بنر کمپین؛ هویت بصری یکدست برای وب، چاپ و شبکه‌های اجتماعی.",
  },
  {
    id: "growth",
    title: "ارتقای کسب‌وکار",
    icon: "trending_up",
    summary:
      "بهبود مسیر مشتری، قیف فروش و تحلیل داده — تا سایت و برند تو فروش بیشتری بسازد، نه فقط زیبا باشد.",
    details:
      "اول مسیر فعلی مشتری را می‌بینیم: از کجا می‌آید، کجا می‌ماند و چرا خرید نمی‌کند. بعد با تحلیل داده‌های واقعی سایت، نقاط ریزش را پیدا می‌کنیم و برای هر کدام یک اقدام مشخص تعریف می‌کنیم.\n\nبهبود صفحه‌ی محصول، ساده‌کردن فرم، شفاف‌ترکردن قیمت و پیام‌های پیگیری، نمونه‌هایی از همین اقدام‌ها هستند. نتیجه با عدد اندازه‌گیری می‌شود؛ نه با حس.",
    highlights: [
      "تحلیل مسیر مشتری و نقاط ریزش",
      "بهبود نرخ تبدیل با اقدام‌های مشخص",
      "اندازه‌گیری نتیجه با داده‌ی واقعی",
    ],
    image: "",
    imageAlt: "",
    imageSrcSet: "",
    imageWidth: 0,
    imageHeight: 0,
    seoTitle: "ارتقای کسب‌وکار و افزایش فروش آنلاین | زنوکس وب",
    seoDescription:
      "بهبود قیف فروش، مسیر مشتری و نرخ تبدیل با تحلیل داده؛ اقدام‌های مشخص و قابل اندازه‌گیری برای رشد کسب‌وکار آنلاین.",
  },
  {
    id: "seo",
    title: "سئوی تکنیکال و بکلینک",
    icon: "query_stats",
    summary:
      "کراول و ایندکس درست، اسکیما، سرعت و Core Web Vitals — پایه‌ی فنی رتبه. برای لینک، پروفایل و مقاله‌ات را در زنوکس بکلینک منتشر کن.",
    details:
      "سئوی تکنیکال یعنی موتور جست‌وجو بتواند صفحه‌ها را پیدا کند، بخواند و سریع نمایش بدهد. بررسی کراول و ایندکس، ساختار heading، اسکیما، نقشه‌ی سایت، لینک‌های شکسته و Core Web Vitals را انجام می‌دهیم و ایرادها را به ترتیب اثرشان رفع می‌کنیم.\n\nبرای بخش محتوا و لینک، زنوکس بکلینک مسیر جداگانه‌ای دارد: پروفایل حرفه‌ای، انتشار مقاله در وبلاگ تیم و لینک dofollow پس از تأیید مالکیت. این دو در یک چرخه کار می‌کنند تا اصلاح فنی و دیده‌شدن محتوا هم‌زمان پیش برود.",
    highlights: [
      "بررسی کراول، ایندکس و نقشه‌ی سایت",
      "اسکیما، سرعت و Core Web Vitals",
      "مسیر جداگانه‌ی محتوا و لینک در زنوکس بکلینک",
    ],
    image: "",
    imageAlt: "",
    imageSrcSet: "",
    imageWidth: 0,
    imageHeight: 0,
    seoTitle: "سئوی تکنیکال، سرعت سایت و بکلینک | زنوکس وب",
    seoDescription:
      "رفع ایرادهای کراول و ایندکس، اسکیما، سرعت و Core Web Vitals؛ به‌همراه مسیر محتوا و بکلینک برای دیده‌شدن پایدار در گوگل.",
  },
  {
    id: "automation",
    title: "اتوماسیون کسب‌وکار",
    icon: "precision_manufacturing",
    summary:
      "خودکارسازی فرآیندهای تکراری: فاکتور، پیامک، گزارش و اتصال ابزارها — زمانت را به خودت برمی‌گردانیم.",
    details:
      "فرآیندهایی که هر روز دستی تکرار می‌شوند، هم زمان می‌برند و هم خطا می‌سازند. با هم می‌بینیم کدام مرحله‌ها قابل خودکارسازی‌اند و چه چیزی باید همچنان تصمیم انسانی بماند.\n\nفاکتور، یادآوری پرداخت، پیامک تأیید سفارش، گزارش دوره‌ای و اتصال ابزارهای موجود از جمله کارهایی است که می‌توانیم به هم وصل کنیم. هدف، حذف کار تکراری است؛ نه پیچیده‌ترکردن سیستم.",
    highlights: [
      "حذف کارهای تکراری روزانه",
      "فاکتور، پیامک و گزارش خودکار",
      "اتصال ابزارهای فعلی بدون تغییر روند کار",
    ],
    image: "",
    imageAlt: "",
    imageSrcSet: "",
    imageWidth: 0,
    imageHeight: 0,
    seoTitle: "اتوماسیون کسب‌وکار و حذف کارهای تکراری | زنوکس وب",
    seoDescription:
      "خودکارسازی فاکتور، پیامک، گزارش و اتصال ابزارها؛ حذف کارهای تکراری و کاهش خطا با حفظ کنترل انسانی.",
  },
];

const DEFAULT_BY_ID = new Map(DEFAULT_SERVICES_CONTENT.map((service) => [service.id, service]));

function text(value: unknown, fallback: string): string {
  return typeof value === "string" && value.trim() ? value.trim() : fallback;
}

/** فقط تصویر آپلودی یا http(s) — هر مقدار دیگر خالی می‌شود */
function imageUrl(value: unknown): string {
  const raw = typeof value === "string" ? value.trim() : "";
  if (raw.startsWith("/uploads/") || /^https?:\/\//i.test(raw)) return raw;
  return "";
}

function positiveInt(value: unknown): number {
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) && n > 0 && n < 10000 ? Math.round(n) : 0;
}

/** فقط variantهای محلی آپلود؛ ورودی دستکاری‌شده یا آدرس بیرونی حذف می‌شود. */
function imageSrcSet(value: unknown): string {
  if (typeof value !== "string") return "";
  const entries: string[] = [];
  for (const part of value.split(",")) {
    const match = part.trim().match(/^\/uploads\/[A-Za-z0-9][A-Za-z0-9._-]*\.(?:webp|png|jpe?g|avif)\s+(\d{2,4})w$/i);
    if (!match) continue;
    const width = Number(match[1]);
    if (width < 100 || width > 4000) continue;
    entries.push(`${match[0].split(/\s+/)[0]} ${width}w`);
    if (entries.length >= 6) break;
  }
  return entries.join(", ");
}

function stringList(value: unknown, fallback: string[]): string[] {
  if (!Array.isArray(value)) return fallback;
  const items = value
    .map((item) => (typeof item === "string" ? item.trim() : ""))
    .filter(Boolean)
    .slice(0, 8);
  return items.length ? items : fallback;
}

function parseRows(value: unknown): Record<string, unknown>[] {
  let raw: unknown = value;
  if (typeof raw === "string") {
    try {
      raw = JSON.parse(raw);
    } catch {
      return [];
    }
  }
  if (raw && !Array.isArray(raw) && typeof raw === "object") {
    const items = (raw as Record<string, unknown>).items;
    if (Array.isArray(items)) raw = items;
  }
  if (!Array.isArray(raw)) return [];
  return raw.filter((row): row is Record<string, unknown> => Boolean(row) && typeof row === "object" && !Array.isArray(row));
}

/**
 * پارسر مقاوم: همیشه پنج خدمت با ترتیب ثابت برمی‌گرداند. رکورد ناقص/خراب
 * با پیش‌فرض همان id پر می‌شود و هرگز throw نمی‌کند.
 */
export function parseServicesContent(value: unknown): ServiceContent[] {
  const rows = parseRows(value);
  const byId = new Map<string, Record<string, unknown>>();
  for (const row of rows) {
    const id = typeof row.id === "string" ? row.id.trim() : "";
    if (id && DEFAULT_BY_ID.has(id) && !byId.has(id)) byId.set(id, row);
  }
  return DEFAULT_SERVICES_CONTENT.map((def) => {
    const row = byId.get(def.id) ?? {};
    return {
      id: def.id,
      title: text(row.title, def.title),
      summary: text(row.summary, def.summary),
      icon: text(row.icon, def.icon).slice(0, 64),
      details: text(row.details, def.details),
      highlights: stringList(row.highlights, def.highlights),
      image: imageUrl(row.image),
      imageAlt: text(row.imageAlt, def.imageAlt),
      imageSrcSet: imageSrcSet(row.imageSrcSet),
      imageWidth: positiveInt(row.imageWidth),
      imageHeight: positiveInt(row.imageHeight),
      seoTitle: text(row.seoTitle, def.seoTitle),
      seoDescription: text(row.seoDescription, def.seoDescription),
    };
  });
}

/** لوگوهای همکاران — فقط آدرس معتبر، بدون تکرار، حداکثر ۲۴ برند. */
export function parsePartnerLogos(value: unknown): PartnerLogo[] {
  let raw: unknown = value;
  if (typeof raw === "string") {
    try {
      raw = JSON.parse(raw);
    } catch {
      raw = String(raw).split(String.fromCharCode(10)).map((url) => ({ url, alt: "" }));
    }
  }
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const logos: PartnerLogo[] = [];
  for (const item of raw) {
    const row = typeof item === "string" ? { url: item, alt: "" } : item && typeof item === "object" ? (item as Record<string, unknown>) : null;
    if (!row) continue;
    const url = imageUrl(row.url ?? row.image);
    if (!url || seen.has(url)) continue;
    seen.add(url);
    logos.push({
      url,
      alt: text(row.alt ?? row.caption ?? row.name, "").slice(0, 120),
    });
    if (logos.length >= 24) break;
  }
  return logos;
}
