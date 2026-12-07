import { sql } from "drizzle-orm";
import { db, pool } from "@/db";
import { DEFAULT_CONTRACT_TEXT } from "@/db/schema";

/**
 * مهاجرت خودکار و idempotent دیتابیس.
 * این تابع در اولین درخواست اجرا می‌شود و تمام جداول و ستون‌های مورد نیاز را
 * در صورت نبود ایجاد می‌کند؛ بنابراین روی هر سرور جدید یا دیتابیس قدیمی،
 * ساختار همیشه با کد هماهنگ می‌ماند و نیازی به اجرای دستی drizzle-kit push نیست.
 */

let migrated = false;
let migratePromise: Promise<void> | null = null;

/**
 * نسخه ۲.۶ — تشخیص فاز build: حین `next build` صفحات عمومی ایستا prerender
 * می‌شوند و getSettings/ensureSchema را صدا می‌زنند؛ در آن مرحله هیچ دیتابیس
 * واقعی وجود ندارد (Dockerfile هم DATABASE_URL را به placeholder می‌دهد).
 * ensureSchema در build خطایش را بلعیده و بی‌درنگ برمی‌گردد — در runtime اولین
 * درخواست، مهاجرت واقعی اجرا می‌شود (flag migrated در build ست نمی‌شود).
 */
function isBuildPhase(): boolean {
  return process.env.NEXT_PHASE === "phase-production-build";
}

/**
 * تشخیص خطاهای «دیتابیس هنوز آماده نیست» (نه یک باگ واقعی در SQL). این کدها
 * دقیقاً همان چیزی هستند که pg موقع تلاش اتصال به Postgres‌ای که کانتینرش تازه
 * بالا آمده و هنوز کاملاً پذیرای کانکشن نیست برمی‌گرداند:
 *   ECONNREFUSED  → پورت هنوز باز نشده
 *   57P03         → "the database system is starting up"
 *   ETIMEDOUT     → healthcheck پاس شده ولی سرویس زیر بار اولیه‌ی خودش کند است
 * برای این حالت‌ها (فقط این حالت‌ها) منطقی است چند بار با فاصله دوباره تلاش
 * کنیم؛ برای بقیه‌ی خطاها (مثلا SQL نادرست) بلافاصله throw می‌کنیم چون تلاش
 * مجدد کمکی نمی‌کند.
 */
function isDatabaseNotReadyError(error: unknown): boolean {
  const code = (error as { code?: string } | null)?.code;
  return code === "ECONNREFUSED" || code === "57P03" || code === "ETIMEDOUT" || code === "EAI_AGAIN";
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function ensureSchema(): Promise<void> {
  if (migrated) return;
  // نسخه ۲.۶ — build بدون دیتابیس: هیچ تلاش اتصالی انجام نمی‌شود و خطا بالا
  // نمی‌آید تا prerender صفحات ایستا قرمز نشود.
  if (isBuildPhase()) return;
  if (!migratePromise) migratePromise = runMigrationWithRetry();
  await migratePromise;
}

/**
 * دور اول migrate.ts قبلاً با اولین خطای اتصال بلافاصله شکست می‌خورد و throw
 * می‌کرد — یعنی اگر کانتینر اپ فقط چند ثانیه زودتر از کامل‌آماده‌شدن Postgres
 * اولین درخواست HTTP را می‌گرفت (که Docker healthcheck آن را «سالم» تشخیص داده
 * ولی Postgres هنوز در حال recovery/initdb داخلی خودش بود)، همان اولین
 * بازدیدکننده صفحه‌ی خطا می‌دید و تنها راه‌حلش رفرش دستی بود. حالا در همین
 * سناریوی مشخص (نه در خطاهای دیگر) خودمان تا ۵ بار با فاصله‌ی کوتاه دوباره
 * تلاش می‌کنیم؛ در عمل یعنی کاربر اصلاً خطا نمی‌بیند و فقط رندر صفحه‌ی اول
 * چند صدم ثانیه بیشتر طول می‌کشد.
 */
async function runMigrationWithRetry(): Promise<void> {
  const maxAttempts = 5;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      await runMigration();
      return;
    } catch (error) {
      const isLastAttempt = attempt === maxAttempts;
      if (!isDatabaseNotReadyError(error) || isLastAttempt) {
        migratePromise = null;
        throw error;
      }
      console.warn(
        `[migrate] دیتابیس هنوز آماده نیست (تلاش ${attempt}/${maxAttempts})، تلاش مجدد پس از تاخیر...`
      );
      await sleep(attempt * 800);
    }
  }
}

async function runMigration(): Promise<void> {
  try {
    // ---------------------------------------------------------------------
    // نسخه‌ی ۲.۰.۳ — چیدمان بلوکی: قبلاً ~۱۵۰ دستور DDL تک‌تک و ترتیبی با
    // db.execute اجرا می‌شد (هر کدام یک رفت‌وبرگشت به دیتابیس) و روی سردبوتِ
    // بعد از هر deploy چند ثانیه به اولین درخواست اضافه می‌کرد. حالا همان
    // دستورات (بدون هیچ تغییری در متن SQL) در چند بلوک multi-statement جمع
    // می‌شوند و هر بلوک با یک pool.query در «یک» رفت‌وبرگشت اجرا می‌شود.
    //
    // چرا pool.query و نه db.execute؟ drizzle با db.execute از پروتکل
    // توسعه‌یافته‌ی pg استفاده می‌کند که چند دستور در یک رشته را نمی‌پذیرد؛
    // pool.query بدون پارامتر از پروتکل ساده استفاده می‌کند و اجرای
    // multi-statement را به‌صورت تراکنش ضمنی (implicit transaction) انجام
    // می‌دهد — اگر یک دستور شکست بخورد، کل بلوک rollback می‌شود.
    // ترتیب وابستگی‌ها (جدول قبل از FK، جدول قبل از ALTER) عیناً حفظ شده و
    // همه‌ی دستورات idempotent هستند (IF NOT EXISTS / DO $ ... EXCEPTION).
    // هیچ ورودی کاربری این‌جا وجود ندارد؛ همه‌چیز ثابت کد است.
    // ---------------------------------------------------------------------
    const statements: string[] = [];
    function stage(stmt: string | TemplateStringsArray): void {
      const text = typeof stmt === "string" ? stmt : stmt.join("");
      if (text.trim()) statements.push(text);
    }
    /**
     * اجرای آنیِ صف تا این نقطه — فقط قبل از دستورات پارامتری db.execute
     * لازم است تا ترتیب وابستگی (مثلاً ALTER ستون contract_text قبل از
     * UPDATE پارامتری متن پیش‌فرض) حفظ شود.
     */
    async function flush(): Promise<void> {
      await flushAndRun(statements);
    }
    // (کد تولیدشده در ادامه: دستورات با stage(...) صف می‌شوند و در پایان
    // flushAndRun به بلوک‌های حداکثر ~۸۰ دستوری تقسیم و اجرا می‌شوند.)

    stage(`
      CREATE TABLE IF NOT EXISTS "users" (
        "id" text PRIMARY KEY,
        "name" text NOT NULL,
        -- نسخه ۳.۶ — اختیاری: کاربر تازه‌ی ورود با گوگل هنوز شماره ندارد و
        -- در /complete-phone آن را تکمیل می‌کند (ALTER پایین‌تر دیتابیس‌های
        -- موجود را هم به همین وضعیت مهاجرت می‌دهد).
        "phone" text UNIQUE,
        "phone_verified" boolean NOT NULL DEFAULT false,
        "email" text NOT NULL UNIQUE,
        "email_verified" boolean NOT NULL DEFAULT false,
        "password_hash" text,
        "role" text NOT NULL DEFAULT 'CUSTOMER',
        "is_active" boolean NOT NULL DEFAULT true,
        "created_at" timestamptz NOT NULL DEFAULT now()
      );
    `);

    stage(`
      CREATE TABLE IF NOT EXISTS "otp_codes" (
        "id" text PRIMARY KEY,
        "identifier" text NOT NULL,
        "channel" text NOT NULL,
        "code" text NOT NULL,
        "expires_at" timestamptz NOT NULL,
        "consumed" boolean NOT NULL DEFAULT false,
        "created_at" timestamptz NOT NULL DEFAULT now()
      );
    `);

    stage(`
      CREATE TABLE IF NOT EXISTS "templates" (
        "id" text PRIMARY KEY,
        "title" text NOT NULL,
        "slug" text NOT NULL UNIQUE,
        "description" text NOT NULL DEFAULT '',
        "base_price" integer NOT NULL DEFAULT 0,
        "demo_url" text NOT NULL DEFAULT '',
        "cover_image" text NOT NULL DEFAULT '',
        "images" text[] NOT NULL DEFAULT ARRAY[]::text[],
        "features" text[] NOT NULL DEFAULT ARRAY[]::text[],
        "tech_stack" text[] NOT NULL DEFAULT ARRAY[]::text[],
        "is_active" boolean NOT NULL DEFAULT true,
        "is_featured" boolean NOT NULL DEFAULT false,
        "created_at" timestamptz NOT NULL DEFAULT now()
      );
    `);

    stage(`
      CREATE TABLE IF NOT EXISTS "blog_posts" (
        "id" text PRIMARY KEY,
        "title" text NOT NULL,
        "slug" text NOT NULL UNIQUE,
        "blocks" jsonb NOT NULL DEFAULT '[]'::jsonb,
        "content" text NOT NULL DEFAULT '',
        "excerpt" text NOT NULL DEFAULT '',
        "cover_image" text NOT NULL DEFAULT '',
        "seo_title" text NOT NULL DEFAULT '',
        "meta_description" text NOT NULL DEFAULT '',
        "keywords" text[] NOT NULL DEFAULT ARRAY[]::text[],
        "author_name" text NOT NULL DEFAULT 'مدیرعامل ZeNOxWeb',
        "is_published" boolean NOT NULL DEFAULT false,
        "published_at" timestamptz,
        "created_at" timestamptz NOT NULL DEFAULT now()
      );
    `);

    stage(`
      CREATE TABLE IF NOT EXISTS "telegram_bots" (
        "id" text PRIMARY KEY,
        "title" text NOT NULL,
        "slug" text NOT NULL UNIQUE,
        "description" text NOT NULL DEFAULT '',
        "base_price" integer NOT NULL DEFAULT 0,
        "cover_image" text NOT NULL DEFAULT '',
        "images" text[] NOT NULL DEFAULT ARRAY[]::text[],
        "features" text[] NOT NULL DEFAULT ARRAY[]::text[],
        "tech_stack" text[] NOT NULL DEFAULT ARRAY[]::text[],
        "demo_url" text NOT NULL DEFAULT '',
        "is_active" boolean NOT NULL DEFAULT true,
        "is_featured" boolean NOT NULL DEFAULT false,
        "created_at" timestamptz NOT NULL DEFAULT now()
      );
    `);

    stage(`
      CREATE TABLE IF NOT EXISTS "orders" (
        "id" text PRIMARY KEY,
        "customer_id" text NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
        "product_type" text NOT NULL DEFAULT 'TEMPLATE',
        "template_id" text REFERENCES "templates"("id"),
        "telegram_bot_id" text REFERENCES "telegram_bots"("id"),
        "customization_notes" text NOT NULL DEFAULT '',
        "quoted_design_price" integer,
        "hosting_price" integer NOT NULL DEFAULT 0,
        "admin_note" text,
        "total_price" integer,
        "status" text NOT NULL DEFAULT 'AWAITING_QUOTE',
        "domain" text,
        "server_info" text,
        "payment_ref_id" text,
        "deliverable_file_name" text,
        "deliverable_stored_name" text,
        "deliverable_uploaded_at" timestamptz,
        "quoted_at" timestamptz,
        "approved_at" timestamptz,
        "paid_at" timestamptz,
        "delivered_at" timestamptz,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        "updated_at" timestamptz NOT NULL DEFAULT now()
      );
    `);

    stage(`
      CREATE TABLE IF NOT EXISTS "transactions" (
        "id" text PRIMARY KEY,
        "order_id" text NOT NULL REFERENCES "orders"("id") ON DELETE CASCADE,
        "gateway" text NOT NULL DEFAULT 'MOCK',
        "amount" integer NOT NULL,
        "status" text NOT NULL DEFAULT 'PENDING',
        "ref_id" text,
        "authority" text,
        "created_at" timestamptz NOT NULL DEFAULT now()
      );
    `);

    stage(`
      CREATE TABLE IF NOT EXISTS "site_visits" (
        "id" text PRIMARY KEY,
        "path" text NOT NULL,
        "created_at" timestamptz NOT NULL DEFAULT now()
      );
    `);

    stage(`
      CREATE TABLE IF NOT EXISTS "site_settings" (
        "id" text PRIMARY KEY,
        "site_name" text NOT NULL DEFAULT 'زنوکس وب',
        "hero_title" text NOT NULL DEFAULT '',
        "hero_subtitle" text NOT NULL DEFAULT '',
        -- مقادیر پیش‌فرض نصب تازه همان چیزی است که روی سایت دیده می‌شود؛
        -- پیش‌فرض قدیمی («ساخت سایت شخصی خودتون» / «/shop») فقط برای
        -- نصب‌های موجود در مهاجرت اصلاح می‌شود (پایین همین فایل).
        "hero_cta_text" text NOT NULL DEFAULT 'مشاوره رایگان',
        "hero_cta_link" text NOT NULL DEFAULT '/consultation',
        "enamad_image" text NOT NULL DEFAULT '',
        "enamad_link" text NOT NULL DEFAULT '',
        "telegram_id" text NOT NULL DEFAULT '',
        "whatsapp_number" text NOT NULL DEFAULT '',
        "support_email" text NOT NULL DEFAULT '',
        "support_phone" text NOT NULL DEFAULT '',
        "address" text NOT NULL DEFAULT '',
        "socials" jsonb NOT NULL DEFAULT '[]'::jsonb,
        "homepage_blocks" jsonb NOT NULL DEFAULT '[]'::jsonb,
        "gateway_name" text NOT NULL DEFAULT 'MOCK',
        "gateway_merchant_id" text NOT NULL DEFAULT '',
        "gateway_enabled" boolean NOT NULL DEFAULT true,
        "support_email_template" text NOT NULL DEFAULT '',
        "updated_at" timestamptz NOT NULL DEFAULT now()
      );
    `);

    stage(`
      CREATE TABLE IF NOT EXISTS "support_tickets" (
        "id" text PRIMARY KEY,
        "customer_id" text NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
        "order_id" text REFERENCES "orders"("id") ON DELETE SET NULL,
        "subject" text NOT NULL,
        "message" text NOT NULL,
        "status" text NOT NULL DEFAULT 'OPEN',
        "priority" text NOT NULL DEFAULT 'NORMAL',
        "created_at" timestamptz NOT NULL DEFAULT now(),
        "updated_at" timestamptz NOT NULL DEFAULT now()
      );
    `);

    stage(`
      CREATE TABLE IF NOT EXISTS "ticket_replies" (
        "id" text PRIMARY KEY,
        "ticket_id" text NOT NULL REFERENCES "support_tickets"("id") ON DELETE CASCADE,
        "sender_id" text NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
        "message" text NOT NULL,
        "is_staff" boolean NOT NULL DEFAULT false,
        "created_at" timestamptz NOT NULL DEFAULT now()
      );
    `);

    // ستون‌هایی که ممکن است روی دیتابیس‌های قدیمی وجود نداشته باشند
    stage(`
      ALTER TABLE "site_settings"
      ADD COLUMN IF NOT EXISTS "support_email_template" text NOT NULL DEFAULT '';
    `);
    stage(`
      ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "is_active" boolean NOT NULL DEFAULT true;
    `);
    stage(`
      ALTER TABLE "templates" ADD COLUMN IF NOT EXISTS "cover_image" text NOT NULL DEFAULT '';
    `);
    stage(`
      ALTER TABLE "templates" ADD COLUMN IF NOT EXISTS "is_featured" boolean NOT NULL DEFAULT false;
    `);
    stage(`
      ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "hosting_price" integer NOT NULL DEFAULT 0;
    `);
    // اجازه‌ی سفارش بدون قالب (مثلا سفارش ربات تلگرامی)
    stage(`ALTER TABLE "orders" ALTER COLUMN "template_id" DROP NOT NULL;`);
    stage(`
      ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "product_type" text NOT NULL DEFAULT 'TEMPLATE';
    `);
    stage(`ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "telegram_bot_id" text;`);
    stage(`
      DO $body$ BEGIN
        ALTER TABLE "orders" ADD CONSTRAINT "orders_telegram_bot_id_fkey"
          FOREIGN KEY ("telegram_bot_id") REFERENCES "telegram_bots"("id");
      EXCEPTION WHEN duplicate_object THEN NULL;
      END $body$;
    `);
    stage(`ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "deliverable_file_name" text;`);
    stage(`ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "deliverable_stored_name" text;`);
    stage(`ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "deliverable_uploaded_at" timestamptz;`);

    stage(`
      ALTER TABLE "site_settings" ADD COLUMN IF NOT EXISTS "logo_url" text NOT NULL DEFAULT '';
    `);
    // لوگوی اختصاصی دارک‌مود (فاز ۲.۰.۱) — اختیاری؛ خالی = استفاده از logoUrl
    stage(`
      ALTER TABLE "site_settings" ADD COLUMN IF NOT EXISTS "logo_dark_url" text NOT NULL DEFAULT '';
    `);
    stage(`
      ALTER TABLE "site_settings" ADD COLUMN IF NOT EXISTS "check_icon_url" text NOT NULL DEFAULT '';
    `);
    stage(`
      ALTER TABLE "site_settings" ADD COLUMN IF NOT EXISTS "cross_icon_url" text NOT NULL DEFAULT '';
    `);
    stage(`
      ALTER TABLE "site_settings" ADD COLUMN IF NOT EXISTS "comparison_table" jsonb NOT NULL DEFAULT '{}'::jsonb;
    `);
    stage(`
      ALTER TABLE "site_settings" ADD COLUMN IF NOT EXISTS "deployment_base_price" integer NOT NULL DEFAULT 500000;
    `);

    // --- جداول جدید: Provider Pattern پرداخت/اطلاع‌رسانی + مدیریت سرور ---
    stage(`
      CREATE TABLE IF NOT EXISTS "payment_provider_settings" (
        "id" text PRIMARY KEY,
        "label" text NOT NULL,
        "is_enabled" boolean NOT NULL DEFAULT false,
        "is_default" boolean NOT NULL DEFAULT false,
        "allow_customer_choice" boolean NOT NULL DEFAULT false,
        "config" jsonb NOT NULL DEFAULT '{}'::jsonb,
        "sort_order" integer NOT NULL DEFAULT 0,
        "updated_at" timestamptz NOT NULL DEFAULT now()
      );
    `);

    stage(`
      CREATE TABLE IF NOT EXISTS "notification_logs" (
        "id" text PRIMARY KEY,
        "channel" text NOT NULL,
        "provider" text NOT NULL,
        "event" text NOT NULL,
        "recipient" text NOT NULL,
        "order_id" text REFERENCES "orders"("id") ON DELETE SET NULL,
        "subject" text NOT NULL DEFAULT '',
        "body" text NOT NULL DEFAULT '',
        "status" text NOT NULL DEFAULT 'PENDING',
        "error_message" text,
        "attempts" integer NOT NULL DEFAULT 0,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        "sent_at" timestamptz
      );
    `);

    // شمارنده‌ی تلاش نادرست برای تایید OTP (جلوگیری از brute-force حدس کد)
    stage(`
      ALTER TABLE "otp_codes" ADD COLUMN IF NOT EXISTS "attempts" integer NOT NULL DEFAULT 0;
    `);

    // --- سفارش دیپلوی مستقیم بدون نیاز به بررسی متخصص، انتخاب سرور توسط
    // مشتری یا ما، و لاگ کامل فعالیت سفارش ---
    stage(`
      ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "server_choice" text NOT NULL DEFAULT 'OURS';
    `);
    stage(`
      ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "customer_server_notes" text NOT NULL DEFAULT '';
    `);
    stage(`ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "deployment_fee" integer;`);
    stage(`
      ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "customer_project_file_name" text;
    `);
    stage(`
      ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "customer_project_stored_name" text;
    `);

    // امنیت: محدودسازی تلاش ورود با رمز عبور (جلوگیری از brute-force روی
    // حساب مالک/ادمین/مشتری)
    stage(`
      CREATE TABLE IF NOT EXISTS "user_sessions" (
        "id" text PRIMARY KEY,
        "user_id" text NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
        "ip" text NOT NULL DEFAULT 'unknown',
        "user_agent" text NOT NULL DEFAULT '',
        "device_label" text NOT NULL DEFAULT '',
        "created_at" timestamptz NOT NULL DEFAULT now(),
        "last_seen_at" timestamptz NOT NULL DEFAULT now(),
        "revoked_at" timestamptz,
        "revoke_reason" text NOT NULL DEFAULT ''
      );
    `);

    stage(`
      CREATE TABLE IF NOT EXISTS "error_logs" (
        "id" text PRIMARY KEY,
        "message" text NOT NULL,
        "stack" text NOT NULL DEFAULT '',
        "digest" text NOT NULL DEFAULT '',
        "source" text NOT NULL DEFAULT 'SERVER',
        "severity" text NOT NULL DEFAULT 'ERROR',
        "path" text NOT NULL DEFAULT '',
        "method" text NOT NULL DEFAULT '',
        "status_code" integer,
        "user_id" text REFERENCES "users"("id") ON DELETE SET NULL,
        "user_role" text NOT NULL DEFAULT '',
        "user_name" text NOT NULL DEFAULT '',
        "ip" text NOT NULL DEFAULT 'unknown',
        "user_agent" text NOT NULL DEFAULT '',
        "device_label" text NOT NULL DEFAULT '',
        "context" jsonb,
        "notified_at" timestamptz,
        "created_at" timestamptz NOT NULL DEFAULT now()
      );
    `);

    stage(`
      CREATE TABLE IF NOT EXISTS "login_attempts" (
        "id" text PRIMARY KEY,
        "identifier" text NOT NULL,
        "ip" text NOT NULL DEFAULT 'unknown',
        "success" boolean NOT NULL,
        "created_at" timestamptz NOT NULL DEFAULT now()
      );
    `);
    stage(`
      CREATE INDEX IF NOT EXISTS "login_attempts_identifier_created_idx"
        ON "login_attempts" ("identifier", "created_at");
    `);
    stage(`
      CREATE INDEX IF NOT EXISTS "login_attempts_ip_created_idx"
        ON "login_attempts" ("ip", "created_at");
    `);

    // لاگ فعالیت سفارش — تاریخچه‌ی شفاف برای مشتری و ادمین
    stage(`
      CREATE TABLE IF NOT EXISTS "order_events" (
        "id" text PRIMARY KEY,
        "order_id" text NOT NULL REFERENCES "orders"("id") ON DELETE CASCADE,
        "actor_id" text REFERENCES "users"("id") ON DELETE SET NULL,
        "actor_name" text NOT NULL DEFAULT '',
        "actor_role" text NOT NULL DEFAULT 'SYSTEM',
        "event_type" text NOT NULL,
        "description" text NOT NULL DEFAULT '',
        "created_at" timestamptz NOT NULL DEFAULT now()
      );
    `);
    stage(`
      CREATE INDEX IF NOT EXISTS "order_events_order_id_idx" ON "order_events" ("order_id");
    `);

    // دسترسی‌های سطحی ادمین (Owner می‌تواند مشخص کند هر ادمین فقط به کدام
    // بخش‌های پنل دسترسی داشته باشد) — قبلاً هر ADMIN به تمام پنل (به‌جز چهار
    // بخش ownerOnly) دسترسی کامل داشت.
    stage(`
      ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "permissions" jsonb NOT NULL DEFAULT '[]'::jsonb;
    `);

    // بازتعریف دلخواه آیکون‌های سایت (Material Symbols) از پنل تنظیمات —
    // قبلاً آیکون‌های ثابت سایت فقط فایل SVG بودند و در دیتابیس ذخیره نمی‌شدند.
    stage(`
      ALTER TABLE "site_settings" ADD COLUMN IF NOT EXISTS "icon_overrides" jsonb NOT NULL DEFAULT '{}'::jsonb;
    `);

    // سوالات متداول (FAQ) — قبلاً این بخش اصلاً وجود نداشت؛ لینک «وبلاگ» در
    // ناوبری اکنون به صفحه‌ای می‌رود که پیش‌فرض تبِ سوالات متداول را نشان
    // می‌دهد و تب وبلاگ کنارش است.
    stage(`
      ALTER TABLE "site_settings" ADD COLUMN IF NOT EXISTS "faq_items" jsonb NOT NULL DEFAULT '[]'::jsonb;
    `);

    // تگ‌های سئوی صفحه اصلی (عنوان/توضیحات/کلمات کلیدی) و کدهای تایید مالکیت
    // گوگل سرچ کنسول / بینگ وبمستر — قبلاً این‌ها یا در کد هاردکد بودند یا
    // فقط از .env روی سرور خوانده می‌شدند؛ حالا از پنل تنظیمات قابل مدیریت‌اند.
    stage(`
      ALTER TABLE "site_settings" ADD COLUMN IF NOT EXISTS "seo_title" text NOT NULL DEFAULT '';
    `);
    stage(`
      ALTER TABLE "site_settings" ADD COLUMN IF NOT EXISTS "seo_description" text NOT NULL DEFAULT '';
    `);
    stage(`
      ALTER TABLE "site_settings" ADD COLUMN IF NOT EXISTS "seo_keywords" text[] NOT NULL DEFAULT ARRAY[]::text[];
    `);
    stage(`
      ALTER TABLE "site_settings" ADD COLUMN IF NOT EXISTS "google_site_verification" text NOT NULL DEFAULT '';
    `);
    stage(`
      ALTER TABLE "site_settings" ADD COLUMN IF NOT EXISTS "bing_site_verification" text NOT NULL DEFAULT '';
    `);
    // نسخه ۳.۲ — سئوی هر صفحه و نقشه‌ی جستجو. افزایشی و بی‌خطر برای داده‌ی
    // موجود؛ همه‌ی مقادیر قبلی دست‌نخورده می‌مانند.
    stage(`
      ALTER TABLE "site_settings" ADD COLUMN IF NOT EXISTS "seo_pages" jsonb NOT NULL DEFAULT '{}'::jsonb;
    `);
    stage(`
      ALTER TABLE "site_settings" ADD COLUMN IF NOT EXISTS "seo_keyword_map" jsonb NOT NULL DEFAULT '[]'::jsonb;
    `);

    // نسخه ۳.۳ — پیکربندی فنی سئو در بخش مستقل /admin/seo:
    // IndexNow قابل‌مدیریت، فایل‌های تأیید مالکیت، قواعد robots و
    // پیش‌فرض‌های اشتراک‌گذاری. همه افزایشی و بی‌خطر برای داده‌ی موجود.
    stage(`
      ALTER TABLE "site_settings" ADD COLUMN IF NOT EXISTS "index_now_key" text NOT NULL DEFAULT '';
    `);
    stage(`
      ALTER TABLE "site_settings" ADD COLUMN IF NOT EXISTS "index_now_auto_submit" boolean NOT NULL DEFAULT true;
    `);
    stage(`
      ALTER TABLE "site_settings" ADD COLUMN IF NOT EXISTS "seo_verification_files" jsonb NOT NULL DEFAULT '[]'::jsonb;
    `);
    stage(`
      ALTER TABLE "site_settings" ADD COLUMN IF NOT EXISTS "seo_robots" jsonb NOT NULL DEFAULT '{}'::jsonb;
    `);
    stage(`
      ALTER TABLE "site_settings" ADD COLUMN IF NOT EXISTS "seo_og_image" text NOT NULL DEFAULT '';
    `);
    stage(`
      ALTER TABLE "site_settings" ADD COLUMN IF NOT EXISTS "seo_twitter_handle" text NOT NULL DEFAULT '';
    `);
    // robots.txt کامل قابل‌ویرایش (خالی = خروجی استاندارد) + دسته‌بندی
    // نمونه‌کارها و قواعد تگ خودکار. همه افزایشی و بی‌خطر برای داده‌ی موجود.
    stage(`
      ALTER TABLE "site_settings" ADD COLUMN IF NOT EXISTS "seo_robots_text" text NOT NULL DEFAULT '';
    `);
    // سیاست robots نسخه‌ی قبلی به‌صورت متن کامل در پنل ذخیره شده بود؛ حالا
    // همان سیاست در `defaultRobotsText` کد-owned است (Content-Signal + بلاک
    // آموزش + مسیرهای فنی). فقط همان متن قدیمی و فقط وقتی Content-Signal
    // ندارد پاک می‌شود تا خروجی تازه سرو شود؛ هر ویرایش دیگر مالک دست‌نخورده
    // می‌ماند. idempotent: بعد از اجرای اول شرط اول دیگر برقرار نیست.
    stage(`
      UPDATE "site_settings"
      SET "seo_robots_text" = ''
      WHERE "id" = 'main'
        AND "seo_robots_text" ILIKE '%AI Search Allowed / AI Training Blocked%'
        AND LOWER("seo_robots_text") NOT LIKE '%content-signal:%';
    `);
    stage(`
      ALTER TABLE "site_settings" ADD COLUMN IF NOT EXISTS "portfolio_categories" jsonb NOT NULL DEFAULT '[]'::jsonb;
    `);
    stage(`
      ALTER TABLE "site_settings" ADD COLUMN IF NOT EXISTS "portfolio_tag_rules" jsonb NOT NULL DEFAULT '[]'::jsonb;
    `);

    // شماره موبایل ادمین/مالک برای دریافت پیامک اطلاع‌رسانی هنگام پرداخت هر
    // سفارش — قبلاً این اطلاع‌رسانی داخلی اصلاً وجود نداشت، فقط مشتری پیامک/
    // ایمیل «پرداخت تایید شد» را می‌گرفت.
    stage(`
      ALTER TABLE "site_settings" ADD COLUMN IF NOT EXISTS "order_notify_phone" text NOT NULL DEFAULT '';
    `);

    // کمپین‌های پیام تبلیغاتی انبوه (پیامک/ایمیل) برای همه‌ی اعضا یا یک
    // دسته‌ی خاص (مثلا فقط خریداران قالب، یا فقط کاربران با سفارش تحویل‌شده).
    stage(`
      CREATE TABLE IF NOT EXISTS "marketing_campaigns" (
        "id" text PRIMARY KEY,
        "channel" text NOT NULL,
        "audience_type" text NOT NULL,
        "audience_param" text NOT NULL DEFAULT '',
        "subject" text NOT NULL DEFAULT '',
        "body" text NOT NULL,
        "recipient_count" integer NOT NULL DEFAULT 0,
        "sent_count" integer NOT NULL DEFAULT 0,
        "failed_count" integer NOT NULL DEFAULT 0,
        "created_by" text NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
        "created_at" timestamptz NOT NULL DEFAULT now()
      );
    `);

    // --- خلاصه‌ی دلیل شکست کمپین پیامکی/ایمیلی (نمایش در تاریخچه‌ی کمپین‌ها) ---
    stage(`
      ALTER TABLE "marketing_campaigns" ADD COLUMN IF NOT EXISTS "error_summary" text NOT NULL DEFAULT '';
    `);

    // --- خدمات اضافه‌ی قابل‌انتخاب کنار سفارش (مثلا «سئوی حرفه‌ای»، «دیپلوی») ---
    stage(`
      CREATE TABLE IF NOT EXISTS "addon_services" (
        "id" text PRIMARY KEY,
        "title" text NOT NULL,
        "description" text NOT NULL DEFAULT '',
        "price" integer NOT NULL DEFAULT 0,
        "target_product_types" text[] NOT NULL DEFAULT ARRAY['TEMPLATE','TELEGRAM_BOT']::text[],
        "sort_order" integer NOT NULL DEFAULT 0,
        "is_active" boolean NOT NULL DEFAULT true,
        "created_at" timestamptz NOT NULL DEFAULT now()
      );
    `);

    stage(`
      CREATE TABLE IF NOT EXISTS "order_addon_services" (
        "id" text PRIMARY KEY,
        "order_id" text NOT NULL REFERENCES "orders"("id") ON DELETE CASCADE,
        "addon_service_id" text REFERENCES "addon_services"("id") ON DELETE SET NULL,
        "title" text NOT NULL,
        "price" integer NOT NULL DEFAULT 0,
        "created_at" timestamptz NOT NULL DEFAULT now()
      );
    `);
    stage(`
      CREATE INDEX IF NOT EXISTS "order_addon_services_order_id_idx" ON "order_addon_services" ("order_id");
    `);
    stage(`
      ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "addon_services_total" integer NOT NULL DEFAULT 0;
    `);

    // --- توضیح کامل (برای بخش «خدمات زنوکس» صفحه‌ی اصلی) و شرطی‌سازی خدمات
    // اضافه (انتخاب یک خدمت می‌تواند خدمات ناسازگار دیگر را غیرفعال کند).
    stage(`
      ALTER TABLE "addon_services" ADD COLUMN IF NOT EXISTS "full_description" text NOT NULL DEFAULT '';
    `);
    stage(`
      ALTER TABLE "addon_services" ADD COLUMN IF NOT EXISTS "excludes_addon_service_ids" text[] NOT NULL DEFAULT ARRAY[]::text[];
    `);

    // --- تیکت پشتیبانی: بستن دائمی (بدون امکان بازگشایی) + الزام کد تایید
    // پیامکی هنگام ثبت تیکت جدید (جلوگیری از ارسال رگباری تیکت). خودِ کد
    // تایید از همان جدول otp_codes با channel="PHONE" استفاده می‌کند؛ نیازی
    // به جدول جدید نیست.
    stage(`
      ALTER TABLE "support_tickets" ADD COLUMN IF NOT EXISTS "closed_at" timestamptz;
    `);
    stage(`
      ALTER TABLE "support_tickets" ADD COLUMN IF NOT EXISTS "closed_by_name" text NOT NULL DEFAULT '';
    `);

    // --- پشتیبانی از جریان OTP آموت (SendQuickOTP/VerifyQuickOTP): کد و
    // تاییدش کاملاً سمت آموت انجام می‌شود، پس ردیف otp_codes مربوطه دیگر
    // کد/هش داخلی ندارد (code خالی می‌ماند) و به‌جایش externalProvider/
    // externalRef مقدار OTPId بازگشتی آموت را نگه می‌دارند. ستون code را
    // هم به NOT NULL DEFAULT '' تغییر می‌دهیم (قبلاً NOT NULL بدون دیفالت
    // بود) تا insert بدون کد برای این جریان ممکن باشد.
    stage(`
      ALTER TABLE "otp_codes" ALTER COLUMN "code" SET DEFAULT '';
    `);
    stage(`
      ALTER TABLE "otp_codes" ADD COLUMN IF NOT EXISTS "external_provider" text;
    `);
    stage(`
      ALTER TABLE "otp_codes" ADD COLUMN IF NOT EXISTS "external_ref" text;
    `);

    // --- توکن‌های اختصاصی آموت برای سه هدف مستقل پیامکی (تبلیغاتی/
    // اطلاع‌رسانی سفارش/OTP) — به‌جای یک Provider مشترک سراسری، هرکدام
    // می‌تواند از پنل تنظیمات (فقط OWNER) توکن/خط جدای خودش را بگیرد.
    stage(`
      ALTER TABLE "site_settings" ADD COLUMN IF NOT EXISTS "amoot_token_marketing" text NOT NULL DEFAULT '';
    `);
    stage(`
      ALTER TABLE "site_settings" ADD COLUMN IF NOT EXISTS "amoot_line_marketing" text NOT NULL DEFAULT '';
    `);
    stage(`
      ALTER TABLE "site_settings" ADD COLUMN IF NOT EXISTS "amoot_token_order" text NOT NULL DEFAULT '';
    `);
    stage(`
      ALTER TABLE "site_settings" ADD COLUMN IF NOT EXISTS "amoot_line_order" text NOT NULL DEFAULT '';
    `);
    stage(`
      ALTER TABLE "site_settings" ADD COLUMN IF NOT EXISTS "amoot_token_otp" text NOT NULL DEFAULT '';
    `);

    // --- انتخاب Provider پیامکی برای هر هدف (تبلیغات/سفارش/OTP) ---
    // خالی = خودکار. انتخاب صریح ادمین هرگز بی‌صدا به سرویس دیگری سوییچ نمی‌شود.
    stage(`
      ALTER TABLE "site_settings" ADD COLUMN IF NOT EXISTS "sms_provider_marketing" text NOT NULL DEFAULT '';
    `);
    stage(`
      ALTER TABLE "site_settings" ADD COLUMN IF NOT EXISTS "sms_provider_order" text NOT NULL DEFAULT '';
    `);
    stage(`
      ALTER TABLE "site_settings" ADD COLUMN IF NOT EXISTS "sms_provider_otp" text NOT NULL DEFAULT '';
    `);

    // --- بات تلگرام داخلی اطلاع‌رسانی سفارش (مالک/ادمین‌ها) — کاملاً مجزا
    // از جدول telegram_bots (که محصول قابل‌فروش است).
    stage(`
      ALTER TABLE "site_settings" ADD COLUMN IF NOT EXISTS "telegram_notify_bot_token" text NOT NULL DEFAULT '';
    `);
    stage(`
      ALTER TABLE "site_settings" ADD COLUMN IF NOT EXISTS "telegram_notify_chat_ids" text[] NOT NULL DEFAULT ARRAY[]::text[];
    `);

    // --- متن قرارداد سفارش (قابل‌ویرایش از پنل تنظیمات، فقط OWNER) — قبل از
    // پرداخت به مشتری نمایش داده می‌شود و باید صراحتاً تایید شود. ستون ابتدا
    // با DEFAULT خالی ساخته می‌شود (چون ADD COLUMN ... DEFAULT با یک مقدار
    // طولانی/چندخطی به‌صورت رشته‌ی خام SQL شکننده و مستعد خطای escape است)؛
    // بلافاصله بعد، اگر مقدار هنوز خالی است (نصب قدیمی/از قبل موجود)، با یک
    // UPDATE پارامتری (نه رشته‌ی خام) متن پیش‌فرض ست می‌شود — همان چیزی که
    // ادمین بعداً آزادانه از پنل تنظیمات جایگزین می‌کند.
    stage(`
      ALTER TABLE "site_settings" ADD COLUMN IF NOT EXISTS "contract_text" text NOT NULL DEFAULT '';
    `);
    await flush();
    await db.execute(
      sql`UPDATE "site_settings" SET "contract_text" = ${DEFAULT_CONTRACT_TEXT} WHERE "contract_text" = '';`,
    );
    // --- زمان تایید قرارداد توسط مشتری برای یک سفارش مشخص — قبل از پرداخت
    // باید پر شده باشد (هم در UI و هم در payOrderAction به‌صورت سخت‌گیرانه
    // چک می‌شود)؛ اگر خالی باشد یعنی هنوز قرارداد را نخوانده/تایید نکرده.
    stage(`
      ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "contract_accepted_at" timestamptz;
    `);

    // --- بک‌آپ خودکار دیتابیس (ارسال ایمیلی) — تنظیمات دوره‌ی زمانی، ایمیل
    // مقصد و آخرین وضعیت اجرا، همگی از پنل تنظیمات (فقط OWNER) قابل مدیریت‌اند.
    stage(`
      ALTER TABLE "site_settings" ADD COLUMN IF NOT EXISTS "backup_enabled" boolean NOT NULL DEFAULT false;
    `);
    stage(`
      ALTER TABLE "site_settings" ADD COLUMN IF NOT EXISTS "backup_email" text NOT NULL DEFAULT '';
    `);
    stage(`
      ALTER TABLE "site_settings" ADD COLUMN IF NOT EXISTS "backup_interval_hours" integer NOT NULL DEFAULT 24;
    `);
    stage(`
      ALTER TABLE "site_settings" ADD COLUMN IF NOT EXISTS "backup_last_run_at" timestamptz;
    `);
    stage(`
      ALTER TABLE "site_settings" ADD COLUMN IF NOT EXISTS "backup_last_status" text NOT NULL DEFAULT '';
    `);
    stage(`
      ALTER TABLE "site_settings" ADD COLUMN IF NOT EXISTS "backup_last_error" text NOT NULL DEFAULT '';
    `);
    // --- ربات تلگرام بک‌آپ (نسخه ۴.۰.۱) ---
    // توکن/نام بات و کلید فعال‌سازی کانال تلگرام؛ همه افزایشی و idempotent.
    stage(`
      ALTER TABLE "site_settings" ADD COLUMN IF NOT EXISTS "backup_telegram_bot_token" text NOT NULL DEFAULT '';
    `);
    stage(`
      ALTER TABLE "site_settings" ADD COLUMN IF NOT EXISTS "backup_telegram_bot_username" text NOT NULL DEFAULT '';
    `);
    stage(`
      ALTER TABLE "site_settings" ADD COLUMN IF NOT EXISTS "backup_telegram_enabled" boolean NOT NULL DEFAULT false;
    `);
    // اتصال هر عضو تیم به چت خصوصی تلگرام. کد تأیید فقط هش‌شده ذخیره می‌شود
    // (مثل sso_codes) و پس از مصرف پاک می‌شود؛ chat_id یکتا جلوگیری می‌کند
    // یک چت به دو حساب وصل شود.
    stage(`
      CREATE TABLE IF NOT EXISTS "backup_telegram_recipients" (
        "id" text PRIMARY KEY,
        "user_id" text NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
        "chat_id" text,
        "telegram_name" text NOT NULL DEFAULT '',
        "telegram_username" text NOT NULL DEFAULT '',
        "code_hash" text NOT NULL DEFAULT '',
        "code_expires_at" timestamptz,
        "code_attempts" integer NOT NULL DEFAULT 0,
        "verified_at" timestamptz,
        "last_sent_at" timestamptz,
        "last_status" text NOT NULL DEFAULT '',
        "last_error" text NOT NULL DEFAULT '',
        "created_at" timestamptz NOT NULL DEFAULT now(),
        "updated_at" timestamptz NOT NULL DEFAULT now()
      );
    `);
    stage(`
      CREATE UNIQUE INDEX IF NOT EXISTS "backup_telegram_recipients_user_idx"
        ON "backup_telegram_recipients" ("user_id");
    `);
    stage(`
      CREATE UNIQUE INDEX IF NOT EXISTS "backup_telegram_recipients_chat_idx"
        ON "backup_telegram_recipients" ("chat_id");
    `);

    // --- ماژول «فعالیت ادمین‌ها و تسک‌ها» ---
    // صف کاری داخلی پنل ادمین: تسک‌های خودکار (از سفارش تازه) و دستی
    // (ساخته‌شده توسط ادمین). قفل claim با یک UPDATE شرطی اتمیک انجام می‌شود
    // (رجوع کنید به claimTask در src/lib/tasks.ts)، نه این‌جا در migration.
    stage(`
      CREATE TABLE IF NOT EXISTS "tasks" (
        "id" text PRIMARY KEY,
        "title" text NOT NULL,
        "description" text NOT NULL DEFAULT '',
        "type" text NOT NULL DEFAULT 'MANUAL',
        "source" text NOT NULL DEFAULT 'MANUAL_ADMIN',
        "status" text NOT NULL DEFAULT 'PENDING',
        "priority" integer NOT NULL DEFAULT 0,
        "created_by" text REFERENCES "users"("id") ON DELETE SET NULL,
        "assigned_to" text REFERENCES "users"("id") ON DELETE SET NULL,
        "assigned_at" timestamptz,
        "locked_by" text REFERENCES "users"("id") ON DELETE SET NULL,
        "locked_at" timestamptz,
        "version" integer NOT NULL DEFAULT 0,
        "order_ref" text REFERENCES "orders"("id") ON DELETE CASCADE,
        "due_at" timestamptz,
        "metadata" jsonb,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        "updated_at" timestamptz NOT NULL DEFAULT now()
      );
    `);
    stage(`
      CREATE INDEX IF NOT EXISTS "tasks_status_idx" ON "tasks" ("status");
    `);
    stage(`
      CREATE INDEX IF NOT EXISTS "tasks_priority_idx" ON "tasks" ("priority");
    `);
    stage(`
      CREATE INDEX IF NOT EXISTS "tasks_created_at_idx" ON "tasks" ("created_at");
    `);
    stage(`
      CREATE INDEX IF NOT EXISTS "tasks_assigned_to_idx" ON "tasks" ("assigned_to");
    `);
    stage(`
      CREATE INDEX IF NOT EXISTS "tasks_locked_by_idx" ON "tasks" ("locked_by");
    `);
    // یکتا فقط برای ردیف‌هایی که order_ref خالی نیست، تا هر سفارش حداکثر یک
    // تسک خودکار داشته باشد (idempotency واردکردن سفارش به‌عنوان تسک).
    stage(`
      CREATE UNIQUE INDEX IF NOT EXISTS "tasks_order_ref_unique_idx"
        ON "tasks" ("order_ref") WHERE "order_ref" IS NOT NULL;
    `);

    stage(`
      CREATE TABLE IF NOT EXISTS "task_activity_logs" (
        "id" text PRIMARY KEY,
        "task_id" text NOT NULL REFERENCES "tasks"("id") ON DELETE CASCADE,
        "actor_id" text REFERENCES "users"("id") ON DELETE SET NULL,
        "actor_name" text NOT NULL DEFAULT '',
        "actor_role" text NOT NULL DEFAULT 'SYSTEM',
        "action" text NOT NULL,
        "from_status" text,
        "to_status" text,
        "note" text NOT NULL DEFAULT '',
        "metadata" jsonb,
        "created_at" timestamptz NOT NULL DEFAULT now()
      );
    `);
    stage(`
      CREATE INDEX IF NOT EXISTS "task_activity_logs_task_id_idx" ON "task_activity_logs" ("task_id");
    `);
    stage(`
      CREATE INDEX IF NOT EXISTS "task_activity_logs_actor_id_idx" ON "task_activity_logs" ("actor_id");
    `);
    stage(`
      CREATE INDEX IF NOT EXISTS "task_activity_logs_created_at_idx" ON "task_activity_logs" ("created_at");
    `);

    // تنظیمات ماژول تسک‌ها (فقط OWNER از /admin/tasks تب «تنظیمات» تغییر می‌دهد)
    stage(`
      ALTER TABLE "site_settings" ADD COLUMN IF NOT EXISTS "task_auto_order_import_enabled" boolean NOT NULL DEFAULT true;
    `);
    stage(`
      ALTER TABLE "site_settings" ADD COLUMN IF NOT EXISTS "task_default_priority" integer NOT NULL DEFAULT 0;
    `);
    stage(`
      ALTER TABLE "site_settings" ADD COLUMN IF NOT EXISTS "task_manual_creation_enabled" boolean NOT NULL DEFAULT true;
    `);
    stage(`
      ALTER TABLE "site_settings" ADD COLUMN IF NOT EXISTS "task_admin_cancel_enabled" boolean NOT NULL DEFAULT true;
    `);
    stage(`
      ALTER TABLE "site_settings" ADD COLUMN IF NOT EXISTS "task_reopen_completed_enabled" boolean NOT NULL DEFAULT true;
    `);

    // --- فاز ۴: پروژه‌های سئو با Milestone و گزارش دوره‌ای ---
    stage(`
      ALTER TABLE "addon_services" ADD COLUMN IF NOT EXISTS "is_seo_service" boolean NOT NULL DEFAULT false;
    `);

    stage(`
      CREATE TABLE IF NOT EXISTS "seo_projects" (
        "id" text PRIMARY KEY,
        "order_addon_service_id" text NOT NULL UNIQUE REFERENCES "order_addon_services"("id") ON DELETE CASCADE,
        "order_id" text NOT NULL REFERENCES "orders"("id") ON DELETE CASCADE,
        "customer_id" text NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
        "target_url" text NOT NULL DEFAULT '',
        "target_keywords" text[] NOT NULL DEFAULT ARRAY[]::text[],
        "status" text NOT NULL DEFAULT 'ACTIVE',
        "started_at" timestamptz NOT NULL DEFAULT now(),
        "created_at" timestamptz NOT NULL DEFAULT now(),
        "updated_at" timestamptz NOT NULL DEFAULT now()
      );
    `);
    stage(`
      CREATE INDEX IF NOT EXISTS "seo_projects_customer_id_idx" ON "seo_projects" ("customer_id");
    `);
    stage(`
      CREATE INDEX IF NOT EXISTS "seo_projects_order_id_idx" ON "seo_projects" ("order_id");
    `);

    stage(`
      CREATE TABLE IF NOT EXISTS "seo_milestones" (
        "id" text PRIMARY KEY,
        "seo_project_id" text NOT NULL REFERENCES "seo_projects"("id") ON DELETE CASCADE,
        "title" text NOT NULL,
        "description" text NOT NULL DEFAULT '',
        "sort_order" integer NOT NULL DEFAULT 0,
        "is_completed" boolean NOT NULL DEFAULT false,
        "completed_at" timestamptz,
        "created_at" timestamptz NOT NULL DEFAULT now()
      );
    `);
    stage(`
      CREATE INDEX IF NOT EXISTS "seo_milestones_project_id_idx" ON "seo_milestones" ("seo_project_id");
    `);

    stage(`
      CREATE TABLE IF NOT EXISTS "seo_reports" (
        "id" text PRIMARY KEY,
        "seo_project_id" text NOT NULL REFERENCES "seo_projects"("id") ON DELETE CASCADE,
        "summary" text NOT NULL,
        "created_at" timestamptz NOT NULL DEFAULT now()
      );
    `);
    stage(`
      CREATE INDEX IF NOT EXISTS "seo_reports_project_id_idx" ON "seo_reports" ("seo_project_id");
    `);
    stage(`
      ALTER TABLE "site_settings" ADD COLUMN IF NOT EXISTS "seo_report_notification_enabled" boolean NOT NULL DEFAULT false;
    `);

    // --- فاز ۵: امتیاز وفاداری، کاتالوگ جوایز، کد تخفیف، معرفی ---
    stage(`
      CREATE TABLE IF NOT EXISTS "loyalty_points" (
        "id" text PRIMARY KEY,
        "user_id" text NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
        "points" integer NOT NULL,
        "reason" text NOT NULL,
        "order_id" text REFERENCES "orders"("id") ON DELETE SET NULL,
        "created_at" timestamptz NOT NULL DEFAULT now()
      );
    `);
    stage(`
      CREATE INDEX IF NOT EXISTS "loyalty_points_user_id_idx" ON "loyalty_points" ("user_id");
    `);

    stage(`
      CREATE TABLE IF NOT EXISTS "loyalty_rewards" (
        "id" text PRIMARY KEY,
        "title" text NOT NULL,
        "description" text NOT NULL DEFAULT '',
        "points_cost" integer NOT NULL,
        "reward_type" text NOT NULL,
        "percent_value" integer,
        "amount_value" integer,
        "free_service_label" text,
        "is_active" boolean NOT NULL DEFAULT true,
        "sort_order" integer NOT NULL DEFAULT 0,
        "created_at" timestamptz NOT NULL DEFAULT now()
      );
    `);

    stage(`
      CREATE TABLE IF NOT EXISTS "loyalty_redemptions" (
        "id" text PRIMARY KEY,
        "user_id" text NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
        "reward_id" text NOT NULL REFERENCES "loyalty_rewards"("id") ON DELETE RESTRICT,
        "reward_title_snapshot" text NOT NULL,
        "points_cost_snapshot" integer NOT NULL,
        "status" text NOT NULL DEFAULT 'PENDING',
        "created_at" timestamptz NOT NULL DEFAULT now()
      );
    `);
    stage(`
      CREATE INDEX IF NOT EXISTS "loyalty_redemptions_user_id_idx" ON "loyalty_redemptions" ("user_id");
    `);

    // discount_codes باید قبل از افزودن ستون orders.applied_discount_code_id
    // ساخته شود چون آن ستون یک FK به همین جدول دارد.
    stage(`
      CREATE TABLE IF NOT EXISTS "discount_codes" (
        "id" text PRIMARY KEY,
        "code" text NOT NULL UNIQUE,
        "user_id" text NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
        "discount_type" text NOT NULL,
        "percent_value" integer,
        "amount_value" integer,
        "source_type" text NOT NULL DEFAULT 'LOYALTY_REDEMPTION',
        "source_redemption_id" text REFERENCES "loyalty_redemptions"("id") ON DELETE SET NULL,
        "is_used" boolean NOT NULL DEFAULT false,
        "used_on_order_id" text REFERENCES "orders"("id") ON DELETE SET NULL,
        "used_at" timestamptz,
        "created_at" timestamptz NOT NULL DEFAULT now()
      );
    `);
    stage(`
      CREATE INDEX IF NOT EXISTS "discount_codes_user_id_idx" ON "discount_codes" ("user_id");
    `);

    stage(`
      CREATE TABLE IF NOT EXISTS "referrals" (
        "id" text PRIMARY KEY,
        "referrer_id" text NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
        "referred_user_id" text NOT NULL UNIQUE REFERENCES "users"("id") ON DELETE CASCADE,
        "created_at" timestamptz NOT NULL DEFAULT now()
      );
    `);
    stage(`
      CREATE INDEX IF NOT EXISTS "referrals_referrer_id_idx" ON "referrals" ("referrer_id");
    `);

    stage(`
      ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "discount_amount" integer NOT NULL DEFAULT 0;
    `);
    stage(`
      ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "applied_discount_code_id" text REFERENCES "discount_codes"("id") ON DELETE SET NULL;
    `);

    // نرخ تبدیل امتیاز و تنظیمات معرفی — قابل‌ویرایش از پنل ادمین، نه ثابت
    // در کد (طبق تصمیم قبلی پروژه برای امتیاز وفاداری).
    stage(`
      ALTER TABLE "site_settings" ADD COLUMN IF NOT EXISTS "loyalty_points_per_toman" integer NOT NULL DEFAULT 10000;
    `);
    stage(`
      ALTER TABLE "site_settings" ADD COLUMN IF NOT EXISTS "loyalty_referral_bonus_points" integer NOT NULL DEFAULT 50;
    `);

    // ==========================================================================
    // ماژول CRM — سرنخ، مشتری، پایپ‌لاین فروش (Deal)، تعاملات
    // ==========================================================================

    stage(`
      CREATE TABLE IF NOT EXISTS "crm_customers" (
        "id" text PRIMARY KEY,
        "name" text NOT NULL,
        "phone" text NOT NULL DEFAULT '',
        "email" text NOT NULL DEFAULT '',
        "linked_user_id" text UNIQUE REFERENCES "users"("id") ON DELETE SET NULL,
        "notes" text NOT NULL DEFAULT '',
        "is_archived" boolean NOT NULL DEFAULT false,
        "created_by" text REFERENCES "users"("id") ON DELETE SET NULL,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        "updated_at" timestamptz NOT NULL DEFAULT now()
      );
    `);
    stage(`
      CREATE INDEX IF NOT EXISTS "crm_customers_linked_user_idx" ON "crm_customers" ("linked_user_id");
    `);
    stage(`
      CREATE INDEX IF NOT EXISTS "crm_customers_is_archived_idx" ON "crm_customers" ("is_archived");
    `);

    // crm_leads.converted_to_customer_id به crm_customers ارجاع می‌دهد، پس
    // crm_customers باید قبل از این جدول ساخته شده باشد (که بالا انجام شد).
    stage(`
      CREATE TABLE IF NOT EXISTS "crm_leads" (
        "id" text PRIMARY KEY,
        "name" text NOT NULL,
        "phone" text NOT NULL DEFAULT '',
        "email" text NOT NULL DEFAULT '',
        "source" text NOT NULL DEFAULT 'MANUAL',
        "temperature" text NOT NULL DEFAULT 'WARM',
        "notes" text NOT NULL DEFAULT '',
        "last_contacted_at" timestamptz,
        "converted_to_customer_id" text REFERENCES "crm_customers"("id") ON DELETE SET NULL,
        "is_archived" boolean NOT NULL DEFAULT false,
        "created_by" text REFERENCES "users"("id") ON DELETE SET NULL,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        "updated_at" timestamptz NOT NULL DEFAULT now()
      );
    `);
    stage(`
      CREATE INDEX IF NOT EXISTS "crm_leads_temperature_idx" ON "crm_leads" ("temperature");
    `);
    stage(`
      CREATE INDEX IF NOT EXISTS "crm_leads_last_contacted_idx" ON "crm_leads" ("last_contacted_at");
    `);
    stage(`
      CREATE INDEX IF NOT EXISTS "crm_leads_is_archived_idx" ON "crm_leads" ("is_archived");
    `);

    stage(`
      CREATE TABLE IF NOT EXISTS "crm_pipeline_stages" (
        "id" text PRIMARY KEY,
        "title" text NOT NULL,
        "sort_order" integer NOT NULL DEFAULT 0,
        "is_terminal" boolean NOT NULL DEFAULT false,
        "is_active" boolean NOT NULL DEFAULT true,
        "created_at" timestamptz NOT NULL DEFAULT now()
      );
    `);
    stage(`
      CREATE INDEX IF NOT EXISTS "crm_pipeline_stages_sort_order_idx" ON "crm_pipeline_stages" ("sort_order");
    `);

    stage(`
      CREATE TABLE IF NOT EXISTS "crm_deals" (
        "id" text PRIMARY KEY,
        "customer_id" text NOT NULL REFERENCES "crm_customers"("id") ON DELETE CASCADE,
        "lead_id" text REFERENCES "crm_leads"("id") ON DELETE SET NULL,
        "stage_id" text NOT NULL REFERENCES "crm_pipeline_stages"("id") ON DELETE RESTRICT,
        "title" text NOT NULL,
        "product_type" text NOT NULL DEFAULT 'TEMPLATE',
        "template_id" text REFERENCES "templates"("id") ON DELETE SET NULL,
        "telegram_bot_id" text REFERENCES "telegram_bots"("id") ON DELETE SET NULL,
        "quoted_design_price" integer NOT NULL DEFAULT 0,
        "hosting_price" integer NOT NULL DEFAULT 0,
        "addon_services_total" integer NOT NULL DEFAULT 0,
        "total_amount" integer NOT NULL DEFAULT 0,
        "converted_order_id" text REFERENCES "orders"("id") ON DELETE SET NULL,
        "is_archived" boolean NOT NULL DEFAULT false,
        "owner_admin_id" text REFERENCES "users"("id") ON DELETE SET NULL,
        "created_by" text REFERENCES "users"("id") ON DELETE SET NULL,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        "updated_at" timestamptz NOT NULL DEFAULT now()
      );
    `);
    stage(`
      CREATE INDEX IF NOT EXISTS "crm_deals_stage_id_idx" ON "crm_deals" ("stage_id");
    `);
    stage(`
      CREATE INDEX IF NOT EXISTS "crm_deals_customer_id_idx" ON "crm_deals" ("customer_id");
    `);
    stage(`
      CREATE INDEX IF NOT EXISTS "crm_deals_is_archived_idx" ON "crm_deals" ("is_archived");
    `);

    stage(`
      CREATE TABLE IF NOT EXISTS "crm_deal_addon_services" (
        "id" text PRIMARY KEY,
        "deal_id" text NOT NULL REFERENCES "crm_deals"("id") ON DELETE CASCADE,
        "addon_service_id" text REFERENCES "addon_services"("id") ON DELETE SET NULL,
        "title" text NOT NULL,
        "price" integer NOT NULL DEFAULT 0,
        "created_at" timestamptz NOT NULL DEFAULT now()
      );
    `);

    stage(`
      CREATE TABLE IF NOT EXISTS "crm_deal_stage_history" (
        "id" text PRIMARY KEY,
        "deal_id" text NOT NULL REFERENCES "crm_deals"("id") ON DELETE CASCADE,
        "from_stage_id" text REFERENCES "crm_pipeline_stages"("id") ON DELETE SET NULL,
        "to_stage_id" text REFERENCES "crm_pipeline_stages"("id") ON DELETE SET NULL,
        "actor_id" text REFERENCES "users"("id") ON DELETE SET NULL,
        "actor_name" text NOT NULL DEFAULT '',
        "created_at" timestamptz NOT NULL DEFAULT now()
      );
    `);
    stage(`
      CREATE INDEX IF NOT EXISTS "crm_deal_stage_history_deal_id_idx" ON "crm_deal_stage_history" ("deal_id");
    `);

    stage(`
      CREATE TABLE IF NOT EXISTS "crm_interactions" (
        "id" text PRIMARY KEY,
        "customer_id" text NOT NULL REFERENCES "crm_customers"("id") ON DELETE CASCADE,
        "deal_id" text REFERENCES "crm_deals"("id") ON DELETE SET NULL,
        "type" text NOT NULL DEFAULT 'OTHER',
        "summary" text NOT NULL,
        "occurred_at" timestamptz NOT NULL DEFAULT now(),
        "created_by" text REFERENCES "users"("id") ON DELETE SET NULL,
        "created_by_name" text NOT NULL DEFAULT '',
        "created_at" timestamptz NOT NULL DEFAULT now()
      );
    `);
    stage(`
      CREATE INDEX IF NOT EXISTS "crm_interactions_customer_id_idx" ON "crm_interactions" ("customer_id");
    `);
    stage(`
      CREATE INDEX IF NOT EXISTS "crm_interactions_deal_id_idx" ON "crm_interactions" ("deal_id");
    `);

    // افزودن ستون‌های CRM به جدول tasks موجود (تسک متصل به Deal/مشتری)
    stage(`
      ALTER TABLE "tasks" ADD COLUMN IF NOT EXISTS "deal_ref" text REFERENCES "crm_deals"("id") ON DELETE CASCADE;
    `);
    stage(`
      ALTER TABLE "tasks" ADD COLUMN IF NOT EXISTS "customer_ref" text REFERENCES "crm_customers"("id") ON DELETE CASCADE;
    `);
    stage(`
      CREATE INDEX IF NOT EXISTS "tasks_deal_ref_idx" ON "tasks" ("deal_ref");
    `);
    stage(`
      CREATE INDEX IF NOT EXISTS "tasks_customer_ref_idx" ON "tasks" ("customer_ref");
    `);

    // یادآوری تمدید هاستینگ/دامنه — تاریخ انقضای سرویس روی خود سفارش
    stage(`
      ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "expires_at" timestamptz;
    `);

    // تنظیمات CRM
    stage(`
      ALTER TABLE "site_settings" ADD COLUMN IF NOT EXISTS "crm_unresponsive_lead_days" integer NOT NULL DEFAULT 3;
    `);

    // --- پیام‌های فرم عمومی «تماس با ما» (از جمله درخواست اطلاعات برای اینماد) ---
    stage(`
      CREATE TABLE IF NOT EXISTS "contact_messages" (
        "id" text PRIMARY KEY,
        "name" text NOT NULL,
        "email" text NOT NULL,
        "phone" text NOT NULL DEFAULT '',
        "message" text NOT NULL,
        "is_read" boolean NOT NULL DEFAULT false,
        "created_at" timestamptz NOT NULL DEFAULT now()
      );
    `);
    stage(`
      CREATE INDEX IF NOT EXISTS "contact_messages_created_at_idx" ON "contact_messages" ("created_at");
    `);
    stage(`
      CREATE INDEX IF NOT EXISTS "contact_messages_is_read_idx" ON "contact_messages" ("is_read");
    `);

    // --- فاز ۱ Realtime: اعلان‌های ادمین + وضعیت خواندن per-admin + تنظیمات per-admin ---
    // این جداول فقط برای پنل ادمین هستند؛ هیچ جدول موجودی تغییر ساختاری نمی‌دهد.
    stage(`
      CREATE TABLE IF NOT EXISTS "admin_notifications" (
        "id" text PRIMARY KEY,
        "type" text NOT NULL,
        "title" text NOT NULL,
        "body" text NOT NULL DEFAULT '',
        "link" text NOT NULL DEFAULT '',
        "ref_type" text,
        "ref_id" text,
        "actor_name" text NOT NULL DEFAULT '',
        "created_at" timestamptz NOT NULL DEFAULT now()
      );
    `);
    stage(`
      CREATE INDEX IF NOT EXISTS "admin_notifications_created_at_idx"
        ON "admin_notifications" ("created_at");
    `);
    stage(`
      CREATE INDEX IF NOT EXISTS "admin_notifications_type_idx"
        ON "admin_notifications" ("type");
    `);

    stage(`
      CREATE TABLE IF NOT EXISTS "admin_notification_reads" (
        "notification_id" text NOT NULL REFERENCES "admin_notifications"("id") ON DELETE CASCADE,
        "user_id" text NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
        "read_at" timestamptz NOT NULL DEFAULT now(),
        PRIMARY KEY ("notification_id", "user_id")
      );
    `);
    stage(`
      CREATE INDEX IF NOT EXISTS "admin_notification_reads_user_idx"
        ON "admin_notification_reads" ("user_id");
    `);

    stage(`
      CREATE TABLE IF NOT EXISTS "admin_user_prefs" (
        "user_id" text PRIMARY KEY REFERENCES "users"("id") ON DELETE CASCADE,
        "sound_enabled" boolean NOT NULL DEFAULT true,
        "updated_at" timestamptz NOT NULL DEFAULT now()
      );
    `);

    // ==========================================================================
    // فاز ۲ — CRM ارتقایافته: پیگیری، تگ، ارزش، سگمنت، دلیل از دست رفت
    // ==========================================================================
    stage(`ALTER TABLE "crm_leads" ADD COLUMN IF NOT EXISTS "follow_up_at" timestamptz;`);
    stage(`ALTER TABLE "crm_leads" ADD COLUMN IF NOT EXISTS "follow_up_notified_at" timestamptz;`);
    stage(`ALTER TABLE "crm_leads" ADD COLUMN IF NOT EXISTS "telegram_id" text NOT NULL DEFAULT '';`);
    stage(`ALTER TABLE "crm_leads" ADD COLUMN IF NOT EXISTS "tags" text[] NOT NULL DEFAULT ARRAY[]::text[];`);
    stage(`ALTER TABLE "crm_leads" ADD COLUMN IF NOT EXISTS "value_estimate" integer NOT NULL DEFAULT 0;`);
    stage(`
      CREATE INDEX IF NOT EXISTS "crm_leads_follow_up_idx"
        ON "crm_leads" ("follow_up_at") WHERE "follow_up_at" IS NOT NULL;
    `);
    stage(`CREATE INDEX IF NOT EXISTS "crm_leads_name_idx" ON "crm_leads" ("name");`);

    stage(`ALTER TABLE "crm_customers" ADD COLUMN IF NOT EXISTS "telegram_id" text NOT NULL DEFAULT '';`);
    stage(`ALTER TABLE "crm_customers" ADD COLUMN IF NOT EXISTS "tags" text[] NOT NULL DEFAULT ARRAY[]::text[];`);
    stage(`ALTER TABLE "crm_customers" ADD COLUMN IF NOT EXISTS "value_estimate" integer NOT NULL DEFAULT 0;`);
    stage(`CREATE INDEX IF NOT EXISTS "crm_customers_name_idx" ON "crm_customers" ("name");`);
    stage(`CREATE INDEX IF NOT EXISTS "crm_customers_phone_idx" ON "crm_customers" ("phone");`);
    stage(`CREATE INDEX IF NOT EXISTS "crm_customers_tags_idx" ON "crm_customers" USING GIN ("tags");`);

    stage(`ALTER TABLE "crm_deals" ADD COLUMN IF NOT EXISTS "lost_reason" text NOT NULL DEFAULT '';`);
    stage(`ALTER TABLE "crm_deals" ADD COLUMN IF NOT EXISTS "follow_up_at" timestamptz;`);
    stage(`ALTER TABLE "crm_deals" ADD COLUMN IF NOT EXISTS "follow_up_notified_at" timestamptz;`);
    stage(`
      CREATE INDEX IF NOT EXISTS "crm_deals_follow_up_idx"
        ON "crm_deals" ("follow_up_at") WHERE "follow_up_at" IS NOT NULL;
    `);

    stage(`
      CREATE TABLE IF NOT EXISTS "crm_saved_segments" (
        "id" text PRIMARY KEY,
        "name" text NOT NULL,
        "entity" text NOT NULL DEFAULT 'LEAD',
        "filters" jsonb NOT NULL DEFAULT '{}'::jsonb,
        "owner_admin_id" text REFERENCES "users"("id") ON DELETE SET NULL,
        "created_at" timestamptz NOT NULL DEFAULT now()
      );
    `);
    stage(`CREATE INDEX IF NOT EXISTS "crm_saved_segments_entity_idx" ON "crm_saved_segments" ("entity");`);

    // --- مراحل پایپ‌لاین جدید مشخصات (۶ مرحله) + غیرفعال‌کردن مراحل قدیمی ---
    // تصمیم تاییدشده مالک: ۶ مرحله‌ی جدید افزوده می‌شوند و ۸ مرحله‌ی فعلی فقط
    // غیرفعال می‌شوند (هیچ حذفی نیست). Dealهای موجود روی مرحله‌ی خودشان می‌مانند
    // و در بخش جمع‌شونده‌ی «Dealهای مراحل قدیمی» قابل مشاهده‌اند.
    stage(`
      DO $body$
      BEGIN
        IF NOT EXISTS (SELECT 1 FROM "crm_pipeline_stages" WHERE "title" = 'در حال تماس') THEN
          INSERT INTO "crm_pipeline_stages" ("id", "title", "sort_order", "is_terminal", "is_active")
          VALUES
            (gen_random_uuid()::text, 'سرنخ جدید', 100, false, true),
            (gen_random_uuid()::text, 'در حال تماس', 110, false, true),
            (gen_random_uuid()::text, 'پیش‌فاکتور ارسال شد', 120, false, true),
            (gen_random_uuid()::text, 'مذاکره', 130, false, true),
            (gen_random_uuid()::text, 'برنده', 140, true, true),
            (gen_random_uuid()::text, 'بازنده', 150, true, true);
        END IF;
      END $body$;
    `);
    // مراحل قدیمی (sort_order < 100) فقط وقتی غیرفعال می‌شوند که Deal فعالی
    // روی آن‌ها نباشد — تا هیچ Dealای از کانبان حذف بصری نشود.
    stage(`
      UPDATE "crm_pipeline_stages" s
      SET "is_active" = false
      WHERE s."sort_order" < 100
        AND NOT EXISTS (
          SELECT 1 FROM "crm_deals" d
          WHERE d."stage_id" = s."id" AND d."is_archived" = false AND d."converted_order_id" IS NULL
        );
    `);

    // ==========================================================================
    // فاز ۳ — تسک‌ها: تگ، تکرارشونده، چک‌لیست (subtask)، ترتیب کانبان
    // ==========================================================================
    stage(`ALTER TABLE "tasks" ADD COLUMN IF NOT EXISTS "tags" text[] NOT NULL DEFAULT ARRAY[]::text[];`);
    stage(`ALTER TABLE "tasks" ADD COLUMN IF NOT EXISTS "recurrence_rule" jsonb;`);
    stage(`ALTER TABLE "tasks" ADD COLUMN IF NOT EXISTS "parent_task_id" text REFERENCES "tasks"("id") ON DELETE CASCADE;`);
    stage(`ALTER TABLE "tasks" ADD COLUMN IF NOT EXISTS "position" integer NOT NULL DEFAULT 0;`);
    stage(`CREATE INDEX IF NOT EXISTS "tasks_due_at_idx" ON "tasks" ("due_at");`);
    stage(`CREATE INDEX IF NOT EXISTS "tasks_parent_task_idx" ON "tasks" ("parent_task_id");`);

    // ==========================================================================
    // فاز ۴ — آنالیتیکس: غنی‌سازی site_visits + پالس زنده + خلاصه‌های روزانه
    // ==========================================================================
    stage(`ALTER TABLE "site_visits" ADD COLUMN IF NOT EXISTS "visitor_id" text;`);
    stage(`ALTER TABLE "site_visits" ADD COLUMN IF NOT EXISTS "session_key" text;`);
    stage(`ALTER TABLE "site_visits" ADD COLUMN IF NOT EXISTS "referrer_host" text;`);
    stage(`ALTER TABLE "site_visits" ADD COLUMN IF NOT EXISTS "source" text;`);
    stage(`ALTER TABLE "site_visits" ADD COLUMN IF NOT EXISTS "device" text;`);
    stage(`ALTER TABLE "site_visits" ADD COLUMN IF NOT EXISTS "browser" text;`);
    stage(`ALTER TABLE "site_visits" ADD COLUMN IF NOT EXISTS "os" text;`);
    stage(`ALTER TABLE "site_visits" ADD COLUMN IF NOT EXISTS "country" text;`);
    stage(`ALTER TABLE "site_visits" ADD COLUMN IF NOT EXISTS "city" text;`);
    stage(`CREATE INDEX IF NOT EXISTS "site_visits_created_idx" ON "site_visits" ("created_at");`);
    stage(`CREATE INDEX IF NOT EXISTS "site_visits_visitor_idx" ON "site_visits" ("visitor_id");`);
    stage(`
      CREATE TABLE IF NOT EXISTS "visit_beacons" (
        "id" text PRIMARY KEY,
        "visitor_id" text NOT NULL,
        "path" text NOT NULL,
        "last_seen_at" timestamptz NOT NULL DEFAULT now()
      );
    `);
    stage(`CREATE INDEX IF NOT EXISTS "visit_beacons_seen_idx" ON "visit_beacons" ("last_seen_at");`);
    stage(`
      CREATE TABLE IF NOT EXISTS "daily_stats" (
        "stat_date" text PRIMARY KEY,
        "orders_count" integer NOT NULL DEFAULT 0,
        "paid_orders_count" integer NOT NULL DEFAULT 0,
        "revenue" bigint NOT NULL DEFAULT 0,
        "new_customers" integer NOT NULL DEFAULT 0,
        "visits" integer NOT NULL DEFAULT 0,
        "unique_visitors" integer NOT NULL DEFAULT 0,
        "new_tickets" integer NOT NULL DEFAULT 0,
        "closed_tickets" integer NOT NULL DEFAULT 0,
        "first_reply_seconds_median" integer NOT NULL DEFAULT -1,
        "resolve_seconds_median" integer NOT NULL DEFAULT -1,
        "updated_at" timestamptz NOT NULL DEFAULT now()
      );
    `);
    // revenue به‌صورت bigint تا هرگز سرریز نکند — drizzle schema را هم‌گام نگه می‌داریم
    stage(`ALTER TABLE "daily_stats" ALTER COLUMN "revenue" TYPE bigint;`);
    stage(`CREATE INDEX IF NOT EXISTS "daily_stats_idx" ON "daily_stats" ("stat_date");`);

    // ==========================================================================
    // فاز بعد از v2 — فیلدهای HTML سفارشی (اینماد/لوگو) در site_settings
    // ==========================================================================
    stage(`ALTER TABLE "site_settings" ADD COLUMN IF NOT EXISTS "enamad_html" text NOT NULL DEFAULT '';`);
    stage(`ALTER TABLE "site_settings" ADD COLUMN IF NOT EXISTS "logo_html" text NOT NULL DEFAULT '';`);

    // ==========================================================================
    // فاز ۵ — لاگ حسابرسی ادمین (append-only)
    // ==========================================================================
    stage(`
      CREATE TABLE IF NOT EXISTS "admin_audit_logs" (
        "id" text PRIMARY KEY,
        "actor_id" text REFERENCES "users"("id") ON DELETE SET NULL,
        "actor_name" text NOT NULL DEFAULT '',
        "action" text NOT NULL,
        "entity_type" text NOT NULL DEFAULT '',
        "entity_id" text,
        "details" jsonb,
        "created_at" timestamptz NOT NULL DEFAULT now()
      );
    `);
    stage(`CREATE INDEX IF NOT EXISTS "admin_audit_logs_created_idx" ON "admin_audit_logs" ("created_at");`);

    // ==========================================================================
    // نسخه ۲.۲.۰ — حذف بخش «پلن سرور» و «مدیریت سرورها»
    // ==========================================================================
    // مفهوم استودیوی خدمات نیازی به پلن هاستینگ ندارد. مهاجرت یک‌طرفه:
    // ۱) نام پلن/سرور سفارش‌های قدیمی به‌صورت snapshot متنی داخل خود orders
    //    کپی می‌شود (تا تاریخچه فاکتورها هیچ‌وقت گم نشود)،
    // ۲) ستون‌های FK حذف می‌شوند،
    // ۳) جدول‌های hosting_plans و servers به‌کلی drop می‌شوند.
    // همه‌ی دستورات idempotent‌اند — اجرای دوباره بی‌خطر است.
    stage(`ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "hosting_plan_name" text NOT NULL DEFAULT '';`);
    stage(`ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "server_name" text NOT NULL DEFAULT '';`);
    // کپی نام‌ها قبل از حذف جدول‌ها — فقط ردیف‌هایی که هنوز خالی‌اند. شرط
    // to_regclass ضروری است: روی نصب تازه (۲.۲.۰+) این جدول‌ها هرگز ساخته
    // نشده‌اند و UPDATE بدون شرط با «relation does not exist» کل migration
    // را می‌شکند (idempotent بودن اجرای دوباره روی نصب‌های قدیمی حفظ شده).
    stage(`
      DO $$
      BEGIN
        IF to_regclass('public.hosting_plans') IS NOT NULL THEN
          UPDATE "orders" SET "hosting_plan_name" = COALESCE(p."name", '')
          FROM "hosting_plans" p WHERE "orders"."hosting_plan_id" = p."id" AND "orders"."hosting_plan_name" = '';
        END IF;
        IF to_regclass('public.servers') IS NOT NULL THEN
          UPDATE "orders" SET "server_name" = COALESCE(s."name", '')
          FROM "servers" s WHERE "orders"."server_id" = s."id" AND "orders"."server_name" = '';
        END IF;
      END $$;
    `);
    stage(`ALTER TABLE "orders" DROP COLUMN IF EXISTS "hosting_plan_id";`);
    stage(`ALTER TABLE "orders" DROP COLUMN IF EXISTS "server_id";`);
    stage(`ALTER TABLE "crm_deals" DROP COLUMN IF EXISTS "hosting_plan_id";`);
    stage(`DROP TABLE IF EXISTS "servers";`);
    stage(`DROP TABLE IF EXISTS "hosting_plans";`);
    // دسته‌بندی‌ها فقط برای فروشگاه قالب قدیمی (pre-pivot) بود — از ۲.۰ مرده
    stage(`DROP TABLE IF EXISTS "template_categories";`);
    stage(`DROP TABLE IF EXISTS "categories";`);

    // ==========================================================================
    // نسخه ۲.۲.۰ — پیام‌های تماس نوین: فیلد موضوع
    // ==========================================================================
    stage(`ALTER TABLE "contact_messages" ADD COLUMN IF NOT EXISTS "subject" text NOT NULL DEFAULT '';`);

    // ==========================================================================
    // نسخه ۲.۲.۰ — مرکز اتصالات و API: ذخیره‌ی کلیدها در دیتابیس (fallback: env)
    // ==========================================================================
    // هر ردیف یک integration: key = SMTP | IMAP | SMS_AMOOT_MARKETING | ... .
    // مقدارها JSON اند؛ خواندن از طریق src/lib/integrations.ts با اولویت
    // دیتابیس → env انجام می‌شود تا تنظیمات قدیمی .env همچنان کار کنند.
    stage(`
      CREATE TABLE IF NOT EXISTS "integration_configs" (
        "key" text PRIMARY KEY,
        "config" jsonb NOT NULL DEFAULT '{}'::jsonb,
        "updated_at" timestamptz NOT NULL DEFAULT now()
      );
    `);

    // ==========================================================================
    // Pivot ۲۰۲۶ — تغییر مفهوم سایت به استودیوی خدمات دیجیتال
    // ==========================================================================
    // تنظیمات جدید (ورود پیامکی، نوار متحرک هیرو، معرفی خدمات)
    stage(`ALTER TABLE "site_settings" ADD COLUMN IF NOT EXISTS "sms_login_enabled" boolean NOT NULL DEFAULT false;`);
    stage(`ALTER TABLE "site_settings" ADD COLUMN IF NOT EXISTS "marquee_items" text[] NOT NULL DEFAULT '{}';`);
    stage(`ALTER TABLE "site_settings" ADD COLUMN IF NOT EXISTS "services_intro" text NOT NULL DEFAULT '';`);
    // نسخه ۳.۳.۱ — محتوای پنج خدمت و لوگوی همکاران؛ افزایشی و بی‌خطر.
    stage(`ALTER TABLE "site_settings" ADD COLUMN IF NOT EXISTS "services_content" jsonb NOT NULL DEFAULT '[]'::jsonb;`);
    // نسخه ۴.۰.۰ — محتوای صفحات تخصصی خدمات (فاز ۱). افزایشی و بی‌خطر؛
    // نصب‌های قبلی با آرایه‌ی خالی شروع می‌کنند و پارسر پیش‌فرض را می‌گذارد.
    stage(`ALTER TABLE "site_settings" ADD COLUMN IF NOT EXISTS "service_pages" jsonb NOT NULL DEFAULT '[]'::jsonb;`);
    stage(`ALTER TABLE "site_settings" ADD COLUMN IF NOT EXISTS "partner_logos" jsonb NOT NULL DEFAULT '[]'::jsonb;`);

    // نقش SUPPORT — کارشناس پشتیبانی (فقط پنل پشتیبانی)
    stage(`ALTER TABLE "users" DROP CONSTRAINT IF EXISTS "users_role_check";`);

    // نمونه‌کارها (پورتفولیو) — جدول مستقل با فیلدهای مخصوص پروژه
    stage(`
      CREATE TABLE IF NOT EXISTS "portfolio_items" (
        "id" text PRIMARY KEY,
        "title" text NOT NULL,
        "slug" text NOT NULL UNIQUE,
        "kind" text NOT NULL DEFAULT 'WEBSITE',
        "summary" text NOT NULL DEFAULT '',
        "description" text NOT NULL DEFAULT '',
        "cover_image" text NOT NULL DEFAULT '',
        "images" text[] NOT NULL DEFAULT '{}',
        "client_name" text NOT NULL DEFAULT '',
        "live_url" text NOT NULL DEFAULT '',
        "domain" text NOT NULL DEFAULT '',
        "service_start_date" timestamptz,
        "support_end_date" timestamptz,
        "tags" text[] NOT NULL DEFAULT '{}',
        "inspiration_note" text NOT NULL DEFAULT '',
        "blog_link" text NOT NULL DEFAULT '',
        "is_published" boolean NOT NULL DEFAULT true,
        "is_featured" boolean NOT NULL DEFAULT false,
        "sort_order" integer NOT NULL DEFAULT 0,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        "platform" boolean NOT NULL DEFAULT false
      );
    `);

    // درخواست مشاوره آنلاین
    stage(`
      CREATE TABLE IF NOT EXISTS "consultation_requests" (
        "id" text PRIMARY KEY,
        "name" text NOT NULL,
        "phone" text NOT NULL,
        "email" text NOT NULL DEFAULT '',
        "service_kind" text NOT NULL DEFAULT 'WEBSITE',
        "message" text NOT NULL DEFAULT '',
        "preferred_time" text NOT NULL DEFAULT '',
        "status" text NOT NULL DEFAULT 'NEW',
        "admin_note" text NOT NULL DEFAULT '',
        "user_id" text REFERENCES "users"("id") ON DELETE SET NULL,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        "handled_at" timestamptz
      );
    `);

    // فاز ۲.۰.۱ — ضد اسپم مشاوره: ستون تایید شماره با OTP
    stage(`ALTER TABLE "consultation_requests" ADD COLUMN IF NOT EXISTS "phone_verified" boolean NOT NULL DEFAULT false;`);

    // نسخه ۴.۰.۱ — انتساب سرنخ به صفحه‌ی تخصصی خدمت؛ ردیف‌های قدیمی مقدار ''
    // می‌گیرند و هیچ داده‌ای بازنویسی نمی‌شود.
    stage(`ALTER TABLE "consultation_requests" ADD COLUMN IF NOT EXISTS "source_page" text NOT NULL DEFAULT '';`);

    // فاز ۲.۰.۱ — گالری نمونه‌کار با کپشن برای سئو بهتر: آرایه‌ای از {url, caption}
    stage(`ALTER TABLE "portfolio_items" ADD COLUMN IF NOT EXISTS "gallery" jsonb NOT NULL DEFAULT '[]'::jsonb;`);
    // توضیحات ماژولار نمونه‌کار — افزایشی؛ ردیف‌های قبلی آرایه‌ی خالی می‌گیرند
    // و همان رندر متنی قدیمی برایشان اجرا می‌شود.
    stage(`ALTER TABLE "portfolio_items" ADD COLUMN IF NOT EXISTS "blocks" jsonb NOT NULL DEFAULT '[]'::jsonb;`);

    // نسخه ۲.۳ — ارتقای ویترین نمونه‌کار: دامنه سایت + تاریخ شروع خدمات +
    // پایان پشتیبانی. مبنای «از فلان ماه با ماست» در صفحه اصلی و صفحه‌ی
    // نمونه‌کار؛ مهاجرت idempotent است و روی دیتابیس موجود هم ستون‌ها را
    // بدون از دست رفتن داده اضافه می‌کند.
    stage(`ALTER TABLE "portfolio_items" ADD COLUMN IF NOT EXISTS "domain" text NOT NULL DEFAULT '';`);
    stage(`ALTER TABLE "portfolio_items" ADD COLUMN IF NOT EXISTS "service_start_date" timestamptz;`);
    stage(`ALTER TABLE "portfolio_items" ADD COLUMN IF NOT EXISTS "support_end_date" timestamptz;`);

    // نسخه ۲.۶ — بخش «زنوکس پلتفرم»: نمونه‌کارهای داخلی/شخصی تیم زنوکس با
    // فلگ platform از پورتفولیوی عمومی (/ideas، هیرو، کارهای انجام‌شده) تفکیک
    // می‌شوند و فقط در صفحه‌ی /platform نمایش داده می‌شوند. مهاجرت idempotent
    // و additive است؛ سطرهای قبلی با false به پورتفولیوی عمومی برمی‌گردند.
    stage(`ALTER TABLE "portfolio_items" ADD COLUMN IF NOT EXISTS "platform" boolean NOT NULL DEFAULT false;`);

    // نسخه ۲.۷ — فلگ «زنوکس اکوسیستم»: سایت‌های عضو اکوسیستم جامع زنوکس فقط
    // در سکشن «زنوکس اکوسیستم» صفحه اصلی نمایش داده می‌شوند و از همه‌ی
    // ویترین‌های عمومی دیگر (هیرو، /ideas، کارهای انجام‌شده) حذف می‌شوند.
    // مهاجرت idempotent و additive است؛ سطرهای قبلی با false می‌مانند.
    stage(`ALTER TABLE "portfolio_items" ADD COLUMN IF NOT EXISTS "ecosystem" boolean NOT NULL DEFAULT false;`);

    // دسته‌بندی نمونه‌کار + زمان آخرین ویرایش. `category_id` به id دسته در
    // site_settings.portfolio_categories اشاره می‌کند (بدون FK، چون فهرست
    // دسته‌ها jsonb است)؛ id پایدار است تا تغییر نام دسته آیتم‌ها را نشکند.
    stage(`ALTER TABLE "portfolio_items" ADD COLUMN IF NOT EXISTS "category_id" text NOT NULL DEFAULT '';`);
    stage(`ALTER TABLE "portfolio_items" ADD COLUMN IF NOT EXISTS "updated_at" timestamptz NOT NULL DEFAULT now();`);
    stage(`ALTER TABLE "blog_posts" ADD COLUMN IF NOT EXISTS "updated_at" timestamptz NOT NULL DEFAULT now();`);
    stage(`CREATE INDEX IF NOT EXISTS "portfolio_items_category_idx" ON "portfolio_items" ("category_id");`);

    // نسخه ۲.۷ — تنظیمات ادغام با پنل کنترل زنوکس (Zenox Control): مرکز
    // مدیریت تب «زنوکس کنترل» در /admin/settings (فقط مالک). jsonb آزاد است
    // تا بدون مهاجرت بعدی قابل توسعه باشد.
    stage(`ALTER TABLE "site_settings" ADD COLUMN IF NOT EXISTS "control_integration" jsonb;`);

    // فاکتورهای دستی با لینک پرداختنی (token) + قرارداد PDF با تایید مشتری
    stage(`
      CREATE TABLE IF NOT EXISTS "invoices" (
        "id" text PRIMARY KEY,
        "token" text NOT NULL UNIQUE,
        "title" text NOT NULL DEFAULT 'فاکتور طراحی سایت',
        "customer_name" text NOT NULL DEFAULT '',
        "customer_phone" text NOT NULL DEFAULT '',
        "amount" integer NOT NULL DEFAULT 0,
        "description" text NOT NULL DEFAULT '',
        "items" jsonb NOT NULL DEFAULT '[]'::jsonb,
        "status" text NOT NULL DEFAULT 'UNPAID',
        "order_id" text,
        "user_id" text REFERENCES "users"("id") ON DELETE SET NULL,
        "created_by" text REFERENCES "users"("id") ON DELETE SET NULL,
        "paid_at" timestamptz,
        "created_at" timestamptz NOT NULL DEFAULT now()
      );
    `);
    stage(`CREATE INDEX IF NOT EXISTS "invoices_token_idx" ON "invoices" ("token");`);

    stage(`
      CREATE TABLE IF NOT EXISTS "contracts" (
        "id" text PRIMARY KEY,
        "token" text NOT NULL UNIQUE,
        "title" text NOT NULL DEFAULT 'قرارداد طراحی سایت',
        "customer_name" text NOT NULL DEFAULT '',
        "customer_phone" text NOT NULL DEFAULT '',
        "pdf_path" text NOT NULL DEFAULT '',
        "summary" text NOT NULL DEFAULT '',
        "status" text NOT NULL DEFAULT 'PENDING',
        "invoice_id" text REFERENCES "invoices"("id") ON DELETE SET NULL,
        "order_id" text,
        "user_id" text REFERENCES "users"("id") ON DELETE SET NULL,
        "created_by" text REFERENCES "users"("id") ON DELETE SET NULL,
        "approved_name" text,
        "approved_phone" text,
        "approved_at" timestamptz,
        "approved_ip" text,
        "created_at" timestamptz NOT NULL DEFAULT now()
      );
    `);

    // چت آنلاین — مکالمه و پیام‌ها (fallback: تبدیل به تیکت)
    stage(`
      CREATE TABLE IF NOT EXISTS "chat_threads" (
        "id" text PRIMARY KEY,
        "visitor_name" text NOT NULL DEFAULT 'مهمان',
        "visitor_contact" text NOT NULL DEFAULT '',
        "user_id" text REFERENCES "users"("id") ON DELETE SET NULL,
        "status" text NOT NULL DEFAULT 'OPEN',
        "last_message_at" timestamptz NOT NULL DEFAULT now(),
        "created_at" timestamptz NOT NULL DEFAULT now()
      );
    `);
    // نسخه ۲.۰.۲ — گفتگوی تبدیل‌شده به تیکت: شناسه‌ی تیکت مقصد را نگه می‌دارد
    // تا تبدیل تکراری (چند تیکت برای یک گفتگو) اتفاق نیفتد.
    stage(`ALTER TABLE "chat_threads" ADD COLUMN IF NOT EXISTS "converted_ticket_id" text;`);

    // نسخه ۲.۰.۲ — پشتیبانی آنلاین: کلید فعال/غیرفعال + پیام وضعیت ویجت
    // (مدیریت از پنل پشتیبانی → تنظیمات). پیش‌فرض فعال تا سایت‌های موجود
    // ویجت چت را از دست ندهند.
    stage(`ALTER TABLE "site_settings" ADD COLUMN IF NOT EXISTS "chat_enabled" boolean NOT NULL DEFAULT true;`);
    stage(`ALTER TABLE "site_settings" ADD COLUMN IF NOT EXISTS "chat_status_message" text NOT NULL DEFAULT '';`);
    stage(`
      CREATE TABLE IF NOT EXISTS "chat_messages" (
        "id" text PRIMARY KEY,
        "thread_id" text NOT NULL REFERENCES "chat_threads"("id") ON DELETE CASCADE,
        "sender" text NOT NULL,
        "body" text NOT NULL,
        "created_at" timestamptz NOT NULL DEFAULT now()
      );
    `);
    stage(`CREATE INDEX IF NOT EXISTS "chat_messages_thread_idx" ON "chat_messages" ("thread_id", "created_at");`);

    // ---------------------------------------------------------------------
    // ایندکس‌های پرفروش (نسخه‌ی ۲.۰.۱) — مسیرهایی که در هر درخواست عمومی
    // یا مسیر فروش (سفارش/پرداخت/فاکتور/قرارداد/پشتیبانی) کوئری می‌شوند.
    // همه idempotent هستند (IF NOT EXISTS) و ساختن‌شان روی دیتابیس موجود هم
    // بی‌خطر است؛ Postgres ایندکس هم‌نام موجود را بازسازی نمی‌کند.
    // ---------------------------------------------------------------------

    // سشن‌ها stateless JWT هستند؛ ولی پاک‌سازی دوره‌ای تلاش‌های ورود (بخش
    // امنیت) با شرط created_at اجرا می‌شود — ایندکس آن را ارزان می‌کند.
    stage(`CREATE INDEX IF NOT EXISTS "login_attempts_created_idx" ON "login_attempts" ("created_at");`);
    // نسخه ۲.۴ — ایندکس‌های لاگ خطا و سشن‌ها
    stage(`CREATE INDEX IF NOT EXISTS "error_logs_created_idx" ON "error_logs" ("created_at");`);
    stage(`CREATE INDEX IF NOT EXISTS "error_logs_severity_idx" ON "error_logs" ("severity", "created_at");`);
    stage(`CREATE INDEX IF NOT EXISTS "user_sessions_user_idx" ON "user_sessions" ("user_id", "revoked_at");`);
    stage(`CREATE INDEX IF NOT EXISTS "user_sessions_last_seen_idx" ON "user_sessions" ("last_seen_at");`);
    // لیست سفارش‌های مشتری در /account و پنل ادمین (جدیدترین اول) + فیلتر وضعیت
    stage(`CREATE INDEX IF NOT EXISTS "orders_customer_created_idx" ON "orders" ("customer_id", "created_at" DESC);`);
    stage(`CREATE INDEX IF NOT EXISTS "orders_status_created_idx" ON "orders" ("status", "created_at" DESC);`);
    // پیگیری پرداخت: تراکنش‌های یک سفارش + آخرین تراکنش‌ها در پنل مالی
    stage(`CREATE INDEX IF NOT EXISTS "transactions_order_created_idx" ON "transactions" ("order_id", "created_at" DESC);`);
    stage(`CREATE INDEX IF NOT EXISTS "transactions_created_idx" ON "transactions" ("created_at" DESC);`);
    // تیکت‌های هر مشتری + صف پشتیبانی بر اساس وضعیت/تازگی
    stage(`CREATE INDEX IF NOT EXISTS "support_tickets_customer_created_idx" ON "support_tickets" ("customer_id", "created_at" DESC);`);
    stage(`CREATE INDEX IF NOT EXISTS "support_tickets_status_created_idx" ON "support_tickets" ("status", "created_at" DESC);`);
    // پاسخ‌های یک تیکت به ترتیب زمان
    stage(`CREATE INDEX IF NOT EXISTS "ticket_replies_ticket_created_idx" ON "ticket_replies" ("ticket_id", "created_at");`);
    // صف درخواست‌های مشاوره (پنل پشتیبانی) — جدیدترین اول + فیلتر وضعیت
    stage(`CREATE INDEX IF NOT EXISTS "consultation_requests_created_idx" ON "consultation_requests" ("created_at" DESC);`);
    stage(`CREATE INDEX IF NOT EXISTS "consultation_requests_status_idx" ON "consultation_requests" ("status");`);
    // صف چت زنده — مرتب‌سازی بر اساس آخرین پیام + فیلتر چت‌های باز
    stage(`CREATE INDEX IF NOT EXISTS "chat_threads_last_message_idx" ON "chat_threads" ("last_message_at" DESC);`);
    stage(`CREATE INDEX IF NOT EXISTS "chat_threads_status_idx" ON "chat_threads" ("status");`);
    // فاکتورها/قراردادهای هر کاربر (پنل مشتری) + وضعیت پرداخت
    stage(`CREATE INDEX IF NOT EXISTS "invoices_user_created_idx" ON "invoices" ("user_id", "created_at" DESC);`);
    stage(`CREATE INDEX IF NOT EXISTS "invoices_status_idx" ON "invoices" ("status");`);
    stage(`CREATE INDEX IF NOT EXISTS "contracts_user_created_idx" ON "contracts" ("user_id", "created_at" DESC);`);
    stage(`CREATE INDEX IF NOT EXISTS "contracts_status_idx" ON "contracts" ("status");`);
    stage(`CREATE INDEX IF NOT EXISTS "contracts_invoice_idx" ON "contracts" ("invoice_id");`);
    // ---------------------------------------------------------------------
    // اتصال پشتیبانی ↔ تسک‌ها (اتوماسیون): هر تیکت/چت/مشاوره یک تسک خودکار
    // دارد. ستون‌ها nullable و ایندکس‌های یکتا جزئی (فقط وقتی NOT NULL) تا
    // تسک‌های دستی/سفارشی تحت‌تأثیر قرار نگیرند — هم‌الگو با tasks_order_ref.
    // ---------------------------------------------------------------------
    stage(`ALTER TABLE "tasks" ADD COLUMN IF NOT EXISTS "support_ref" text REFERENCES "support_tickets"("id") ON DELETE CASCADE;`);
    stage(`ALTER TABLE "tasks" ADD COLUMN IF NOT EXISTS "chat_ref" text REFERENCES "chat_threads"("id") ON DELETE CASCADE;`);
    stage(`ALTER TABLE "tasks" ADD COLUMN IF NOT EXISTS "consult_ref" text REFERENCES "consultation_requests"("id") ON DELETE CASCADE;`);
    stage(`CREATE UNIQUE INDEX IF NOT EXISTS "tasks_support_ref_unique_idx" ON "tasks" ("support_ref") WHERE "support_ref" IS NOT NULL;`);
    stage(`CREATE UNIQUE INDEX IF NOT EXISTS "tasks_chat_ref_unique_idx" ON "tasks" ("chat_ref") WHERE "chat_ref" IS NOT NULL;`);
    stage(`CREATE UNIQUE INDEX IF NOT EXISTS "tasks_consult_ref_unique_idx" ON "tasks" ("consult_ref") WHERE "consult_ref" IS NOT NULL;`);
    stage(`CREATE INDEX IF NOT EXISTS "tasks_support_ref_idx" ON "tasks" ("support_ref");`);
    stage(`CREATE INDEX IF NOT EXISTS "tasks_chat_ref_idx" ON "tasks" ("chat_ref");`);
    stage(`CREATE INDEX IF NOT EXISTS "tasks_consult_ref_idx" ON "tasks" ("consult_ref");`);

    // =======================================================================
    // نسخه ۲.۱ — فهرست تصاویر آپلودشده (WebP خودکار) + امتیاز تیم + AI داشبورد
    // =======================================================================
    stage(`
      CREATE TABLE IF NOT EXISTS "uploaded_images" (
        "id" text PRIMARY KEY,
        "file_name" text NOT NULL UNIQUE,
        "url" text NOT NULL,
        "original_name" text NOT NULL DEFAULT '',
        "original_type" text NOT NULL DEFAULT '',
        "original_size" integer NOT NULL DEFAULT 0,
        "width" integer NOT NULL DEFAULT 0,
        "height" integer NOT NULL DEFAULT 0,
        "webp_size" integer NOT NULL DEFAULT 0,
        "uploaded_by_id" text REFERENCES "users"("id") ON DELETE SET NULL,
        "created_at" timestamptz NOT NULL DEFAULT now()
      );
    `);
    stage(`CREATE INDEX IF NOT EXISTS "uploaded_images_created_idx" ON "uploaded_images" ("created_at");`);

    stage(`
      CREATE TABLE IF NOT EXISTS "team_point_rules" (
        "action" text PRIMARY KEY,
        "label" text NOT NULL DEFAULT '',
        "points" integer NOT NULL DEFAULT 0,
        "is_active" boolean NOT NULL DEFAULT true,
        "updated_at" timestamptz NOT NULL DEFAULT now()
      );
    `);
    stage(`
      CREATE TABLE IF NOT EXISTS "team_point_entries" (
        "id" text PRIMARY KEY,
        "user_id" text NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
        "points" integer NOT NULL,
        "reason" text NOT NULL,
        "note" text NOT NULL DEFAULT '',
        "period" text NOT NULL DEFAULT '',
        "granted_by_id" text REFERENCES "users"("id") ON DELETE SET NULL,
        "granted_by_name" text NOT NULL DEFAULT '',
        "created_at" timestamptz NOT NULL DEFAULT now()
      );
    `);
    stage(`CREATE INDEX IF NOT EXISTS "team_point_entries_user_idx" ON "team_point_entries" ("user_id");`);
    stage(`CREATE INDEX IF NOT EXISTS "team_point_entries_created_idx" ON "team_point_entries" ("created_at");`);
    stage(`
      CREATE TABLE IF NOT EXISTS "team_monthly_winners" (
        "id" text PRIMARY KEY,
        "period" text NOT NULL UNIQUE,
        "user_id" text REFERENCES "users"("id") ON DELETE SET NULL,
        "user_name_snapshot" text NOT NULL DEFAULT '',
        "total_points" integer NOT NULL DEFAULT 0,
        "activity_count" integer NOT NULL DEFAULT 0,
        "runner_up_name" text NOT NULL DEFAULT '',
        "runner_up_points" integer NOT NULL DEFAULT 0,
        "created_at" timestamptz NOT NULL DEFAULT now()
      );
    `);
    stage(`CREATE INDEX IF NOT EXISTS "team_monthly_winners_period_idx" ON "team_monthly_winners" ("period");`);
    stage(`
      CREATE TABLE IF NOT EXISTS "team_winner_runs" (
        "id" text PRIMARY KEY,
        "period" text NOT NULL UNIQUE,
        "winner_id" text,
        "decided_at" timestamptz NOT NULL DEFAULT now()
      );
    `);
    stage(`
      CREATE TABLE IF NOT EXISTS "ai_insights" (
        "id" text PRIMARY KEY,
        "kind" text NOT NULL DEFAULT 'DASHBOARD_CHECK',
        "model" text NOT NULL DEFAULT 'glm-5.3-flash',
        "summary" text NOT NULL DEFAULT '',
        "recommendations" text NOT NULL DEFAULT '',
        "prompt_tokens" integer NOT NULL DEFAULT 0,
        "completion_tokens" integer NOT NULL DEFAULT 0,
        "duration_ms" integer NOT NULL DEFAULT 0,
        "status" text NOT NULL DEFAULT 'SUCCESS',
        "error_message" text NOT NULL DEFAULT '',
        "created_at" timestamptz NOT NULL DEFAULT now()
      );
    `);
    stage(`CREATE INDEX IF NOT EXISTS "ai_insights_created_idx" ON "ai_insights" ("created_at");`);

    // ویترین نمونه‌کارها (صفحه اصلی + /ideas): فیلتر انتشار + مرتب‌سازی
    stage(`CREATE INDEX IF NOT EXISTS "portfolio_items_published_idx" ON "portfolio_items" ("is_published", "is_featured" DESC, "sort_order", "created_at" DESC);`);
    // نسخه ۲.۳ — ویترین «سایت‌های دارای پشتیبانی» صفحه اصلی: فیلتر نوع WEBSITE
    // + تاریخ شروع خدمات (بخش ایندکس: فقط سطرهای دارای تاریخ ایندکس می‌شوند).
    stage(`CREATE INDEX IF NOT EXISTS "portfolio_items_service_start_idx" ON "portfolio_items" ("kind", "service_start_date" DESC) WHERE "kind" = 'WEBSITE' AND "service_start_date" IS NOT NULL;`);
    // نسخه ۲.۶ — ایندکس جزئی ویترین زنوکس پلتفرم (صفحه /platform)
    stage(`CREATE INDEX IF NOT EXISTS "portfolio_items_platform_idx" ON "portfolio_items" ("is_published", "sort_order", "created_at" DESC) WHERE "platform" = true;`);
    // نسخه ۲.۷ — ایندکس جزئی ویترین زنوکس اکوسیستم (سکشن صفحه اصلی)
    stage(`CREATE INDEX IF NOT EXISTS "portfolio_items_ecosystem_idx" ON "portfolio_items" ("is_published", "sort_order", "created_at" DESC) WHERE "ecosystem" = true;`);
    // وبلاگ و قالب‌های فعال (لیست عمومی + سابت‌مپ)
    stage(`CREATE INDEX IF NOT EXISTS "blog_posts_published_idx" ON "blog_posts" ("is_published", "published_at" DESC);`);
    stage(`CREATE INDEX IF NOT EXISTS "templates_is_active_idx" ON "templates" ("is_active", "is_featured" DESC, "created_at" DESC);`);
    // آمار بازدید: شمارش هر مسیر در بازه‌ی زمانی (هیت‌مپ آنالیتیکس)
    stage(`CREATE INDEX IF NOT EXISTS "site_visits_path_created_idx" ON "site_visits" ("path", "created_at" DESC);`);
    stage(`CREATE INDEX IF NOT EXISTS "site_visits_source_idx" ON "site_visits" ("source", "created_at" DESC);`);

    // ================= نسخه ۲.۹ — جریان فروش قراردادی =================
    // مبلغ قرارداد + وضعیت تسویه + شماره قرارداد. همه IF NOT EXISTS هستند
    // تا روی دیتابیس‌های قدیمی بدون خطا و بدون از‌دست‌رفتن داده اجرا شوند.
    stage(`ALTER TABLE "contracts" ADD COLUMN IF NOT EXISTS "contract_no" text NOT NULL DEFAULT '';`);
    stage(`ALTER TABLE "contracts" ADD COLUMN IF NOT EXISTS "amount" integer NOT NULL DEFAULT 0;`);
    stage(`ALTER TABLE "contracts" ADD COLUMN IF NOT EXISTS "paid_amount" integer NOT NULL DEFAULT 0;`);
    stage(`ALTER TABLE "contracts" ADD COLUMN IF NOT EXISTS "start_date" timestamptz;`);
    stage(`ALTER TABLE "contracts" ADD COLUMN IF NOT EXISTS "updated_at" timestamptz NOT NULL DEFAULT now();`);
    // فاکتور = درخواست پرداخت؛ می‌تواند به یک قرارداد/قسط مشخص وصل باشد
    stage(`ALTER TABLE "invoices" ADD COLUMN IF NOT EXISTS "contract_id" text REFERENCES "contracts"("id") ON DELETE SET NULL;`);
    stage(`ALTER TABLE "invoices" ADD COLUMN IF NOT EXISTS "installment_id" text;`);
    stage(`CREATE INDEX IF NOT EXISTS "invoices_contract_idx" ON "invoices" ("contract_id");`);
    // تراکنش دیگر الزاماً متعلق به یک سفارش نیست — پرداخت فاکتور/قسط بدون
    // سفارش هم ثبت می‌شود (رکوردهای قدیمی همگی order_id پر دارند).
    stage(`ALTER TABLE "transactions" ALTER COLUMN "order_id" DROP NOT NULL;`);
    stage(`ALTER TABLE "transactions" ADD COLUMN IF NOT EXISTS "invoice_id" text REFERENCES "invoices"("id") ON DELETE CASCADE;`);
    stage(`CREATE INDEX IF NOT EXISTS "transactions_invoice_idx" ON "transactions" ("invoice_id");`);

    // جدول اقساط قرارداد
    stage(`
      CREATE TABLE IF NOT EXISTS "contract_installments" (
        "id" text PRIMARY KEY,
        "contract_id" text NOT NULL REFERENCES "contracts"("id") ON DELETE CASCADE,
        "seq" integer NOT NULL DEFAULT 1,
        "title" text NOT NULL DEFAULT '',
        "amount" integer NOT NULL DEFAULT 0,
        "due_date" timestamptz,
        "status" text NOT NULL DEFAULT 'PENDING',
        "paid_amount" integer NOT NULL DEFAULT 0,
        "paid_at" timestamptz,
        "pay_ref" text,
        "note" text NOT NULL DEFAULT '',
        "reminder_sent_at" timestamptz,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        "updated_at" timestamptz NOT NULL DEFAULT now()
      );
    `);
    stage(`CREATE INDEX IF NOT EXISTS "contract_installments_contract_idx" ON "contract_installments" ("contract_id", "seq");`);
    // سررسیدهای باز برای زمان‌بند یادآوری — ایندکس جزئی فقط روی قسط‌های
    // پرداخت‌نشده دارای تاریخ
    stage(`CREATE INDEX IF NOT EXISTS "contract_installments_due_idx" ON "contract_installments" ("due_date") WHERE "status" = 'PENDING' AND "due_date" IS NOT NULL;`);
    stage(`CREATE INDEX IF NOT EXISTS "contracts_user_created_idx" ON "contracts" ("user_id", "created_at" DESC);`);
    stage(`CREATE INDEX IF NOT EXISTS "contracts_status_idx" ON "contracts" ("status");`);

    // ============ نسخه ۲.۱۰ — وبلاگ ماژولار + کنترل کامل ظاهر/متن‌ها ============
    // ۱) محتوای بلوکی مقاله (متن/تیتر/عکس بین متن/گالری/ویدیو/دکمه/...):
    //    ستون jsonb با پیش‌فرض آرایه‌ی خالی — مقاله‌های قبلی بدون هیچ تغییری
    //    همان رندر متنی قدیمی را می‌بینند تا اولین ویرایش.
    stage(`ALTER TABLE "blog_posts" ADD COLUMN IF NOT EXISTS "blocks" jsonb NOT NULL DEFAULT '[]'::jsonb;`);
    // ۲) رنگ برند سایت (تم روشن/تاریک) و متن‌های صفحات + متن فوتر.
    stage(`ALTER TABLE "site_settings" ADD COLUMN IF NOT EXISTS "brand_color" text NOT NULL DEFAULT '';`);
    stage(`ALTER TABLE "site_settings" ADD COLUMN IF NOT EXISTS "brand_color_dark" text NOT NULL DEFAULT '';`);
    stage(`ALTER TABLE "site_settings" ADD COLUMN IF NOT EXISTS "page_copy" jsonb NOT NULL DEFAULT '{}'::jsonb;`);
    stage(`ALTER TABLE "site_settings" ADD COLUMN IF NOT EXISTS "footer_note" text NOT NULL DEFAULT '';`);
    // ۳) نسخه‌ی سایت که مالک دستی در پنل می‌نویسد و در فوتر نمایش داده می‌شود
    //    (خالی = همان نسخه‌ی خودکار نام پوشه؛ توضیح در src/lib/version.ts).
    stage(`ALTER TABLE "site_settings" ADD COLUMN IF NOT EXISTS "site_version" text NOT NULL DEFAULT '';`);

    // ============ نسخه ۳.۳ — صفحه‌ی زنوکس اکوسیستم ============
    // بنر هیرو در دو نسخه (دسکتاپ/موبایل) + متن‌های سکشن‌های صفحه.
    // همه افزایشی و IF NOT EXISTS — نصب‌های موجود بدون هیچ مهاجرت دستی
    // به‌روز می‌شوند و مقدار پیش‌فرض خالی یعنی «همان طراحی پیش‌فرض صفحه».
    stage(`ALTER TABLE "site_settings" ADD COLUMN IF NOT EXISTS "platform_banner_desktop" text NOT NULL DEFAULT '';`);
    stage(`ALTER TABLE "site_settings" ADD COLUMN IF NOT EXISTS "platform_banner_mobile" text NOT NULL DEFAULT '';`);
    stage(`ALTER TABLE "site_settings" ADD COLUMN IF NOT EXISTS "platform_banner_alt" text NOT NULL DEFAULT '';`);
    stage(`ALTER TABLE "site_settings" ADD COLUMN IF NOT EXISTS "platform_banner_href" text NOT NULL DEFAULT '';`);
    stage(`ALTER TABLE "site_settings" ADD COLUMN IF NOT EXISTS "platform_content" jsonb NOT NULL DEFAULT '{}'::jsonb;`);

    // ============ نسخه ۳.۴ — صف همگام‌سازی هویت با Zenox Control ============
    // یک ردیف به‌ازای هر مشتری/رویداد؛ idempotency_key از ایمیل، وضعیت و
    // مجموعهٔ دامنه‌ها ساخته می‌شود تا ارسال دوبارهٔ همان داده به پنل، رکورد
    // تکراری نسازد. تلاش مجدد با backoff نمایی در ستون next_attempt_at است.
    stage(`
      CREATE TABLE IF NOT EXISTS "control_sync_events" (
        "id" text PRIMARY KEY,
        "user_id" text NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
        "event" text NOT NULL,
        "idempotency_key" text NOT NULL UNIQUE,
        "status" text NOT NULL DEFAULT 'pending',
        "attempts" integer NOT NULL DEFAULT 0,
        "last_error" text,
        "next_attempt_at" timestamptz NOT NULL DEFAULT now(),
        "created_at" timestamptz NOT NULL DEFAULT now(),
        "sent_at" timestamptz
      );
    `);
    stage(`CREATE INDEX IF NOT EXISTS "control_sync_pending_idx" ON "control_sync_events" (next_attempt_at) WHERE "status" IN ('pending', 'failed');`);
    stage(`CREATE INDEX IF NOT EXISTS "control_sync_user_idx" ON "control_sync_events" ("user_id", "created_at" DESC);`);

    // ==========================================================================
    // نسخه ۳.۶ — ورود با گوگل (Auth.js) روی همان لایه‌ی نشست فعلی
    // ==========================================================================
    // شماره‌ی موبایل کاربران OAuth در اولین ورود وجود ندارد؛ این ستون باید
    // nullable شود. برای نصب‌های تازه CREATE TABLE بالا از ابتدا nullable است،
    // ولی دیتابیس‌های موجود قید NOT NULL را دارند — این دستور idempotent است
    // (روی ستونی که همین الان nullable شده هیچ خطایی نمی‌دهد).
    stage(`ALTER TABLE "users" ALTER COLUMN "phone" DROP NOT NULL;`);

    stage(`
      CREATE TABLE IF NOT EXISTS "oauth_accounts" (
        "id" text PRIMARY KEY,
        "user_id" text NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
        "provider" text NOT NULL,
        "provider_account_id" text NOT NULL,
        "email" text NOT NULL DEFAULT '',
        "created_at" timestamptz NOT NULL DEFAULT now(),
        "last_login_at" timestamptz
      );
    `);
    // «هر حساب گوگل فقط به یک کاربر» — در سطح دیتابیس، نه فقط کد.
    stage(`CREATE UNIQUE INDEX IF NOT EXISTS "oauth_accounts_provider_account_idx" ON "oauth_accounts" ("provider", "provider_account_id");`);
    stage(`CREATE INDEX IF NOT EXISTS "oauth_accounts_user_idx" ON "oauth_accounts" ("user_id");`);

    // ==========================================================================
    // نسخه ۳.۷ — کلیدهای ورود با گوگل از پنل تنظیمات (فقط مالک)
    // ==========================================================================
    // خالی = همان AUTH_GOOGLE_ID/AUTH_GOOGLE_SECRET قبلی؛ پس نصب‌های فعلی که
    // کلید را در env دارند بدون هیچ تغییری کار می‌کنند. راز فقط سمت سرور
    // خوانده می‌شود و در هیچ پاسخ/HTML به کلاینت نمی‌رود.
    stage(`ALTER TABLE "site_settings" ADD COLUMN IF NOT EXISTS "google_client_id" text NOT NULL DEFAULT '';`);
    stage(`ALTER TABLE "site_settings" ADD COLUMN IF NOT EXISTS "google_client_secret" text NOT NULL DEFAULT '';`);

    // ==========================================================================
    // نمایش اختیاری ورود با گوگل + ارسال حرفه‌ای/دسته‌ای پیامک تبلیغاتی
    // ==========================================================================
    // کلید گوگل و «نمایش دکمه» دو موضوع مستقل‌اند: مالک می‌تواند کلید را نگه
    // دارد ولی دکمه را از صفحه‌های ورود/ثبت‌نام پنهان کند. پیش‌فرض true است تا
    // نصب‌های موجود بعد از مهاجرت دکمه‌شان را از دست ندهند.
    stage(`ALTER TABLE "site_settings" ADD COLUMN IF NOT EXISTS "google_login_enabled" boolean NOT NULL DEFAULT true;`);

    // انصراف کاربر از پیامک تبلیغاتی (پیامک تراکنشی/OTP جدا است).
    stage(`ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "sms_marketing_opt_out" boolean NOT NULL DEFAULT false;`);

    // کمپین‌های موجود قبل از این نسخه کامل ارسال شده‌اند؛ پیش‌فرض COMPLETED
    // همان تاریخچه را بدون بازنویسی داده حفظ می‌کند.
    stage(`ALTER TABLE "marketing_campaigns" ADD COLUMN IF NOT EXISTS "status" text NOT NULL DEFAULT 'COMPLETED';`);
    stage(`ALTER TABLE "marketing_campaigns" ADD COLUMN IF NOT EXISTS "provider" text NOT NULL DEFAULT '';`);
    stage(`ALTER TABLE "marketing_campaigns" ADD COLUMN IF NOT EXISTS "processed_count" integer NOT NULL DEFAULT 0;`);
    stage(`ALTER TABLE "marketing_campaigns" ADD COLUMN IF NOT EXISTS "started_at" timestamptz;`);
    stage(`ALTER TABLE "marketing_campaigns" ADD COLUMN IF NOT EXISTS "finished_at" timestamptz;`);
    // تاریخچه‌ی قدیمی وضعیت کامل دارد ولی processed_count صفر است؛ برای اینکه
    // نوار پیشرفت «۰ از N» نشان ندهد، یک‌بار هم‌تراز می‌شود.
    stage(`UPDATE "marketing_campaigns" SET "processed_count" = "recipient_count" WHERE "status" = 'COMPLETED' AND "processed_count" = 0;`);

    stage(`
      CREATE TABLE IF NOT EXISTS "marketing_recipients" (
        "id" text PRIMARY KEY,
        "campaign_id" text NOT NULL REFERENCES "marketing_campaigns"("id") ON DELETE CASCADE,
        "user_id" text REFERENCES "users"("id") ON DELETE SET NULL,
        "channel" text NOT NULL,
        "name" text NOT NULL DEFAULT '',
        "address" text NOT NULL,
        "status" text NOT NULL DEFAULT 'PENDING',
        "error_message" text NOT NULL DEFAULT '',
        "claimed_at" timestamptz,
        "sent_at" timestamptz,
        "created_at" timestamptz NOT NULL DEFAULT now()
      );
    `);
    stage(`CREATE INDEX IF NOT EXISTS "marketing_recipients_campaign_status_idx" ON "marketing_recipients" ("campaign_id", "status");`);
    stage(`CREATE INDEX IF NOT EXISTS "marketing_recipients_campaign_created_idx" ON "marketing_recipients" ("campaign_id", "created_at");`);

    // گزارش تحویل پیامک در لاگ اطلاع‌رسانی — ارسال آزمایشی بعد از این ذخیره،
    // با شناسه‌ی پیام Provider از /admin/connections قابل استعلام است.
    stage(`ALTER TABLE "notification_logs" ADD COLUMN IF NOT EXISTS "provider_message_id" text NOT NULL DEFAULT '';`);
    stage(`ALTER TABLE "notification_logs" ADD COLUMN IF NOT EXISTS "delivery_state" text NOT NULL DEFAULT '';`);
    stage(`ALTER TABLE "notification_logs" ADD COLUMN IF NOT EXISTS "delivery_label" text NOT NULL DEFAULT '';`);
    stage(`ALTER TABLE "notification_logs" ADD COLUMN IF NOT EXISTS "delivery_purpose" text NOT NULL DEFAULT '';`);
    stage(`ALTER TABLE "notification_logs" ADD COLUMN IF NOT EXISTS "delivery_checked_at" timestamptz;`);

    // ==========================================================================
    // نسخه ۳.۷ — پروفایل عمومی تیم + نویسنده‌ی مقاله از حساب کاربری + امتیاز
    // ==========================================================================
    // ستون‌های پروفایل فقط نمایشی‌اند؛ ایمیل/موبایل هیچ‌وقت از این مسیر عمومی
    // نمی‌شوند. nickname خالی یعنی همان name نمایش داده شود.
    stage(`ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "nickname" text NOT NULL DEFAULT '';`);
    stage(`ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "job_title" text NOT NULL DEFAULT '';`);
    stage(`ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "bio" text NOT NULL DEFAULT '';`);
    stage(`ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "avatar" text NOT NULL DEFAULT '';`);
    // مقاله‌های قدیمی author_id = NULL دارند و همان author_name قدیمی را
    // نگه می‌دارند؛ هیچ نویسنده‌ای به‌زور به مقاله‌ی قدیمی نسبت داده نمی‌شود.
    stage(`ALTER TABLE "blog_posts" ADD COLUMN IF NOT EXISTS "author_id" text REFERENCES "users"("id") ON DELETE SET NULL;`);
    stage(`ALTER TABLE "blog_posts" ADD COLUMN IF NOT EXISTS "points_awarded_at" timestamptz;`);
    stage(`CREATE INDEX IF NOT EXISTS "blog_posts_author_id_idx" ON "blog_posts" ("author_id");`);
    // مقاله‌هایی که قبل از این نسخه منتشر شده‌اند امتیاز گذشته نمی‌گیرند؛
    // مهر زدن آن‌ها مانع می‌شود انتشار دوباره‌ی یک مقاله‌ی قدیمی امتیاز تازه
    // بدهد. پیش‌نویس‌ها دست‌نخورده می‌مانند تا اولین انتشارشان امتیاز بگیرد.
    stage(`UPDATE "blog_posts" SET "points_awarded_at" = now() WHERE "is_published" = true AND "points_awarded_at" IS NULL;`);

    // ==========================================================================
    // Zenox ID — SSO بین سایت اصلی و زنوکس کنترل
    // ==========================================================================
    // کلاینت‌ها از env seed می‌شوند (رازها در env می‌مانند)، ولی redirect URI و
    // نقش‌های مجاز در دیتابیس نگه داشته می‌شوند تا تغییر دامنه بدون مهاجرت کد
    // ممکن باشد. جدول code فقط hash کد را نگه می‌دارد؛ کد خام هرگز ذخیره نمی‌شود.
    stage(`
      CREATE TABLE IF NOT EXISTS "sso_clients" (
        "client_id" text PRIMARY KEY,
        "name" text NOT NULL DEFAULT '',
        "redirect_uris" jsonb NOT NULL DEFAULT '[]'::jsonb,
        "allowed_roles" jsonb NOT NULL DEFAULT '["CUSTOMER"]'::jsonb,
        "enabled" boolean NOT NULL DEFAULT true,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        "updated_at" timestamptz NOT NULL DEFAULT now()
      );
    `);
    stage(`
      CREATE TABLE IF NOT EXISTS "sso_codes" (
        "code_hash" text PRIMARY KEY,
        "client_id" text NOT NULL REFERENCES "sso_clients"("client_id") ON DELETE CASCADE,
        "user_id" text NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
        "redirect_uri" text NOT NULL,
        "code_challenge" text NOT NULL,
        "scope" text NOT NULL DEFAULT 'openid profile email',
        "expires_at" timestamptz NOT NULL,
        "used_at" timestamptz,
        "created_at" timestamptz NOT NULL DEFAULT now()
      );
    `);
    // نسخه ۳.۲.۲ — nonce اختیاری OIDC؛ مهاجرت افزایشی و بی‌خطر برای نصب‌های موجود.
    stage(`ALTER TABLE "sso_codes" ADD COLUMN IF NOT EXISTS "nonce" text NOT NULL DEFAULT '';`);
    stage(`CREATE INDEX IF NOT EXISTS "sso_codes_expiry_idx" ON "sso_codes" ("expires_at");`);
    stage(`CREATE INDEX IF NOT EXISTS "sso_codes_user_idx" ON "sso_codes" ("user_id", "created_at" DESC);`);
    stage(`
      CREATE TABLE IF NOT EXISTS "sso_access_tokens" (
        "token_hash" text PRIMARY KEY,
        "client_id" text NOT NULL REFERENCES "sso_clients"("client_id") ON DELETE CASCADE,
        "user_id" text NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
        "scope" text NOT NULL DEFAULT 'openid profile email',
        "expires_at" timestamptz NOT NULL,
        "created_at" timestamptz NOT NULL DEFAULT now()
      );
    `);
    stage(`CREATE INDEX IF NOT EXISTS "sso_access_expiry_idx" ON "sso_access_tokens" ("expires_at");`);
    stage(`CREATE INDEX IF NOT EXISTS "sso_access_user_idx" ON "sso_access_tokens" ("user_id");`);
    // Zenox CRM بازنشسته شد و زنوکس بکلینک هم Zenox ID ندارد (ورود پیامکی
    // مستقل). ردیف کلاینت این دو حذف می‌شود تا هیچ کد یا توکنی برای کلاینتی که
    // وجود ندارد صادر نشود؛ فقط کلاینت «کنترل» از env ساخته می‌شود.
    stage(`DELETE FROM "sso_clients" WHERE "client_id" IN ('crm', 'backlink');`);
    stage(`
      CREATE TABLE IF NOT EXISTS "sso_audit" (
        "id" text PRIMARY KEY,
        "client_id" text NOT NULL,
        "user_id" text,
        "event" text NOT NULL,
        "ip" text NOT NULL DEFAULT '',
        "user_agent" text NOT NULL DEFAULT '',
        "created_at" timestamptz NOT NULL DEFAULT now()
      );
    `);
    stage(`CREATE INDEX IF NOT EXISTS "sso_audit_created_idx" ON "sso_audit" ("created_at" DESC);`);

    // صف مستقل CRM — خطای شبکه در ثبت‌نام نباید حساب CRM را گم کند.
    stage(`
      CREATE TABLE IF NOT EXISTS "crm_sync_events" (
        "id" text PRIMARY KEY,
        "user_id" text NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
        "event" text NOT NULL DEFAULT 'customer.upsert',
        "idempotency_key" text NOT NULL UNIQUE,
        "status" text NOT NULL DEFAULT 'pending',
        "attempts" integer NOT NULL DEFAULT 0,
        "last_error" text,
        "next_attempt_at" timestamptz NOT NULL DEFAULT now(),
        "created_at" timestamptz NOT NULL DEFAULT now(),
        "sent_at" timestamptz
      );
    `);
    stage(`CREATE INDEX IF NOT EXISTS "crm_sync_pending_idx" ON "crm_sync_events" ("next_attempt_at") WHERE "status" IN ('pending', 'failed');`);
    stage(`CREATE INDEX IF NOT EXISTS "crm_sync_user_idx" ON "crm_sync_events" ("user_id", "created_at" DESC);`);

    // نسخه ۳.۲.۲ — بایگانی لیست فروش (سفارش‌ها و قراردادها).
    // بایگانی صرفاً یک زمان‌مهر است؛ هیچ ردیفی حذف نمی‌شود و رکوردهای قبلی
    // (archived_at = NULL) بدون تغییر در لیست پیش‌فرض می‌مانند.
    stage(`ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "archived_at" timestamptz;`);
    stage(`ALTER TABLE "contracts" ADD COLUMN IF NOT EXISTS "archived_at" timestamptz;`);
    stage(
      `CREATE INDEX IF NOT EXISTS "orders_archived_idx" ON "orders" ("archived_at") WHERE "archived_at" IS NOT NULL;`,
    );
    stage(
      `CREATE INDEX IF NOT EXISTS "contracts_archived_idx" ON "contracts" ("archived_at") WHERE "archived_at" IS NOT NULL;`,
    );

    // نسخه ۳.۳ — ریدایرکت‌های سئو (پنل /admin/seo). جدول مستقل با یکتایی
    // مسیر مبدأ؛ CREATE IF NOT EXISTS یعنی روی دیتابیس موجود هیچ تغییری
    // نمی‌دهد و روی نصب تازه ساخته می‌شود.
    stage(`
      CREATE TABLE IF NOT EXISTS "seo_redirects" (
        "id" text PRIMARY KEY,
        "from_path" text NOT NULL UNIQUE,
        "to_path" text NOT NULL,
        "status_code" integer NOT NULL DEFAULT 301,
        "enabled" boolean NOT NULL DEFAULT true,
        "note" text NOT NULL DEFAULT '',
        "created_at" timestamptz NOT NULL DEFAULT now(),
        "updated_at" timestamptz NOT NULL DEFAULT now()
      );
    `);
    stage(
      `CREATE INDEX IF NOT EXISTS "seo_redirects_enabled_idx" ON "seo_redirects" ("enabled");`,
    );

    // نسخه ۳.۳.۱ — تاریخچه‌ی نسخه‌های محتوا برای بازگردانی مقاله/نمونه‌کار.
    stage(
      `CREATE TABLE IF NOT EXISTS "content_revisions" (
        "id" text PRIMARY KEY,
        "entity_type" text NOT NULL,
        "entity_id" text NOT NULL,
        "action" text NOT NULL,
        "title" text NOT NULL DEFAULT '',
        "summary" text NOT NULL DEFAULT '',
        "snapshot" jsonb NOT NULL,
        "actor_id" text REFERENCES "users"("id") ON DELETE SET NULL,
        "actor_name" text NOT NULL DEFAULT '',
        "created_at" timestamptz NOT NULL DEFAULT now()
      );`,
    );
    stage(
      `CREATE INDEX IF NOT EXISTS "content_revisions_entity_idx" ON "content_revisions" ("entity_type", "entity_id", "created_at");`,
    );
    stage(
      `CREATE INDEX IF NOT EXISTS "content_revisions_created_idx" ON "content_revisions" ("created_at");`,
    );

    // بایت‌های فایل‌های آپلودی داخل دیتابیس — بکاپ ZIP کامل بدون وابستگی به
    // volume داکر. افزایشی و idempotent؛ روی دیتابیس موجود هیچ داده‌ای را
    // تغییر نمی‌دهد و فقط جدول/ایندکس را در صورت نبود می‌سازد.
    stage(
      `CREATE TABLE IF NOT EXISTS "media_files" (
        "path" text PRIMARY KEY,
        "mime_type" text NOT NULL,
        "byte_size" integer NOT NULL,
        "sha256" text NOT NULL,
        "width" integer,
        "height" integer,
        "data" bytea NOT NULL,
        "created_at" timestamptz NOT NULL DEFAULT now()
      );`,
    );
    stage(
      `CREATE INDEX IF NOT EXISTS "media_files_created_idx" ON "media_files" ("created_at");`,
    );

    // ------------------------------------------------------------------
    // این دور — متن بدنه‌ی «درباره» و «تعرفه» از پنل قابل‌ویرایش شد.
    // دو ستون jsonb؛ خالی = پیش‌فرض `src/lib/page-content.ts` (همان متن فعلی).
    // افزایشی و بی‌خطر برای داده‌ی موجود.
    // ------------------------------------------------------------------
    stage(`
      ALTER TABLE "site_settings" ADD COLUMN IF NOT EXISTS "about_content" jsonb NOT NULL DEFAULT '{}'::jsonb;
    `);
    stage(`
      ALTER TABLE "site_settings" ADD COLUMN IF NOT EXISTS "pricing_content" jsonb NOT NULL DEFAULT '{}'::jsonb;
    `);

    // ------------------------------------------------------------------
    // این دور — بازیابی ۴۰۴های دارای ترافیک تاریخی.
    // اسلاگ این صفحه‌ها در نسخه‌های قبل عوض/حذف شده و آدرس قدیمی برای همیشه
    // ۴۰۴ می‌ماند. این پنج قاعده فقط **اگر مبدأشان از قبل قاعده‌ای نداشته
    // باشد** درج می‌شوند؛ مالک می‌تواند از تب «ریدایرکت‌ها»ی پنل سئو ویرایش یا
    // غیرفعالشان کند.
    // ------------------------------------------------------------------
    // دو محافظ روی این درج هست تا هرگز محتوای زنده قربانی نشود:
    //  ۱) اگر آدرس قدیمی همین حالا یک مقاله/نمونه‌کار منتشرشده باشد، قاعده
    //     ساخته نمی‌شود (یعنی روی دیتابیسی که هنوز همان اسلاگ را دارد، هیچ
    //     صفحه‌ی سالمی ریدایرکت نمی‌شود).
    //  ۲) مقصدهای پویا فقط وقتی انتخاب می‌شوند که همان لحظه در همین دیتابیس
    //     وجود داشته باشند؛ وگرنه به صفحه‌ی فهرست امن برمی‌گردند. دسته‌ی
    //     «سایت رزومه» هم باید دست‌کم یک نمونه‌کار منتشرشده داشته باشد، چون
    //     دسته‌ی خالی دیگر صفحه ندارد (۴۰۴).
    stage(`
      INSERT INTO "seo_redirects" ("id", "from_path", "to_path", "status_code", "enabled", "note")
      SELECT v."id", v."from_path", v."to_path", 301, true, v."note"
      FROM (VALUES
        ('legacy-slug-zenox-fx', '/ideas/zenox-fx', '/platform',
         'بازیابی این دور — پروژه در زنوکس اکوسیستم'),
        ('legacy-slug-elyas-archviz', '/ideas/elyas-archviz',
         CASE WHEN EXISTS (SELECT 1 FROM "portfolio_items" i WHERE i."is_published" AND i."slug" = 'elyas-archviz-website')
              THEN '/ideas/elyas-archviz-website' ELSE '/ideas' END,
         'بازیابی این دور — تغییر اسلاگ نمونه‌کار'),
        ('legacy-slug-elyas-arch-studio', '/ideas/elyas-arch-studio',
         CASE WHEN EXISTS (SELECT 1 FROM "portfolio_items" i WHERE i."is_published" AND i."slug" = 'elyas-archviz-website')
              THEN '/ideas/elyas-archviz-website' ELSE '/ideas' END,
         'بازیابی این دور — تغییر اسلاگ نمونه‌کار'),
        ('legacy-slug-build-ecommerce', '/blog/build-ecommerce-site',
         CASE WHEN EXISTS (SELECT 1 FROM "blog_posts" b WHERE b."is_published" AND b."slug" = 'ecommerce-product-page-design')
              THEN '/blog/ecommerce-product-page-design' ELSE '/blog' END,
         'بازیابی این دور — نزدیک‌ترین مقاله‌ی هم‌موضوع'),
        ('legacy-slug-resume-guide', '/blog/resume-website-guide',
         CASE WHEN EXISTS (
                SELECT 1 FROM "site_settings" s,
                  jsonb_array_elements(COALESCE(s."portfolio_categories", '[]'::jsonb)) AS c
                WHERE c->>'slug' = 'سایت-رزومه'
                  AND EXISTS (
                    SELECT 1 FROM "portfolio_items" i
                    WHERE i."is_published" AND i."category_id" = c->>'id'
                  )
              )
              THEN '/ideas/category/%D8%B3%D8%A7%DB%8C%D8%AA-%D8%B1%D8%B2%D9%88%D9%85%D9%87' ELSE '/ideas' END,
         'بازیابی این دور — آرشیو «سایت رزومه»')
      ) AS v("id", "from_path", "to_path", "note")
      WHERE NOT EXISTS (
              SELECT 1 FROM "portfolio_items" i
              WHERE i."is_published" AND ('/ideas/' || i."slug") = v."from_path"
            )
        AND NOT EXISTS (
              SELECT 1 FROM "blog_posts" b
              WHERE b."is_published" AND ('/blog/' || b."slug") = v."from_path"
            )
      ON CONFLICT ("from_path") DO NOTHING;
    `);

    // ------------------------------------------------------------------
    // این دور — پاک‌سازی متن بازمانده‌ی دوران فروشگاه قالب در بلوک «گام‌ها».
    // فقط وقتی اعمال می‌شود که متن ذخیره‌شده **دقیقاً** همان پیش‌فرض قدیمی باشد
    // (یعنی مالک ویرایشش نکرده). محتوای دستی مالک دست‌نخورده می‌ماند و ترتیب/
    // نمایش (order/visible) هر بلوک هم حفظ می‌شود.
    // ------------------------------------------------------------------
    stage(`
      UPDATE "site_settings" AS s
      SET "homepage_blocks" = (
        SELECT jsonb_agg(
          CASE
            WHEN (elem->>'id') = 'steps'
              AND (elem->>'subtitle') = 'از انتخاب قالب تا تحویل سایت، تنها در پنج قدم ساده'
            THEN '{"id":"steps","type":"steps","title":"چطور کار می‌کنیم؟","subtitle":"چهار مرحله‌ی روشن، از کشف نیاز تا تحویل و انتقال.","visible":true,"order":1,"items":[{"title":"کشف نیاز","text":"قبل از پیشنهاد راه‌حل، مخاطب، هدف تجاری و محدودیت‌ها را می‌پرسیم.","icon":"search"},{"title":"نقشه و برآورد","text":"محدوده، مراحل، تحویل‌دادنی‌ها و عوامل قیمت مکتوب می‌شود؛ عدد بدون دیدن محدوده اعلام نمی‌کنیم.","icon":"request_quote"},{"title":"اجرای مرحله‌ای","text":"هر مرحله خروجی قابل‌بررسی دارد و قبل از مرحله‌ی بعد تأیید می‌شود.","icon":"task_alt"},{"title":"تحویل و انتقال","text":"کد، دیتابیس و مستندات در اختیار مشتری می‌ماند؛ تحویل بدون وابستگی به تیم ما.","icon":"rocket_launch"}]}'::jsonb
                 || jsonb_build_object(
                      'visible', COALESCE(elem->'visible', 'true'::jsonb),
                      'order', COALESCE(elem->'order', '1'::jsonb)
                    )
            ELSE elem
          END
          ORDER BY COALESCE((elem->>'order')::int, 0)
        )
        FROM jsonb_array_elements(s."homepage_blocks") AS elem
      )
      WHERE s."homepage_blocks" IS NOT NULL
        AND jsonb_typeof(s."homepage_blocks") = 'array'
        -- هر دو شرط لازم است: بلوک steps وجود داشته باشد **و** متن ذخیره‌شده
        -- همچنان همان پیش‌فرض قدیمی باشد. با این شرط، ردیف‌هایی که مالک متن
        -- گام‌ها را دستی عوض کرده حتی بازنویسی/بازترتیب هم نمی‌شوند.
        AND s."homepage_blocks" @> '[{"id":"steps","subtitle":"از انتخاب قالب تا تحویل سایت، تنها در پنج قدم ساده"}]'::jsonb;
    `);

    // ------------------------------------------------------------------
    // این دور — دکمه‌ی هیرو بالاخره به پنل وصل شد. مقدار ذخیره‌شده از پیش‌فرض
    // قدیمی اسکیمای اولیه («ساخت سایت شخصی خودتون») آمده و روی سایت دیده
    // نمی‌شد؛ تا وقتی مالک ویرایشش نکرده، به همان متن زنده‌ی امروز تبدیل
    // می‌شود تا استقرار این تغییر، کپی صفحه اصلی را عوض نکند.
    // ------------------------------------------------------------------
    // لینک فقط وقتی به مقصد زنده برمی‌گردد که **هر دو** مقدار هنوز جفت
    // پیش‌فرض قدیمی باشند؛ اگر مالک لینک را خودش عوض کرده باشد، دست‌نخورده
    // می‌ماند. ترتیب مهم است: لینک قبل از متن اصلاح می‌شود.
    stage(`
      UPDATE "site_settings"
      SET "hero_cta_link" = '/consultation'
      WHERE "hero_cta_text" = 'ساخت سایت شخصی خودتون' AND "hero_cta_link" = '/shop';
    `);
    stage(`
      UPDATE "site_settings"
      SET "hero_cta_text" = 'مشاوره رایگان'
      WHERE "hero_cta_text" = 'ساخت سایت شخصی خودتون';
    `);

    await flushAndRun(statements);
    migrated = true;
  } catch (error) {
    console.error("schema migration failed", error);
    // توجه: migratePromise عمداً این‌جا پاک نمی‌شود — تصمیم به تلاش مجدد یا
    // نهایی‌کردن شکست به‌عهده‌ی runMigrationWithRetry (تابع فراخواننده) است.
    throw error;
  }
}

/**
 * اجرای صف دستورات DDL در بلوک‌های multi-statement (پروتکل ساده‌ی pg).
 * هر بلوک حداکثر MAX_BLOCK شامل دستور است تا رشته‌های خیلی بزرگ ساخته
 * نشوند؛ همه‌ی بلوک‌ها ترتیبی اجرا می‌شوند چون بعضی دستورات به دستورات
 * بلوک قبلی وابسته‌اند (مثلا ALTER TABLE روی جدولی که همان بالا ساخته شد).
 * صف پس از اجرا خالی می‌شود تا flush های بعدی فقط باقیمانده را بفرستند.
 */
async function flushAndRun(statements: string[]): Promise<void> {
  const MAX_BLOCK = 80;
  for (let i = 0; i < statements.length; i += MAX_BLOCK) {
    const block = statements.slice(i, i + MAX_BLOCK).join("\n");
    await pool.query(block);
  }
  statements.length = 0;
}
