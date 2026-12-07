import { randomBytes } from "node:crypto";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import {
  crmPipelineStages,
  paymentProviderSettings,
  users,
} from "@/db/schema";
import { hashPassword, newId } from "./auth";
import { getSettings } from "./settings";
import { ensureSchema } from "./migrate";

let seeded = false;
let seedPromise: Promise<void> | null = null;

export async function ensureSeed(options: { skipSettings?: boolean } = {}): Promise<void> {
  if (seeded) return;
  if (!seedPromise) {
    // اگر seed در بوت (قبل از آماده‌شدن کامل دیتابیس) شکست بخورد، پرامیس
    // ردشده نباید برای تمام عمر کانتینر بماند؛ اولین درخواست دوباره تلاش
    // می‌کند (همان قراردادی که layout روی آن حساب کرده بود).
    seedPromise = runSeed(options).catch((error) => {
      seedPromise = null;
      throw error;
    });
  }
  await seedPromise;
}

async function runSeed(options: { skipSettings?: boolean } = {}): Promise<void> {
  try {
    // ابتدا ساختار دیتابیس را تضمین می‌کنیم تا روی هر سرور جدید بدون خطا اجرا شود
    await ensureSchema();
    // در بوت، getSettings از unstable_cache استفاده می‌کند و خارج از چرخه‌ی
    // درخواست Next خطای «incrementalCache missing» می‌دهد؛ پس آن را رد
    // می‌کنیم و ساخت ردیف تنظیمات را به اولین درخواست (که context دارد)
    // می‌سپاریم. ساخت حساب مالک به تنظیمات وابسته نیست.
    if (!options.skipSettings) await getSettings();

    // فقط یک حساب مالک اولیه بر اساس متغیرهای محیطی ساخته می‌شود.
    // در پروداکشن OWNER_EMAIL / OWNER_PASSWORD / OWNER_PHONE را در .env تنظیم کنید
    // و بلافاصله پس از اولین ورود، رمز عبور را تغییر دهید.
    const ownerEmail = (process.env.OWNER_EMAIL ?? "").trim().toLowerCase();
    const ownerPassword = process.env.OWNER_PASSWORD ?? "";
    const ownerPhone = (process.env.OWNER_PHONE ?? "").trim();
    const ownerName = (process.env.OWNER_NAME ?? "مدیر ZeNOxWeb").trim();

    if (ownerEmail && ownerPassword && ownerPhone) {
      const existingOwner = await db
        .select({ id: users.id })
        .from(users)
        .where(eq(users.email, ownerEmail))
        .limit(1);
      if (existingOwner.length === 0) {
        await db
          .insert(users)
          .values({
            id: newId(),
            name: ownerName,
            phone: ownerPhone,
            email: ownerEmail,
            role: "OWNER",
            phoneVerified: true,
            emailVerified: true,
            passwordHash: hashPassword(ownerPassword),
          })
          .onConflictDoNothing();
      }
    } else {
      // اگر متغیرهای محیطی مالک تنظیم نشده باشند و هیچ کاربری وجود نداشته باشد،
      // یک حساب مالک با **رمز تصادفی** ساخته می‌شود تا از قفل‌شدن پنل جلوگیری
      // شود. نسخه ۳.۶.۲ — قبلاً رمز ثابت `Owner@12345` بود که در README هم
      // منتشر شده بود؛ یعنی هر نصب تازه با یک رمز عمومی و قابل‌حدس بالا می‌آمد.
      // حالا رمز فقط یک‌بار در لاگ بوت چاپ می‌شود و مالک باید عوضش کند.
      const anyUser = await db.select({ id: users.id }).from(users).limit(1);
      if (anyUser.length === 0) {
        const generatedPassword = randomBytes(18).toString("base64url");
        const fallbackEmail = ownerEmail || "admin@zenoxweb.ir";
        console.warn(
          `[ZeNOxWeb] هیچ رمز مالکی در .env تنظیم نشده است. حساب مالک با ایمیل ${fallbackEmail} و رمز موقت ${generatedPassword} ساخته شد — همین حالا وارد شوید و رمز را عوض کنید، یا OWNER_* را در .env تنظیم و سرور را دوباره راه‌اندازی کنید.`,
        );
        await db
          .insert(users)
          .values({
            id: newId(),
            name: ownerName || "مدیر ZeNOxWeb",
            phone: ownerPhone || "09120000000",
            email: fallbackEmail,
            role: "OWNER",
            phoneVerified: true,
            emailVerified: true,
            passwordHash: hashPassword(generatedPassword),
          })
          .onConflictDoNothing();
      }
    }

    // نسخه ۲.۲.۰ — seed پلن‌های هاستینگ حذف شد (بخش پلن/سرور از سایت برداشته شد)

    const existingProviders = await db
      .select({ id: paymentProviderSettings.id })
      .from(paymentProviderSettings)
      .limit(1);
    if (existingProviders.length === 0) {
      // هر دو Provider به‌صورت پیش‌فرض غیرفعال ساخته می‌شوند تا مالک سایت آگاهانه
      // یکی را از پنل فعال و پیکربندی کند — هرگز نباید بدون تنظیم دستی، پرداخت واقعی فعال شود.
      await db
        .insert(paymentProviderSettings)
        .values([
          {
            id: "ZARINPAL",
            label: "زرین‌پال",
            isEnabled: false,
            isDefault: true,
            allowCustomerChoice: false,
            config: {},
            sortOrder: 1,
          },
          {
            id: "TEST",
            label: "حالت آزمایشی (Test Mode)",
            isEnabled: false,
            isDefault: false,
            allowCustomerChoice: false,
            config: {},
            sortOrder: 2,
          },
        ])
        .onConflictDoNothing();
    }

    // نسخه ۲.۲.۰ — seed دسته‌بندی‌ها حذف شد (متعلق به فروشگاه قالب قدیمی بود)
    // مراحل پیش‌فرض پایپ‌لاین فروش CRM — فقط اگر جدول کاملاً خالی باشد درج
    // می‌شوند (نه onConflictDoNothing بر مبنای id، چون id تصادفی newId است و
    // هربار seed اجرا شود id های متفاوتی می‌سازد؛ شرط واقعی «آیا اصلاً هیچ
    // مرحله‌ای وجود دارد؟» است) — تا اگر OWNER بعداً مرحله‌ای را ویرایش یا
    // غیرفعال کرد، اجرای دوباره‌ی seed آن را بازنویسی نکند.
    const existingStages = await db.select({ id: crmPipelineStages.id }).from(crmPipelineStages).limit(1);
    if (existingStages.length === 0) {
      const defaultStages = [
        "سرنخ جدید",
        "تماس اولیه",
        "ارسال پیش‌فاکتور",
        "مذاکره",
        "پرداخت شد",
        "در حال توسعه",
        "تحویل شده",
        "باطل شده",
      ];
      await db.insert(crmPipelineStages).values(
        defaultStages.map((title, i) => ({
          id: newId(),
          title,
          sortOrder: i,
          isTerminal: title === "تحویل شده" || title === "باطل شده",
        })),
      );
    }

    seeded = true;
  } catch (error) {
    console.error("seed failed", error);
    seedPromise = null;
    throw error;
  }
}
