/**
 * محتوای صفحه‌های «درباره» و «تعرفه» — این دور
 *
 * چرا این فایل؟ طبق قاعده‌ی پروژه، هر متن قابل‌تغییر باید از دیتابیس بیاید،
 * ولی متن بدنه‌ی این دو صفحه در JSX هاردکد شده بود؛ یعنی مالک برای یک اصلاح
 * جمله باید کد و دیپلوی می‌خواست. حالا همان متن‌ها «پیش‌فرض» هستند و از پنل
 * تنظیمات → تب «درباره و تعرفه» قابل ویرایش‌اند.
 *
 * پارسرها مقاوم‌اند: هر فیلد نامعتبر/خالی به پیش‌فرض همان فیلد برمی‌گردد تا
 * یک ذخیره‌ی ناقص، صفحه را خالی نکند. هیچ عدد/آمار/ادعای ساختگی هم اضافه
 * نمی‌شود؛ متن پیش‌فرض عیناً همان متن امروز سایت است.
 */

export type ContentStep = { title: string; text: string };

export type AboutContent = {
  eyebrow: string;
  title: string;
  lead: string;
  whyTitle: string;
  whyHeading: string;
  whyParagraphs: string[];
  methodTitle: string;
  methodSubtitle: string;
  method: ContentStep[];
  principlesTitle: string;
  principles: string[];
  ctaText: string;
  ctaLink: string;
};

export type PricingContent = {
  eyebrow: string;
  title: string;
  lead: string;
  whyTitle: string;
  whyHeading: string;
  whyParagraphs: string[];
  factorsTitle: string;
  factorsSubtitle: string;
  includedTitle: string;
  includedSubtitle: string;
  included: string[];
  ctaText: string;
  ctaLink: string;
};

export const DEFAULT_ABOUT_CONTENT: AboutContent = {
  eyebrow: "درباره ما",
  title: "تیم زنوکس وب؛ ساخت، رشد و نگهداری حضور آنلاین کسب‌وکار شما",
  lead:
    "زنوکس وب یک تیم دیجیتال چندخدمتی است: از طراحی و توسعه‌ی وب‌سایت تا سئو، هویت بصری، اتوماسیون و پشتیبانی. این صفحه درباره‌ی «روش کار» است، نه فهرست ادعاهای اثبات‌نشده.",
  whyTitle: "۰۱ — چرا یک تیم",
  whyHeading: "خدمات جدا، نتیجه‌ی یکپارچه",
  whyParagraphs: [
    "مشکل رایج این است که سایت را یک نفر می‌سازد، محتوا را تیم دیگری می‌نویسد و نگهداری به شخص سومی می‌رسد؛ نتیجه، تصمیم‌های متناقض و هزینه‌ی تکراری است. وقتی این حلقه‌ها کنار هم باشند، ساختار سئو در طراحی دیده می‌شود، هویت بصری در سایت و بنر یکی می‌ماند و نگهداری از همان معماری شروع می‌شود.",
    "ما ادعا نمی‌کنیم بزرگ‌ترین تیم ایران هستیم و تعداد اعضا، مدرک یا سابقه‌ای که قابل اثبات نباشد منتشر نمی‌کنیم. چیزی که می‌توانید بسنجید، خروجی کار و شفافیت فرایند است.",
  ],
  methodTitle: "روش کار",
  methodSubtitle: "چهار مرحله‌ی ثابت، با خروجی مشخص در هر مرحله.",
  method: [
    {
      title: "کشف نیاز",
      text: "قبل از پیشنهاد راه‌حل، مخاطب، هدف تجاری و محدودیت‌ها را می‌پرسیم. اگر پروژه به این خدمت نیاز نداشته باشد، همان را می‌گوییم.",
    },
    {
      title: "نقشه و برآورد",
      text: "محدوده، مراحل، تحویل‌دادنی‌ها و عوامل قیمت مکتوب می‌شود. عدد بدون دیدن محدوده اعلام نمی‌کنیم.",
    },
    {
      title: "اجرای مرحله‌ای",
      text: "هر مرحله خروجی قابل‌بررسی دارد و قبل از مرحله‌ی بعد تأیید می‌شود؛ تغییر مسیر در میانه کار هزینه‌ی پنهان نمی‌سازد.",
    },
    {
      title: "تحویل و انتقال",
      text: "کد، دیتابیس و مستندات در اختیار مشتری می‌ماند. تحویل بدون وابستگی به تیم ما انجام می‌شود.",
    },
  ],
  principlesTitle: "اصولی که کنار نمی‌گذاریم",
  principles: [
    "هیچ رتبه، فروش یا بازه‌ی زمانی‌ای که قابل تضمین نیست، وعده داده نمی‌شود.",
    "آمار، رضایت‌نامه یا نمونه‌کار بدون سند منتشر نمی‌شود.",
    "تغییرات فنی با تست و نقطه‌ی بازگشت انجام می‌شود.",
    "داده‌ی مشتری و دسترسی‌ها فقط در محدوده‌ی همان پروژه استفاده می‌شود.",
  ],
  ctaText: "درخواست مشاوره رایگان",
  ctaLink: "/consultation",
};

export const DEFAULT_PRICING_CONTENT: PricingContent = {
  eyebrow: "تعرفه",
  title: "قیمت پروژه به چه چیزی بستگی دارد؟",
  lead:
    "هیچ عددی که با محدوده‌ی واقعی پروژه نخواند، این‌جا نمی‌نویسیم. به‌جای قیمت ساختگی، عواملی را می‌بینید که واقعاً هزینه و زمان را تعیین می‌کنند؛ بعد برآورد اختصاصی می‌گیرید.",
  whyTitle: "۰۱ — چرا عدد ثابت نیست",
  whyHeading: "یک قیمت برای همه، یعنی هیچ‌کس قیمت درست ندارد",
  whyParagraphs: [
    "دو سایت شرکتی با ده صفحه می‌توانند نیاز کاملاً متفاوتی داشته باشند: یکی فقط معرفی خدمات است و دیگری به پنل محتوا، فرم پیگیری و اتصال به سامانه‌ی داخلی نیاز دارد. عددی که بدون دیدن این تفاوت‌ها اعلام شود، یا گران است یا ناقص.",
    "برآورد ما بعد از یک جلسه‌ی کوتاه و مشخص‌شدن محدوده ارائه می‌شود: فهرست کارها، تحویل‌دادنی‌ها، زمان‌بندی وابسته به تأمین محتوا و هزینه‌ی هر بخش. اگر بخشی خارج از توان یا نیاز شما باشد، همان‌جا حذف می‌شود.",
  ],
  factorsTitle: "عوامل قیمت به تفکیک خدمت",
  factorsSubtitle: "هر خدمت صفحه‌ی مستقل با محدوده و همین عوامل دارد.",
  includedTitle: "چه چیزی قیمت را بالا نمی‌برد",
  includedSubtitle: "این‌ها را به‌عنوان هزینه‌ی پنهان اضافه نمی‌کنیم.",
  included: [
    "مشاوره‌ی اولیه و بررسی محدوده",
    "توضیح فنی تصمیم‌ها به زبان ساده",
    "تحویل کد و مستندات (بدون قفل اختصاصی)",
    "اعلام صریح کارهای خارج از محدوده قبل از شروع",
  ],
  ctaText: "درخواست برآورد اختصاصی",
  ctaLink: "/consultation",
};

function asText(value: unknown, fallback: string, max = 400): string {
  if (typeof value !== "string") return fallback;
  const text = value.trim();
  if (!text) return fallback;
  return text.slice(0, max);
}

function asLines(value: unknown, fallback: string[], maxItems = 12): string[] {
  const raw = Array.isArray(value)
    ? value.filter((item): item is string => typeof item === "string")
    : typeof value === "string"
      ? value.split("\n")
      : [];
  const items = raw.map((item) => item.trim()).filter(Boolean).slice(0, maxItems);
  return items.length > 0 ? items : fallback;
}

function asSteps(value: unknown, fallback: ContentStep[], maxItems = 8): ContentStep[] {
  if (!Array.isArray(value)) return fallback;
  const items: ContentStep[] = [];
  for (const row of value) {
    if (!row || typeof row !== "object" || Array.isArray(row)) continue;
    const entry = row as Record<string, unknown>;
    const title = typeof entry.title === "string" ? entry.title.trim() : "";
    const text = typeof entry.text === "string" ? entry.text.trim() : "";
    if (!title || !text) continue;
    items.push({ title: title.slice(0, 120), text: text.slice(0, 600) });
    if (items.length >= maxItems) break;
  }
  return items.length > 0 ? items : fallback;
}

/** پارسر مقاوم محتوای «درباره» — ورودی نامعتبر → پیش‌فرض همان فیلد. */
export function parseAboutContent(value: unknown): AboutContent {
  if (!value || typeof value !== "object" || Array.isArray(value)) return DEFAULT_ABOUT_CONTENT;
  const raw = value as Record<string, unknown>;
  const def = DEFAULT_ABOUT_CONTENT;
  return {
    eyebrow: asText(raw.eyebrow, def.eyebrow, 60),
    title: asText(raw.title, def.title, 200),
    lead: asText(raw.lead, def.lead, 600),
    whyTitle: asText(raw.whyTitle, def.whyTitle, 80),
    whyHeading: asText(raw.whyHeading, def.whyHeading, 160),
    whyParagraphs: asLines(raw.whyParagraphs, def.whyParagraphs, 6),
    methodTitle: asText(raw.methodTitle, def.methodTitle, 80),
    methodSubtitle: asText(raw.methodSubtitle, def.methodSubtitle, 200),
    method: asSteps(raw.method, def.method),
    principlesTitle: asText(raw.principlesTitle, def.principlesTitle, 80),
    principles: asLines(raw.principles, def.principles, 10),
    ctaText: asText(raw.ctaText, def.ctaText, 60),
    ctaLink: asText(raw.ctaLink, def.ctaLink, 200),
  };
}

/** پارسر مقاوم محتوای «تعرفه». */
export function parsePricingContent(value: unknown): PricingContent {
  if (!value || typeof value !== "object" || Array.isArray(value)) return DEFAULT_PRICING_CONTENT;
  const raw = value as Record<string, unknown>;
  const def = DEFAULT_PRICING_CONTENT;
  return {
    eyebrow: asText(raw.eyebrow, def.eyebrow, 60),
    title: asText(raw.title, def.title, 200),
    lead: asText(raw.lead, def.lead, 600),
    whyTitle: asText(raw.whyTitle, def.whyTitle, 80),
    whyHeading: asText(raw.whyHeading, def.whyHeading, 160),
    whyParagraphs: asLines(raw.whyParagraphs, def.whyParagraphs, 6),
    factorsTitle: asText(raw.factorsTitle, def.factorsTitle, 80),
    factorsSubtitle: asText(raw.factorsSubtitle, def.factorsSubtitle, 200),
    includedTitle: asText(raw.includedTitle, def.includedTitle, 80),
    includedSubtitle: asText(raw.includedSubtitle, def.includedSubtitle, 200),
    included: asLines(raw.included, def.included, 10),
    ctaText: asText(raw.ctaText, def.ctaText, 60),
    ctaLink: asText(raw.ctaLink, def.ctaLink, 200),
  };
}

/**
 * سریال‌سازی برای فرم پنل: فیلدهای چندخطی به متن ساده تبدیل می‌شوند تا
 * ادیتور ساده بماند (هر خط = یک آیتم؛ مراحل = «عنوان | متن»).
 */
export function stepsToLines(steps: ContentStep[]): string {
  return steps.map((step) => `${step.title} | ${step.text}`).join("\n");
}

export function linesToSteps(value: string, fallback: ContentStep[] = []): ContentStep[] {
  const rows = value
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const [title, ...rest] = line.split("|");
      return { title: (title ?? "").trim(), text: rest.join("|").trim() };
    })
    .filter((row) => row.title && row.text);
  return rows.length > 0 ? rows : fallback;
}
