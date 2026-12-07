/**
 * هوک رسمی Next.js که یک‌بار موقع بوت سرور (چه در dev، چه در پروداکشن با
 * `node server.js` خروجی standalone) اجرا می‌شود — نه در هر درخواست HTTP.
 * این‌جا دقیقاً محل مناسبی است برای راه‌اندازی کارهای پس‌زمینه‌ی طول‌عمر-برنامه
 * مثل long-polling بات تلگرام داخلی اطلاع‌رسانی (که در هیچ route/action تکی
 * نمی‌گنجد چون باید مادامی که سرور بالاست ادامه داشته باشد).
 *
 * مستندات رسمی: https://nextjs.org/docs/app/building-your-application/optimizing/instrumentation
 */
export async function register() {
  // این هوک هم روی Node.js runtime و هم Edge اجرا می‌شود؛ کد بات تلگرام
  // (fetch به تلگرام + دسترسی دیتابیس با pg) فقط باید روی Node اجرا شود.
  if (process.env.NEXT_RUNTIME === "nodejs") {
    // نسخه ۲.۸.۷ — اول اسکیمای دیتابیس، بعد برنامه‌ریزه‌ها. روی یک دیتابیسِ کاملاً
    // تازه (اولین نصب روی سرور)، این برنامه‌ریزه‌ها قبل از اولین درخواست HTTP
    // اجرا می‌شوند؛ اگر جدول‌ها هنوز ساخته نشده باشند، مثلاً آنالیتیکس با
    // «relation daily_stats does not exist» شکست می‌خورد. ensureSchema همان
    // چیزی است که layoutها موقع اولین درخواست صدا می‌زنند — حالا بوت هم منتظرش می‌ماند.
    try {
      const { ensureSchema } = await import("@/lib/migrate");
      await ensureSchema();
    } catch (error) {
      // شکست اینجا نباید بوت را متوقف کند؛ اولین درخواست دوباره تلاش می‌کند.
      console.error("[boot] ensureSchema failed — will retry on first request", error);
    }

    // نسخه ۳.۶.۲ — seed قبل از تازه‌سازی ISR.
    // باگ واقعی در تست Docker: تازه‌سازی بوت ۳ ثانیه بعد اجرا می‌شد، ولی seed
    // (نمونه‌کارها/تنظیمات) تا اولین درخواست صفحه به تعویق می‌افتاد. پس آمار
    // صفحه اصلی با دیتابیس خالی محاسبه و برای ۴ ساعت صفر کش می‌شد. حالا ترتیب
    // درست است: اسکیما → seed → بازتولید صفحات با داده‌ی واقعی.
    try {
      const { ensureSeed } = await import("@/lib/seed");
      await ensureSeed({ skipSettings: true });
    } catch (error) {
      console.error("[boot] ensureSeed failed — will retry on first request", error);
    }

    // نسخه ۳.۱ — خودترمیمی فایل‌های تصویری بدنام. ریشه‌ی باگ «بک‌گراند سیاه
    // لوگو در وایت‌مود» یک PNG با پسوند .jpg روی سرور بود: Next فایل‌های public
    // را بر اساس پسوند سرو می‌کند، پس پاسخ با Content-Type: image/jpeg می‌رفت و
    // مرورگر ناحیه‌های شفاف را مشکی رندر می‌کرد. این تابع یک‌بار در بوت،
    // نام‌گذاری بد را با پسوند درست اصلاح و ارجاع‌های تنظیمات را آپدیت می‌کند
    // (idempotent — دفعات بعد چیزی برای تغییر نمی‌بیند). هرگز throw نمی‌کند.
    try {
      const { repairMislabeledUploads } = await import("@/lib/media-repair");
      await repairMislabeledUploads();
    } catch (error) {
      console.error("[boot] media repair failed (non-fatal)", error);
    }

    // انتقال یک‌باره‌ی فایل‌های legacy از volume داکر به `media_files`.
    // بعد از repair اجرا می‌شود تا لوگوی اصلاح‌شده با نام درست ایمپورت شود.
    // idempotent است و هرگز فایل دیسک را حذف نمی‌کند؛ خطا هم بوت را متوقف نمی‌کند.
    try {
      const { importLegacyUploads } = await import("@/lib/media-store");
      await importLegacyUploads();
    } catch (error) {
      console.error("[boot] media import failed (non-fatal)", error);
    }

    // نسخه ۲.۴ — شکار خطاهای سقوط‌کرده‌ی پروسه (خارج از درخواست HTTP):
    // unhandledRejection / uncaughtException به گزارشگر مرکزی می‌روند تا در
    // error_logs ثبت و به تلگرام اعلام شوند. سرور با uncaughtException
    // کرش نمی‌کند (Next خودش در پروداکشن هندل می‌کند؛ این فقط ثبت است).
    const { reportError } = await import("@/lib/error-reporter");
    process.on("unhandledRejection", (reason) => {
      void reportError({ error: reason, source: "UNHANDLED_REJECTION", severity: "CRITICAL" });
    });
    process.on("uncaughtException", (error) => {
      void reportError({ error, source: "UNHANDLED_REJECTION", severity: "CRITICAL" });
    });

    const { startTelegramNotifyPolling } = await import("@/lib/telegram-notify-bot");
    // خطای راه‌اندازی بات هرگز نباید بوت‌شدن کل سرور را متوقف کند
    startTelegramNotifyPolling().catch((error) => {
      console.error("startTelegramNotifyPolling failed", error);
    });

    // حلقه‌ی زمان‌بند بک‌آپ خودکار دیتابیس (پنل تنظیمات → اطلاع‌رسانی) — هر
    // چند دقیقه یک‌بار چک می‌کند که آیا طبق بازه‌ی تنظیم‌شده وقت بک‌آپ رسیده،
    // مشابه polling بات تلگرام یک کار پس‌زمینه‌ی طول‌عمر-برنامه است.
    const { startBackupScheduler } = await import("@/lib/backup-scheduler");
    startBackupScheduler();

    // ربات اختصاصی بک‌آپ تلگرام — جدا از بات اطلاع‌رسانی سفارش (هر توکن فقط
    // یک مصرف‌کننده‌ی getUpdates می‌پذیرد). توکن هر دور از DB خوانده می‌شود،
    // پس تغییر آن از پنل بدون ری‌استارت اعمال می‌شود.
    const { startBackupTelegramPolling } = await import("@/lib/backup-telegram-bot");
    startBackupTelegramPolling();

    // حلقه‌ی زمان‌بند یادآوری‌های CRM (سرنخ بی‌پاسخ، نزدیک‌شدن انقضای
    // هاستینگ/دامنه) — هم‌الگوی کار پس‌زمینه‌ی طول‌عمر-برنامه.
    const { startCrmReminderScheduler } = await import("@/lib/crm-scheduler");
    startCrmReminderScheduler();

    // نسخه ۲.۹ — یادآوری سررسید اقساط قرارداد (پیامک + ایمیل مشتری و اعلان
    // داخلی ادمین). هر ۶ ساعت؛ فقط یک یادآوری برای هر سررسید ارسال می‌شود.
    const { startInstallmentScheduler } = await import("@/lib/installment-scheduler");
    startInstallmentScheduler();

    // فاز ۴ — زمان‌بند آنالیتیکس: backfill یک‌باره‌ی daily_stats در بوت +
    // حلقه‌ی شبانه/ساعتی. cron داخل خود اپلیکیشن است تا هیچ تغییری در
    // docker-compose لازم نباشد (تصمیم نقشه‌ی راه).
    const { startAnalyticsScheduler } = await import("@/lib/analytics");
    startAnalyticsScheduler();

    // نسخه ۲.۱ — تسویه دوره‌های امتیاز تیم: هر ساعت چک می‌کند که آیا دوره‌ی
    // (ماه شمسی) تمام‌شده‌ای بدون برنده مانده؛ اگر بله، برنده‌اش را ثبت می‌کند.
    const { startTeamPointsScheduler } = await import("@/lib/team-points-scheduler");
    startTeamPointsScheduler();

    // نسخه ۲.۱ — چک هوشمند z.ai هر ۴ ساعت: اسنپ‌شات وضعیت سایت به GLM-5.3
    // می‌رود و خلاصه تغییرات + پیشنهاد در پنل ادمین ثبت می‌شود.
    const { startAiInsightScheduler } = await import("@/lib/ai-insights");
    startAiInsightScheduler();

    // نسخه ۲.۶ — تازه‌سازی ISR پس از هر بوت: HTML صفحات ایستا ممکن است در
    // build (بدون دیتابیس) با داده‌ی fallback پر شده باشد. الان که سرور با
    // دیتابیس واقعی بالا آمده، endpoint داخلی revalidate-public را صدا می‌زنیم
    // (فقط loopback) تا revalidatePath همه‌ی صفحات عمومی اجرا و بازتولید
    // پس‌زمینه‌ای با داده‌ی واقعی انجام شود. چند تاخیر کوچک تا سرور آماده باشد.
    setTimeout(async () => {
      const port = process.env.PORT ?? "3000";
      const { internalRevalidateHeaders } = await import("@/lib/internal-revalidate-token");
      const headers = internalRevalidateHeaders();
      fetch(`http://127.0.0.1:${port}/api/internal/revalidate-public`, { method: "POST", headers })
        .then((r) => r.json())
        .then((data) => console.log("[boot] ISR revalidate:", JSON.stringify(data)))
        .catch(() => {
          // سرور هنوز کامل بالا نیامده — تلاش دوم بعد از ۵ ثانیه
          setTimeout(() => {
            fetch(`http://127.0.0.1:${port}/api/internal/revalidate-public`, { method: "POST", headers })
              .then((r) => r.json())
              .then((data) => console.log("[boot] ISR revalidate (retry):", JSON.stringify(data)))
              .catch(() => {});
          }, 5000);
        });
    }, 3000);
  }
}
