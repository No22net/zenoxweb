import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";

// نکته‌ی مهم درباره‌ی build: این فایل حتی در روت‌هایی که «force-dynamic»
// هستند هم در زمان build توسط Next.js import می‌شود (مثلا هنگام "collecting
// page data" برای /_not-found، که باید همه‌ی زنجیره‌ی importهای layout ریشه
// را بارگذاری کند تا بفهمد dynamic است یا نه). اگر این‌جا در سطح بالای فایل
// throw کنیم، خود build (که Postgres در آن در دسترس نیست) شکست می‌خورد —
// دقیقاً همان خطای «DATABASE_URL is required» که در لاگ build دیده می‌شود.
// به همین دلیل در نبود DATABASE_URL یک مقدار placeholder غیرقابل‌اتصال
// استفاده می‌کنیم؛ چون هیچ query‌ای در زمان build واقعاً اجرا نمی‌شود (همه‌ی
// صفحات force-dynamic هستند)، این pool هرگز در مرحله‌ی build به کار
// نمی‌رود و صرفاً امکان ساخت بدون خطا را فراهم می‌کند. در runtime واقعی
// (docker-compose با env واقعی) DATABASE_URL همیشه باید ست باشد.
const databaseUrl = process.env.DATABASE_URL;

// NEXT_PHASE را خود Next.js در زمان build برابر "phase-production-build"
// ست می‌کند؛ در سرور واقعی (runtime با `node server.js`) این مقدار وجود
// ندارد. از این متغیر برای تشخیص «آیا الان واقعاً در حال build هستیم یا در
// سرور واقعی؟» استفاده می‌کنیم.
const isBuildPhase = process.env.NEXT_PHASE === "phase-production-build";

if (!databaseUrl && !isBuildPhase) {
  // در سرور واقعی (نه در حین build) واقعاً باید DATABASE_URL ست شده باشد.
  console.warn(
    "[db] DATABASE_URL تنظیم نشده است. فایل .env را بررسی کنید — بدون آن اتصال به دیتابیس در runtime شکست خواهد خورد."
  );
}

const globalForDb = globalThis as typeof globalThis & {
  __arenaNextJsPostgresqlPool?: Pool;
};

// نکته‌ی مهم درباره‌ی کارایی: پیش از این، pool بدون تنظیم `max` ساخته می‌شد
// (پیش‌فرض کتابخانه‌ی pg فقط ۱۰ کانکشن هم‌زمان است) و در production در
// globalThis کش نمی‌شد. روی سروری با ترافیک واقعی، چند تب باز پنل ادمین یا
// چند کاربر هم‌زمان به‌سرعت این ۱۰ کانکشن را اشغال می‌کردند و درخواست‌های بعدی
// عملاً بی‌نهایت منتظر آزادشدن یک کانکشن می‌ماندند — دقیقاً همان «هنگ‌کردن بعد
// از چند کلیک» که رفع می‌شود. حالا:
//   ۱) pool همیشه (نه فقط در dev) در globalThis کش می‌شود تا هر بار reload یا
//      هر ماژول جدید Next.js دوباره pool جدید نسازد.
//   ۲) اندازه‌ی pool و timeout ها صریح تنظیم شده‌اند.
/**
 * سخت‌سازی اتصال دیتابیس — نسخه ۳.۲.۲
 *
 * ۱) `statement_timeout`: هیچ کوئری‌ای نباید بی‌نهایت روی دیتابیس بماند. یک
 *    query بد یا قفل‌شده می‌تواند کل pool را اشغال کند و سایت را بخواباند؛
 *    با این سقف، دیتابیس خودش کوئری را قطع می‌کند و خطای قابل‌دیباگ برمی‌گردد.
 *    مقدار با DB_STATEMENT_TIMEOUT_MS قابل تنظیم است (پیش‌فرض ۳۰ ثانیه).
 * ۲) `application_name`: در pg_stat_activity دقیقاً معلوم است کدام کوئری مال
 *    این سایت است (نه ابزارهای دیگر روی همان دیتابیس).
 * ۳) TLS اختیاری برای دیتابیس‌های بیرونی: DATABASE_SSL=true. برای گواهی
 *    self-signed فقط با DATABASE_SSL_REJECT_UNAUTHORIZED=false می‌توان
 *    غیرفعال کرد (پیش‌فرض: بررسی کامل گواهی).
 */
const statementTimeout = (() => {
  const raw = Number(process.env.DB_STATEMENT_TIMEOUT_MS ?? 30_000);
  if (!Number.isFinite(raw)) return 30_000;
  return Math.min(120_000, Math.max(1_000, Math.round(raw)));
})();

const sslDisabledCheck =
  process.env.DATABASE_SSL === "true"
    ? process.env.DATABASE_SSL_REJECT_UNAUTHORIZED === "false"
      ? { rejectUnauthorized: false }
      : true
    : undefined;

export const pool =
  globalForDb.__arenaNextJsPostgresqlPool ??
  new Pool({
    // در نبود DATABASE_URL (فقط ممکن است در زمان next build رخ دهد، نه در
    // سرور واقعی) از یک آدرس placeholder استفاده می‌شود که هرگز واقعاً به آن
    // وصل نمی‌شویم چون در زمان build هیچ query‌ای اجرا نمی‌شود.
    connectionString: databaseUrl || "postgresql://build:build@127.0.0.1:5432/build_placeholder",
    application_name: "zenoxweb",
    options: `-c statement_timeout=${statementTimeout}`,
    ...(sslDisabledCheck ? { ssl: sslDisabledCheck } : {}),
    // حداکثر تعداد کانکشن هم‌زمان به دیتابیس. برای یک سرور معمولی VPS با چند
    // ده کاربر هم‌زمان، ۲۰ عدد کافی و امن است؛ اگر سرور دیتابیس قدرتمندتر یا
    // ترافیک بسیار بالاتری دارید، از طریق DB_POOL_MAX در .env قابل تغییر است.
    max: Number(process.env.DB_POOL_MAX ?? 20),
    // یک کانکشن بی‌کار بیش از این مدت (۳۰ ثانیه) بسته می‌شود تا کانکشن‌های
    // اضافی منابع دیتابیس را اشغال نکنند.
    idleTimeoutMillis: 30_000,
    // اگر گرفتن یک کانکشن جدید بیش از ۱۰ ثانیه طول بکشد (مثلا دیتابیس قفل یا
    // overload شده)، به‌جای معلق‌ماندن بی‌نهایت درخواست، خطای واضح برمی‌گردد —
    // همین رفتار است که باعث می‌شود صفحه به‌جای «هنگ‌کردن» خطا نشان دهد و
    // بتوانید مشکل واقعی (کوئری کند) را در لاگ ببینید.
    connectionTimeoutMillis: 10_000,
  });

globalForDb.__arenaNextJsPostgresqlPool = pool;

export const db = drizzle(pool);
