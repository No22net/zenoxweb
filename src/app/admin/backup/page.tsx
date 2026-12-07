import Link from "next/link";
import { redirect } from "next/navigation";
import { asc, count, inArray } from "drizzle-orm";

import { db, pool } from "@/db";
import { backupTelegramRecipients, contentRevisions, users } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { runManualBackupAction, saveBackupSettingsAction } from "@/app/actions/admin";
import { backupTelegramMaxMb } from "@/lib/backup";
import { isBackupEncryptionEnabled } from "@/lib/backup-crypto";
import BackupRestore from "@/components/admin/BackupRestore";
import BackupTelegramPanel from "@/components/admin/BackupTelegramPanel";
import FeedbackForm from "@/components/admin/FeedbackForm";
import { faDateTime, num, toFa } from "@/lib/format";
import { getSettings } from "@/lib/settings";
import { mediaStats } from "@/lib/media-store";
import { getSiteVersion } from "@/lib/version";

export const dynamic = "force-dynamic";

/**
 * «آپدیت و بک‌آپ» — بخش مستقل پنل (فقط مالک).
 *
 * چرا جدا شد؟ این کارها قبلاً ته صفحه‌ی «اطلاع‌رسانی» بودند؛ ولی بک‌آپ/بازگردانی
 * و آپدیت سایت همان چیزی است که مالک در لحظه‌ی خطر یا انتشار دنبالش می‌گردد و
 * نباید بین لاگ پیامک و تنظیمات بات تلگرام گم شود.
 *
 * امنیت:
 *  - گارد این صفحه OWNER است (همان سطح دسترسی اکشن‌های بک‌آپ/بازگردانی).
 *  - هیچ دستور استقرار یا اجرای shell از پنل انجام نمی‌شود؛ فقط راهنما و
 *    وضعیت نمایش داده می‌شود. آپدیت همیشه با `./deploy.sh` روی سرور است.
 */
export default async function AdminBackupPage() {
  const me = await getCurrentUser();
  if (!me || me.role !== "OWNER") redirect("/admin");

  const settings = await getSettings();
  const version = getSiteVersion(settings.siteVersion);
  const encryptionOn = isBackupEncryptionEnabled();

  const [tableCountRows, revisionCountRows, media, staff, telegramLinks] = await Promise.all([
    pool
      .query<{ c: number }>(
        `SELECT count(*)::int AS c FROM information_schema.tables
         WHERE table_schema = 'public' AND table_type = 'BASE TABLE'`,
      )
      .catch(() => ({ rows: [{ c: 0 }] })),
    db.select({ c: count() }).from(contentRevisions),
    mediaStats(),
    db
      .select({
        id: users.id,
        name: users.name,
        email: users.email,
        role: users.role,
        isActive: users.isActive,
      })
      .from(users)
      .where(inArray(users.role, ["OWNER", "ADMIN", "SUPPORT"]))
      .orderBy(asc(users.createdAt)),
    db.select().from(backupTelegramRecipients),
  ]);
  const tableCount = tableCountRows.rows[0]?.c ?? 0;
  const revisionCount = revisionCountRows[0]?.c ?? 0;

  const lastRun = settings.backupLastRunAt;
  const lastOk = settings.backupLastStatus === "SENT";
  const lastPartial = settings.backupLastStatus === "SENT_PARTIAL";
  const lastSomeFailed = settings.backupLastStatus === "PARTIAL";

  const linkByUser = new Map(telegramLinks.map((link) => [link.userId, link]));
  const telegramRows = staff.map((member) => {
    const link = linkByUser.get(member.id);
    return {
      userId: member.id,
      name: member.name,
      email: member.email,
      role: member.role,
      isActive: member.isActive,
      verified: Boolean(link?.verifiedAt && link?.chatId),
      telegramUsername: link?.telegramUsername ?? "",
      codeExpiresAt: link?.codeExpiresAt ? faDateTime(link.codeExpiresAt) : "",
      lastSentAt: link?.lastSentAt ? faDateTime(link.lastSentAt) : "",
      lastStatus: link?.lastStatus ?? "",
      lastError: link?.lastError ?? "",
    };
  });

  return (
    <div className="space-y-4">
      <div className="glass card p-6">
        <h1 className="text-xl font-black text-[var(--text-primary)]">آپدیت و بک‌آپ</h1>
        <p className="mt-1 text-xs leading-6 text-[var(--text-secondary)]">
          وضعیت نسخه و دیتابیس، بک‌آپ‌گیری دستی/ایمیلی، بازگردانی فایل بک‌آپ و راهنمای
          آپدیت سایت — همه در یک جا. این صفحه فقط برای مالک سایت باز است.
        </p>
        <div className="mt-4 flex flex-wrap gap-2 text-[11px] font-bold">
          <span className="rounded-full bg-[var(--glass-soft-bg)] px-3 py-1 text-[var(--text-primary)]">
            نسخه سایت: <code dir="ltr">{version}</code>
          </span>
          <span className="rounded-full bg-[var(--glass-soft-bg)] px-3 py-1 text-[var(--text-primary)]">
            جدول‌های دیتابیس: {toFa(tableCount)}
          </span>
          <span className="rounded-full bg-[var(--glass-soft-bg)] px-3 py-1 text-[var(--text-primary)]">
            نسخه‌های محتوا: {toFa(revisionCount)}
          </span>
          <span className="rounded-full bg-[var(--glass-soft-bg)] px-3 py-1 text-[var(--text-primary)]">
            فایل‌های تصویری: {toFa(media.count)} ({toFa(Math.round(media.bytes / 1024 / 1024))}MB)
          </span>
          <span
            className={`rounded-full px-3 py-1 ${
              encryptionOn
                ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300"
                : "bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300"
            }`}
          >
            رمزنگاری بک‌آپ: {encryptionOn ? "فعال" : "غیرفعال (کلید تنظیم نشده)"}
          </span>
        </div>
      </div>

      {/* --------------------------- بک‌آپ --------------------------- */}
      <section className="glass card space-y-4 p-6">
        <div>
          <h2 className="text-sm font-bold text-[var(--text-primary)]">بک‌آپ کامل سایت</h2>
          <p className="mt-1 text-xs leading-6 text-[var(--text-secondary)]">
            دکمه‌ی «دانلود بک‌آپ کامل» یک فایل ZIP می‌سازد که همه‌ی جدول‌ها، همه‌ی تصاویر/لوگو/آواتار/PDFهای
            آپلودی و فایل‌های تحویل سفارش را دارد؛ همان فایل را می‌توان روی سرور جدید در بخش پایین بارگذاری کرد.
            بک‌آپ ایمیلی نیز همین ZIP را می‌فرستد، اما اگر حجمش از سقف پیوست بیشتر باشد فقط دیتابیس را می‌فرستد
            و پیام هشدار ثبت می‌کند.
          </p>
          {lastRun ? (
            <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
              <span
                className={`rounded-full px-3 py-1 font-bold ${
                  lastOk
                    ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300"
                    : lastPartial || lastSomeFailed
                      ? "bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300"
                      : "bg-rose-100 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300"
                }`}
              >
                آخرین اجرا: {faDateTime(lastRun)} —{" "}
                {lastOk
                  ? "موفق"
                  : lastPartial
                    ? "موفق (بدون فایل‌ها)"
                    : lastSomeFailed
                      ? "موفق (بعضی گیرنده‌ها ناموفق)"
                      : "ناموفق"}
              </span>
              {!lastOk && settings.backupLastError ? (
                <span className={lastPartial || lastSomeFailed ? "text-amber-700 dark:text-amber-300" : "text-rose-600 dark:text-rose-300"}>
                  {settings.backupLastError}
                </span>
              ) : null}
            </div>
          ) : (
            <p className="mt-3 text-[11px] text-[var(--text-tertiary)]">
              هنوز بک‌آپی اجرا نشده است.
            </p>
          )}
        </div>

        <FeedbackForm
          action={saveBackupSettingsAction}
          label="ذخیره تنظیمات بک‌آپ"
          className="grid gap-4 @3xl:grid-cols-2"
        >
          <div className="flex items-center gap-2 @3xl:col-span-2">
            <input
              type="checkbox"
              id="backupEnabled"
              name="backupEnabled"
              defaultChecked={settings.backupEnabled}
              className="h-4 w-4"
            />
            <label htmlFor="backupEnabled" className="text-xs font-bold text-[var(--text-primary)]">
              بک‌آپ خودکار دوره‌ای فعال باشد
            </label>
          </div>
          <div>
            <label className="label" htmlFor="backupEmail">
              ایمیل مقصد بک‌آپ
            </label>
            <input
              id="backupEmail"
              name="backupEmail"
              type="email"
              className="input"
              dir="ltr"
              defaultValue={settings.backupEmail}
              placeholder="you@example.com"
            />
          </div>
          <div>
            <label className="label" htmlFor="backupIntervalHours">
              هر چند ساعت یک‌بار
            </label>
            <input
              id="backupIntervalHours"
              name="backupIntervalHours"
              type="number"
              min={1}
              max={168}
              step={1}
              className="input"
              dir="ltr"
              defaultValue={settings.backupIntervalHours}
            />
            <p className="mt-1 text-[11px] text-[var(--text-tertiary)]">بین ۱ تا ۱۶۸ ساعت (یک هفته).</p>
          </div>
          <div className="@3xl:col-span-2">
            <button type="submit" className="btn btn-primary">
              ذخیره تنظیمات بک‌آپ
            </button>
          </div>
        </FeedbackForm>

        <div className="flex flex-wrap items-center gap-3 border-t border-[var(--border-subtle)] pt-4">
          <FeedbackForm action={runManualBackupAction} label="اجرای بک‌آپ فوری">
            <input type="hidden" name="backupEmail" value={settings.backupEmail} />
            <button type="submit" className="btn btn-ghost text-xs">
              بک‌آپ‌گیری و ارسال ایمیل همین الان
            </button>
          </FeedbackForm>
          <a href="/admin/backup/download" className="btn btn-primary text-xs">
            دانلود بک‌آپ کامل (ZIP)
          </a>
          <a href="/admin/backup/download?scope=db" className="btn btn-ghost text-xs">
            دانلود فقط دیتابیس (فرمت قدیمی)
          </a>
        </div>

        {!encryptionOn ? (
          <p className="rounded-xl bg-amber-50 p-3 text-[11px] leading-6 text-amber-800 dark:bg-amber-500/10 dark:text-amber-200">
            <strong>توجه:</strong> <code dir="ltr">BACKUP_ENCRYPTION_KEY</code> تنظیم نشده است؛ ارسال بک‌آپ
            رمزنگاری‌نشده به ایمیل مسدود می‌شود (مگر <code dir="ltr">ALLOW_UNENCRYPTED_BACKUPS=true</code>). دانلود
            دستی همچنان کار می‌کند. کلید حداقل ۳۲ کاراکتری را در <code dir="ltr">.env</code> سرور بگذارید؛
            برای مهاجرت، همین کلید باید روی سرور جدید هم تنظیم شود وگرنه فایل <code dir="ltr">.zip.enc</code> باز نمی‌شود.
          </p>
        ) : null}
      </section>

      {/* ---------------------- ربات تلگرام بک‌آپ ---------------------- */}
      <BackupTelegramPanel
        token={settings.backupTelegramBotToken}
        botUsername={settings.backupTelegramBotUsername}
        enabled={settings.backupTelegramEnabled}
        rows={telegramRows}
        maxMb={backupTelegramMaxMb()}
      />

      {/* -------------------------- بازگردانی -------------------------- */}
      <section className="glass card space-y-3 p-6">
        <div>
          <h2 className="text-sm font-bold text-[var(--text-primary)]">بازگردانی بک‌آپ</h2>
          <p className="mt-1 text-xs leading-6 text-[var(--text-secondary)]">
            فایل ZIP کامل (<code dir="ltr">.zip</code> یا <code dir="ltr">.zip.enc</code>) یا بک‌آپ قدیمی
            (<code dir="ltr">.json.gz</code>) را بارگذاری کنید. عملیات دیتابیس تراکنشی است و فقط با تایپ کلمه‌ی
            «بازگردانی» اجرا می‌شود؛ قبل از آن یک بک‌آپ تازه بگیرید.
          </p>
        </div>
        <BackupRestore />
      </section>

      {/* ---------------------------- آپدیت ---------------------------- */}
      <section className="glass card space-y-3 p-6">
        <div>
          <h2 className="text-sm font-bold text-[var(--text-primary)]">آپدیت سایت</h2>
          <p className="mt-1 text-xs leading-6 text-[var(--text-secondary)]">
            مسیر رسمی آپدیت، اسکریپت <code dir="ltr">deploy.sh</code> روی خود سرور است. تعداد گام‌ها و وضعیت هر
            گام در خروجی چاپ می‌شود؛ جدول‌های جدید دیتابیس هنگام بالا آمدن اپ خودکار ساخته
            می‌شوند و بک‌آپ گام ۳ خودکار گرفته می‌شود.
          </p>
        </div>
        <div className="grid gap-3 @3xl:grid-cols-2">
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--glass-soft-bg)] p-4">
            <p className="text-[11px] font-bold text-[var(--text-primary)]">فقط بررسی (بدون تغییر)</p>
            <pre dir="ltr" className="mt-2 overflow-x-auto text-[11px] text-[var(--text-secondary)]">
              <code>{"./deploy.sh --check"}</code>
            </pre>
          </div>
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--glass-soft-bg)] p-4">
            <p className="text-[11px] font-bold text-[var(--text-primary)]">آپدیت کامل</p>
            <pre dir="ltr" className="mt-2 overflow-x-auto text-[11px] text-[var(--text-secondary)]">
              <code>{"./deploy.sh"}</code>
            </pre>
          </div>
        </div>
        <ul className="space-y-1 text-[11px] leading-6 text-[var(--text-tertiary)]">
          <li>— لاگ بیلد در <code dir="ltr">backups/build-*.log</code> و بک‌آپ دیتابیس در <code dir="ltr">backups/db-*.dump</code> ذخیره می‌شود.</li>
          <li>— بعد از هر دیپلوی، کش صفحه‌ی اصلی را در CDN خالی کنید تا HTML قدیمی به فایل hashed حذف‌شده ارجاع ندهد.</li>
          <li>— هرگز برای آپدیت <code dir="ltr">docker compose down -v</code> اجرا نکنید (ولوم دیتابیس و آپلودها پاک می‌شود).</li>
        </ul>
        <div className="flex flex-wrap gap-2">
          <Link href="/admin/audit" className="btn btn-ghost text-xs">
            لاگ حسابرسی تغییرات
          </Link>
          <a href="/admin/settings" className="btn btn-ghost text-xs">
            تنظیمات سایت
          </a>
        </div>
        <p className="text-[10px] leading-5 text-[var(--text-tertiary)]">
          راهنمای کامل گام‌ها و عیب‌یابی: فایل <code dir="ltr">DEPLOY.md</code> در ریشه‌ی پروژه.
          تعداد ردیف‌های بک‌آپ: {num(revisionCount)} نسخه‌ی محتوا.
        </p>
      </section>
    </div>
  );
}
