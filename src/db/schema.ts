import {
  type AnyPgColumn,
  bigint,
  boolean,
  customType,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
// تایپ‌های خالص (بدون وابستگی به دیتابیس) — برای ستون‌های jsonb نسخه ۲.۱۰.
// این دو فایل عمداً هیچ import‌ای از دیتابیس ندارند تا حلقه ایجاد نشود.
import type { BlogBlock } from "@/lib/blog-blocks";
import type { PageCopy } from "@/lib/site-copy";
import type { SeoKeywordTarget, SeoPages } from "@/lib/seo-pages";
import type { SeoRobotsRules, SeoVerificationFile } from "@/lib/seo-config";
import type { PlatformContent } from "@/lib/platform-content";
// تایپ‌های خالص دسته‌بندی نمونه‌کارها و قواعد تگ خودکار (بدون import دیتابیس).
import type { PortfolioCategory, PortfolioTagRule } from "@/lib/portfolio-taxonomy";
// بلوک‌های توضیحات نمونه‌کار (تیتر/متن/لیست/نقل‌قول) — تایپ خالص، بدون دیتابیس.
import type { PortfolioBlock } from "@/lib/portfolio-blocks";
// محتوای قابل‌ویرایش صفحه‌ی خدمات و لوگوهای همکاران (نسخه ۳.۳.۱)
import type { PartnerLogo, ServiceContent } from "@/lib/services-content";
// محتوای صفحات تخصصی خدمات (نسخه ۴.۰.۰ — فاز ۱)
import type { ServicePage } from "@/lib/service-pages";

/**
 * متن پیش‌فرض قرارداد سفارش — فقط برای اولین نصب/مقدار اولیه‌ی ستون
 * site_settings.contract_text است؛ ادمین/مالک از پنل تنظیمات → تنظیمات سایت
 * آزادانه آن را جایگزین می‌کند. یک متن عمومی و محتاطانه است، نه مشاوره‌ی
 * حقوقی رسمی — پیشنهاد می‌شود قبل از استفاده‌ی واقعی توسط یک وکیل بازبینی شود.
 */
/**
 * ستون bytea برای نگه‌داری بایت‌های فایل‌های آپلودی داخل خود دیتابیس.
 *
 * drizzle-orm این نسخه (۰.۴۵) نوع آماده‌ی bytea ندارد؛ customType با
 * fromDriver صریح از تبدیل ناخواسته به رشته/هش و خرابی باینری جلوگیری می‌کند.
 * node-postgres مقدار bytea را به‌صورت Buffer برمی‌گرداند.
 */
const bytea = customType<{ data: Buffer; driverData: Buffer }>({
  dataType() {
    return "bytea";
  },
  toDriver(value: Buffer) {
    return value;
  },
  fromDriver(value: unknown) {
    if (Buffer.isBuffer(value)) return value;
    if (value instanceof Uint8Array) return Buffer.from(value);
    if (typeof value === "string") {
      // اگر درایور با تنظیم دیگری رشته‌ی hex برگرداند: "\\x89504e47..."
      if (value.startsWith("\\x")) return Buffer.from(value.slice(2), "hex");
      return Buffer.from(value, "utf8");
    }
    return Buffer.alloc(0);
  },
});

export const DEFAULT_CONTRACT_TEXT = `این قرارداد میان «زنوکس‌شاپ» (فروشنده/ارائه‌دهنده‌ی خدمت) و مشتری، برای سفارش ثبت‌شده در این صفحه منعقد می‌شود.

۱. موضوع قرارداد: طراحی، سفارشی‌سازی و/یا دیپلوی محصول انتخابی مشتری طبق مشخصات و قیمت درج‌شده در پیش‌فاکتور همین سفارش.
۲. مبلغ و پرداخت: مبلغ نهایی همان است که در بخش «مبلغ قابل پرداخت» این سفارش نمایش داده شده و شامل تمام هزینه‌های طراحی، سرور/دیپلوی (در صورت انتخاب) و خدمات اضافه‌ی انتخابی است.
۳. زمان تحویل: بازه‌ی تحویل پروژه ۱۰ تا ۲۱ روز کاری از تاریخ تایید قرارداد است و بسته به میزان سفارشی‌سازی درخواستی ممکن است با توافق طرفین متغیر باشد.
۴. تعهدات فروشنده: تحویل محصول طبق مشخصات توافق‌شده، در بازه‌ی زمانی اعلام‌شده، با کیفیت متعارف حرفه‌ای.
۵. تعهدات مشتری: پرداخت به‌موقع مبلغ سفارش، ارائه‌ی اطلاعات و محتوای لازم برای پیشبرد پروژه در صورت درخواست.
۶. انصراف و بازگشت وجه: طبق قوانین و رویه‌ی اعلام‌شده در سایت.
۷. با تایید این قرارداد، مشتری اعلام می‌کند مفاد فوق و جزئیات پیش‌فاکتور این سفارش را مطالعه کرده و می‌پذیرد.`;

export const users = pgTable("users", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  // نسخه ۳.۷ — پروفایل عمومی اعضای تیم.
  // اسم مستعار و تصویر/بیو/عنوان شغلی فقط برای نمایش در وبلاگ و پنل است؛
  // ایمیل و موبایل هرگز از این مسیر عمومی نمی‌شوند. خالی بودن nickname یعنی
  // همان name واقعی نمایش داده شود (displayName در lib/staff-profile.ts).
  nickname: text("nickname").notNull().default(""),
  jobTitle: text("job_title").notNull().default(""),
  bio: text("bio").notNull().default(""),
  avatar: text("avatar").notNull().default(""),
  // نسخه ۳.۶ — شماره موبایل اختیاری شد.
  //
  // چرا؟ ورود با گوگل (OAuth) در اولین ورود هیچ شماره‌ای ندارد؛ گوگل فقط
  // نام/ایمیل/تصویر می‌دهد. اگر این ستون NOT NULL می‌ماند، هر کاربر تازه‌ی
  // گوگل باید قبل از ساخت حساب یک شماره‌ی ساختگی می‌گرفت — که هم داده‌ی
  // بی‌معنا تولید می‌کرد و هم قید یکتایی را بی‌دلیل مصرف می‌کرد.
  // حالا حساب با phone = NULL ساخته می‌شود و کاربر در همان نشست به صفحه‌ی
  // /complete-phone هدایت می‌شود تا شماره‌اش را با کد پیامکی ثبت کند
  // (phoneVerified تا آن لحظه false است). PostgreSQL چند NULL را در قید
  // UNIQUE مجاز می‌داند، پس هیچ حسابی با حساب دیگر تعارض پیدا نمی‌کند.
  phone: text("phone").unique(),
  phoneVerified: boolean("phone_verified").notNull().default(false),
  // انصراف از پیامک تبلیغاتی — کاربر از /account آن را روشن/خاموش می‌کند و
  // resolveAudience این افراد را از کمپین‌های SMS کنار می‌گذارد. پیامک
  // تراکنشی (OTP/سفارش) تحت تأثیر نیست.
  smsMarketingOptOut: boolean("sms_marketing_opt_out").notNull().default(false),
  email: text("email").notNull().unique(),
  emailVerified: boolean("email_verified").notNull().default(false),
  passwordHash: text("password_hash"),
  role: text("role").notNull().default("CUSTOMER"), // OWNER | ADMIN | CUSTOMER
  // فقط برای role=ADMIN معنا دارد: کدام بخش‌های پنل در دسترس این ادمین است.
  // OWNER همیشه صرف‌نظر از این فیلد به همه‌چیز دسترسی کامل دارد. مقادیر ممکن
  // در src/lib/permissions.ts به‌عنوان AdminPermission تعریف شده‌اند (مثلا
  // "orders"، "support"، "templates" و ...). چهار بخش حساس‌تر (کاربران/ادمین‌ها،
  // مالی و درگاه، اطلاع‌رسانی، مدیریت سرورها) عمداً در این لیست قابل‌واگذاری
  // نیستند و همیشه فقط OWNER به آن‌ها دسترسی دارد — چون این بخش‌ها کنترل خودِ
  // دسترسی‌ها، پول، و زیرساخت را در دست می‌گیرند و واگذاری‌شان یعنی یک ادمین
  // می‌تواند عملاً خودش را OWNER کند یا پول را جابه‌جا کند.
  permissions: jsonb("permissions").notNull().default(sql`'[]'::jsonb`),
  isActive: boolean("is_active").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const otpCodes = pgTable("otp_codes", {
  id: text("id").primaryKey(),
  identifier: text("identifier").notNull(),
  channel: text("channel").notNull(), // PHONE | EMAIL
  // اگر این کد از طریق SendQuickOTP آموت صادر شده باشد (تولید/تایید کد سمت
  // آموت انجام می‌شود، نه اینجا)، code خالی می‌ماند و externalRef مقدار
  // OTPId بازگشتی آموت را نگه می‌دارد که برای تایید بعدی لازم است. برای
  // روش داخلی (HMAC) برعکس است: code پر است و externalRef خالی می‌ماند.
  code: text("code").notNull().default(""),
  externalProvider: text("external_provider"), // مثلا "AMOOT_QUICKOTP" — اگر null باشد یعنی روش داخلی
  externalRef: text("external_ref"),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  consumed: boolean("consumed").notNull().default(false),
  // تعداد تلاش‌های نادرست برای تایید این کد؛ برای جلوگیری از حدس‌زدن brute-force
  attempts: integer("attempts").notNull().default(0),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const templates = pgTable("templates", {
  id: text("id").primaryKey(),
  title: text("title").notNull(),
  slug: text("slug").notNull().unique(),
  description: text("description").notNull().default(""),
  basePrice: integer("base_price").notNull().default(0),
  demoUrl: text("demo_url").notNull().default(""),
  coverImage: text("cover_image").notNull().default(""),
  images: text("images").array().notNull().default(sql`ARRAY[]::text[]`),
  features: text("features").array().notNull().default(sql`ARRAY[]::text[]`),
  techStack: text("tech_stack").array().notNull().default(sql`ARRAY[]::text[]`),
  isActive: boolean("is_active").notNull().default(true),
  isFeatured: boolean("is_featured").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const blogPosts = pgTable("blog_posts", {
  id: text("id").primaryKey(),
  title: text("title").notNull(),
  slug: text("slug").notNull().unique(),
  // نسخه ۲.۱۰ — محتوای ماژولار (بلوک‌های متن/تیتر/عکس/گالری/ویدیو/دکمه...).
  // منبع اصلی رندر صفحه‌ی عمومی همین ستون است؛ اگر خالی باشد (مقاله‌های
  // قبل از این نسخه) همان رندر متنی قدیمی از `content` استفاده می‌شود.
  blocks: jsonb("blocks").$type<BlogBlock[]>().notNull().default(sql`'[]'::jsonb`),
  // متن ساده‌ی مشتق‌شده از بلوک‌ها — برای جست‌وجو/سئو/ابزارهای هوشمند و
  // سازگاری با هر جایی که فقط متن می‌خواهد (اکشن ذخیره خودش پرش می‌کند).
  content: text("content").notNull().default(""),
  excerpt: text("excerpt").notNull().default(""),
  coverImage: text("cover_image").notNull().default(""),
  seoTitle: text("seo_title").notNull().default(""),
  metaDescription: text("meta_description").notNull().default(""),
  keywords: text("keywords").array().notNull().default(sql`ARRAY[]::text[]`),
  // نسخه ۳.۷ — نویسنده از حساب کاربریِ لاگین‌شده خوانده می‌شود، نه از فیلد
  // متنی فرم. authorName عمداً به‌عنوان snapshot باقی می‌ماند: مقاله‌های قدیمی
  // که authorId ندارند نام خودشان را نگه می‌دارند و RSS/فهرست/سئو بدون join
  // سنگین به همین ستون تکیه می‌کنند. تغییر اسم مستعار، همین snapshot را برای
  // همه‌ی مقاله‌های همان authorId به‌روز می‌کند.
  authorId: text("author_id").references(() => users.id, { onDelete: "set null" }),
  authorName: text("author_name").notNull().default("مدیرعامل ZeNOxWeb"),
  // زمان تعلق امتیاز «انتشار مقاله» — یک‌بار برای هر مقاله؛ جلوگیری از امتیاز
  // تکراری با ویرایش/انتشار دوباره. null یعنی هنوز امتیاز نگرفته است.
  pointsAwardedAt: timestamp("points_awarded_at", { withTimezone: true }),
  isPublished: boolean("is_published").notNull().default(false),
  publishedAt: timestamp("published_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  // آخرین ویرایش — مبنای `lastmod` در سایتمپ و `dateModified` در JSON-LD.
  // قبلاً سایتمپ از createdAt استفاده می‌کرد و مقاله‌ی ویرایش‌شده «تازه» به نظر
  // نمی‌رسید؛ گوگل هم dateModified معتبر نداشت.
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const telegramBots = pgTable("telegram_bots", {
  id: text("id").primaryKey(),
  title: text("title").notNull(),
  slug: text("slug").notNull().unique(),
  description: text("description").notNull().default(""),
  basePrice: integer("base_price").notNull().default(0),
  coverImage: text("cover_image").notNull().default(""),
  images: text("images").array().notNull().default(sql`ARRAY[]::text[]`),
  features: text("features").array().notNull().default(sql`ARRAY[]::text[]`),
  techStack: text("tech_stack").array().notNull().default(sql`ARRAY[]::text[]`),
  demoUrl: text("demo_url").notNull().default(""), // لینک دمو ربات (مثلا @nameOfBot در تلگرام)
  isActive: boolean("is_active").notNull().default(true),
  isFeatured: boolean("is_featured").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

// --- خدمات اضافه‌ی قابل‌انتخاب کنار سفارش (مثلا «سئوی حرفه‌ای»، «دیپلوی») ---
// این‌ها یک‌بار پرداخت‌شونده‌اند و می‌توانند هم روی نمونه‌کار سایت و هم روی
// ربات تلگرامی قابل‌انتخاب باشند (targetProductTypes).
// (نسخه ۲.۲.۰ — پلن‌های هاستینگ/سرور به‌کلی حذف شدند؛ نام پلن/سرور سفارش‌های
// قدیمی به‌صورت snapshot متنی در خود orders.hostingPlanName/serverName کپی شده
// است تا تاریخچه فاکتورها سالم بماند.)
// مالک/ادمین با دسترسی "templates" یا "telegram_bots" این‌ها را از پنل تعریف
// می‌کند؛ مشتری در صفحه‌ی هر محصول می‌تواند با تیک‌زدن، هرکدام را به سبد
// اضافه کند.
export const addonServices = pgTable("addon_services", {
  id: text("id").primaryKey(),
  title: text("title").notNull(),
  // توضیح کوتاه — همان‌جایی که در فرم ثبت سفارش (ProductAddToCart) کنار چک‌باکس هر خدمت نشان داده می‌شود
  description: text("description").notNull().default(""),
  // توضیح کامل — فقط در بخش «خدمات زنوکس» صفحه‌ی اصلی نمایش داده می‌شود؛ اگر خالی باشد همان description کوتاه به‌جایش نشان داده می‌شود
  fullDescription: text("full_description").notNull().default(""),
  price: integer("price").notNull().default(0),
  // این خدمت روی کدام نوع محصول قابل‌نمایش است — می‌تواند هم‌زمان روی هر دو باشد
  targetProductTypes: text("target_product_types").array().notNull().default(sql`ARRAY['TEMPLATE','TELEGRAM_BOT']::text[]`),
  // شرطی‌سازی: اگر مشتری این خدمت را انتخاب کند، کدام خدمات دیگر دیگر قابل‌انتخاب نیستند
  // (مثلا انتخاب «دیپلوی روی سرور شما» می‌تواند «میزبانی ما» را غیرفعال کند). آرایه‌ای از id این جدول.
  excludesAddonServiceIds: text("excludes_addon_service_ids").array().notNull().default(sql`ARRAY[]::text[]`),
  // اگر true باشد، خرید این خدمت روی یک سفارش باعث می‌شود ادمین بتواند برای
  // همان سفارش یک «پروژه‌ی سئو» با Milestone قابل‌پیگیری بسازد (فاز ۴).
  // چون addonServices فیلد دسته‌بندی ندارد، این پرچم صریح تنها راه تشخیص
  // «این خدمت همان خدمت سئو است» است — دقیقاً هم‌الگو با تصمیم قبلی پروژه
  // برای هزینه‌ی دیپلوی (که هم به‌جای حدس از روی عنوان، یک منبع صریح دارد).
  isSeoService: boolean("is_seo_service").notNull().default(false),
  sortOrder: integer("sort_order").notNull().default(0),
  isActive: boolean("is_active").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const orders = pgTable("orders", {
  id: text("id").primaryKey(),
  customerId: text("customer_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  // نوع محصول سفارش‌داده‌شده: قالب سایت، ربات تلگرامی آماده، یا فقط سرویس دیپلوی
  // (مشتری فایل/پروژه‌ی آماده‌ی خودش را می‌دهد و فقط هزینه‌ی دیپلوی را پرداخت می‌کند)
  productType: text("product_type").notNull().default("TEMPLATE"), // TEMPLATE | TELEGRAM_BOT | DEPLOYMENT_ONLY
  templateId: text("template_id").references(() => templates.id),
  telegramBotId: text("telegram_bot_id").references(() => telegramBots.id),
  // نام پلن/سرور سفارش‌های قدیمی — snapshot متنی که در migration ۲.۲.۰ از
  // جدول‌های حذف‌شده‌ی hosting_plans/servers کپی شد (فقط برای نمایش تاریخچه).
  hostingPlanName: text("hosting_plan_name").notNull().default(""),
  serverName: text("server_name").notNull().default(""),
  customizationNotes: text("customization_notes").notNull().default(""),
  quotedDesignPrice: integer("quoted_design_price"),
  hostingPrice: integer("hosting_price").notNull().default(0),
  adminNote: text("admin_note"),
  totalPrice: integer("total_price"),
  status: text("status").notNull().default("AWAITING_QUOTE"),
  domain: text("domain"),
  serverInfo: text("server_info"),
  paymentRefId: text("payment_ref_id"),
  // سفارش دیپلوی: آیا میزبانی/دیپلوی را ما انجام می‌دهیم یا مشتری روی هاست خودش
  // دیپلوی می‌خواهد. (نسخه ۲.۲.۰ — جدول servers حذف شد؛ serverName فقط
  // snapshot متنی سفارش‌های قدیمی است.)
  serverChoice: text("server_choice").notNull().default("OURS"), // OURS | CUSTOMER_OWN
  customerServerNotes: text("customer_server_notes").notNull().default(""),
  // هزینه‌ی دیپلوی/راه‌اندازی روی سرور — برای سفارش‌های DEPLOYMENT_ONLY
  // به‌صورت خودکار از تنظیمات سایت محاسبه می‌شود؛ برای سفارش‌های TEMPLATE،
  // کارشناس هنگام صدور پیش‌فاکتور این مبلغ را به‌صورت دستی برای همان سفارش
  // مشخص تعیین می‌کند (چون بسته به سفارشی‌سازی‌ها متفاوت است). اگر مشتری در
  // سبد خرید گزینه‌ی «سرور/دیپلوی نمی‌خواهم» را زده باشد، این مقدار صفر
  // می‌ماند و از او دریافت نمی‌شود.
  deploymentFee: integer("deployment_fee"),
  // مجموع قیمت خدمات اضافه‌ی انتخاب‌شده (جزئیات هرکدام در جدول
  // orderAddonServices) — نگه‌داشتن این مجموع این‌جا محاسبه‌ی قیمت نهایی
  // سفارش (در صدور پیش‌فاکتور) را ساده نگه می‌دارد، بدون نیاز به join در هر جا.
  addonServicesTotal: integer("addon_services_total").notNull().default(0),
  // تخفیف اعمال‌شده از یک کد تخفیف (فقط منبع فعلی‌اش کدهای بازخرید امتیاز
  // است) — همیشه از totalPrice نهایی کم می‌شود، در لحظه‌ی تایید سفارش توسط
  // مشتری (نه در صدور پیش‌فاکتور) تا مبلغ واقعی پرداختی هیچ‌وقت اشتباه
  // محاسبه نشود؛ discountAmount مستقل نگه‌داشته شده (به‌جای کم‌کردن مستقیم
  // از totalPrice) تا در تاریخچه‌ی سفارش همیشه معلوم باشد چقدر تخفیف خورده.
  discountAmount: integer("discount_amount").notNull().default(0),
  appliedDiscountCodeId: text("applied_discount_code_id").references((): AnyPgColumn => discountCodes.id, { onDelete: "set null" }),
  // فایل پروژه‌ای که مشتری برای دیپلوی آپلود کرده (زیپ کد/سایت آماده‌ی خودش)
  customerProjectFileName: text("customer_project_file_name"),
  customerProjectStoredName: text("customer_project_stored_name"),
  // فایل نهایی تحویلی (زیپ سایت/ربات) — روی فایل‌سیستم خصوصی سرور، فقط با
  // احراز هویت مشتری صاحب سفارش قابل دانلود است (هرگز از مسیر public سرو نمی‌شود)
  deliverableFileName: text("deliverable_file_name"),
  deliverableStoredName: text("deliverable_stored_name"),
  deliverableUploadedAt: timestamp("deliverable_uploaded_at", { withTimezone: true }),
  quotedAt: timestamp("quoted_at", { withTimezone: true }),
  approvedAt: timestamp("approved_at", { withTimezone: true }),
  // زمان تایید صریح قرارداد توسط مشتری (تیک «قرارداد را خواندم و می‌پذیرم»)؛
  // تا خالی است پرداخت مجاز نیست — چه در UI (دکمه غیرفعال) و چه در
  // payOrderAction (چک سخت‌گیرانه‌ی سمت سرور، نه فقط رابط کاربری).
  contractAcceptedAt: timestamp("contract_accepted_at", { withTimezone: true }),
  paidAt: timestamp("paid_at", { withTimezone: true }),
  deliveredAt: timestamp("delivered_at", { withTimezone: true }),
  // نسخه ۳.۲.۲ — بایگانی از «لیست فروش». بایگانی هیچ چیزی را حذف نمی‌کند و
  // برای مشتری/گزارش‌ها نامرئی نیست؛ فقط ردیف از صف روزمره‌ی فروش کنار می‌رود
  // و با دکمه‌ی «بازگرداندن» برمی‌گردد (تصمیم مالک).
  archivedAt: timestamp("archived_at", { withTimezone: true }),
  // --- افزوده‌شده برای ماژول CRM ---
  // تاریخ انقضای سرویس فروخته‌شده (دامنه/هاستینگ) — برای محاسبه‌ی یادآوری
  // تمدید در پنل CRM (۱۴ روز و ۳ روز قبل از این تاریخ اعلان صادر می‌شود).
  // فقط برای سفارش‌هایی پر می‌شود که هاستینگ/دامنه دارند؛ برای بقیه خالی
  // می‌ماند و در محاسبه‌ی یادآوری نادیده گرفته می‌شود.
  expiresAt: timestamp("expires_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

// --- خدمات اضافه‌ی انتخاب‌شده روی یک سفارش مشخص ---
// price این‌جا یک snapshot از قیمت addonServices در لحظه‌ی ثبت سفارش است، نه
// یک ارجاع زنده — چون اگر بعداً ادمین قیمت خدمت را تغییر دهد، نباید قیمت
// سفارش‌های قدیمی که قبلاً پرداخت شده‌اند عوض شود.
export const orderAddonServices = pgTable("order_addon_services", {
  id: text("id").primaryKey(),
  orderId: text("order_id")
    .notNull()
    .references(() => orders.id, { onDelete: "cascade" }),
  addonServiceId: text("addon_service_id").references(() => addonServices.id, { onDelete: "set null" }),
  title: text("title").notNull(),
  price: integer("price").notNull().default(0),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

// --- پروژه‌ی سئو ---
// هر پروژه به یک ردیف مشخص از orderAddonServices وصل است (نه به کل سفارش)
// چون یک سفارش می‌تواند چند خدمت اضافه داشته باشد ولی فقط همان خدمتی که
// isSeoService=true دارد باید پروژه‌ی قابل‌پیگیری بسازد. ساخت پروژه دستی
// توسط ادمین انجام می‌شود (وقتی کار واقعاً شروع می‌شود)، نه خودکار در لحظه‌ی
// خرید — چون شروع کار سئو معمولاً با یک هماهنگی اولیه با مشتری است.
export const seoProjects = pgTable(
  "seo_projects",
  {
    id: text("id").primaryKey(),
    orderAddonServiceId: text("order_addon_service_id")
      .notNull()
      .unique()
      .references(() => orderAddonServices.id, { onDelete: "cascade" }),
    orderId: text("order_id")
      .notNull()
      .references(() => orders.id, { onDelete: "cascade" }),
    customerId: text("customer_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    targetUrl: text("target_url").notNull().default(""),
    // کلمات کلیدی هدف — به‌صورت آرایه چون معمولاً چند کلمه‌ی کلیدی هم‌زمان هدف پروژه هستند
    targetKeywords: text("target_keywords").array().notNull().default(sql`ARRAY[]::text[]`),
    // ACTIVE | PAUSED | COMPLETED | CANCELLED
    status: text("status").notNull().default("ACTIVE"),
    startedAt: timestamp("started_at", { withTimezone: true }).notNull().defaultNow(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("seo_projects_customer_id_idx").on(t.customerId), index("seo_projects_order_id_idx").on(t.orderId)],
);

// --- Milestone های پروژه‌ی سئو ---
// درصد پیشرفت (Progress Bar در پنل کاربری) از نسبت تعداد Milestone
// تکمیل‌شده به کل محاسبه می‌شود، نه یک عدد جدا ذخیره‌شده — تا هیچ‌وقت این
// دو از هم عقب نیفتند.
export const seoMilestones = pgTable(
  "seo_milestones",
  {
    id: text("id").primaryKey(),
    seoProjectId: text("seo_project_id")
      .notNull()
      .references(() => seoProjects.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    description: text("description").notNull().default(""),
    sortOrder: integer("sort_order").notNull().default(0),
    isCompleted: boolean("is_completed").notNull().default(false),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("seo_milestones_project_id_idx").on(t.seoProjectId)],
);

// --- گزارش هفتگی/دوره‌ای پروژه‌ی سئو ---
// جدا از Milestone نگه داشته شده چون ماهیت متفاوتی دارد: Milestone یک
// checklist یک‌باره است (هر آیتم یک‌بار تیک می‌خورد)، ولی گزارش یک لاگ
// append-only دوره‌ای است (هر هفته یک گزارش جدید اضافه می‌شود، گزارش‌های
// قبلی هرگز ویرایش/حذف نمی‌شوند) — دقیقاً هم‌الگو با orderEvents.
export const seoReports = pgTable(
  "seo_reports",
  {
    id: text("id").primaryKey(),
    seoProjectId: text("seo_project_id")
      .notNull()
      .references(() => seoProjects.id, { onDelete: "cascade" }),
    summary: text("summary").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("seo_reports_project_id_idx").on(t.seoProjectId)],
);

/**
 * ریدایرکت‌های مدیریت‌شده از پنل سئو — نسخه ۳.۳
 *
 * جدول جدا (نه jsonb داخل site_settings) چون هر قاعده یک رکورد مستقل با
 * یکتایی مسیر مبدأ است؛ ذخیره‌ی هم‌زمان چند ادمین ردیف‌های همدیگر را بازنویسی
 * نمی‌کند و proxy می‌تواند فقط ردیف‌های فعال را سبک بخواند.
 */
export const seoRedirects = pgTable("seo_redirects", {
  id: text("id").primaryKey(),
  fromPath: text("from_path").notNull().unique(),
  toPath: text("to_path").notNull(),
  statusCode: integer("status_code").notNull().default(301),
  enabled: boolean("enabled").notNull().default(true),
  note: text("note").notNull().default(""),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

// --- امتیاز وفاداری ---
// هر ردیف یک رویداد است (کسب یا مصرف)، نه یک شمارنده‌ی تجمعی — دقیقاً
// هم‌الگو با orderEvents/taskActivityLogs. موجودی فعلی امتیاز کاربر از
// SUM همین جدول محاسبه می‌شود، پس هیچ‌وقت با «موجودی واقعی» عقب نمی‌افتد.
export const loyaltyPoints = pgTable(
  "loyalty_points",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    // مثبت = کسب امتیاز (خرید، معرفی موفق)، منفی = مصرف امتیاز (بازخرید جایزه)
    points: integer("points").notNull(),
    // EARNED_ORDER | EARNED_REFERRAL | REDEEMED_REWARD | ADMIN_ADJUST
    reason: text("reason").notNull(),
    orderId: text("order_id").references(() => orders.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("loyalty_points_user_id_idx").on(t.userId)],
);

// --- کاتالوگ جوایز باشگاه مشتریان ---
// هر جایزه یکی از سه نوع را دارد؛ فقط فیلد متناظر با همان نوع معنا دارد
// (مثلاً برای FREE_SERVICE، percentValue/amountValue نادیده گرفته می‌شوند).
// این الگو (چند نوع در یک جدول با فیلدهای اختیاری) ساده‌تر از سه جدول جدا
// است و چون تفاوت واقعی بین انواع فقط در «نحوه‌ی محاسبه‌ی تخفیف» است، نه
// در روابط یا چرخه‌ی حیات، جدول واحد منطقی‌تر بود.
export const loyaltyRewards = pgTable("loyalty_rewards", {
  id: text("id").primaryKey(),
  title: text("title").notNull(),
  description: text("description").notNull().default(""),
  pointsCost: integer("points_cost").notNull(),
  // PERCENT_DISCOUNT | FIXED_DISCOUNT | FREE_SERVICE
  rewardType: text("reward_type").notNull(),
  percentValue: integer("percent_value"), // فقط برای PERCENT_DISCOUNT (مثلا 10 یعنی ۱۰٪)
  amountValue: integer("amount_value"), // فقط برای FIXED_DISCOUNT (تومان)
  freeServiceLabel: text("free_service_label"), // فقط برای FREE_SERVICE — توضیح متنی برای پشتیبانی
  isActive: boolean("is_active").notNull().default(true),
  sortOrder: integer("sort_order").notNull().default(0),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

// --- بازخرید جایزه توسط مشتری ---
// وقتی مشتری جایزه‌ای را بازخرید می‌کند، یک ردیف این‌جا و هم‌زمان یک ردیف
// منفی در loyaltyPoints ثبت می‌شود (کسر امتیاز)، و اگر نوع جایزه تخفیفی
// باشد یک discountCode هم صادر می‌شود (رابطه‌ی یک‌به‌یک، کد فقط برای همین
// بازخرید معتبر است). برای FREE_SERVICE کد صادر نمی‌شود — پشتیبانی مستقیم
// با دیدن همین ردیف در پنل ادمین، خدمت را دستی برای مشتری فعال می‌کند.
export const loyaltyRedemptions = pgTable(
  "loyalty_redemptions",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    rewardId: text("reward_id")
      .notNull()
      .references(() => loyaltyRewards.id, { onDelete: "restrict" }),
    // اسنپ‌شات از جایزه در لحظه‌ی بازخرید — تا اگر ادمین بعداً جایزه را
    // ویرایش/حذف کند، تاریخچه‌ی بازخرید مشتری تغییر نکند.
    rewardTitleSnapshot: text("reward_title_snapshot").notNull(),
    pointsCostSnapshot: integer("points_cost_snapshot").notNull(),
    // PENDING (برای FREE_SERVICE تا وقتی ادمین دستی انجامش دهد) | FULFILLED | CANCELLED
    status: text("status").notNull().default("PENDING"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("loyalty_redemptions_user_id_idx").on(t.userId)],
);

// --- کدهای تخفیف ---
// عمومی‌تر از فقط «بازخرید جایزه» طراحی شده — sourceType مشخص می‌کند این
// کد از کجا آمده (فعلاً فقط LOYALTY_REDEMPTION، ولی جدول طوری است که بعداً
// کد تخفیف دستی ادمین هم بدون تغییر Schema قابل‌افزودن است). هر کد فقط
// یک‌بار و فقط توسط همان کاربر قابل‌استفاده است.
export const discountCodes = pgTable(
  "discount_codes",
  {
    id: text("id").primaryKey(),
    code: text("code").notNull().unique(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    // PERCENT | FIXED — نوع محاسبه، مستقل از این‌که منبعش چه بود
    discountType: text("discount_type").notNull(),
    percentValue: integer("percent_value"),
    amountValue: integer("amount_value"),
    sourceType: text("source_type").notNull().default("LOYALTY_REDEMPTION"),
    sourceRedemptionId: text("source_redemption_id").references(() => loyaltyRedemptions.id, { onDelete: "set null" }),
    isUsed: boolean("is_used").notNull().default(false),
    usedOnOrderId: text("used_on_order_id").references((): AnyPgColumn => orders.id, { onDelete: "set null" }),
    usedAt: timestamp("used_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("discount_codes_user_id_idx").on(t.userId)],
);

// --- معرفی (Referral) ---
// referredUserId یکتاست چون هر کاربر فقط می‌تواند یک‌بار و توسط یک نفر
// معرفی شده باشد (اولین کسی که کد را استفاده کرد، برای همیشه معرف اوست).
export const referrals = pgTable(
  "referrals",
  {
    id: text("id").primaryKey(),
    referrerId: text("referrer_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    referredUserId: text("referred_user_id")
      .notNull()
      .unique()
      .references(() => users.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("referrals_referrer_id_idx").on(t.referrerId)],
);

export const transactions = pgTable("transactions", {
  id: text("id").primaryKey(),
  // نسخه ۲.۹ — nullable شد: تراکنش می‌تواند متعلق به پرداخت یک فاکتور/قسط
  // قرارداد باشد که هنوز سفارشی برایش ساخته نشده. رکوردهای قدیمی همگی
  // order_id پر دارند، پس DROP NOT NULL هیچ داده‌ای را خراب نمی‌کند.
  orderId: text("order_id").references(() => orders.id, { onDelete: "cascade" }),
  invoiceId: text("invoice_id").references((): AnyPgColumn => invoices.id, { onDelete: "cascade" }),
  gateway: text("gateway").notNull().default("MOCK"),
  amount: integer("amount").notNull(),
  status: text("status").notNull().default("PENDING"), // PENDING | SUCCESS | FAILED
  refId: text("ref_id"),
  authority: text("authority"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const siteVisits = pgTable("site_visits", {
  id: text("id").primaryKey(),
  path: text("path").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  // --- افزوده‌ی فاز ۴ (آنالیتیکس) — همه nullable تا رکوردهای قدیمی سالم بمانند ---
  // بازدیدکننده یکتا: شناسه‌ی تصادفی در کوکی first-party (بدون PII) — برای
  // تفکیک «بازدید» از «بازدیدکننده یکتا» و محاسبه‌ی بازگشتی/جدید.
  visitorId: text("visitor_id"),
  sessionKey: text("session_key"), // session کوتاه‌مدت (کوکی ۳۰ دقیقه‌ای) برای شمارش نشست‌ها
  referrerHost: text("referrer_host"), // دامنه‌ی ارجاع‌دهنده (document.referrer)
  source: text("source"), // direct | google | telegram | instagram | ... (طبقه‌بندی‌شده)
  device: text("device"), // mobile | desktop | tablet
  browser: text("browser"), // Chrome | Firefox | Safari | ...
  os: text("os"), // Android | iOS | Windows | ...
  country: text("country"), // از هدر CF-IPCountry کلودفلر (تصمیم تاییدشده مالک)
  city: text("city"), // از هدر CF-IPCity کلودفلر (اگر موجود)
});

// --- فاز ۴: پالس زنده‌ی بازدیدکننده (نوار پایین صفحات عمومی) ---
// هر کلاینت فعال هر ۶۰ ثانیه یک POST کوچک می‌زند؛ رکوردهای ۵ دقیقه‌ای از این
// جدول پاک می‌شوند تا حجمش همیشه چند صد ردیف بماند.
export const visitBeacons = pgTable("visit_beacons", {
  id: text("id").primaryKey(),
  visitorId: text("visitor_id").notNull(),
  path: text("path").notNull(),
  lastSeenAt: timestamp("last_seen_at", { withTimezone: true }).notNull().defaultNow(),
});

/**
 * فاز ۴: خلاصه‌های شبانه/۱۵دقیقه‌ای آمار — قلب مرکز آنالیتیکس.
 * نمودارها هرگز روی داده‌ی خام aggregate نمی‌کنند؛ این جدول از قبل پر شده
 * (هر ۱۵ دقیقه برای روز جاری + شبانه برای روزهای گذشته) تا بازه‌ی ۹۰ روزه
 * زیر ۲ ثانیه لود شود. مقدار منفی یعنی «محاسبه نشده» — مثل به‌روزرسانی upsert.
 */
/**
 * فاز ۵ — لاگ حسابرسی (Audit Log) اکشن‌های مهم ادمین: تغییر قیمت، حذف،
 * تغییر وضعیت، تغییر دسترسی‌ها. append-only: هیچ رکوردی ویرایش/حذف نمی‌شود.
 */
export const adminAuditLogs = pgTable(
  "admin_audit_logs",
  {
    id: text("id").primaryKey(),
    actorId: text("actor_id").references(() => users.id, { onDelete: "set null" }),
    actorName: text("actor_name").notNull().default(""),
    action: text("action").notNull(), // ORDER_STATUS_CHANGED | ORDER_QUOTE_SET | USER_DELETED | ...
    entityType: text("entity_type").notNull().default(""), // order | user | task | template | ...
    entityId: text("entity_id"),
    details: jsonb("details"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("admin_audit_logs_created_idx").on(t.createdAt)],
);
/**
 * نسخه ۳.۳.۱ — تاریخچه‌ی نسخه‌های محتوا (وبلاگ و نمونه‌کار).
 *
 * چرا این جدول؟ مالک باید بعد از هر ویرایش بتواند به نسخه‌ی قبلی برگردد.
 * هر snapshot وضعیت کامل محتوایی همان لحظه است؛ ردیف‌های قدیمی خودکار هرس
 * می‌شوند (حداکثر ۲۰ نسخه برای هر آیتم) تا جدول بی‌نهایت رشد نکند.
 * append-only است؛ بازگردانی خودش یک نسخه‌ی تازه ثبت می‌کند، نه حذف تاریخچه.
 */
export const contentRevisions = pgTable(
  "content_revisions",
  {
    id: text("id").primaryKey(),
    entityType: text("entity_type").notNull(), // blog_post | portfolio
    entityId: text("entity_id").notNull(),
    action: text("action").notNull(), // save | publish | unpublish | restore
    title: text("title").notNull().default(""),
    summary: text("summary").notNull().default(""),
    snapshot: jsonb("snapshot").notNull(),
    actorId: text("actor_id").references(() => users.id, { onDelete: "set null" }),
    actorName: text("actor_name").notNull().default(""),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("content_revisions_entity_idx").on(t.entityType, t.entityId, t.createdAt),
    index("content_revisions_created_idx").on(t.createdAt),
  ],
);


export const dailyStats = pgTable("daily_stats", {
  statDate: text("stat_date").primaryKey(), // YYYY-MM-DD (به وقت UTC)
  ordersCount: integer("orders_count").notNull().default(0),
  paidOrdersCount: integer("paid_orders_count").notNull().default(0),
  revenue: bigint("revenue", { mode: "number" }).notNull().default(0), // مجموع totalPrice سفارش‌های پرداخت‌شده
  newCustomers: integer("new_customers").notNull().default(0),
  visits: integer("visits").notNull().default(0),
  uniqueVisitors: integer("unique_visitors").notNull().default(0),
  newTickets: integer("new_tickets").notNull().default(0),
  closedTickets: integer("closed_tickets").notNull().default(0),
  firstReplySecondsMedian: integer("first_reply_seconds_median").notNull().default(-1),
  resolveSecondsMedian: integer("resolve_seconds_median").notNull().default(-1),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/**
 * ساختار تنظیمات ادغام با پنل کنترل زنوکس (Zenox Control — zenoxctl.ir).
 * طبق اسکیل control-panel-integration: این سایت به‌عنوان یک سایت در ناوگان
 * پنل ثبت می‌شود؛ نتیجهٔ استقرار با توکن CI به `POST /api/report` و خطاهای
 * بحرانی اپ به `POST /api/errors/report` می‌روند (نسخه ۳.۲ — مسیر خطا را با
 * گزارش استقرار قاطی نکنید؛ اولی رکورد deployment می‌خواهد و دومی مستقل است).
 */
export type ControlIntegration = {
  /**
   * آدرس پایه پنل کنترل — پیش‌فرض https://zenoxctl.ir
   * (نسخه‌های قبل از ۳.۲ https://control.zenoxweb.ir را پیش‌فرض داشتند که حتی
   * DNS نداشت؛ خواندن تنظیمات، آدرس قدیمی را خودکار به دامنهٔ رسمی نگاشت
   * می‌کند — src/lib/zenox-control.ts → canonicalPanelUrl.)
   */
  panelUrl: string;
  /** توکن CI (zen_…) برای پل /api/report — بدون نشست؛ فقط یک‌بار نمایش داده می‌شود */
  ciToken: string;
  /** شناسه سایت در پنل (خروجی POST /api/sites) */
  siteId: string;
  /** نام ثبت‌شده در پنل */
  siteName: string;
  /** گروه ناوگان پنل: core(60s) | web(120s) | test(300s) */
  group: string;
  /** فوروارد خطاهای بحرانی به پنل فعال باشد؟ */
  forwardCritical: boolean;
  /**
   * آخرین پروب پنل (نتیجه‌ی check-now یا تست اتصال).
   * از نسخه ۳.۲ فیلدهای تشخیصی هم ذخیره می‌شوند تا «تست اتصال» بگوید کدام
   * لایه خراب است، نه فقط یک «ناموفق» کلی.
   */
  lastProbe?: {
    at: string;
    ok: boolean;
    latencyMs?: number;
    error?: string;
    /** عنوان برند پنل (/api/branding) */
    title?: string;
    /** نسخه‌ی پنل (/api/healthz) */
    version?: string;
    /** دیتابیس پنل سالم است؟ */
    databaseOk?: boolean;
    /** توکن CI معتبر است؟ (undefined = توکنی ذخیره نشده) */
    tokenOk?: boolean;
    /** نسخه‌ی پنل روت دریافت خطای اپ را دارد؟ */
    errorIngest?: boolean;
  };
  /** آخرین فوروارد خطا به پنل */
  lastForward?: { at: string; ok: boolean; error?: string };
  /**
   * پل هویت مشتری (نسخه ۳.۴): راز امضای provisioning و handoff که از تب
   * «زنوکس کنترل» پنل گرفته می‌شود. هر دو فقط سمت سرور استفاده می‌شوند و
   * هرگز به کلاینت نمی‌رسند. `bridgeEnabled` کلید خاموش‌کردن پل بدون حذف رازهاست.
   */
  bridgeEnabled?: boolean;
  bridgeProvisionSecret?: string;
  bridgeHandoffSecret?: string;
  lastBridgeSync?: { at: string; ok: boolean; error?: string };
  /**
   * نسخه ۲.۸ — نشانی وب‌هوک استقرار (deploy hook).
   * طبق اسکیل: `POST /api/secrets/action {action:"save", kind:"deploy_hook"}`
   * در پنل ذخیره می‌شود تا `POST /api/deployments/action {action:"trigger"}`
   * بتواند استقرار را آغاز کند و بعد health-check بگیرد. بدون این مقدار،
   * تریگر هیچ‌وقت به `verified` نمی‌رسد.
   */
  deployHookUrl?: string;
  /** آخرین استقرار تریگرشده: ref پنل و وضعیت نهایی health-check */
  lastDeploy?: {
    at: string;
    ok: boolean;
    ref?: string;
    /** hookOk | accepted | verified | failed */
    status?: string;
    error?: string;
  };
};

export const siteSettings = pgTable("site_settings", {
  id: text("id").primaryKey(),
  siteName: text("site_name").notNull().default("زنوکس وب"),
  logoUrl: text("logo_url").notNull().default(""),
  // لوگوی اختصاصی دارک‌مود (اختیاری) — فاز ۲.۰.۱: اگر پر باشد، در تم تاریک
  // به‌جای نسخه‌ی روشن نمایش داده می‌شود (در Navbar و Footer)؛ اگر خالی
  // باشد همان logoUrl (یا لوگوی پیش‌فرض برند) در هر دو تم استفاده می‌شود.
  logoDarkUrl: text("logo_dark_url").notNull().default(""),
  heroTitle: text("hero_title").notNull().default(""),
  heroSubtitle: text("hero_subtitle").notNull().default(""),
  // متن دکمه‌ی هیرو — پیش‌فرض روی همان متنی است که سال‌ها روی سایت دیده
  // می‌شد؛ مقدار قدیمیِ «ساخت سایت شخصی خودتون» در مهاجرت به این تغییر می‌کند.
  heroCtaText: text("hero_cta_text").notNull().default("مشاوره رایگان"),
  heroCtaLink: text("hero_cta_link").notNull().default("/consultation"),
  enamadImage: text("enamad_image").notNull().default(""),
  enamadLink: text("enamad_link").notNull().default(""),
  // کد HTML سفارشی (فقط مالک) — فاز بعد از v2: جای چسباندن تگ اینماد
  // (تگ <script> رسمی enamad.ir) و کد HTML لوگو (SVG/بلوک کامل HTML).
  // عمداً ذخیره‌ی خام است — درگِر set باید OWNER باشد (نگاه کنید به
  // saveEmbedHtmlAction) و رندر با dangerouslySetInnerHTML در Footer انجام می‌شود.
  enamadHtml: text("enamad_html").notNull().default(""),
  logoHtml: text("logo_html").notNull().default(""),
  telegramId: text("telegram_id").notNull().default(""),
  whatsappNumber: text("whatsapp_number").notNull().default(""),
  supportEmail: text("support_email").notNull().default(""),
  supportPhone: text("support_phone").notNull().default(""),
  // شماره موبایلی که با ثبت و پرداخت موفق هر سفارش، پیامک اطلاع‌رسانی برایش
  // ارسال می‌شود (مثلاً شماره‌ی خود مالک سایت). جدا از "تلفن پشتیبانی" نگه
  // داشته شده چون آن فیلد برای نمایش عمومی به مشتری‌هاست، ولی این یکی صرفاً
  // داخلی و برای اطلاع خود ادمین/مالک است و در هیچ‌کجای سایت نمایش داده نمی‌شود.
  orderNotifyPhone: text("order_notify_phone").notNull().default(""),
  address: text("address").notNull().default(""),
  socials: jsonb("socials").notNull().default(sql`'[]'::jsonb`),
  homepageBlocks: jsonb("homepage_blocks").notNull().default(sql`'[]'::jsonb`),
  gatewayName: text("gateway_name").notNull().default("MOCK"),
  gatewayMerchantId: text("gateway_merchant_id").notNull().default(""),
  gatewayEnabled: boolean("gateway_enabled").notNull().default(true),
  // نام آیکون Material Symbols برای تیک/ضربدر جدول مقایسه (نه یک URL فایل —
  // نام دوباره‌سازگار مانده تا migration اضافه لازم نباشد، اما محتوایش از
  // این پس نام آیکون گوگل است، مثلاً "check_circle")
  checkIconUrl: text("check_icon_url").notNull().default(""),
  crossIconUrl: text("cross_icon_url").notNull().default(""),
  // بازتعریف دلخواه مالک سایت برای هر آیکون ثابت سایت (منوی ادمین، نوار
  // پایین موبایل، دکمه‌ها و ...). کلید = یکی از کلیدهای ALL_DEFAULT_ICONS در
  // src/lib/icons.ts (مثلا "nav_orders" یا "ui_cart")، مقدار = نام آیکون
  // Material Symbols دلخواه. اگر کلیدی این‌جا نباشد یا مقدارش خالی باشد،
  // پیش‌فرض کدنویسی‌شده در icons.ts استفاده می‌شود.
  iconOverrides: jsonb("icon_overrides").notNull().default(sql`'{}'::jsonb`),
  // جدول مقایسه‌ی سایت‌ساز ما در برابر بقیه — قابل ویرایش کامل از پنل ادمین
  comparisonTable: jsonb("comparison_table").notNull().default(sql`'{}'::jsonb`),
  // سوالات متداول (FAQ) — نمایش داده‌شده در بخش «سوالات متداول» (تب پیش‌فرض
  // صفحه‌ای که قبلاً فقط وبلاگ بود)، قابل افزودن/حذف/ویرایش کامل از پنل ادمین
  faqItems: jsonb("faq_items").notNull().default(sql`'[]'::jsonb`),
  // تگ‌های سئوی صفحه اصلی — قابل مدیریت کامل از پنل تنظیمات (افزودن/حذف کلمات
  // کلیدی، عنوان و توضیحات متا) بدون نیاز به ویرایش کد یا rebuild سایت.
  seoTitle: text("seo_title").notNull().default(""),
  seoDescription: text("seo_description").notNull().default(""),
  // کلمات کلیدی سئو به‌صورت آرایه‌ای از رشته‌ها (هرکدام یک تگ/کلمه‌ی کلیدی)
  seoKeywords: text("seo_keywords").array().notNull().default(sql`ARRAY[]::text[]`),
  // کدهای تایید مالکیت سایت نزد گوگل سرچ کنسول و بینگ وبمستر — قبلاً فقط از
  // متغیر محیطی .env روی سرور خوانده می‌شد (نیاز به دسترسی SSH)؛ حالا مالک
  // سایت می‌تواند مستقیم از پنل تنظیمات این کدها را وارد/ویرایش کند.
  googleSiteVerification: text("google_site_verification").notNull().default(""),
  bingSiteVerification: text("bing_site_verification").notNull().default(""),
  // نسخه ۳.۲ — سئوی هر صفحه (متای اختصاصی، canonical، OG و noindex) + نقشه‌ی
  // جستجو (عبارت → صفحه‌ی مقصد). ساختار در src/lib/seo-pages.ts تعریف شده و
  // پارسرهای همان فایل در برابر داده‌ی ناقص مقاوم‌اند.
  seoPages: jsonb("seo_pages").$type<SeoPages>().notNull().default(sql`'{}'::jsonb`),
  seoKeywordMap: jsonb("seo_keyword_map").$type<SeoKeywordTarget[]>().notNull().default(sql`'[]'::jsonb`),
  // نسخه ۳.۳ — پیکربندی فنی سئو که از «تنظیمات» به بخش مستقل /admin/seo منتقل شد.
  // IndexNow: کلید قابل‌مدیریت (فایلش به‌صورت داینامیک سرو می‌شود) و ارسال
  // خودکار پس از انتشار محتوا. خالی = کلید قدیمی هاردکد‌شده (سازگاری عقب‌رو).
  indexNowKey: text("index_now_key").notNull().default(""),
  indexNowAutoSubmit: boolean("index_now_auto_submit").notNull().default(true),
  // فایل‌های تأیید مالکیت (Google HTML / BingSiteAuth.xml / هر فایل txt|html|xml).
  // نام و محتوا با seo-config.ts اعتبارسنجی می‌شوند و در ریشه‌ی دامنه سرو می‌شوند.
  seoVerificationFiles: jsonb("seo_verification_files").$type<SeoVerificationFile[]>().notNull().default(sql`'[]'::jsonb`),
  // قواعد اضافی robots.txt — قواعد حساس خودِ کد همیشه حفظ می‌شوند.
  seoRobots: jsonb("seo_robots").$type<SeoRobotsRules>().notNull().default(sql`'{}'::jsonb`),
  // پیش‌فرض‌های اشتراک‌گذاری در شبکه‌های اجتماعی.
  seoOgImage: text("seo_og_image").notNull().default(""),
  seoTwitterHandle: text("seo_twitter_handle").notNull().default(""),
  // robots.txt کامل قابل‌ویرایش: اگر این متن پر باشد، عیناً همان سرو می‌شود
  // (هر User-agent/Allow/Disallow). خالی = خروجی استانداردِ ساخته‌شده از
  // قواعد پایه + قواعد اضافی. ساختار در src/lib/seo-config.ts اعتبارسنجی می‌شود.
  seoRobotsText: text("seo_robots_text").notNull().default(""),
  // دسته‌بندی نمونه‌کارها + قواعد تگ خودکار (jsonb). یک فهرست کوچکِ مالک‌محور
  // است و در تنظیمات ذخیره می‌شود تا تغییرش فوراً روی همه‌ی نمونه‌کارهای قبلی
  // اثر بگذارد؛ خودِ آیتم‌ها فقط `category_id` پایدار نگه می‌دارند.
  portfolioCategories: jsonb("portfolio_categories").$type<PortfolioCategory[]>().notNull().default(sql`'[]'::jsonb`),
  portfolioTagRules: jsonb("portfolio_tag_rules").$type<PortfolioTagRule[]>().notNull().default(sql`'[]'::jsonb`),
  // ⚠️ منسوخ (این دور) — «قیمت پایه‌ی سرویس فقط دیپلوی» از دوران فروشگاه
  // قالب باقی مانده بود و **هیچ مصرف‌کننده‌ای در کد ندارد** (نه در سایت، نه در
  // سفارش‌ها). فیلد UI و نوشتنِ اکشن حذف شدند؛ خودِ ستون عمداً حذف نمی‌شود
  // چون DROP در مهاجرت افزایشی این پروژه مجاز نیست و بکاپ‌های قدیمی هم به آن
  // اشاره دارند. مقدارش هیچ اثری روی سایت ندارد.
  deploymentBasePrice: integer("deployment_base_price").notNull().default(500000),
  // این دور — متن بدنه‌ی صفحه‌های «درباره» و «تعرفه»؛ تا امروز در JSX
  // هاردکد بود. آرایه‌ی خالی/خالی = پیش‌فرض `src/lib/page-content.ts`.
  aboutContent: jsonb("about_content").$type<Record<string, unknown>>().notNull().default(sql`'{}'::jsonb`),
  pricingContent: jsonb("pricing_content").$type<Record<string, unknown>>().notNull().default(sql`'{}'::jsonb`),
  // ورود با کد یک‌بارمصرف پیامکی (بدون رمز) — پیش‌فرض خاموش؛ مالک از پنل
  // تنظیمات فعال/غیرفعال می‌کند.
  smsLoginEnabled: boolean("sms_login_enabled").notNull().default(false),
  // نسخه ۳.۷ — کلیدهای OAuth گوگل، قابل ذخیره از «تنظیمات → ورود با گوگل»
  // (تب فقط برای مالک). اگر هر دو پر باشند همین‌ها بر
  // AUTH_GOOGLE_ID/AUTH_GOOGLE_SECRET اولویت دارند؛ خالی = همان env.
  // راز در هیچ پاسخی به کلاینت برنمی‌گردد (lib/google-oauth.ts).
  googleClientId: text("google_client_id").notNull().default(""),
  googleClientSecret: text("google_client_secret").notNull().default(""),
  // نمایش دکمه‌ی ورود/ثبت‌نام با گوگل — مستقل از وجود کلیدها. پیش‌فرض روشن
  // تا نصب‌های فعلی بعد از مهاجرت دکمه‌شان را از دست ندهند؛ مالک می‌تواند
  // کلیدها را نگه دارد ولی دکمه را پنهان کند.
  googleLoginEnabled: boolean("google_login_enabled").notNull().default(true),
  // نوار متحرک زیر هیروی صفحه اصلی (تکنولوژی/مزایا) — قابل ویرایش کامل از پنل
  marqueeItems: text("marquee_items").array().notNull().default(sql`ARRAY[]::text[]`),
  // معرفی کوتاه صفحه خدمات (بخش خدمات زنوکس)
  servicesIntro: text("services_intro").notNull().default(""),
  // نسخه ۳.۳.۱ — متن/تصویر/متای پنج خدمت صفحه‌ی /services. idها در
  // lib/services-content.ts ثابت‌اند؛ این ستون فقط مقادیر قابل‌ویرایش را
  // نگه می‌دارد و پارسر همان فایل رکوردهای ناقص را با پیش‌فرض پر می‌کند.
  servicesContent: jsonb("services_content").$type<ServiceContent[]>().notNull().default(sql`'[]'::jsonb`),
  // نسخه ۴.۰.۰ — متن‌های صفحات تخصصی خدمات (`/services/web-design` و…).
  // idها در lib/service-pages.ts ثابت‌اند؛ این ستون فقط مقادیر قابل‌ویرایش را
  // نگه می‌دارد و پارسر همان فایل رکوردهای ناقص را با پیش‌فرض پر می‌کند.
  servicePages: jsonb("service_pages").$type<ServicePage[]>().notNull().default(sql`'[]'::jsonb`),
  // لوگوی برندهای همکار برای نوار متحرک بین خدمات و سوالات متداول.
  // هر ردیف {url, alt}؛ آرایه‌ی خالی = کل بخش در صفحه رندر نمی‌شود.
  partnerLogos: jsonb("partner_logos").$type<PartnerLogo[]>().notNull().default(sql`'[]'::jsonb`),
  supportEmailTemplate: text("support_email_template").notNull().default(
    `سلام {customer_name}

تیکت شماره {ticket_id} با موضوع "{subject}" ثبت شده است.

پیام شما:
{message}

ما در اسرع وقت به شما پاسخ خواهیم داد.

—
تیم پشتیبانی ZeNOxWeb
{support_phone} | {support_email}`,
  ),
  // --- توکن‌های اختصاصی آموت برای هر هدف پیامکی ---
  // یک حساب واحد آموت می‌تواند چند API Key/توکن جدا (هرکدام از پنل آموت با
  // محدودیت/خط اختصاصی خودش) داشته باشد. این سه توکن را عمداً از هم جدا
  // نگه می‌داریم تا مثلاً محدودیت نرخ یا مسدودشدن خط تبلیغاتی (که ریسک
  // بالاتری برای گزارش اسپم دارد) هرگز روی ارسال کد تایید یا اطلاع‌رسانی
  // سفارش اثر نگذارد. هرکدام خالی باشد یعنی آن هدف غیرفعال است (یا در
  // توسعه فقط لاگ می‌شود). این مقادیر حساس هستند و صفحه‌ی مربوطه در پنل
  // ادمین فقط برای OWNER در دسترس است (مثل بقیه‌ی تنظیمات اطلاع‌رسانی).
  amootTokenMarketing: text("amoot_token_marketing").notNull().default(""),
  amootLineMarketing: text("amoot_line_marketing").notNull().default(""),
  amootTokenOrder: text("amoot_token_order").notNull().default(""),
  amootLineOrder: text("amoot_line_order").notNull().default(""),
  // توکن اختصاصی OTP آموت — اگر پر باشد، به‌جای تولید/هش کد در همین سرور
  // (src/lib/otp.ts)، از متد SendQuickOTP آموت استفاده می‌شود که کد را خود
  // آموت تولید، پیامک و تایید می‌کند (به OTPId بازگشتی برای تایید نیاز دارد).
  amootTokenOtp: text("amoot_token_otp").notNull().default(""),
  // انتخاب Provider پیامکی برای هر هدف (خالی = خودکار/زنجیره‌ی پیش‌فرض).
  // مقدار مجاز: SMSIR | AMOOT | KAVENEGAR | MELIPAYAMAK — انتخاب صریح ادمین
  // هرگز بی‌صدا به Provider دیگری سوییچ نمی‌شود (به lib/notifications/registry.ts نگاه کنید).
  smsProviderMarketing: text("sms_provider_marketing").notNull().default(""),
  smsProviderOrder: text("sms_provider_order").notNull().default(""),
  smsProviderOtp: text("sms_provider_otp").notNull().default(""),
  // --- بات تلگرام داخلی اطلاع‌رسانی (برای مالک/ادمین‌ها، نه محصول قابل‌فروش) ---
  // توکن رباتی که از BotFather گرفته شده و صرفاً برای اطلاع دادن سفارش‌های
  // جدید/پرداخت‌شده به مالک و ادمین‌ها استفاده می‌شود؛ کاملاً مجزا از جدول
  // telegramBots (که محصول قابل‌فروش است).
  telegramNotifyBotToken: text("telegram_notify_bot_token").notNull().default(""),
  // شناسه‌های عددی چت تلگرام (chat_id) گیرندگان اطلاع‌رسانی، هرکدام در یک خط.
  // با ارسال /start به بات و مشاهده‌ی chat_id در پنل، ادمین این مقدار را
  // به‌دست می‌آورد و اینجا اضافه می‌کند.
  telegramNotifyChatIds: text("telegram_notify_chat_ids").array().notNull().default(sql`ARRAY[]::text[]`),
  // متن قرارداد سفارش — قبل از پرداخت به مشتری نمایش داده می‌شود و باید
  // صراحتاً تیک بخورد (contractAcceptedAt در orders). کاملاً از پنل تنظیمات
  // قابل‌ویرایش است؛ مقدار پیش‌فرض زیر صرفاً برای اولین نصب/migration است.
  contractText: text("contract_text").notNull().default(DEFAULT_CONTRACT_TEXT),
  // --- بک‌آپ خودکار دیتابیس (ارسال ایمیلی) ---
  // اگر روشن باشد، هر backupIntervalHours ساعت یک‌بار یک نسخه‌ی کامل از
  // داده‌های سایت (تمام جداول) تولید و به backupEmail ایمیل می‌شود. هدف:
  // اگر سرور به هر دلیل از دسترس خارج یا پاک شد، مالک سایت نسخه‌ای در ایمیل
  // شخصی خودش داشته باشد و بتواند بعداً اطلاعات مشتریان/سفارش‌ها را بازیابی کند.
  backupEnabled: boolean("backup_enabled").notNull().default(false),
  backupEmail: text("backup_email").notNull().default(""),
  backupIntervalHours: integer("backup_interval_hours").notNull().default(24),
  backupLastRunAt: timestamp("backup_last_run_at", { withTimezone: true }),
  backupLastStatus: text("backup_last_status").notNull().default(""), // "" | "SENT" | "SENT_PARTIAL" | "PARTIAL" | "FAILED"
  backupLastError: text("backup_last_error").notNull().default(""),
  // --- ربات تلگرام بک‌آپ (نسخه ۴.۰.۱) ---
  // این ربات عمداً از بات اطلاع‌رسانی سفارش جدا است: هر توکن بات فقط یک
  // مصرف‌کننده‌ی getUpdates می‌پذیرد و استفاده‌ی هم‌زمان از یک توکن در دو
  // حلقه، خطای 409 تلگرام می‌دهد. توکن فقط از BotFather گرفته می‌شود و در
  // دیتابیس (و بک‌آپ رمزنگاری‌شده) می‌ماند؛ در env یا کد کلاینت نیست.
  backupTelegramBotToken: text("backup_telegram_bot_token").notNull().default(""),
  // نام کاربری بات که هنگام اتصال با getMe خوانده می‌شود — فقط برای نمایش
  // وضعیت اتصال در پنل، نه برای احراز هویت.
  backupTelegramBotUsername: text("backup_telegram_bot_username").notNull().default(""),
  // آیا ارسال دوره‌ای ZIP به گیرنده‌های تأییدشده‌ی تلگرام فعال باشد؟
  // کلید اصلی backupEnabled هم باید روشن باشد؛ این کلید فقط کانال تلگرام
  // را جداگانه قابل خاموش‌کردن می‌کند.
  backupTelegramEnabled: boolean("backup_telegram_enabled").notNull().default(false),
  // --- تنظیمات ماژول «فعالیت ادمین‌ها و تسک‌ها» (فقط OWNER تغییر می‌دهد) ---
  // اگر خاموش باشد، ثبت سفارش جدید دیگر به‌صورت خودکار تسک نمی‌سازد (مثلا
  // اگر مالک موقتاً بخواهد این جریان را متوقف کند بدون تغییر کد).
  taskAutoOrderImportEnabled: boolean("task_auto_order_import_enabled").notNull().default(true),
  taskDefaultPriority: integer("task_default_priority").notNull().default(0),
  taskManualCreationEnabled: boolean("task_manual_creation_enabled").notNull().default(true),
  // آیا ادمین‌های عادی مجازند تسک را لغو کنند؟ اگر خیر، فقط OWNER می‌تواند.
  taskAdminCancelEnabled: boolean("task_admin_cancel_enabled").notNull().default(true),
  // آیا بازگرداندن یک تسک انجام‌شده/لغوشده به صف (DONE/CANCELLED -> PENDING)
  // اصلاً مجاز است؟ در هر صورت این کار فقط از OWNER/ADMIN دارای دسترسی
  // تسک‌ها با تایید صریح ممکن است، نه به‌صورت خودکار.
  taskReopenCompletedEnabled: boolean("task_reopen_completed_enabled").notNull().default(true),
  // اگر روشن باشد، هر بار ادمین یک گزارش سئوی جدید ثبت کند، برای مشتری
  // پیامک/ایمیل اطلاع‌رسانی ارسال می‌شود؛ پیش‌فرض خاموش است — مشتری در هر
  // صورت با ورود به پنل کاربری گزارش را می‌بیند، این فقط یک هشدار اضافه است.
  seoReportNotificationEnabled: boolean("seo_report_notification_enabled").notNull().default(false),
  // --- پشتیبانی آنلاین (چت) — کلید و پیام وضعیت (نسخه ۲.۰.۲) ---
  // اگر خاموش باشد، ویجت چت در کل سایت رندر نمی‌شود (پشتیبانی آنلاین غیرفعال
  // است). پیام وضعیت، متن دلخواه ادمین است که داخل سربرگ ویجت نمایش داده
  // می‌شود (مثلا «۷ روز هفته ۹ تا ۱۸ آنلاین هستیم») — خالی = متن پیش‌فرض.
  // مدیریت از پنل پشتیبانی (/support/settings → تب پشتیبانی آنلاین).
  chatEnabled: boolean("chat_enabled").notNull().default(true),
  chatStatusMessage: text("chat_status_message").notNull().default(""),
  // نرخ تبدیل خرید به امتیاز: هر چند تومان خرید = ۱ امتیاز (پیش‌فرض هر
  // ۱۰,۰۰۰ تومان = ۱ امتیاز). عدد را در قالب «هر چند تومان» نگه می‌داریم
  // نه «چند درصد» چون برای ادمین قابل‌فهم‌تر است و از خطای ممیز اعشاری روی
  // درصدهای کوچک جلوگیری می‌کند.
  loyaltyPointsPerToman: integer("loyalty_points_per_toman").notNull().default(10000),
  // امتیاز پاداشی که معرف (نه معرفی‌شده) هنگام اولین خرید موفق زیرمجموعه‌اش می‌گیرد
  loyaltyReferralBonusPoints: integer("loyalty_referral_bonus_points").notNull().default(50),
  // --- نسخه ۲.۱۰ — ظاهر و برندینگ ---
  // رنگ برند سایت برای تم روشن و تم تاریک. خالی = رنگ پیش‌فرض طراحی
  // (globals.css). مقدار معتبر فقط hex است و در src/lib/theme.ts به
  // --brand/--brand-ink/--brand-soft تبدیل می‌شود.
  brandColor: text("brand_color").notNull().default(""),
  brandColorDark: text("brand_color_dark").notNull().default(""),
  // متن‌های صفحات عمومی (سربرگ هر صفحه + لینک کمکی) — ساختار در
  // src/lib/site-copy.ts. هر فیلد خالی به متن پیش‌فرض طراحی برمی‌گردد.
  pageCopy: jsonb("page_copy").$type<PageCopy>().notNull().default(sql`'{}'::jsonb`),
  // متنی که در ستون فوتر زیر لوگو نمایش داده می‌شود (معرفی کوتاه سایت).
  footerNote: text("footer_note").notNull().default(""),
  // نسخه‌ی نمایشی سایت که مالک در پنل تنظیمات دستی می‌نویسد و در پایین فوتر
  // کنار «ZeNOxWeb.ir» نشان داده می‌شود. خالی = همان نسخه‌ی خودکار
  // (NEXT_PUBLIC_SITE_VERSION که deploy.sh از نام پوشه می‌سازد) — به src/lib/version.ts نگاه کنید.
  siteVersion: text("site_version").notNull().default(""),

  // --- نسخه ۳.۳ — صفحه‌ی «زنوکس اکوسیستم» ---
  // بنر هیرو صفحه‌ی /platform در دو نسخه (دسکتاپ/موبایل). آپلود از پنل
  // تنظیمات و با همان مسیر /api/upload (تبدیل به WebP) انجام می‌شود؛ خالی =
  // پلیس‌هولدر طراحی‌شده در صفحه رندر می‌شود، نه تصویر شکسته.
  // نکته: برای بنر از آدرس مستقیم /uploads استفاده می‌شود (بدون /_next/image)
  // تا CDN/مرورگر یک‌بار کش کنند — قانون تصاویر پروژه.
  platformBannerDesktop: text("platform_banner_desktop").notNull().default(""),
  platformBannerMobile: text("platform_banner_mobile").notNull().default(""),
  platformBannerAlt: text("platform_banner_alt").notNull().default(""),
  platformBannerHref: text("platform_banner_href").notNull().default(""),
  // متن‌های سکشن‌های صفحه‌ی اکوسیستم (هیرو، متریک‌ها، ویژگی‌ها، مراحل، دو
  // مخاطب، ویترین ابزارها، پرسش‌ها و CTA) — ساختار در lib/platform-content.ts.
  platformContent: jsonb("platform_content").$type<PlatformContent>().notNull().default(sql`'{}'::jsonb`),

  // --- تنظیمات ماژول CRM (فقط OWNER تغییر می‌دهد) ---
  // تعداد روزی که یک سرنخ بدون تعامل ثبت‌شده، در صف «سرنخ‌های بی‌پاسخ» ظاهر
  // می‌شود و یادآوری تلگرامی داخلی برایش ارسال می‌شود.
  crmUnresponsiveLeadDays: integer("crm_unresponsive_lead_days").notNull().default(3),
  // ادغام با پنل کنترل زنوکس (Zenox Control — zenoxctl.ir): تنظیمات مرکز
  // مدیریت «زنوکس کنترل» در تب تنظیمات (فقط مالک). ساختار jsonb:
  //   { panelUrl, ciToken, siteId, siteName, forwardCritical, deployHookUrl,
  //     lastProbe:{at,ok,latencyMs,error,title,version,databaseOk,tokenOk,errorIngest},
  //     lastForward:{at,ok,error} }
  // توکن CI پنل (zen_…) فقط هش‌شده سمت پنل ذخیره می‌شود؛ این‌جا مقدار خام در
  // دیتابیس خود سایت می‌ماند (همان الگوی توکن‌های دیگر تنظیمات مثل amoot_token).
  controlIntegration: jsonb("control_integration").$type<ControlIntegration>(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const supportTickets = pgTable("support_tickets", {
  id: text("id").primaryKey(),
  customerId: text("customer_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  orderId: text("order_id").references(() => orders.id, { onDelete: "set null" }),
  subject: text("subject").notNull(),
  message: text("message").notNull(),
  status: text("status").notNull().default("OPEN"), // OPEN | ANSWERED | CLOSED
  priority: text("priority").notNull().default("NORMAL"), // LOW | NORMAL | HIGH | URGENT
  // وقتی تیکت با دکمه‌ی «پایان تیکت» بسته می‌شود، این دو فیلد پر می‌شوند تا
  // مشخص باشد چه زمانی و توسط چه کسی برای همیشه بسته شده — برخلاف قبل که
  // status=CLOSED با یک select قابل تغییر بود و می‌شد دوباره باز کرد. این
  // بستن دائمی است: نه مشتری و نه تیم پشتیبانی نمی‌توانند دوباره بازش کنند،
  // فقط در دیتابیس برای مشاهده باقی می‌ماند.
  closedAt: timestamp("closed_at", { withTimezone: true }),
  closedByName: text("closed_by_name").notNull().default(""),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const ticketReplies = pgTable("ticket_replies", {
  id: text("id").primaryKey(),
  ticketId: text("ticket_id")
    .notNull()
    .references(() => supportTickets.id, { onDelete: "cascade" }),
  senderId: text("sender_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  message: text("message").notNull(),
  isStaff: boolean("is_staff").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

// =============================================================================
// بایت‌های همه‌ی فایل‌های آپلودی سایت — منبع حقیقت برای تصاویر، لوگو، آواتار،
// PDF قرارداد و نسخه‌های responsive.
//
// چرا داخل دیتابیس؟ چون بکاپ ZIP باید بتواند کل سایت را به سرور دیگری منتقل
// کند؛ اگر فایل روی volume داکر بماند، بکاپ ناقص است. کلید path همان مسیر
// نسبی زیر /uploads است (مثلاً "uuid.webp" یا "contracts/uuid.pdf")، پس همه‌ی
// URLهای قبلی بدون هیچ مهاجرت داده‌ای معتبر می‌مانند.
// =============================================================================
export const mediaFiles = pgTable(
  "media_files",
  {
    path: text("path").primaryKey(),
    mimeType: text("mime_type").notNull(),
    byteSize: integer("byte_size").notNull(),
    sha256: text("sha256").notNull(),
    width: integer("width"),
    height: integer("height"),
    data: bytea("data").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("media_files_created_idx").on(t.createdAt)],
);

// =============================================================================
// نسخه ۲.۱ — فهرست تصاویر آپلودشده (تصمیم مالک: «بعد از آپلود در دیتابیس قرار بگیرد»)
// هر تصویری که از /api/upload آپلود می‌شود، قبل از ذخیره به WebP تبدیل و
// متادیتای آن (ابعاد، حجم اصلی و حجم WebP) این‌جا ثبت می‌شود. لاگ append-only
// است: با حذف نمونه‌کار/مقاله، رکورد تصویر حذف نمی‌شود تا تاریخچه باقی بماند.
// =============================================================================
export const uploadedImages = pgTable(
  "uploaded_images",
  {
    id: text("id").primaryKey(),
    fileName: text("file_name").notNull().unique(),
    url: text("url").notNull(),
    originalName: text("original_name").notNull().default(""),
    originalType: text("original_type").notNull().default(""),
    originalSize: integer("original_size").notNull().default(0),
    width: integer("width").notNull().default(0),
    height: integer("height").notNull().default(0),
    webpSize: integer("webp_size").notNull().default(0),
    uploadedById: text("uploaded_by_id").references(() => users.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("uploaded_images_created_idx").on(t.createdAt)],
);

// --- Provider Pattern: پرداخت ---
export const portfolioItems = pgTable("portfolio_items", {
  id: text("id").primaryKey(),
  title: text("title").notNull(),
  slug: text("slug").notNull().unique(),
  kind: text("kind").notNull().default("WEBSITE"), // WEBSITE | LOGO | BANNER | GROWTH | AUTOMATION | TELEGRAM_BOT
  summary: text("summary").notNull().default(""),
  description: text("description").notNull().default(""),
  // توضیحات ماژولار: خالی = همان رندر خط‌به‌خط قدیمی از `description`؛ پر
  // بودن، `description` به‌صورت متن ساده‌ی مشتق‌شده (برای سئو/متاساز) نگه
  // داشته می‌شود تا هیچ ابزار دیگری نیاز به تغییر نداشته باشد.
  blocks: jsonb("blocks").$type<PortfolioBlock[]>().notNull().default(sql`'[]'::jsonb`),
  coverImage: text("cover_image").notNull().default(""),
  images: text("images").array().notNull().default(sql`ARRAY[]::text[]`),
  // فاز ۲.۰.۱ — گالری با توضیح: آرایه‌ای از {url, caption} برای هر تصویر
  // گالری. عمداً کنار ستون قدیمی images نگه داشته شده تا داده‌های قبلی بدون
  // مهاجرت داده حفظ شوند؛ اگر gallery خالی باشد از images استفاده می‌شود.
  gallery: jsonb("gallery").$type<{ url: string; caption: string }[]>().notNull().default(sql`'[]'::jsonb`),
  clientName: text("client_name").notNull().default(""),
  liveUrl: text("live_url").notNull().default(""),
  // نسخه ۲.۳ — ارتقای ویترین: دامنه‌ی سایت تحویل‌شده (اختیاری؛ خالی = ثبت‌نشده)
  domain: text("domain").notNull().default(""),
  // شروع همکاری با این مشتری — مبنای عبارت «از فلان ماه با ماست» در بخش
  // «کارهای انجام‌شده» صفحه اصلی و صفحه‌ی جزئیات نمونه‌کار. خالی یعنی
  // ثبت‌نشده؛ چنین آیتمی هرگز در ویترین «سایت‌های دارای پشتیبانی» نمایش
  // داده نمی‌شود تا اعداد صفحه اصلی همیشه واقعی بمانند.
  serviceStartDate: timestamp("service_start_date", { withTimezone: true }),
  // پایان دوره‌ی پشتیبانی — خالی = پشتیبانی همچنان فعال است.
  supportEndDate: timestamp("support_end_date", { withTimezone: true }),
  tags: text("tags").array().notNull().default(sql`ARRAY[]::text[]`),
  // ایده/توضیح آموزشی برای مشتری — و لینک مقاله وبلاگ مرتبط اگر نوشتیم
  inspirationNote: text("inspiration_note").notNull().default(""),
  blogLink: text("blog_link").notNull().default(""),
  isPublished: boolean("is_published").notNull().default(true),
  isFeatured: boolean("is_featured").notNull().default(false),
  sortOrder: integer("sort_order").notNull().default(0),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  // آخرین ویرایش — مبنای `lastmod` دقیق در سایتمپ. خالی/قدیمی‌تر از createdAt
  // هرگز ساخته نمی‌شود چون مقدار پیش‌فرض now() است.
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  // دسته‌بندی پایدار (id از site_settings.portfolio_categories). خالی = بدون
  // دسته. چون فقط id ذخیره می‌شود، تغییر نام دسته هیچ آیتمی را از دست نمی‌دهد.
  categoryId: text("category_id").notNull().default(""),
  // نسخه ۲.۶ — فلگ «زنوکس پلتفرم»: آیتم‌های مربوط به پلتفرم‌های شخصی/داخلی
  // تیم زنوکس. true یعنی فقط در صفحه‌ی /platform نمایش داده شود و از همه‌ی
  // ویترین‌های عمومی (هیرو، /ideas، کارهای انجام‌شده) حذف شود.
  platform: boolean("platform").notNull().default(false),
  // نسخه ۲.۷ — فلگ «زنوکس اکوسیستم»: سایت‌های مشتریانی که عضو اکوسیستم
  // جامع زنوکس هستند (سطح ارتقایافته‌ی خدمات). true یعنی این آیتم فقط در
  // سکشن «زنوکس اکوسیستم» صفحه اصلی نمایش داده شود و از همه‌ی ویترین‌های
  // دیگر (هیرو، /ideas، کارهای انجام‌شده) حذف شود — هم‌الگوی فلگ platform.
  ecosystem: boolean("ecosystem").notNull().default(false),
});

export const consultationRequests = pgTable("consultation_requests", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  phone: text("phone").notNull(),
  email: text("email").notNull().default(""),
  serviceKind: text("service_kind").notNull().default("WEBSITE"),
  // نسخه ۴.۰.۱ — اسلاگ صفحه‌ی تخصصی خدمت (/services/*) که درخواست از آن آمده
  // است؛ برای انتساب سرنخ به همان صفحه در پنل مشاوره. خالی = فرم مستقیم.
  sourcePage: text("source_page").notNull().default(""),
  message: text("message").notNull().default(""),
  preferredTime: text("preferred_time").notNull().default(""),
  status: text("status").notNull().default("NEW"), // NEW | CONTACTED | DONE | CLOSED
  adminNote: text("admin_note").notNull().default(""),
  userId: text("user_id").references(() => users.id, { onDelete: "set null" }),
  // فاز ۲.۰.۱ — ضد اسپم: شماره قبل از پذیرش درخواست با کد پیامکی تایید شده
  // است (consumeOtp موفق؛ اعتبارسنجی سمت سرور، نه فقط UI). درخواست‌های قدیمی
  // (قبل از این فاز) با false حفظ می‌شوند تا تاریخچه سالم بماند.
  phoneVerified: boolean("phone_verified").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  handledAt: timestamp("handled_at", { withTimezone: true }),
});

export const invoices = pgTable("invoices", {
  id: text("id").primaryKey(),
  // توکن تصادفی در لینک پرداخت — بدون auth کار می‌کند اما قابل حدس نیست
  token: text("token").notNull().unique(),
  title: text("title").notNull().default("فاکتور طراحی سایت"),
  customerName: text("customer_name").notNull().default(""),
  customerPhone: text("customer_phone").notNull().default(""),
  amount: integer("amount").notNull().default(0),
  description: text("description").notNull().default(""),
  items: jsonb("items").notNull().default(sql`'[]'::jsonb`), // [{title, qty, price}]
  status: text("status").notNull().default("UNPAID"), // UNPAID | PAID | CANCELED
  orderId: text("order_id"),
  // نسخه ۲.۹ — فاکتور می‌تواند صرفاً «درخواست پرداخت» یکی از اقساط یک
  // قرارداد باشد. پرداخت این فاکتور مستقیماً همان قسط را تسویه می‌کند.
  contractId: text("contract_id").references((): AnyPgColumn => contracts.id, { onDelete: "set null" }),
  installmentId: text("installment_id"),
  userId: text("user_id").references(() => users.id, { onDelete: "set null" }),
  createdBy: text("created_by").references(() => users.id, { onDelete: "set null" }),
  paidAt: timestamp("paid_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/**
 * نسخه ۲.۹ — قرارداد فروش مشتری.
 *
 * جریان: مشاوره → ثبت قرارداد (مبلغ کل + PDF + اقساط روی حساب مشتری)
 * → تایید مشتری → پرداخت قسط اول/کامل → ساخت خودکار سفارش و شروع اجرا.
 *
 * status:
 *  DRAFT           ثبت اولیه، هنوز برای مشتری ارسال نشده
 *  PENDING         لینک قرارداد/پرداخت برای مشتری ارسال شده (منتظر تایید)
 *  APPROVED        مشتری قرارداد را تایید کرده، هنوز پرداختی نکرده
 *  PARTIALLY_PAID  حداقل یک قسط پرداخت شده (پروژه شروع شده)
 *  PAID            همه‌ی مبلغ تسویه شده
 *  IN_PROGRESS     تسویه کامل + تحویل در جریان (سفارش مرتبط)
 *  DELIVERED       تحویل نهایی
 *  CANCELED        لغو شده
 */
export const contracts = pgTable("contracts", {
  id: text("id").primaryKey(),
  token: text("token").notNull().unique(),
  // شماره‌ی نمایشی قرارداد برای مکاتبات (مثلا ZX-1403-007) — خودکار ساخته
  // می‌شود اما قابل بازنویسی توسط ادمین است.
  contractNo: text("contract_no").notNull().default(""),
  title: text("title").notNull().default("قرارداد طراحی سایت"),
  customerName: text("customer_name").notNull().default(""),
  customerPhone: text("customer_phone").notNull().default(""),
  pdfPath: text("pdf_path").notNull().default(""), // مسیر آپلود در public/uploads
  summary: text("summary").notNull().default(""),
  status: text("status").notNull().default("PENDING"),
  // مبلغ کل قرارداد و مجموع پرداخت‌شده — باقی‌مانده = amount - paidAmount
  amount: integer("amount").notNull().default(0),
  paidAmount: integer("paid_amount").notNull().default(0),
  startDate: timestamp("start_date", { withTimezone: true }),
  // بایگانی از لیست فروش — همان قاعده‌ی سفارش‌ها: پنهان‌شدن از صف روزمره،
  // بدون حذف داده یا اثر روی لینک عمومی قرارداد.
  archivedAt: timestamp("archived_at", { withTimezone: true }),
  invoiceId: text("invoice_id").references(() => invoices.id, { onDelete: "set null" }),
  // سفارشی که بعد از اولین پرداخت خودکار ساخته می‌شود و مراحل اجرا روی آن
  // می‌رود — خالی یعنی هنوز پرداختی انجام نشده است.
  orderId: text("order_id"),
  userId: text("user_id").references(() => users.id, { onDelete: "set null" }),
  createdBy: text("created_by").references(() => users.id, { onDelete: "set null" }),
  // رکورد تایید دیجیتال مشتری — نام/موبایل/زمان/IP
  approvedName: text("approved_name"),
  approvedPhone: text("approved_phone"),
  approvedAt: timestamp("approved_at", { withTimezone: true }),
  approvedIp: text("approved_ip"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/**
 * نسخه ۲.۹ — اقساط یک قرارداد.
 *
 * dueDate خالی یعنی «قسط شناور» — سررسید معین ندارد و ادمین هر وقت لازم شد
 * آن را تعیین یا ویرایش می‌کند. هر قسط یک فاکتور (invoices) با لینک پرداخت
 * اختصاصی دارد؛ پرداخت موفق لینک، وضعیت قسط را PAID می‌کند.
 */
export const contractInstallments = pgTable("contract_installments", {
  id: text("id").primaryKey(),
  contractId: text("contract_id")
    .notNull()
    .references(() => contracts.id, { onDelete: "cascade" }),
  seq: integer("seq").notNull().default(1),
  title: text("title").notNull().default(""), // مثلا «قسط اول (پیش‌پرداخت)»
  amount: integer("amount").notNull().default(0),
  dueDate: timestamp("due_date", { withTimezone: true }), // null = شناور
  status: text("status").notNull().default("PENDING"), // PENDING | PAID | WAIVED
  paidAmount: integer("paid_amount").notNull().default(0),
  paidAt: timestamp("paid_at", { withTimezone: true }),
  payRef: text("pay_ref"), // کد رهگیری درگاه یا شرح پرداخت دستی
  note: text("note").notNull().default(""),
  // آخرین زمان ارسال پیامک یادآوری سررسید — برای جلوگیری از اسپم تکراری
  reminderSentAt: timestamp("reminder_sent_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const chatThreads = pgTable("chat_threads", {
  id: text("id").primaryKey(),
  visitorName: text("visitor_name").notNull().default("مهمان"),
  visitorContact: text("visitor_contact").notNull().default(""),
  userId: text("user_id").references(() => users.id, { onDelete: "set null" }),
  status: text("status").notNull().default("OPEN"), // OPEN | ANSWERED | CLOSED
  // اگر این گفتگو به یک تیکت پشتیبانی تبدیل شده باشد (دکمه‌ی کارشناس یا
  // تبدیل خودکار بعد از بی‌پاسخی برای کاربر لاگین‌شده)، شناسه‌ی تیکت مقصد
  // این‌جا ثبت می‌شود تا ویجت بتواند «ادامه در تیکت #...» را نشان دهد و از
  // ساخته‌شدن چند تیکت تکراری برای یک گفتگو جلوگیری شود.
  convertedTicketId: text("converted_ticket_id"),
  lastMessageAt: timestamp("last_message_at", { withTimezone: true }).notNull().defaultNow(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const chatMessages = pgTable("chat_messages", {
  id: text("id").primaryKey(),
  threadId: text("thread_id")
    .notNull()
    .references(() => chatThreads.id, { onDelete: "cascade" }),
  sender: text("sender").notNull(), // VISITOR | STAFF
  body: text("body").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/**
 * مرکز اتصالات (نسخه ۲.۲.۰) — پیکربندی سرویس‌های خارجی (SMTP/IMAP/پیامک/هوش
 * مصنوعی). هر رکورد یک سرویس است؛ مقدار یک JSON آزاد که هر سرویس شِمای خودش
 * را دارد (نگاشت در src/lib/integrations.ts). قبلاً این‌ها فقط از env خوانده
 * می‌شدند که یعنی تغییر توکن نیازمند SSH و rebuild بود.
 */
export const integrationConfigs = pgTable("integration_configs", {
  key: text("key").primaryKey(), // SMTP | IMAP | SMSIR | KAVENEGAR | MELIPAYAMAK | AMOOT | AI
  config: jsonb("config").notNull().default(sql`'{}'::jsonb`),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const paymentProviderSettings = pgTable("payment_provider_settings", {
  id: text("id").primaryKey(), // کلید Provider: "ZARINPAL" | "TEST" | ...
  label: text("label").notNull(),
  isEnabled: boolean("is_enabled").notNull().default(false),
  isDefault: boolean("is_default").notNull().default(false),
  allowCustomerChoice: boolean("allow_customer_choice").notNull().default(false),
  config: jsonb("config").notNull().default(sql`'{}'::jsonb`), // مثلا merchantId
  sortOrder: integer("sort_order").notNull().default(0),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

// --- Provider Pattern: اطلاع‌رسانی (پیامک/ایمیل) ---
export const notificationLogs = pgTable("notification_logs", {
  id: text("id").primaryKey(),
  channel: text("channel").notNull(), // SMS | EMAIL
  provider: text("provider").notNull(), // SMSIR | AMOOT | KAVENEGAR | MELIPAYAMAK | SMTP
  event: text("event").notNull(), // ORDER_CREATED | PAYMENT_CONFIRMED | ORDER_STATUS_CHANGED | OTP | ORDER_PAID_ADMIN_ALERT | SUPPORT_TICKET_REPLY_SMS | PASSWORD_RESET_OTP | MARKETING_BROADCAST
  recipient: text("recipient").notNull(),
  orderId: text("order_id").references(() => orders.id, { onDelete: "set null" }),
  subject: text("subject").notNull().default(""),
  body: text("body").notNull().default(""),
  status: text("status").notNull().default("PENDING"), // PENDING | SENT | FAILED
  errorMessage: text("error_message"),
  attempts: integer("attempts").notNull().default(0),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  sentAt: timestamp("sent_at", { withTimezone: true }),
  // وضعیت تحویل (فقط پیامک): شناسه‌ی پیام Provider + کد خام deliveryState +
  // متن فارسی + هدفی که با آن ارسال شده (کلید عمومی/تبلیغات SMS.ir فرق دارد).
  providerMessageId: text("provider_message_id").notNull().default(""),
  deliveryState: text("delivery_state").notNull().default(""),
  deliveryLabel: text("delivery_label").notNull().default(""),
  deliveryPurpose: text("delivery_purpose").notNull().default(""),
  deliveryCheckedAt: timestamp("delivery_checked_at", { withTimezone: true }),
});

// --- پیام‌های فرم عمومی تماس با ما (بدون نیاز به ورود) ---
// عمداً از notificationLogs جدا نگه داشته شده: notificationLogs فقط لاگ فنی
// ارسال (کانال/Provider/موفق یا ناموفق) است، اما این جدول محتوای واقعی پیام
// مشتری (نام/ایمیل/موبایل/متن) را به‌شکل قابل‌مرور و با وضعیت خوانده‌شده/
// نشده در پنل ادمین نگه می‌دارد — حتی اگر ارسال ایمیل به info@zenoxweb.ir
// موفق نباشد، پیام همچنان اینجا ثبت و از دست نمی‌رود.
export const contactMessages = pgTable("contact_messages", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull(),
  phone: text("phone").notNull().default(""),
  // نسخه ۲.۲.۰ — فیلد موضوع فرم تماس نوین (انتخابی از گزینه‌های پیشنهادی یا متن آزاد)
  subject: text("subject").notNull().default(""),
  message: text("message").notNull(),
  isRead: boolean("is_read").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

// --- کمپین‌های پیام تبلیغاتی (پیامک/ایمیل انبوه به مشتریان) ---
// یک ردیف به‌ازای هر بار ارسال (نه هر گیرنده) — خلاصه‌ی کمپین (فیلتر مخاطب،
// متن، تعداد موفق/ناموفق) اینجا ثبت می‌شود. ارسال واقعی به هر گیرنده هم به‌طور
// جداگانه در notificationLogs بالا با event="MARKETING_BROADCAST" لاگ می‌شود
// تا مثل بقیه‌ی اطلاع‌رسانی‌ها از پنل /admin/notifications هم قابل پیگیری و
// ارسال مجدد تک‌تک باشد.
export const marketingCampaigns = pgTable("marketing_campaigns", {
  id: text("id").primaryKey(),
  channel: text("channel").notNull(), // SMS | EMAIL
  // معیار انتخاب مخاطب: ALL (همه‌ی اعضا) | ROLE (بر اساس نقش) |
  // PRODUCT_BUYERS (کسانی که سفارش نوع خاصی ثبت کرده‌اند) |
  // ORDER_STATUS (کسانی که سفارشی با وضعیت خاص دارند) | VERIFIED_ONLY
  audienceType: text("audience_type").notNull(),
  // پارامتر تکمیلی معیار بالا؛ مثلا برای PRODUCT_BUYERS مقدار "TEMPLATE" یا
  // "TELEGRAM_BOT"، برای ORDER_STATUS مقدار "PAID"/"DELIVERED" و...، برای
  // ROLE مقدار "CUSTOMER"/"ADMIN". برای ALL/VERIFIED_ONLY خالی می‌ماند.
  audienceParam: text("audience_param").notNull().default(""),
  subject: text("subject").notNull().default(""), // فقط برای ایمیل
  body: text("body").notNull(),
  recipientCount: integer("recipient_count").notNull().default(0),
  sentCount: integer("sent_count").notNull().default(0),
  failedCount: integer("failed_count").notNull().default(0),
  // ارسال دسته‌ای/قابل‌ادامه: کمپین اول به‌صورت READY ساخته می‌شود،
  // گیرندگان snapshot می‌شوند و هر فراخوانی یک دسته را می‌فرستد؛ اگر مرورگر
  // بسته شود، ارسال از همان‌جا ادامه پیدا می‌کند (remaining در پنل).
  status: text("status").notNull().default("COMPLETED"),
  provider: text("provider").notNull().default(""),
  processedCount: integer("processed_count").notNull().default(0),
  startedAt: timestamp("started_at", { withTimezone: true }),
  finishedAt: timestamp("finished_at", { withTimezone: true }),
  // خلاصه‌ی دلایل شکست (حداکثر ۳ دلیل یکتا) — تا در تاریخچه‌ی کمپین‌ها دلیل
  // ناموفق‌بودن دیده شود، نه فقط تعداد.
  errorSummary: text("error_summary").notNull().default(""),
  createdBy: text("created_by")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/**
 * گیرندگان snapshot‌شده‌ی هر کمپین — دلیل وجودش سه چیز است:
 *  ۱) ارسال دسته‌ای/قابل‌ادامه بدون تکیه بر کوئری مخاطب (که ممکن است بین
 *     دسته‌ها عوض شود یا کاربر تازه ثبت‌نام کند).
 *  ۲) وضعیت تک‌تک شماره‌ها (ارسال‌شده/ناموفق/در انتظار) برای «تلاش مجدد
 *     فقط ناموفق‌ها» و شمارش دقیق پیشرفت.
 *  ۳) قفل هم‌زمانی: دسته با FOR UPDATE SKIP LOCKED برداشته می‌شود تا دو تب
 *     ادمین یک شماره را دو بار نگیرند.
 */
export const marketingRecipients = pgTable("marketing_recipients", {
  id: text("id").primaryKey(),
  campaignId: text("campaign_id")
    .notNull()
    .references(() => marketingCampaigns.id, { onDelete: "cascade" }),
  userId: text("user_id").references(() => users.id, { onDelete: "set null" }),
  channel: text("channel").notNull(),
  name: text("name").notNull().default(""),
  address: text("address").notNull(),
  status: text("status").notNull().default("PENDING"),
  errorMessage: text("error_message").notNull().default(""),
  claimedAt: timestamp("claimed_at", { withTimezone: true }),
  sentAt: timestamp("sent_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

// --- مدیریت سرورها ---
// (نسخه ۲.۲.۰ — حذف شد: مفهوم «پلن/سرور فروشگاه» با مفهوم استودیوی خدمات
// سازگار نبود. سفارش‌های قدیمی فقط نام سرور را به‌صورت متن در orders نگه
// می‌دارند.)

// --- امنیت: محدودسازی تلاش ورود با رمز عبور ---
// هر تلاش ورود (موفق یا ناموفق) این‌جا ثبت می‌شود تا هم بر اساس شناسه
// (ایمیل/موبایل) و هم بر اساس IP بتوان تعداد تلاش‌های اخیر را محدود کرد؛
// بدون این جدول، حساب مالک/ادمین در برابر حدس‌زدن خودکار رمز عبور
// (brute-force) محافظتی نداشت.
export const loginAttempts = pgTable("login_attempts", {
  id: text("id").primaryKey(),
  identifier: text("identifier").notNull(), // ایمیل یا موبایل واردشده
  ip: text("ip").notNull().default("unknown"),
  success: boolean("success").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/**
 * نسخه ۲.۴ — سشن‌های فعال کاربران (کنترل چند-دستگاهی).
 * هر لاگین یک رکورد می‌سازد؛ jti توکن سشن به این رکورد وصل است تا اخراج
 * سشن (لاگین سوم یا اخراج دستی از پنل) فوراً آن کوکی را بی‌اعتبار کند.
 * سقف سشن فعال هم‌زمان: ۲ دستگاه برای همه‌ی نقش‌ها (تصمیم مالک).
 */
/**
 * نسخه ۳.۶ — پیوند ورود اجتماعی (فعلاً فقط گوگل).
 *
 * چرا جدول جدا و نه ستون googleSub در users؟
 *  - یک کاربر می‌تواند بعداً چند ارائه‌دهنده داشته باشد (Google، GitHub، …)
 *    بدون تغییر ساختار جدول اصلی.
 *  - قاعده‌ی یکتایی «هر حساب ارائه‌دهنده فقط به یک کاربر» با UNIQUE روی
 *    (provider, provider_account_id) تضمین می‌شود؛ هیچ کدی نمی‌تواند یک
 *    حساب گوگل را هم‌زمان به دو کاربر وصل کند.
 *  - قطع اتصال = حذف یک ردیف، بدون دست‌زدن به کاربر/رمز/سشن‌ها.
 */
export const oauthAccounts = pgTable(
  "oauth_accounts",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    /** GOOGLE (حروف بزرگ، هم‌خوان با سایر enumهای متنی پروژه) */
    provider: text("provider").notNull(),
    /** شناسه‌ی یکتای حساب در ارائه‌دهنده (برای گوگل: claim زیر) */
    providerAccountId: text("provider_account_id").notNull(),
    /** ایمیل همان حساب در ارائه‌دهنده — برای نمایش در «امنیت حساب» */
    email: text("email").notNull().default(""),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    lastLoginAt: timestamp("last_login_at", { withTimezone: true }),
  },
  (t) => [
    uniqueIndex("oauth_accounts_provider_account_idx").on(t.provider, t.providerAccountId),
    index("oauth_accounts_user_idx").on(t.userId),
  ],
);

export const userSessions = pgTable(
  "user_sessions",
  {
    id: text("id").primaryKey(), // = jti توکن سشن
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    ip: text("ip").notNull().default("unknown"),
    userAgent: text("user_agent").notNull().default(""),
    // برچسب خوانا مثل «Chrome • Windows» یا «Safari • iPhone»
    deviceLabel: text("device_label").notNull().default(""),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    lastSeenAt: timestamp("last_seen_at", { withTimezone: true }).notNull().defaultNow(),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    revokeReason: text("revoke_reason").notNull().default(""), // SESSION_LIMIT | OWNER_FORCE | SELF_LOGOUT | PASSWORD_CHANGED
  },
  (t) => [
    index("user_sessions_user_idx").on(t.userId, t.revokedAt),
    index("user_sessions_last_seen_idx").on(t.lastSeenAt),
  ],
);

/**
 * نسخه ۲.۴ — لاگ خطاهای دقیق (ارور-چک کامل مالک).
 * هر خطای صفحه/اکشن/API/پردازش پس‌زمینه با «چرا، چه یوزری، کجا، چطوری»
 * این‌جا ثبت می‌شود؛ مالک از پنل جزئیات هر خطا را باز می‌کند و خطاهای
 * بحرانی همزمان به ربات تلگرام هم گزارش می‌شوند (src/lib/error-reporter.ts).
 * append-only؛ رکوردهای قدیمی‌تر از ۳۰ روز خودکار پاک می‌شوند.
 */
export const errorLogs = pgTable(
  "error_logs",
  {
    id: text("id").primaryKey(),
    message: text("message").notNull(),
    stack: text("stack").notNull().default(""),
    digest: text("digest").notNull().default(""), // کد پیگیری Next.js برای خطاهای رندر
    source: text("source").notNull().default("SERVER"), // PAGE_ERROR | GLOBAL_ERROR | SERVER_ACTION | API_ROUTE | UNHANDLED_REJECTION | SCHEDULER | TELEGRAM_BOT
    severity: text("severity").notNull().default("ERROR"), // ERROR | CRITICAL
    path: text("path").notNull().default(""),
    method: text("method").notNull().default(""),
    statusCode: integer("status_code"),
    userId: text("user_id").references(() => users.id, { onDelete: "set null" }),
    userRole: text("user_role").notNull().default(""), // GUEST | CUSTOMER | ADMIN | OWNER | SUPPORT
    userName: text("user_name").notNull().default(""),
    ip: text("ip").notNull().default("unknown"),
    userAgent: text("user_agent").notNull().default(""),
    deviceLabel: text("device_label").notNull().default(""),
    // جزئیات آزاد اضافی (مثلا شناسه سفارش/تیکت مربوطه)
    context: jsonb("context"),
    notifiedAt: timestamp("notified_at", { withTimezone: true }), // ارسال تلگرام موفق
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("error_logs_created_idx").on(t.createdAt),
    index("error_logs_severity_idx").on(t.severity, t.createdAt),
  ],
);

// --- لاگ فعالیت سفارش (تاریخچه‌ی شفاف برای مشتری و ادمین) ---
// هر تغییر مهم روی یک سفارش (ثبت، صدور پیش‌فاکتور، تایید، پرداخت، تغییر
// وضعیت، آپلود فایل و ...) این‌جا با مشخص‌بودن این‌که «چه کسی» و «چه کاری»
// انجام داده ثبت می‌شود — هم در پنل مشتری («سفارش‌ها و فعالیت‌های من») و هم
// در پنل ادمین قابل مشاهده است، مشابه تاریخچه‌ی سفارش در سایت‌های فروشگاهی.
export const orderEvents = pgTable("order_events", {
  id: text("id").primaryKey(),
  orderId: text("order_id")
    .notNull()
    .references(() => orders.id, { onDelete: "cascade" }),
  // چه کسی این رویداد را ایجاد کرده: مشتری صاحب سفارش، یکی از کارکنان
  // (ادمین/مالک)، یا خود سیستم (مثلا تایید خودکار پرداخت از درگاه)
  actorId: text("actor_id").references(() => users.id, { onDelete: "set null" }),
  actorName: text("actor_name").notNull().default(""),
  actorRole: text("actor_role").notNull().default("SYSTEM"), // CUSTOMER | ADMIN | OWNER | SYSTEM
  // نوع رویداد، برای نمایش آیکون/متن مناسب در تایم‌لاین
  eventType: text("event_type").notNull(), // ORDER_CREATED | QUOTE_ISSUED | APPROVED | PAID | STATUS_CHANGED | FILE_UPLOADED | NOTE_ADDED | ...
  description: text("description").notNull().default(""),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

// --- تسک‌های ادمین (فعالیت ادمین‌ها و تسک‌ها) ---
// صف کاری داخلی پنل ادمین: هم سفارش‌های تازه به‌صورت خودکار این‌جا به‌عنوان
// تسک ظاهر می‌شوند (تا هیچ سفارشی بی‌پیگیری نماند)، هم ادمین‌ها می‌توانند
// تسک دستی (پشتیبانی، نگه‌داری، کارهای داخلی) بسازند. قفل‌شدن یک تسک روی یک
// ادمین (lockedBy) با یک UPDATE اتمیک شرطی انجام می‌شود (نه با خواندن و
// نوشتن جدا) تا دو ادمین هم‌زمان نتوانند یک تسک را claim کنند — رجوع کنید به
// claimTask در src/lib/tasks.ts.
export const tasks = pgTable(
  "tasks",
  {
    id: text("id").primaryKey(),
    title: text("title").notNull(),
    description: text("description").notNull().default(""),
    // ORDER | MANUAL | SUPPORT | MAINTENANCE | SYSTEM
    type: text("type").notNull().default("MANUAL"),
    // این تسک از کجا ساخته شده: AUTO_ORDER (خودکار از سفارش) یا MANUAL_ADMIN
    source: text("source").notNull().default("MANUAL_ADMIN"),
    // PENDING | IN_PROGRESS | DONE | CANCELLED
    status: text("status").notNull().default("PENDING"),
    // عدد بزرگ‌تر = اولویت بالاتر. در صف پیش‌فرض، اولویت بالاتر و در تساوی،
    // قدیمی‌ترین createdAt زودتر نمایش داده می‌شود.
    priority: integer("priority").notNull().default(0),
    createdBy: text("created_by").references(() => users.id, { onDelete: "set null" }),
    assignedTo: text("assigned_to").references(() => users.id, { onDelete: "set null" }),
    assignedAt: timestamp("assigned_at", { withTimezone: true }),
    // lockedBy همیشه باید برابر assignedTo باشد وقتی IN_PROGRESS است؛ این دو
    // فیلد را جدا نگه می‌داریم چون قفل («چه کسی الان دارد روی آن کار می‌کند»)
    // از نظر معنایی از انتساب جداست و override کردن قفل (توسط OWNER) بدون
    // پاک‌کردن سابقه‌ی assignedTo باید ممکن باشد.
    lockedBy: text("locked_by").references(() => users.id, { onDelete: "set null" }),
    lockedAt: timestamp("locked_at", { withTimezone: true }),
    // برای تشخیص خوش‌بینانه‌ی تغییرات هم‌زمان در UI (نه منبع اصلی امنیت قفل —
    // آن یک UPDATE شرطی روی status/lockedBy است، رجوع کنید به claimTask).
    version: integer("version").notNull().default(0),
    // --- فاز ۳ تسک‌ها ---
    // تگ‌های آزاد برای فیلتر «تسک‌های من/عقب‌افتاده/برچسب»
    tags: text("tags").array().notNull().default(sql`ARRAY[]::text[]`),
    // قاعده‌ی تکرار: {freq: DAILY|WEEKLY|MONTHLY, interval, weekday?, dayOfMonth?}
    recurrenceRule: jsonb("recurrence_rule").$type<Record<string, unknown>>(),
    // چک‌لیست: تسک فرزند (subtask) با parent_task_id — درصد پیشرفت از تعداد
    // فرزندان DONE محاسبه می‌شود. parent همیشه تسکِ «جمع‌کننده» است.
    parentTaskId: text("parent_task_id"),
    // ترتیب کارت در ستون کانبان (جابه‌جایی drag & drop به‌روزرسانی‌اش می‌کند)
    position: integer("position").notNull().default(0),
    // اگر source=AUTO_ORDER باشد، شناسه‌ی سفارش مرتبط؛ یکتا-جزئی (فقط وقتی
    // NULL نیست) تا از ساخت دو تسک برای یک سفارش جلوگیری شود.
    orderRef: text("order_ref").references(() => orders.id, { onDelete: "cascade" }),
    // --- افزوده‌شده برای ماژول CRM ---
    // اگر این تسک از بخش CRM (پیگیری یک معامله یا مشتری) ساخته شده باشد،
    // دقیقاً یکی از این دو (یا هیچ‌کدام برای تسک‌های غیر-CRM) پر می‌شود.
    // برخلاف orderRef یکتا نیستند چون یک Deal/مشتری می‌تواند چند تسک داشته باشد.
    dealRef: text("deal_ref").references(() => crmDeals.id, { onDelete: "cascade" }),
    customerRef: text("customer_ref").references(() => crmCustomers.id, { onDelete: "cascade" }),
    // --- اتصال پشتیبانی ↔ تسک‌ها (اتوماسیون) ---
    // هر تیکت/گفتگوی چت/درخواست مشاوره دقیقاً یک تسک خودکار دارد؛ این سه فیلد
    // همان رابط idempotent هستند (ایندکس یکتای جزئی در پایین). وقتی تیکت بسته
    // می‌شود یا گفتگو تمام می‌شود، تسک متناظر DONE می‌شود (رجوع کنید به
    // syncSupportTask در src/lib/tasks.ts).
    supportRef: text("support_ref").references(() => supportTickets.id, { onDelete: "cascade" }),
    chatRef: text("chat_ref").references(() => chatThreads.id, { onDelete: "cascade" }),
    consultRef: text("consult_ref").references(() => consultationRequests.id, { onDelete: "cascade" }),
    dueAt: timestamp("due_at", { withTimezone: true }),
    metadata: jsonb("metadata").$type<Record<string, unknown>>(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("tasks_status_idx").on(table.status),
    index("tasks_priority_idx").on(table.priority),
    index("tasks_created_at_idx").on(table.createdAt),
    index("tasks_assigned_to_idx").on(table.assignedTo),
    index("tasks_locked_by_idx").on(table.lockedBy),
    uniqueIndex("tasks_order_ref_unique_idx").on(table.orderRef).where(sql`${table.orderRef} IS NOT NULL`),
    // یکتایی تسکِ خودکار هر منبع پشتیبانی — از ساخته‌شدن دو تسک برای یک تیکت/
    // گفتگو/مشاوره جلوگیری می‌کند (سطح دیتابیس، نه فقط چک برنامه).
    uniqueIndex("tasks_support_ref_unique_idx").on(table.supportRef).where(sql`${table.supportRef} IS NOT NULL`),
    uniqueIndex("tasks_chat_ref_unique_idx").on(table.chatRef).where(sql`${table.chatRef} IS NOT NULL`),
    uniqueIndex("tasks_consult_ref_unique_idx").on(table.consultRef).where(sql`${table.consultRef} IS NOT NULL`),
    index("tasks_deal_ref_idx").on(table.dealRef),
    index("tasks_customer_ref_idx").on(table.customerRef),
    index("tasks_due_at_idx").on(table.dueAt),
    index("tasks_parent_task_idx").on(table.parentTaskId),
  ],
);

// --- لاگ فعالیت تسک‌ها (برای مالک: چه کسی چه‌کاری روی کدام تسک انجام داد) ---
export const taskActivityLogs = pgTable(
  "task_activity_logs",
  {
    id: text("id").primaryKey(),
    taskId: text("task_id")
      .notNull()
      .references(() => tasks.id, { onDelete: "cascade" }),
    actorId: text("actor_id").references(() => users.id, { onDelete: "set null" }),
    actorName: text("actor_name").notNull().default(""),
    actorRole: text("actor_role").notNull().default("SYSTEM"), // ADMIN | OWNER | SYSTEM
    // TASK_CREATED | TASK_CLAIMED | TASK_COMPLETED | TASK_REOPENED |
    // TASK_RETURNED_TO_PENDING | TASK_CANCELLED | TASK_UNLOCKED | TASK_REASSIGNED |
    // NOTE_ADDED | PRIORITY_CHANGED | ORDER_AUTO_IMPORTED | SETTING_UPDATED
    action: text("action").notNull(),
    fromStatus: text("from_status"),
    toStatus: text("to_status"),
    note: text("note").notNull().default(""),
    metadata: jsonb("metadata").$type<Record<string, unknown>>(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("task_activity_logs_task_id_idx").on(table.taskId),
    index("task_activity_logs_actor_id_idx").on(table.actorId),
    index("task_activity_logs_created_at_idx").on(table.createdAt),
  ],
);

/* =============================================================================
 * ماژول CRM — مدیریت سرنخ، مشتری، پایپ‌لاین فروش (Deal)، تعاملات
 *
 * الگوی حذف: هیچ جدول CRM حذف واقعی (hard delete) ندارد — دقیقاً هم‌الگو با
 * بقیه‌ی پروژه (مثلاً loyaltyRewards که «حذف نمی‌شوند، فقط غیرفعال» — رجوع
 * کنید به یادداشت فاز ۵). به‌جایش isArchived روی سرنخ/مشتری/Deal است، چون
 * این رکوردها به تعاملات، تسک‌ها و در نهایت به سفارش‌های واقعی وصل می‌شوند و
 * حذف واقعی یعنی از دست رفتن تاریخچه‌ی مالی/ارتباطی مشتری.
 * ========================================================================== */

// --- سرنخ‌ها (Leads) ---
export const crmLeads = pgTable(
  "crm_leads",
  {
    id: text("id").primaryKey(),
    name: text("name").notNull(),
    phone: text("phone").notNull().default(""),
    email: text("email").notNull().default(""),
    // SITE_FORM | TELEGRAM | WHATSAPP | PHONE_CALL | AD | REFERRAL
    source: text("source").notNull().default("MANUAL"),
    // HOT | WARM | COLD
    temperature: text("temperature").notNull().default("WARM"),
    notes: text("notes").notNull().default(""),
    // --- فاز ۲ CRM ---
    // تاریخ پیگیری بعدی — مبنای ویجت «پیگیری‌های امروز» و نوتیف reminder_due
    followUpAt: timestamp("follow_up_at", { withTimezone: true }),
    // آخرین باری که برای سرسید این پیگیری اعلان فرستاده شد — تا هر یادآوری
    // فقط یک‌بار (نه در هر تیک cron) نوتیف شود.
    followUpNotifiedAt: timestamp("follow_up_notified_at", { withTimezone: true }),
    // آیدی تلگرام سرنخ (بدون @) — برای جستجو و تماس سریع
    telegramId: text("telegram_id").notNull().default(""),
    // تگ‌های آزاد (مثلا " Wholesale", "سئو") — فیلتر لیست و سگمنت‌ها
    tags: text("tags").array().notNull().default(sql`ARRAY[]::text[]`),
    // برآورد ارزش مالی سرنخ (تومان) — دستی توسط ادمین
    valueEstimate: integer("value_estimate").notNull().default(0),
    // آخرین باری که یک تعامل یا یادداشت برای این سرنخ ثبت شده — برای محاسبه‌ی
    // صف «سرنخ‌های بی‌پاسخ» (بیش از X روز بدون پیگیری) بدون نیاز به JOIN روی
    // crm_interactions در هر بار نمایش لیست.
    lastContactedAt: timestamp("last_contacted_at", { withTimezone: true }),
    // وقتی سرنخ به مشتری تبدیل می‌شود پر می‌شود؛ سرنخ پس از تبدیل حذف نمی‌شود،
    // فقط این فیلد و isArchived برای مرجع تاریخی نگه داشته می‌شوند.
    convertedToCustomerId: text("converted_to_customer_id").references(() => crmCustomers.id, {
      onDelete: "set null",
    }),
    isArchived: boolean("is_archived").notNull().default(false),
    createdBy: text("created_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("crm_leads_temperature_idx").on(t.temperature),
    index("crm_leads_last_contacted_idx").on(t.lastContactedAt),
    index("crm_leads_is_archived_idx").on(t.isArchived),
  ],
);

// --- مشتریان CRM (پروفایل ۳۶۰ درجه) ---
// جدا از جدول users نگه داشته شده چون هر مخاطب/مشتری بالقوه CRM لزوماً یک
// حساب کاربری با رمز/OTP روی سایت ندارد (مثلاً کسی که فقط از طریق تلگرام
// تماس گرفته). linkedUserId وقتی پر می‌شود که مشتری در سایت هم ثبت‌نام
// کرده باشد — این اتصال دستی توسط ادمین یا خودکار (اگر شماره/ایمیل تطبیق
// کند) انجام می‌شود. تبدیل یک Deal به سفارش واقعی (orders) الزاماً نیاز به
// همین linkedUserId دارد چون orders.customerId به users ارجاع می‌دهد.
export const crmCustomers = pgTable(
  "crm_customers",
  {
    id: text("id").primaryKey(),
    name: text("name").notNull(),
    phone: text("phone").notNull().default(""),
    email: text("email").notNull().default(""),
    linkedUserId: text("linked_user_id").unique().references(() => users.id, { onDelete: "set null" }),
    notes: text("notes").notNull().default(""),
    // --- فاز ۲ CRM ---
    telegramId: text("telegram_id").notNull().default(""),
    tags: text("tags").array().notNull().default(sql`ARRAY[]::text[]`),
    // ارزش واقعی مشتری — مجموع پرداخت‌های موفق سفارش‌های حساب لینک‌شده؛
    // به‌صورت خودکار هنگام هر پرداخت موفق (PAID) به‌روز می‌شود.
    valueEstimate: integer("value_estimate").notNull().default(0),
    isArchived: boolean("is_archived").notNull().default(false),
    createdBy: text("created_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("crm_customers_linked_user_idx").on(t.linkedUserId),
    index("crm_customers_is_archived_idx").on(t.isArchived),
    index("crm_customers_name_idx").on(t.name),
    index("crm_customers_phone_idx").on(t.phone),
  ],
);

// --- مراحل پایپ‌لاین فروش (ستون‌های Kanban) ---
// فقط OWNER می‌سازد/ویرایش/ترتیب می‌دهد (رجوع کنید به requireOwner در
// src/app/actions/crm.ts) چون تغییر مراحل روی همه‌ی Dealهای فعال اثر
// می‌گذارد. هشت ردیف پیش‌فرض توسط src/lib/seed.ts فقط یک‌بار (اگر جدول خالی
// باشد) درج می‌شوند تا با seed مجدد، تغییرات دستی OWNER بازنویسی نشود.
export const crmPipelineStages = pgTable(
  "crm_pipeline_stages",
  {
    id: text("id").primaryKey(),
    title: text("title").notNull(),
    sortOrder: integer("sort_order").notNull().default(0),
    // اگر true باشد این مرحله یک مرحله‌ی پایانی است (مثلاً «باطل شده» یا
    // «تحویل شده») — صرفاً برای تمایز بصری (رنگ ستون) در UI استفاده می‌شود.
    isTerminal: boolean("is_terminal").notNull().default(false),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("crm_pipeline_stages_sort_order_idx").on(t.sortOrder)],
);

// --- معامله‌ها (Deals) — قلب پایپ‌لاین فروش ---
export const crmDeals = pgTable(
  "crm_deals",
  {
    id: text("id").primaryKey(),
    customerId: text("customer_id")
      .notNull()
      .references(() => crmCustomers.id, { onDelete: "cascade" }),
    leadId: text("lead_id").references(() => crmLeads.id, { onDelete: "set null" }),
    stageId: text("stage_id")
      .notNull()
      .references(() => crmPipelineStages.id, { onDelete: "restrict" }),
    title: text("title").notNull(),
    // محصول انتخابی — دقیقاً یکی از این دو (یا هیچ‌کدام در مراحل اولیه‌ی
    // مذاکره که هنوز محصول نهایی نشده) پر می‌شود، هم‌الگو با orders.productType
    productType: text("product_type").notNull().default("TEMPLATE"), // TEMPLATE | TELEGRAM_BOT
    templateId: text("template_id").references(() => templates.id, { onDelete: "set null" }),
    telegramBotId: text("telegram_bot_id").references(() => telegramBots.id, { onDelete: "set null" }),
    // نسخه ۲.۲.۰ — پلن هاستینگ حذف شد؛ Deal به‌جای آن فقط مبلغ hosting_price را نگه می‌دارد.
    quotedDesignPrice: integer("quoted_design_price").notNull().default(0),
    hostingPrice: integer("hosting_price").notNull().default(0),
    // مجموع خدمات اضافه‌ی انتخاب‌شده — snapshot، محاسبه‌شده از crm_deal_addon_services
    addonServicesTotal: integer("addon_services_total").notNull().default(0),
    // جمع کل پیش‌فاکتور Deal — همیشه از مجموع فیلدهای بالا محاسبه و در همین
    // ستون هم نگه‌داری می‌شود (هم‌الگو با orders.totalPrice) تا نمایش
    // مبلغ کل هر ستون Kanban بدون محاسبه‌ی دوباره در هر رندر ممکن باشد.
    totalAmount: integer("total_amount").notNull().default(0),
    // وقتی این Deal به «پرداخت شد» می‌رسد و به سفارش واقعی تبدیل می‌شود پر
    // می‌شود — از این پس Deal فقط برای مرجع تاریخی باقی می‌ماند و ویرایش
    // نمی‌شود (رجوع کنید به convertDealToOrder در src/lib/crm.ts).
    convertedOrderId: text("converted_order_id").references(() => orders.id, { onDelete: "set null" }),
    // --- فاز ۲ CRM ---
    // دلیل از دست رفت — هنگام دراپ روی مرحله‌ی «بازنده» اجباری است
    lostReason: text("lost_reason").notNull().default(""),
    followUpAt: timestamp("follow_up_at", { withTimezone: true }),
    followUpNotifiedAt: timestamp("follow_up_notified_at", { withTimezone: true }),
    isArchived: boolean("is_archived").notNull().default(false),
    ownerAdminId: text("owner_admin_id").references(() => users.id, { onDelete: "set null" }),
    createdBy: text("created_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("crm_deals_stage_id_idx").on(t.stageId),
    index("crm_deals_customer_id_idx").on(t.customerId),
    index("crm_deals_is_archived_idx").on(t.isArchived),
    index("crm_deals_follow_up_idx").on(t.followUpAt),
  ],
);

// --- خدمات اضافه‌ی انتخاب‌شده روی یک Deal — دقیقاً هم‌الگو با orderAddonServices ---
// price این‌جا هم یک snapshot است، نه ارجاع زنده به addonServices.price.
export const crmDealAddonServices = pgTable("crm_deal_addon_services", {
  id: text("id").primaryKey(),
  dealId: text("deal_id")
    .notNull()
    .references(() => crmDeals.id, { onDelete: "cascade" }),
  addonServiceId: text("addon_service_id").references(() => addonServices.id, { onDelete: "set null" }),
  title: text("title").notNull(),
  price: integer("price").notNull().default(0),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

// --- سگمنت‌های ذخیره‌شده‌ی لیست لید/مشتری (فاز ۲) ---
// هر ردیف یک ترکیب فیلتر ذخیره‌شده است (جستجو + فیلترها) تا ادمین بخش‌های
// پرتکرار (مثلا «لیدهای داغ اینماد») را یک‌کلیکی بازیابی کند.
export const crmSavedSegments = pgTable(
  "crm_saved_segments",
  {
    id: text("id").primaryKey(),
    name: text("name").notNull(),
    // entity: LEAD | CUSTOMER — سگمنت برای کدام لیست ذخیره شده
    entity: text("entity").notNull().default("LEAD"),
    // ساختار فیلترها: { q, source, temperature, tag, followUp }
    filters: jsonb("filters").notNull().default(sql`'{}'::jsonb`),
    ownerAdminId: text("owner_admin_id").references(() => users.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("crm_saved_segments_entity_idx").on(t.entity), index("crm_saved_segments_owner_idx").on(t.ownerAdminId)],
);

// --- تاریخچه‌ی جابه‌جایی Deal بین مراحل — append-only، هم‌الگو با orderEvents ---
export const crmDealStageHistory = pgTable(
  "crm_deal_stage_history",
  {
    id: text("id").primaryKey(),
    dealId: text("deal_id")
      .notNull()
      .references(() => crmDeals.id, { onDelete: "cascade" }),
    fromStageId: text("from_stage_id").references(() => crmPipelineStages.id, { onDelete: "set null" }),
    toStageId: text("to_stage_id").references(() => crmPipelineStages.id, { onDelete: "set null" }),
    actorId: text("actor_id").references(() => users.id, { onDelete: "set null" }),
    actorName: text("actor_name").notNull().default(""),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("crm_deal_stage_history_deal_id_idx").on(t.dealId)],
);

// --- اعلان‌های داخلی پنل ادمین (Realtime فاز ۱) ---
// منبع حقیقت محتوای اعلان‌ها: هر رویداد مهم (سفارش جدید، پرداخت، تیکت، ...) یک
// ردیف این‌جا ثبت می‌شود و هم‌زمان با pg_notify به همه‌ی کلاینت‌های SSE زنده
// پخش می‌شود. ردیف‌ها هرگز حذف نمی‌شوند (append-only) — پاک‌سازی دستی در صورت
// نیاز کاری ادمین است، نه رفتار خودکار سیستم.
// user_id در این جدول وجود ندارد چون اعلان‌ها همیشه برای «همه‌ی ادمین‌ها» هستند؛
// وضعیت خوانده‌شدن به‌ازای هر ادمین در admin_notification_reads نگه داشته می‌شود.
export const adminNotifications = pgTable(
  "admin_notifications",
  {
    id: text("id").primaryKey(),
    // new_order | order_status_changed | new_payment | new_ticket |
    // new_ticket_message | new_user | new_contact_message | task_updated |
    // reminder_due | lead_stage_changed
    type: text("type").notNull(),
    title: text("title").notNull(),
    body: text("body").notNull().default(""),
    // مسیر نسبی داخل پنل که با کلیک روی اعلان باز می‌شود (مثلا /admin/orders)
    link: text("link").notNull().default(""),
    refType: text("ref_type"), // order | ticket | task | contact | user | deal | ...
    refId: text("ref_id"),
    actorName: text("actor_name").notNull().default(""),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("admin_notifications_created_at_idx").on(t.createdAt),
    index("admin_notifications_type_idx").on(t.type),
  ],
);

// وضعیت خوانده‌شدن هر اعلان به‌ازای هر ادمین — append-only و بدون حذف.
export const adminNotificationReads = pgTable(
  "admin_notification_reads",
  {
    notificationId: text("notification_id")
      .notNull()
      .references(() => adminNotifications.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    readAt: timestamp("read_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.notificationId, t.userId] }),
    index("admin_notification_reads_user_idx").on(t.userId),
  ],
);

// تنظیمات per-admin پنل (فاز ۱: صدای toast؛ فازهای بعدی در همین جدول گسترش می‌یابد)
export const adminUserPrefs = pgTable("admin_user_prefs", {
  userId: text("user_id")
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  soundEnabled: boolean("sound_enabled").notNull().default(true),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

// --- تعاملات (تماس/چت/جلسه) — تایم‌لاین مشتری و Deal ---
export const crmInteractions = pgTable(
  "crm_interactions",
  {
    id: text("id").primaryKey(),
    customerId: text("customer_id")
      .notNull()
      .references(() => crmCustomers.id, { onDelete: "cascade" }),
    dealId: text("deal_id").references(() => crmDeals.id, { onDelete: "set null" }),
    // CALL | CHAT | MEETING | OTHER
    type: text("type").notNull().default("OTHER"),
    summary: text("summary").notNull(),
    occurredAt: timestamp("occurred_at", { withTimezone: true }).notNull().defaultNow(),
    createdBy: text("created_by").references(() => users.id, { onDelete: "set null" }),
    createdByName: text("created_by_name").notNull().default(""),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("crm_interactions_customer_id_idx").on(t.customerId), index("crm_interactions_deal_id_idx").on(t.dealId)],
);

// =============================================================================
// نسخه ۲.۱ — ماژول «امتیاز تیم» (تصمیم مالک: وزن هر اقدام را خود مالک تعیین
// می‌کند و فقط مالک می‌تواند امتیاز دستی بدهد)
//
// طراحی دقیقاً هم‌الگوی loyaltyPoints است: امتیاز یک جدول append-only از
// رویدادهاست (نه شمارنده تجمعی)، پس جمع امتیاز هر نفر هیچ‌وقت با واقعیت
// عقب نمی‌افتد. منبع اصلی امتیازهای خودکار، لاگ حسابرسی موجود
// (admin_audit_logs) است — یعنی همه‌ی کارهایی که تیم انجام داده (پاسخ تیکت،
// بستن چت، اتمام تسک، جابه‌جایی معامله CRM و...) بدون تغییر رفتار فعلی سایت،
// بر اساس جدول pointRules وزن می‌گیرند.
// =============================================================================

/** وزن امتیاز هر نوع اقدام — مالک از پنل ویرایشش می‌کند (پیش‌فرض‌ها معقول‌اند). */
export const teamPointRules = pgTable("team_point_rules", {
  // دقیقاً برابر با action در admin_audit_logs (مثلا "TICKET_REPLIED")
  action: text("action").primaryKey(),
  label: text("label").notNull().default(""),
  points: integer("points").notNull().default(0),
  // اگر false باشد، این اقدام در محاسبه امتیاز نادیده گرفته می‌شود (بدون حذف قانون)
  isActive: boolean("is_active").notNull().default(true),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/** امتیاز دستی مالک (پاداش/جریمه) و همچنین ثبت امتیازهای ماهانه برنده. */
export const teamPointEntries = pgTable(
  "team_point_entries",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    points: integer("points").notNull(), // مثبت = پاداش، منفی = جریمه
    // MANUAL_AWARD | MANUAL_PENALTY | MONTHLY_BONUS (امتیاز اضافه برنده ماه)
    reason: text("reason").notNull(),
    note: text("note").notNull().default(""),
    // برای MONTHLY_BONUS: «YYYY-MM» ماهی که این امتیاز به آن تعلق گرفته
    period: text("period").notNull().default(""),
    grantedById: text("granted_by_id").references(() => users.id, { onDelete: "set null" }),
    grantedByName: text("granted_by_name").notNull().default(""),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("team_point_entries_user_idx").on(t.userId), index("team_point_entries_created_idx").on(t.createdAt)],
);

/**
 * برنده هر ماه — بلافاصله بعد از تعیین، یک ردیف ثبت می‌شود و دیگر هرگز تغییر
 * نمی‌کند (تاریخچه برنده‌های ماه قبل در پنل نمایش داده می‌شود). دوره‌ی
 * شمسی است (مثلا «۱۴۰۴-۰۷» = مهر ۱۴۰۴) چون «سر ماه» برای تیم ایرانی یعنی
 * اول ماه شمسی.
 */
export const teamMonthlyWinners = pgTable(
  "team_monthly_winners",
  {
    id: text("id").primaryKey(),
    // دوره شمسی: YYYY-MM با تقویم جلالی (۱۴۰۴-۰۷)
    period: text("period").notNull().unique(),
    userId: text("user_id").references(() => users.id, { onDelete: "set null" }),
    userNameSnapshot: text("user_name_snapshot").notNull().default(""),
    totalPoints: integer("total_points").notNull().default(0),
    activityCount: integer("activity_count").notNull().default(0),
    runnerUpName: text("runner_up_name").notNull().default(""),
    runnerUpPoints: integer("runner_up_points").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("team_monthly_winners_period_idx").on(t.period)],
);

/** لاگ اجرای هر بررسی ماهانه — تا هر دوره دقیقا یک‌بار تعیین برنده شود (idempotent). */
export const teamWinnerRuns = pgTable("team_winner_runs", {
  id: text("id").primaryKey(),
  period: text("period").notNull().unique(),
  winnerId: text("winner_id"),
  decidedAt: timestamp("decided_at", { withTimezone: true }).notNull().defaultNow(),
});

// =============================================================================
// نسخه ۲.۱ — هوش مصنوعی z.ai (GLM-5.3): گزارش تحلیل دوره‌ای داشبورد
// هر ۴ ساعت یک چک خودکار، تغییرات مهم سایت را مرور و پیشنهاد می‌دهد.
// =============================================================================
export const aiInsights = pgTable(
  "ai_insights",
  {
    id: text("id").primaryKey(),
    // DASHBOARD_CHECK | (آینده: SEO_SUGGESTION | CHAT_ANSWER | ...)
    kind: text("kind").notNull().default("DASHBOARD_CHECK"),
    // glm-5.3 | glm-5.3-flash
    model: text("model").notNull().default("glm-5.3-flash"),
    summary: text("summary").notNull().default(""), // خلاصه تغییرات مهم
    recommendations: text("recommendations").notNull().default(""), // پیشنهادها
    promptTokens: integer("prompt_tokens").notNull().default(0),
    completionTokens: integer("completion_tokens").notNull().default(0),
    durationMs: integer("duration_ms").notNull().default(0),
    status: text("status").notNull().default("SUCCESS"), // SUCCESS | FAILED
    errorMessage: text("error_message").notNull().default(""),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("ai_insights_created_idx").on(t.createdAt)],
);

// =============================================================================
// Zenox ID — SSO بین سایت اصلی، کنترل و CRM
// =============================================================================
// راز کلاینت‌ها در env می‌ماند؛ این جدول فقط دامنه‌های مجاز برگشت و نقش‌های
// مجاز را نگه می‌دارد تا تغییر دامنه بدون مهاجرت کد ممکن باشد.
export const ssoClients = pgTable("sso_clients", {
  clientId: text("client_id").primaryKey(),
  name: text("name").notNull().default(""),
  redirectUris: jsonb("redirect_uris").$type<string[]>().notNull().default([]),
  allowedRoles: jsonb("allowed_roles").$type<string[]>().notNull().default(["CUSTOMER"]),
  enabled: boolean("enabled").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const ssoCodes = pgTable(
  "sso_codes",
  {
    codeHash: text("code_hash").primaryKey(),
    clientId: text("client_id").notNull(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    redirectUri: text("redirect_uri").notNull(),
    codeChallenge: text("code_challenge").notNull(),
    // nonce اختیاری OIDC — اجازه می‌دهد کلاینت id_token را به درخواست خودش
    // گره بزند و از replay توکن جلوگیری کند.
    nonce: text("nonce").notNull().default(""),
    scope: text("scope").notNull().default("openid profile email"),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    usedAt: timestamp("used_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("sso_codes_expiry_idx").on(t.expiresAt), index("sso_codes_user_idx").on(t.userId)],
);

export const ssoAccessTokens = pgTable(
  "sso_access_tokens",
  {
    tokenHash: text("token_hash").primaryKey(),
    clientId: text("client_id").notNull(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    scope: text("scope").notNull().default("openid profile email"),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("sso_access_expiry_idx").on(t.expiresAt), index("sso_access_user_idx").on(t.userId)],
);

export const ssoAudit = pgTable(
  "sso_audit",
  {
    id: text("id").primaryKey(),
    clientId: text("client_id").notNull(),
    userId: text("user_id"),
    event: text("event").notNull(),
    ip: text("ip").notNull().default(""),
    userAgent: text("user_agent").notNull().default(""),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("sso_audit_created_idx").on(t.createdAt)],
);

export const crmSyncEvents = pgTable(
  "crm_sync_events",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    event: text("event").notNull().default("customer.upsert"),
    idempotencyKey: text("idempotency_key").notNull().unique(),
    status: text("status").notNull().default("pending"),
    attempts: integer("attempts").notNull().default(0),
    lastError: text("last_error"),
    nextAttemptAt: timestamp("next_attempt_at", { withTimezone: true }).notNull().defaultNow(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    sentAt: timestamp("sent_at", { withTimezone: true }),
  },
  (t) => [index("crm_sync_user_idx").on(t.userId)],
);

// --- ربات تلگرام بک‌آپ: اتصال هر عضو تیم به چت خصوصی ---
// یک ردیف به‌ازای هر عضو (user_id یکتا) و حداکثر یک چت (chat_id یکتا).
// کد تأیید فقط هش می‌شود و پس از مصرف پاک می‌شود؛ chat_id پس از تأیید
// ماندگار است تا ارسال دوره‌ای بدون دخالت مالک انجام شود.
export const backupTelegramRecipients = pgTable(
  "backup_telegram_recipients",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    chatId: text("chat_id"),
    telegramName: text("telegram_name").notNull().default(""),
    telegramUsername: text("telegram_username").notNull().default(""),
    codeHash: text("code_hash").notNull().default(""),
    codeExpiresAt: timestamp("code_expires_at", { withTimezone: true }),
    codeAttempts: integer("code_attempts").notNull().default(0),
    verifiedAt: timestamp("verified_at", { withTimezone: true }),
    lastSentAt: timestamp("last_sent_at", { withTimezone: true }),
    lastStatus: text("last_status").notNull().default(""), // "" | "SENT" | "SENT_PARTIAL" | "FAILED"
    lastError: text("last_error").notNull().default(""),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("backup_telegram_recipients_user_idx").on(t.userId),
    uniqueIndex("backup_telegram_recipients_chat_idx").on(t.chatId),
  ],
);
