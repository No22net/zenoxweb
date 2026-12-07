import { desc } from "drizzle-orm";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { db } from "@/db";
import { notificationLogs } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import {
  saveSeoNotificationSettingsAction,
  saveTelegramNotifyBotAction,
} from "@/app/actions/admin";
import { describeSmsRouting, getEmailProvider } from "@/lib/notifications/registry";
import { getSettings } from "@/lib/settings";
import { listPendingTelegramChats } from "@/lib/telegram-notify-bot";
import InboxPanel from "./InboxPanel";
import NotificationFilters from "./NotificationFilters";
import LogList from "./LogList";
import FeedbackForm from "@/components/admin/FeedbackForm";

export const dynamic = "force-dynamic";

type SearchParams = Promise<{ status?: string; channel?: string }>;

export default async function AdminNotificationsPage({ searchParams }: { searchParams: SearchParams }) {
  const me = await getCurrentUser();
  if (!me || me.role !== "OWNER") redirect("/admin");

  const { status, channel } = await searchParams;

  // نمایش Provider فعالِ هر هدف (نه فقط «چیزی تنظیم شده») — تا ادمین همان
  // چیزی را ببیند که مسیر ارسال واقعاً استفاده می‌کند.
  const [marketingRouting, orderRouting, otpRouting, emailProvider] = await Promise.all([
    describeSmsRouting("MARKETING"),
    describeSmsRouting("ORDER"),
    describeSmsRouting("OTP"),
    getEmailProvider(),
  ]);
  const settings = await getSettings();
  const pendingChats = listPendingTelegramChats();

  let rows = await db.select().from(notificationLogs).orderBy(desc(notificationLogs.createdAt)).limit(200);
  if (status) rows = rows.filter((r) => r.status === status);
  if (channel) rows = rows.filter((r) => r.channel === channel);

  const failedCount = rows.filter((r) => r.status === "FAILED").length;

  return (
    <div className="space-y-4">
      <div className="glass card p-6">
        <h1 className="text-xl font-black text-[var(--text-primary)]">مدیریت اطلاع‌رسانی</h1>
        <p className="mt-1 text-xs text-[var(--text-secondary)]">لاگ کامل پیامک و ایمیل‌های ارسالی به مشتریان.</p>
        <div className="mt-3 flex flex-wrap gap-3 text-xs">
          {[
            { label: "پیامک تبلیغاتی", routing: marketingRouting },
            { label: "پیامک سفارش", routing: orderRouting },
            { label: "کد تایید", routing: otpRouting },
          ].map(({ label, routing }) => (
            <span
              key={label}
              title={routing.reason}
              className={`rounded-full px-3 py-1 font-bold ${
                routing.ok
                  ? "bg-[var(--glass-soft-bg)] text-[var(--text-primary)]"
                  : "bg-rose-100 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300"
              }`}
            >
              {label}: {routing.ok ? routing.providerLabel : "بدون Provider"}
            </span>
          ))}
          <span className="rounded-full bg-[var(--glass-soft-bg)] px-3 py-1 font-bold text-[var(--text-primary)]">
            Provider ایمیل فعال: {emailProvider?.label ?? "هیچ‌کدام (فقط لاگ توسعه)"}
          </span>
          {failedCount > 0 && (
            <span className="rounded-full bg-rose-100 dark:bg-rose-500/15 px-3 py-1 font-bold text-rose-700 dark:text-rose-300">
              {failedCount} ارسال ناموفق
            </span>
          )}
        </div>
      </div>

      <section className="glass card space-y-3 p-6">
        <div>
          <h2 className="text-sm font-bold text-[var(--text-primary)]">صندوق ورودی info@zenoxweb.ir</h2>
          <p className="mt-1 text-xs leading-6 text-[var(--text-secondary)]">
            ایمیل‌هایی که کاربران از هر آدرس (Gmail، Outlook و…) مستقیماً به info@zenoxweb.ir
            می‌فرستند، اینجا نمایش داده می‌شود. توجه: این با «پیام‌های تماس» (فرم داخل سایت) فرق دارد —
            این بخش یک صندوق پستی واقعی روی سرور را از طریق IMAP می‌خواند.
          </p>
        </div>

        {/* نسخه ۳.۱ — صندوق ایمیل دیگر در مسیر رندر صفحه نیست: با کلیک کاربر
            و از API جداگانه‌ی کش‌شده (۶۰ ثانیه) بار می‌شود. ریشه‌ی حس
            «قفل‌شدن» همین بود: هر بازدید/refresh منتظر اتصال IMAP می‌ماند. */}
        <InboxPanel />
      </section>

      <section className="glass card space-y-3 p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-[var(--text-primary)]">کلیدهای سرویس‌های پیامکی و ایمیلی</h2>
            <p className="mt-1 text-xs leading-6 text-[var(--text-secondary)]">
              توکن‌های آموت، کاوه‌نگار، ملی‌پیامک و تنظیمات SMTP/IMAP به «مرکز اتصالات و API» منتقل شده‌اند؛
              از همان‌جا ذخیره و تست می‌شوند.
            </p>
          </div>
          <a
            href="/admin/connections"
            className="rounded-lg bg-[var(--brand)] px-4 py-2 text-xs font-bold text-white transition hover:opacity-90 dark:text-[var(--text-invert)]"
          >
            رفتن به مرکز اتصالات
          </a>
        </div>
      </section>

      <section className="glass card space-y-3 p-6">
        <div>
          <h2 className="text-sm font-bold text-[var(--text-primary)]">اطلاع‌رسانی گزارش سئو</h2>
          <p className="mt-1 text-xs leading-6 text-[var(--text-secondary)]">
            پیش‌فرض خاموش است — مشتری در هر صورت با ورود به پنل کاربری، گزارش پیشرفت پروژه‌ی سئو را
            می‌بیند؛ این گزینه فقط یک پیامک/ایمیل اضافه به‌محض ثبت گزارش جدید توسط ادمین ارسال می‌کند.
          </p>
        </div>
        <FeedbackForm action={saveSeoNotificationSettingsAction} label="ذخیره تنظیمات اطلاع‌رسانی" className="flex items-center gap-2">
          <label className="flex items-center gap-2 text-xs text-[var(--text-primary)]">
            <input
              type="checkbox"
              name="seoReportNotificationEnabled"
              defaultChecked={settings.seoReportNotificationEnabled}
              className="h-4 w-4 rounded border-[var(--input-border)]  accent-indigo-600"
            />
            هنگام ثبت گزارش جدید سئو، به مشتری پیامک/ایمیل ارسال شود
          </label>
          <button type="submit" className="btn btn-ghost">
            ذخیره
          </button>
        </FeedbackForm>
      </section>

      <section className="glass card space-y-4 p-6">
        <div>
          <h2 className="text-sm font-bold text-[var(--text-primary)]">بات تلگرام داخلی اطلاع‌رسانی</h2>
          <p className="mt-1 text-xs leading-6 text-[var(--text-secondary)]">
            برای اطلاع فوری از سفارش‌های جدید/پرداخت‌شده به شما و ادمین‌ها — کاملاً مجزا از ربات‌های
            تلگرامی قابل‌فروش سایت. توکن را از BotFather بگیرید، ذخیره کنید، سپس به بات در تلگرام پیام{" "}
            <code dir="ltr">/start</code> بفرستید تا شناسه‌ی چت شما پایین همین صفحه ظاهر شود.
          </p>
        </div>
        <FeedbackForm action={saveTelegramNotifyBotAction} label="ذخیره تنظیمات بات تلگرام" className="space-y-3">
          <div>
            <label className="label">توکن بات (از BotFather)</label>
            <input
              name="telegramNotifyBotToken"
              className="input"
              dir="ltr"
              defaultValue={settings.telegramNotifyBotToken}
              placeholder="123456:ABC-DEF..."
            />
          </div>
          <div>
            <label className="label">شناسه‌های چت گیرندگان (هر خط یکی)</label>
            <textarea
              name="telegramNotifyChatIds"
              className="input min-h-24 font-mono text-xs"
              dir="ltr"
              defaultValue={settings.telegramNotifyChatIds.join("\n")}
              placeholder={"123456789\n987654321"}
            />
          </div>
          <button type="submit" className="btn btn-primary">
            ذخیره تنظیمات بات
          </button>
        </FeedbackForm>

        {pendingChats.length > 0 && (
          <div className="rounded-xl bg-amber-50 dark:bg-amber-500/10 p-4 text-xs text-amber-800">
            <p className="mb-2 font-bold">چت‌های اخیر که به بات پیام داده‌اند (۲۴ ساعت گذشته):</p>
            <ul className="space-y-1">
              {pendingChats.map((c) => (
                <li key={c.chatId} className="font-mono" dir="ltr">
                  {c.chatId} {c.name && `— ${c.name}`} {c.username && `(@${c.username})`}
                </li>
              ))}
            </ul>
            <p className="mt-2">هرکدام را که می‌خواهید اعلان دریافت کند، به لیست بالا اضافه کنید.</p>
          </div>
        )}
        <p className="text-[11px] text-[var(--text-tertiary)]">
          نکته: بعد از تغییر توکن بات، برای اعمال کامل تغییر باید سرور یک‌بار ری‌استارت شود (پردازش
          دریافت پیام /start با توکن قدیمی در پس‌زمینه اجرا می‌ماند).
        </p>
      </section>

      <section className="glass card flex flex-wrap items-center justify-between gap-3 p-6">
        <div>
          <h2 className="text-sm font-bold text-[var(--text-primary)]">بک‌آپ و بازگردانی</h2>
          <p className="mt-1 text-xs leading-6 text-[var(--text-secondary)]">
            بک‌آپ دیتابیس، بازگردانی فایل بک‌آپ و راهنمای آپدیت به بخش مستقل «آپدیت و بک‌آپ» منتقل شد.
          </p>
        </div>
        <a href="/admin/backup" className="btn btn-ghost text-xs">
          رفتن به آپدیت و بک‌آپ
        </a>
      </section>

      {/* نسخه ۳.۱ — فیلترها ناوبری کلاینتی دارند (بدون لود کامل صفحه و بدون
          پریدن اسکرول). useSearchParams داخل Suspense قرار می‌گیرد تا هیچ
          هشدار رندر استاتیک نداشته باشیم. */}
      <Suspense fallback={<div className="glass card h-[62px] p-4" aria-hidden />}>
        <NotificationFilters />
      </Suspense>

      {/* نسخه ۳.۱ — جدول دسکتاپ + کارت موبایل، در یک کامپوننت (قبلاً جدول
          ۷۶۰px روی موبایل اسکرول افقی اجباری داشت). */}
      <LogList rows={rows} />
    </div>
  );
}
