import { eq } from "drizzle-orm";
import { after } from "next/server";
import { db } from "@/db";
import { notificationLogs, orders, siteSettings, telegramBots, templates, users } from "@/db/schema";
import { newId } from "@/lib/auth";
import { toman, ORDER_STATUS_LABELS } from "@/lib/format";
import { htmlTemplate } from "@/lib/email";
import { SETTINGS_ID } from "@/lib/settings";
import { describeSmsRouting, getEmailProvider, getSmsProviderFor } from "./registry";
import { sendTelegramNotification } from "@/lib/telegram-notify-bot";
import type { NotificationEvent } from "./types";

type OrderNotificationContext = {
  orderId: string;
  customerName: string;
  customerPhone: string;
  customerEmail: string;
  productTitle: string;
  status: string;
  totalPrice: number | null;
  // فقط برای رویداد SEO_REPORT_ADDED پر می‌شود — بقیه‌ی رویدادها این را
  // نادیده می‌گیرند. نگه‌داشتنش این‌جا (به‌جای یک context جدا) ساده‌تر بود
  // چون تمام رویدادها همین یک تابع loadOrderContext را به اشتراک می‌گذارند.
  seoReportSummary?: string;
};

async function loadOrderContext(orderId: string): Promise<OrderNotificationContext | null> {
  const rows = await db
    .select({ order: orders, user: users, template: templates, bot: telegramBots })
    .from(orders)
    .innerJoin(users, eq(orders.customerId, users.id))
    .leftJoin(templates, eq(orders.templateId, templates.id))
    .leftJoin(telegramBots, eq(orders.telegramBotId, telegramBots.id))
    .where(eq(orders.id, orderId))
    .limit(1);
  const row = rows[0];
  if (!row) return null;
  return {
    orderId,
    customerName: row.user.name,
    customerPhone: row.user.phone ?? "",
    customerEmail: row.user.email,
    productTitle: (row.order.productType === "TELEGRAM_BOT" ? row.bot?.title : row.template?.title) ?? "سفارش شما",
    status: row.order.status,
    totalPrice: row.order.totalPrice,
  };
}

function buildMessages(event: NotificationEvent, ctx: OrderNotificationContext) {
  const orderShortId = ctx.orderId.slice(0, 8);
  switch (event) {
    case "ORDER_CREATED":
      return {
        smsText: `سلام ${ctx.customerName}، سفارش «${ctx.productTitle}» شما ثبت و قیمت آن به‌صورت خودکار محاسبه شد (کد ${orderShortId}، مبلغ ${toman(ctx.totalPrice)}). برای پرداخت به پنل کاربری مراجعه کنید.`,
        emailSubject: "سفارش شما ثبت شد | ZeNOxWeb",
        emailBody: `<h1>سفارش شما ثبت شد</h1><p>سلام ${ctx.customerName} عزیز،</p><p>سفارش <b>${ctx.productTitle}</b> با کد پیگیری <b>${orderShortId}</b> ثبت و مبلغ آن (<b>${toman(ctx.totalPrice)}</b>) به‌صورت خودکار محاسبه شد. برای پرداخت به پنل کاربری خود مراجعه کنید.</p>`,
      };
    case "QUOTE_ISSUED":
      return {
        smsText: `پیش‌فاکتور سفارش ${orderShortId} صادر شد. مبلغ: ${toman(ctx.totalPrice)}. برای تایید به پنل کاربری مراجعه کنید.`,
        emailSubject: "پیش‌فاکتور سفارش شما آماده است | ZeNOxWeb",
        emailBody: `<h1>پیش‌فاکتور صادر شد</h1><p>سلام ${ctx.customerName} عزیز،</p><p>پیش‌فاکتور سفارش <b>${orderShortId}</b> به مبلغ <b>${toman(ctx.totalPrice)}</b> صادر شد. برای مشاهده و تایید به پنل کاربری خود مراجعه کنید.</p>`,
      };
    case "PAYMENT_CONFIRMED":
      return {
        smsText: `پرداخت سفارش ${orderShortId} با موفقیت تایید شد. تیم اجرا به‌زودی کار را آغاز می‌کند.`,
        emailSubject: "پرداخت شما تایید شد | ZeNOxWeb",
        emailBody: `<h1>پرداخت تایید شد</h1><p>سلام ${ctx.customerName} عزیز،</p><p>پرداخت سفارش <b>${orderShortId}</b> به مبلغ <b>${toman(ctx.totalPrice)}</b> با موفقیت تایید شد. تیم اجرای ما به‌زودی کار روی سایت شما را آغاز می‌کند.</p>`,
      };
    case "ORDER_STATUS_CHANGED":
      return {
        smsText: `وضعیت سفارش ${orderShortId} به «${ORDER_STATUS_LABELS[ctx.status] ?? ctx.status}» تغییر کرد.`,
        emailSubject: "به‌روزرسانی وضعیت سفارش | ZeNOxWeb",
        emailBody: `<h1>وضعیت سفارش تغییر کرد</h1><p>سلام ${ctx.customerName} عزیز،</p><p>وضعیت سفارش <b>${orderShortId}</b> به «<b>${ORDER_STATUS_LABELS[ctx.status] ?? ctx.status}</b>» تغییر کرد.</p>`,
      };
    case "SEO_REPORT_ADDED":
      return {
        smsText: `گزارش جدید پروژه‌ی سئوی شما ثبت شد: ${(ctx.seoReportSummary ?? "").slice(0, 120)} برای مشاهده‌ی کامل به پنل کاربری مراجعه کنید.`,
        emailSubject: "گزارش جدید پروژه‌ی سئوی شما | ZeNOxWeb",
        emailBody: `<h1>گزارش جدید پروژه‌ی سئو</h1><p>سلام ${ctx.customerName} عزیز،</p><p>${ctx.seoReportSummary ?? ""}</p><p>برای مشاهده‌ی جزئیات و پیشرفت کامل پروژه، به پنل کاربری خود مراجعه کنید.</p>`,
      };
    default:
      return null;
  }
}

async function logNotification(entry: {
  channel: "SMS" | "EMAIL";
  provider: string;
  event: string;
  recipient: string;
  orderId?: string;
  subject?: string;
  body?: string;
  status: "SENT" | "FAILED";
  errorMessage?: string;
}) {
  await db.insert(notificationLogs).values({
    id: newId(),
    channel: entry.channel,
    provider: entry.provider,
    event: entry.event,
    recipient: entry.recipient,
    orderId: entry.orderId,
    subject: entry.subject ?? "",
    body: entry.body ?? "",
    status: entry.status,
    errorMessage: entry.errorMessage,
    attempts: 1,
    sentAt: entry.status === "SENT" ? new Date() : undefined,
  });
}

/**
 * پیامک اطلاع‌رسانی داخلی به ادمین/مالک سایت وقتی سفارشی پرداخت می‌شود —
 * به شماره‌ای که در پنل تنظیمات (siteSettings.orderNotifyPhone) وارد شده
 * ارسال می‌شود. اگر ادمین این شماره را خالی گذاشته باشد، سکوت می‌کنیم (چون
 * یعنی صراحتاً این قابلیت را نمی‌خواهد، نه اینکه خطایی رخ داده).
 * جدا از sendOrderNotifications نگه داشته شده چون گیرنده و متن پیام کاملاً
 * متفاوت از پیامک‌های "به مشتری" هستند و نباید در notification_logs با
 * event مشابه به مشتری اشتباه گرفته شوند.
 */
async function sendAdminPaidOrderAlert(ctx: OrderNotificationContext): Promise<void> {
  const smsProvider = await getSmsProviderFor("ORDER");
  if (!smsProvider) return;

  const settingsRows = await db.select().from(siteSettings).where(eq(siteSettings.id, SETTINGS_ID)).limit(1);
  const adminPhone = settingsRows[0]?.orderNotifyPhone?.trim();
  if (!adminPhone) return;

  const orderShortId = ctx.orderId.slice(0, 8);
  const text = `پرداخت جدید ✅ سفارش ${orderShortId} توسط ${ctx.customerName} (${ctx.customerPhone}) — ${ctx.productTitle} — مبلغ ${toman(ctx.totalPrice)}`;

  const result = await smsProvider.send({ to: adminPhone, text });
  await logNotification({
    channel: "SMS",
    provider: smsProvider.key,
    event: "ORDER_PAID_ADMIN_ALERT",
    recipient: adminPhone,
    orderId: ctx.orderId,
    body: text,
    status: result.success ? "SENT" : "FAILED",
    errorMessage: result.error,
  });
}

/**
 * ارسال خودکار پیامک + ایمیل برای یک رویداد سفارش، با لاگ کامل در دیتابیس.
 * هرگز throw نمی‌کند — شکست ارسال اطلاع‌رسانی نباید فرآیند سفارش/پرداخت را متوقف کند؛
 * به‌جای آن در notification_logs با status=FAILED ثبت می‌شود تا در پنل ادمین قابل مشاهده
 * و ارسال مجدد باشد.
 */
/** متن پیام تلگرامی داخلی برای مالک/ادمین‌ها، مخصوص هر رویداد سفارش. رویدادهای بدون پیام مربوطه (مثلاً QUOTE_ISSUED که دیگر در جریان خودکار استفاده نمی‌شود) نادیده گرفته می‌شوند. */
function buildTelegramNotifyText(event: NotificationEvent, ctx: OrderNotificationContext): string | null {
  const orderShortId = ctx.orderId.slice(0, 8);
  switch (event) {
    case "ORDER_CREATED":
      return `🆕 <b>سفارش جدید</b>\nکد: ${orderShortId}\nمشتری: ${ctx.customerName} (${ctx.customerPhone})\nمحصول: ${ctx.productTitle}`;
    case "PAYMENT_CONFIRMED":
      return `✅ <b>پرداخت موفق</b>\nکد: ${orderShortId}\nمشتری: ${ctx.customerName} (${ctx.customerPhone})\nمحصول: ${ctx.productTitle}\nمبلغ: ${toman(ctx.totalPrice)}`;
    default:
      return null;
  }
}

async function sendOrderNotifications(
  event: NotificationEvent,
  orderId: string,
  extra?: { seoReportSummary?: string },
): Promise<void> {
  try {
    // برخلاف بقیه‌ی رویدادها که همیشه ارسال می‌شوند، این یکی طبق تنظیمات
    // سایت اختیاری است (پیش‌فرض خاموش) — چون مشتری در هر صورت با ورود به
    // پنل کاربری گزارش را می‌بیند، این فقط یک اطلاع‌رسانی اضافه است.
    if (event === "SEO_REPORT_ADDED") {
      const settingsRow = (await db.select().from(siteSettings).where(eq(siteSettings.id, SETTINGS_ID)).limit(1))[0];
      if (!settingsRow?.seoReportNotificationEnabled) return;
    }

    const ctx = await loadOrderContext(orderId);
    if (!ctx) return;
    if (extra?.seoReportSummary) ctx.seoReportSummary = extra.seoReportSummary;

    // اطلاع‌رسانی داخلی به ادمین/مالک فقط برای رویداد پرداخت موفق و مستقل از
    // اینکه پیامک/ایمیل مشتری موفق باشد یا نه اجرا می‌شود.
    if (event === "PAYMENT_CONFIRMED") {
      await sendAdminPaidOrderAlert(ctx);
    }

    // اطلاع‌رسانی داخلی از طریق بات تلگرام — مستقل از پیامک/ایمیل مشتری و
    // مستقل از شکست احتمالی آن‌ها اجرا می‌شود (اگر توکن/گیرنده تنظیم نشده
    // باشد، sendTelegramNotification خودش بی‌صدا رد می‌شود).
    const telegramText = buildTelegramNotifyText(event, ctx);
    if (telegramText) {
      await sendTelegramNotification(telegramText);
    }

    const messages = buildMessages(event, ctx);
    if (!messages) return;

    const smsRouting = await describeSmsRouting("ORDER");
    const smsProvider = smsRouting.provider;
    if (smsProvider) {
      const result = await smsProvider.send({ to: ctx.customerPhone, text: messages.smsText });
      await logNotification({
        channel: "SMS",
        provider: smsProvider.key,
        event,
        recipient: ctx.customerPhone,
        orderId,
        body: messages.smsText,
        status: result.success ? "SENT" : "FAILED",
        errorMessage: result.error,
      });
    } else {
      console.log(`[DEV-SMS] (${event}) ${ctx.customerPhone}: ${messages.smsText}`);
      await logNotification({
        channel: "SMS",
        provider: "NONE",
        event,
        recipient: ctx.customerPhone,
        orderId,
        body: messages.smsText,
        status: "FAILED",
        errorMessage: smsRouting.reason,
      });
    }

    const emailProvider = await getEmailProvider();
    const emailHtml = htmlTemplate(messages.emailBody);
    if (emailProvider) {
      const result = await emailProvider.send({
        to: ctx.customerEmail,
        subject: messages.emailSubject,
        html: emailHtml,
      });
      await logNotification({
        channel: "EMAIL",
        provider: emailProvider.key,
        event,
        recipient: ctx.customerEmail,
        orderId,
        subject: messages.emailSubject,
        body: messages.emailBody,
        status: result.success ? "SENT" : "FAILED",
        errorMessage: result.error,
      });
    } else {
      console.log(`[DEV-EMAIL] (${event}) ${ctx.customerEmail}: ${messages.emailSubject}`);
      await logNotification({
        channel: "EMAIL",
        provider: "NONE",
        event,
        recipient: ctx.customerEmail,
        orderId,
        subject: messages.emailSubject,
        body: messages.emailBody,
        status: "FAILED",
        errorMessage: "هیچ Provider ایمیلی پیکربندی نشده است (فقط لاگ توسعه).",
      });
    }
  } catch (error) {
    // اطلاع‌رسانی هرگز نباید فرآیند اصلی (سفارش/پرداخت) را متوقف کند
    console.error("notifyOrderEvent failed", event, orderId, error);
  }
}

/**
 * نقطه‌ی ورودی عمومی برای ارسال اطلاع‌رسانی سفارش. ارسال واقعی پیامک/ایمیل با
 * after() به بعد از برگشتن پاسخ به کاربر موکول می‌شود — یعنی کاربر برای مثال
 * بعد از ثبت سفارش یا پرداخت، منتظر تمام‌شدن ارسال پیامک/ایمیل (که ممکن است
 * چند ثانیه طول بکشد) نمی‌ماند و بلافاصله جواب می‌گیرد؛ ارسال واقعی در پس‌زمینه
 * همان پروسه‌ی سرور انجام می‌شود و نتیجه در notification_logs ثبت می‌شود.
 */
export function notifyOrderEvent(
  event: NotificationEvent,
  orderId: string,
  extra?: { seoReportSummary?: string },
): void {
  after(() => sendOrderNotifications(event, orderId, extra));
}

/** ارسال مجدد یک لاگ ناموفق از پنل ادمین */
export async function resendNotification(logId: string): Promise<{ success: boolean; error?: string }> {
  const rows = await db.select().from(notificationLogs).where(eq(notificationLogs.id, logId)).limit(1);
  const log = rows[0];
  if (!log) return { success: false, error: "لاگ پیدا نشد." };

  let result: { success: boolean; error?: string };
  if (log.channel === "SMS") {
    const provider = await getSmsProviderFor("ORDER");
    if (!provider) return { success: false, error: "هیچ Provider پیامکی پیکربندی نشده است." };
    result = await provider.send({ to: log.recipient, text: log.body });
  } else {
    const provider = await getEmailProvider();
    if (!provider) return { success: false, error: "هیچ Provider ایمیلی پیکربندی نشده است." };
    result = await provider.send({
      to: log.recipient,
      subject: log.subject,
      html: htmlTemplate(log.body),
    });
  }

  await db
    .update(notificationLogs)
    .set({
      status: result.success ? "SENT" : "FAILED",
      errorMessage: result.error,
      attempts: log.attempts + 1,
      sentAt: result.success ? new Date() : log.sentAt,
    })
    .where(eq(notificationLogs.id, logId));

  return result;
}
