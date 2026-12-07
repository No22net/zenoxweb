import { eq } from "drizzle-orm";
import { db } from "@/db";
import { siteSettings } from "@/db/schema";
import { SETTINGS_ID } from "@/lib/settings";
import { ensureSchema } from "@/lib/migrate";
import {
  getAmootConfig,
  getKavenegarConfig,
  getMelipayamakConfig,
  getSmtpConfig,
  getSmsIrConfig,
  type SmtpConfig,
  type SmsIrConfig,
} from "@/lib/integrations";
import {
  SMS_PROVIDER_LABELS,
  isSmsProviderKey,
  type EmailProvider,
  type SmsProvider,
  type SmsProviderKey,
  type SmsPurpose,
} from "./types";
import { AmootProvider } from "./providers/amoot";
import { KavenegarProvider } from "./providers/kavenegar";
import { MelipayamakProvider } from "./providers/melipayamak";
import { SmsIrProvider } from "./providers/smsir";
import { SmtpEmailProvider } from "./providers/smtp";

/**
 * مرکز اتصالات: کلیدهای سرویس‌های خارجی از دیتابیس (جدول integration_configs،
 * صفحه‌ی /admin/connections) خوانده می‌شوند و env فقط fallback است.
 *
 * از این نسخه، برای هر هدف پیامکی (تبلیغات/سفارش/OTP) ادمین می‌تواند صریحاً
 * یک Provider انتخاب کند. سیاست عمدی: انتخاب صریح هرگز بی‌صدا به سرویس
 * دیگری سوییچ نمی‌شود — اگر Provider انتخاب‌شده پیکربندی نشده باشد، ارسال با
 * دلیل روشن شکست می‌خورد (describeSmsRouting). انتخاب خالی = «خودکار» با
 * همان زنجیره‌ی قبلی، تا نصب‌های موجود بدون تغییر کار کنند.
 */

type SiteSettingsRow = typeof siteSettings.$inferSelect;

/** برای افزودن سرویس پیامک جدید، یک کلاس بسازید و اینجا اضافه کنید. */
const smsProviders: SmsProvider[] = [
  new SmsIrProvider(),
  new AmootProvider(),
  new KavenegarProvider(),
  new MelipayamakProvider(),
];

const emailProviders: EmailProvider[] = [new SmtpEmailProvider()];

/**
 * نسخه‌ی «عمومی و مبتنی بر env» — فقط برای نمایش وضعیت در صفحات ادمین و
 * ارسال مجدد لاگ‌های قدیمی. برای رویدادهای واقعی از getSmsProviderFor
 * استفاده کنید که اول دیتابیس (مرکز اتصالات) و انتخاب ادمین را می‌خواند.
 */
export function getConfiguredSmsProvider(): SmsProvider | undefined {
  return smsProviders.find((p) => p.isConfigured());
}

export function getConfiguredEmailProvider(): EmailProvider | undefined {
  return emailProviders.find((p) => p.isConfigured());
}

/**
 * Provider ایمیل با پیکربندی از مرکز اتصالات (دیتابیس → env).
 * همه‌ی مسیرهای ارسال ایمیل واقعی باید از این استفاده کنند.
 */
export async function getEmailProvider(): Promise<EmailProvider | undefined> {
  const config = await getSmtpConfig();
  if (config) return new SmtpEmailProvider(config);
  return getConfiguredEmailProvider();
}

async function readSettingsRow(): Promise<SiteSettingsRow | undefined> {
  await ensureSchema();
  const rows = await db.select().from(siteSettings).where(eq(siteSettings.id, SETTINGS_ID)).limit(1);
  return rows[0];
}

/** انتخاب ذخیره‌شده‌ی ادمین برای یک هدف؛ رشته‌ی خالی/نامعتبر = خودکار. */
function selectedProviderFor(
  settings: SiteSettingsRow | undefined,
  purpose: SmsPurpose,
): SmsProviderKey | "" {
  if (!settings) return "";
  const raw =
    purpose === "MARKETING"
      ? settings.smsProviderMarketing
      : purpose === "ORDER"
        ? settings.smsProviderOrder
        : settings.smsProviderOtp;
  return isSmsProviderKey(raw) ? raw : "";
}

/**
 * نمونه‌ی SMS.ir برای یک هدف. برای تبلیغات فقط وقتی از جفت «کلید + خط»
 * اختصاصی استفاده می‌کنیم که هر دو ثبت شده باشند؛ ترکیب کردن کلید عمومی با
 * خط تبلیغاتی (رفتار قبلی) خطای ۱۰۱ SMS.ir می‌داد چون کلیدها به خط خودشان
 * محدودند.
 */
function smsIrForPurpose(config: SmsIrConfig, purpose: SmsPurpose): SmsIrProvider {
  if (purpose !== "MARKETING") return new SmsIrProvider(config);
  if (!config.marketingApiKey || !config.marketingLineNumber) return new SmsIrProvider(config);
  return new SmsIrProvider({
    ...config,
    apiKey: config.marketingApiKey,
    lineNumber: config.marketingLineNumber,
  });
}

/** نمونه‌سازی یک Provider مشخص با پیکربندی فعلی؛ undefined یعنی پیکربندی نشده. */
async function buildProvider(
  key: SmsProviderKey,
  purpose: SmsPurpose,
  settings: SiteSettingsRow | undefined,
): Promise<SmsProvider | undefined> {
  switch (key) {
    case "SMSIR": {
      const config = await getSmsIrConfig();
      return config ? smsIrForPurpose(config, purpose) : undefined;
    }
    case "AMOOT": {
      if (purpose === "MARKETING" && settings?.amootTokenMarketing) {
        return new AmootProvider(settings.amootTokenMarketing, settings.amootLineMarketing || undefined);
      }
      if (purpose === "ORDER" && settings?.amootTokenOrder) {
        return new AmootProvider(settings.amootTokenOrder, settings.amootLineOrder || undefined);
      }
      if (purpose === "OTP" && settings?.amootTokenOtp) {
        return new AmootProvider(settings.amootTokenOtp);
      }
      const central = await getAmootConfig();
      return central ? new AmootProvider(central.token, central.line) : undefined;
    }
    case "KAVENEGAR": {
      const config = await getKavenegarConfig();
      return config ? new KavenegarProvider(config) : undefined;
    }
    case "MELIPAYAMAK": {
      const config = await getMelipayamakConfig();
      return config ? new MelipayamakProvider(config) : undefined;
    }
  }
}

/** دلیل دقیق «انتخاب شده ولی قابل استفاده نیست» — برای پیام خطا/لاگ/پنل. */
function unconfiguredReason(key: SmsProviderKey): string {
  switch (key) {
    case "SMSIR":
      return "SMS.ir انتخاب شده است ولی «کلید API» و «شماره خط» آن در مرکز اتصالات ذخیره نشده است.";
    case "AMOOT":
      return "آموت انتخاب شده است ولی توکن آن در مرکز اتصالات (یا تنظیمات) ثبت نشده است.";
    case "KAVENEGAR":
      return "کاوه‌نگار انتخاب شده است ولی کلید API آن در مرکز اتصالات ثبت نشده است.";
    case "MELIPAYAMAK":
      return "ملی‌پیامک انتخاب شده است ولی نام کاربری/رمز/شماره خط آن در مرکز اتصالات کامل نیست.";
  }
}

/** نمونه‌های پیامک مرکز اتصالات (بدون SMS.ir که جداگانه بررسی می‌شود). */
async function buildDbSmsProviders(): Promise<SmsProvider[]> {
  const list: SmsProvider[] = [];
  const amoot = await getAmootConfig();
  if (amoot) list.push(new AmootProvider(amoot.token, amoot.line));
  const kavenegar = await getKavenegarConfig();
  if (kavenegar) list.push(new KavenegarProvider(kavenegar));
  const meli = await getMelipayamakConfig();
  if (meli) list.push(new MelipayamakProvider(meli));
  return list;
}

/**
 * زنجیره‌ی «خودکار» (رفتار نسخه‌های قبل): توکن اختصاصی هدف در تنظیمات ادمین →
 * SMS.ir → بقیه‌ی Providerهای مرکز اتصالات → env عمومی.
 */
async function autoProvider(
  purpose: SmsPurpose,
  settings: SiteSettingsRow | undefined,
): Promise<SmsProvider | undefined> {
  if (settings) {
    if (purpose === "MARKETING" && settings.amootTokenMarketing) {
      return new AmootProvider(settings.amootTokenMarketing, settings.amootLineMarketing || undefined);
    }
    if (purpose === "ORDER" && settings.amootTokenOrder) {
      return new AmootProvider(settings.amootTokenOrder, settings.amootLineOrder || undefined);
    }
    // OTP عمداً اینجا لحاظ نمی‌شود: OTP آموت (SendQuickOTP) یک جریان کاملاً
    // متفاوت است (کد را خود آموت تولید/تایید می‌کند) و از طریق
    // getAmootOtpProvider در otp.ts مدیریت می‌شود، نه send متنی معمولی.
  }

  const smsir = await getSmsIrConfig();
  if (smsir) return smsIrForPurpose(smsir, purpose);

  const dbProviders = await buildDbSmsProviders();
  const found = dbProviders.find((p) => p.isConfigured());
  if (found) return found;

  return getConfiguredSmsProvider();
}

export type SmsRouting = {
  purpose: SmsPurpose;
  /** انتخاب صریح ادمین؛ خالی = خودکار */
  selection: SmsProviderKey | "";
  provider?: SmsProvider;
  providerKey: string;
  providerLabel: string;
  ok: boolean;
  /** توضیح خوانا: چرا این Provider انتخاب شد یا چرا هیچ‌کدام در دسترس نیست. */
  reason: string;
};

/**
 * وضعیت کامل مسیریابی پیامک برای یک هدف: Provider واقعی + دلیل انتخاب/عدم
 * انتخاب. صفحات پنل و مسیرهای ارسال هر دو از همین استفاده می‌کنند تا متن خطا
 * و چیزی که ادمین در پنل می‌بیند یکی باشد.
 */
export async function describeSmsRouting(purpose: SmsPurpose): Promise<SmsRouting> {
  const settings = await readSettingsRow();
  const selection = selectedProviderFor(settings, purpose);

  if (selection) {
    const provider = await buildProvider(selection, purpose, settings);
    if (provider) {
      return {
        purpose,
        selection,
        provider,
        providerKey: provider.key,
        providerLabel: provider.label,
        ok: true,
        reason: `انتخاب دستی: ${SMS_PROVIDER_LABELS[selection]}`,
      };
    }
    return {
      purpose,
      selection,
      providerKey: selection,
      providerLabel: SMS_PROVIDER_LABELS[selection],
      ok: false,
      reason: `${unconfiguredReason(selection)} تا وقتی این Provider انتخاب شده، ارسال پیامک انجام نمی‌شود و به سرویس دیگری سوییچ نمی‌کنیم.`,
    };
  }

  const provider = await autoProvider(purpose, settings);
  if (provider) {
    return {
      purpose,
      selection: "",
      provider,
      providerKey: provider.key,
      providerLabel: provider.label,
      ok: true,
      reason: `خودکار: ${provider.label}`,
    };
  }

  return {
    purpose,
    selection: "",
    providerKey: "NONE",
    providerLabel: "هیچ‌کدام",
    ok: false,
    reason:
      "هیچ Provider پیامکی پیکربندی نشده است؛ کلید/خط یکی از سرویس‌ها را در مرکز اتصالات ثبت کنید (برای OTP: قالب SMS.ir یا توکن OTP آموت).",
  };
}

/** Provider پیامک مخصوص یک هدف مشخص (تبلیغاتی/اطلاع‌رسانی سفارش/OTP). */
export async function getSmsProviderFor(purpose: SmsPurpose): Promise<SmsProvider | undefined> {
  return (await describeSmsRouting(purpose)).provider;
}

/**
 * نمونه‌ی AmootProvider با توکن اختصاصی OTP (برای SendQuickOTP/VerifyQuickOTP).
 * اگر ادمین صریحاً Provider دیگری برای OTP انتخاب کرده باشد، آموت کنار می‌رود.
 * در حالت خودکار: اگر SMS.ir قالب Verify داشته باشد عمداً undefined برمی‌گردد
 * تا OTP از مسیر /v1/send/verify برود. اگر هیچ‌کدام نباشد، otp.ts به روش
 * داخلی (کد HMAC-شده‌ی خودمان) سوییچ می‌کند.
 */
export async function getAmootOtpProvider(): Promise<AmootProvider | undefined> {
  const settings = await readSettingsRow();
  const selection = selectedProviderFor(settings, "OTP");

  if (selection) {
    if (selection !== "AMOOT") return undefined;
    if (settings?.amootTokenOtp) return new AmootProvider(settings.amootTokenOtp);
    const central = await getAmootConfig();
    return central ? new AmootProvider(central.token, central.line) : undefined;
  }

  const smsir = await getSmsIrConfig();
  if (smsir?.otpTemplateId) return undefined;

  const central = await getAmootConfig();
  if (central) return new AmootProvider(central.token, central.line);

  const token = settings?.amootTokenOtp;
  if (!token) return undefined;
  return new AmootProvider(token);
}

/**
 * نمونه‌ی Provider با شناسه‌ی مشخص — برای استعلام وضعیت تحویل پیامی که قبلاً
 * با همان Provider و همان هدف ارسال شده است (کلید عمومی/تبلیغات SMS.ir فرق
 * دارد، پس purpose لازم است).
 */
export async function getSmsProviderByKey(
  key: SmsProviderKey,
  purpose: SmsPurpose = "ORDER",
): Promise<SmsProvider | undefined> {
  const settings = await readSettingsRow();
  return buildProvider(key, purpose, settings);
}

/** باز-export نوع پیکربندی SMTP برای صفحات ادمین. */
export type { SmtpConfig };
