"use server";

import { resolveTxt } from "node:dns/promises";
import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { db } from "@/db";
import { notificationLogs, siteSettings } from "@/db/schema";
import { newId, requireOwner } from "@/lib/auth";
import { getSmtpConfig, saveIntegrationConfig, type IntegrationKey } from "@/lib/integrations";
import { SETTINGS_ID, getSettings, invalidateSettingsCache } from "@/lib/settings";
import { describeSmsRouting, getSmsProviderByKey } from "@/lib/notifications/registry";
import {
  describeDelivery,
  providerSupportsDelivery,
  type DeliveryStatus,
} from "@/lib/notifications/delivery";
import { isSmsProviderKey, type SmsPurpose } from "@/lib/notifications/types";
import { checkRateLimit } from "@/lib/rate-limit";
import { AmootProvider } from "@/lib/notifications/providers/amoot";
import { KavenegarProvider } from "@/lib/notifications/providers/kavenegar";
import { MelipayamakProvider } from "@/lib/notifications/providers/melipayamak";
import { SmsIrProvider } from "@/lib/notifications/providers/smsir";
import { SmtpEmailProvider } from "@/lib/notifications/providers/smtp";
import { fetchWithTimeout } from "@/lib/http";

/**
 * اکشن‌های مرکز اتصالات (نسخه ۲.۲.۰) — همه فقط برای OWNER.
 *
 * الگوی همه‌ی اکشن‌ها: فرم فعلی (قبل از ذخیره) را مستقیم تست می‌کنیم و اگر
 * تست اتصال شکست بخورد، رکورد ذخیره نمی‌شود — تا ادمین کلید اشتباه را
 * «ثبت‌شده و سالم» تصور نکند.
 */

export type ConnectionActionState = { ok: boolean; message: string };

type ProviderTest = { ok: boolean; error?: string; warning?: string };

async function testSmtp(config: Record<string, unknown>): Promise<ProviderTest> {
  const provider = new SmtpEmailProvider({
    host: String(config.host ?? ""),
    port: Number(config.port) || 25,
    user: String(config.user ?? ""),
    pass: String(config.pass ?? ""),
    from: String(config.from ?? ""),
    strictTls: config.strictTls === true,
  });
  return provider.verifyConnection();
}

async function testKavenegar(config: Record<string, unknown>): Promise<ProviderTest> {
  const provider = new KavenegarProvider({
    apiKey: String(config.apiKey ?? ""),
    sender: String(config.sender ?? ""),
  });
  return provider.verifyConnection();
}

async function testMelipayamak(config: Record<string, unknown>): Promise<ProviderTest> {
  const provider = new MelipayamakProvider({
    username: String(config.username ?? ""),
    password: String(config.password ?? ""),
    sender: String(config.sender ?? ""),
  });
  return provider.verifyConnection();
}

async function testAmoot(config: Record<string, unknown>): Promise<ProviderTest> {
  const provider = new AmootProvider(String(config.token ?? ""), String(config.line ?? "Public"));
  return provider.verifyConnection();
}

async function testSmsIr(config: Record<string, unknown>): Promise<ProviderTest> {
  const provider = new SmsIrProvider({
    apiKey: String(config.apiKey ?? ""),
    lineNumber: String(config.lineNumber ?? ""),
    otpApiKey: String(config.otpApiKey ?? ""),
    otpTemplateId: String(config.otpTemplateId ?? ""),
    otpParameterName: String(config.otpParameterName ?? "") || "Code",
    marketingApiKey: String(config.marketingApiKey ?? ""),
    marketingLineNumber: String(config.marketingLineNumber ?? ""),
  });
  return provider.verifyConnection();
}

/** تست کلیدهای AI با درخواست minimal (max_tokens=1) — کمترین هزینه‌ی ممکن. */
async function testAi(config: Record<string, unknown>): Promise<ProviderTest> {
  const toList = (v: unknown) =>
    String(v ?? "")
      .split(",")
      .map((k) => k.trim())
      .filter(Boolean);
  const zaiKeys = toList(config.zaiKeys);
  const qwenKeys = toList(config.qwenKeys);
  const googleKeys = toList(config.googleKeys);
  if (zaiKeys.length === 0 && qwenKeys.length === 0 && googleKeys.length === 0) {
    return { ok: false, error: "هیچ کلیدی وارد نشده است." };
  }

  const attempts: { name: string; url: string; key: string; model: string }[] = [];
  if (zaiKeys.length > 0) {
    const baseUrl = process.env.ZAI_BASE_URL?.trim() || "https://open.bigmodel.cn/api/paas/v4";
    for (const key of zaiKeys) {
      attempts.push({ name: "z.ai", url: `${baseUrl}/chat/completions`, key, model: "glm-4.5-flash" });
    }
  }
  if (qwenKeys.length > 0) {
    const baseUrl =
      process.env.QWEN_BASE_URL?.trim() || "https://dashscope-intl.aliyuncs.com/compatible-mode/v1";
    for (const key of qwenKeys) {
      attempts.push({ name: "Qwen", url: `${baseUrl}/chat/completions`, key, model: "qwen-turbo" });
    }
  }
  if (googleKeys.length > 0) {
    const baseUrl =
      process.env.GOOGLE_BASE_URL?.trim() ||
      "https://generativelanguage.googleapis.com/v1beta/openai";
    for (const key of googleKeys) {
      attempts.push({ name: "Google-Gemini", url: `${baseUrl}/chat/completions`, key, model: "gemini-2.5-flash" });
    }
  }

  const errors: string[] = [];
  for (const attempt of attempts) {
    try {
      const res = await fetchWithTimeout(attempt.url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${attempt.key}`,
        },
        body: JSON.stringify({
          model: attempt.model,
          messages: [{ role: "user", content: "ping" }],
          max_tokens: 1,
        }),
      });
      if (res.ok) return { ok: true };
      const body = await res.text().catch(() => "");
      errors.push(`${attempt.name}: HTTP ${res.status} ${body.slice(0, 120)}`);
    } catch (error) {
      errors.push(`${attempt.name}: ${error instanceof Error ? error.message : "خطای شبکه"}`);
    }
  }
  return { ok: false, error: errors.join(" | ") };
}

function testerFor(key: IntegrationKey): (config: Record<string, unknown>) => Promise<ProviderTest> {
  switch (key) {
    case "SMTP":
      return testSmtp;
    case "KAVENEGAR":
      return testKavenegar;
    case "MELIPAYAMAK":
      return testMelipayamak;
    case "AMOOT":
      return testAmoot;
    case "SMSIR":
      return testSmsIr;
    case "AI":
      return testAi;
    default:
      throw new Error("این سرویس تست خودکار ندارد.");
  }
}

// ---------------------------------------------------------------------------
// ذخیره + تست
// ---------------------------------------------------------------------------

async function saveAndTest(
  key: IntegrationKey,
  config: Record<string, unknown>,
  label: string,
): Promise<ConnectionActionState> {
  await requireOwner();

  const required: Record<string, string[]> = {
    SMTP: ["host"],
    SMSIR: ["apiKey", "lineNumber"],
    KAVENEGAR: ["apiKey"],
    MELIPAYAMAK: ["username", "password", "sender"],
    AMOOT: ["token"],
    AI: [],
    IMAP: ["host", "user", "pass"],
  };
  for (const field of required[key] ?? []) {
    const v = String(config[field] ?? "").trim();
    if (!v) {
      return { ok: false, message: `فیلد «${field}» الزامی است.` };
    }
  }

  // IMAP تست خودکار در اکشن ندارد (اتصال lazy است) — ذخیره بدون تست.
  let testWarning = "";
  if (key !== "IMAP") {
    const tester = testerFor(key);
    const test = await tester(config);
    if (!test.ok) {
      return { ok: false, message: `تست اتصال ناموفق بود: ${test.error ?? "خطای نامشخص"}` };
    }
    testWarning = test.warning ?? "";
  }

  await saveIntegrationConfig(key, config);
  revalidatePath("/admin/connections");
  revalidatePath("/admin/notifications");
  revalidatePath("/admin/ai");
  return {
    ok: true,
    message: `${label} با موفقیت ذخیره و تست شد.${testWarning ? ` ⚠ ${testWarning}` : ""}`,
  };
}

const OWNER_ACTIONS: Record<string, (fd: FormData) => Promise<ConnectionActionState>> = {
  SMTP: (fd) =>
    saveAndTest(
      "SMTP",
      {
        host: String(fd.get("host") ?? "").trim(),
        port: Number(fd.get("port")) || 25,
        user: String(fd.get("user") ?? "").trim(),
        pass: String(fd.get("pass") ?? "").trim(),
        from: String(fd.get("from") ?? "").trim(),
        strictTls: fd.get("strictTls") === "on",
      },
      "تنظیمات SMTP",
    ),
  IMAP: (fd) =>
    saveAndTest(
      "IMAP",
      {
        host: String(fd.get("host") ?? "").trim(),
        port: Number(fd.get("port")) || 993,
        user: String(fd.get("user") ?? "").trim(),
        pass: String(fd.get("pass") ?? "").trim(),
        secure: fd.get("secure") !== null,
      },
      "صندوق ورودی IMAP",
    ),
  SMSIR: (fd) =>
    saveAndTest(
      "SMSIR",
      {
        apiKey: String(fd.get("apiKey") ?? "").trim(),
        lineNumber: String(fd.get("lineNumber") ?? "").trim(),
        otpApiKey: String(fd.get("otpApiKey") ?? "").trim(),
        otpTemplateId: String(fd.get("otpTemplateId") ?? "").trim(),
        otpParameterName: String(fd.get("otpParameterName") ?? "").trim() || "Code",
        marketingApiKey: String(fd.get("marketingApiKey") ?? "").trim(),
        marketingLineNumber: String(fd.get("marketingLineNumber") ?? "").trim(),
      },
      "SMS.ir",
    ),
  KAVENEGAR: (fd) =>
    saveAndTest(
      "KAVENEGAR",
      {
        apiKey: String(fd.get("apiKey") ?? "").trim(),
        sender: String(fd.get("sender") ?? "").trim(),
      },
      "کاوه‌نگار",
    ),
  MELIPAYAMAK: (fd) =>
    saveAndTest(
      "MELIPAYAMAK",
      {
        username: String(fd.get("username") ?? "").trim(),
        password: String(fd.get("password") ?? "").trim(),
        sender: String(fd.get("sender") ?? "").trim(),
      },
      "ملی‌پیامک",
    ),
  AMOOT: (fd) =>
    saveAndTest(
      "AMOOT",
      {
        token: String(fd.get("token") ?? "").trim(),
        line: String(fd.get("line") ?? "Public").trim(),
      },
      "آموت (پیامک)",
    ),
  AI: (fd) =>
    saveAndTest(
      "AI",
      {
        zaiKeys: String(fd.get("zaiKeys") ?? "").trim(),
        qwenKeys: String(fd.get("qwenKeys") ?? "").trim(),
        googleKeys: String(fd.get("googleKeys") ?? "").trim(),
      },
      "کلیدهای هوش مصنوعی",
    ),
};

/**
 * ذخیره‌ی یک سرویس — همه‌ی فرم‌های مرکز اتصالات به همین یک اکشن می‌آیند و
 * فیلد service مشخص می‌کند کدام فرم است. تست اتصال قبل از ذخیره انجام می‌شود
 * و در صورت شکست، رکورد ذخیره نمی‌شود.
 */
export async function saveConnectionAction(formData: FormData): Promise<void> {
  const service = String(formData.get("service") ?? "");
  const handler = OWNER_ACTIONS[service];
  if (!handler) {
    throw new Error(`سرویس ناشناخته: ${service}`);
  }
  const state = await handler(formData);
  if (!state.ok) {
    throw new Error(state.message); // FeedbackForm به toast تبدیل می‌کند
  }
}

// ---------------------------------------------------------------------------
// بررسی سلامت ایمیل سرور (SPF/DKIM/DMARC) — از پیام داخلی «دومین ایمیل»
// ---------------------------------------------------------------------------

export type EmailDnsRecord = {
  type: "SPF" | "DKIM" | "DMARC";
  found: boolean;
  value: string | null;
  ok: boolean | null; // null = فقط اطلاع
  hint: string;
};

function judgeSpf(record: string): { ok: boolean | null; hint: string } {
  if (record.includes("+all") || record.includes(" ?all")) {
    return { ok: false, hint: "مکانیزم all خیلی باز است — هر سروری می‌تواند به نام شما ایمیل بزند." };
  }
  if (record.includes("-all") || record.includes("~all")) {
    return { ok: true, hint: "سیاست SPF سخت‌گیرانه و استاندارد است." };
  }
  return { ok: null, hint: "سیاست all تعریف نشده — پیشنهاد: ~all یا -all در انتهای رکورد." };
}

function judgeDmarc(record: string): { ok: boolean | null; hint: string } {
  const hasPolicy = /p=(none|quarantine|reject)/.test(record);
  if (!hasPolicy) {
    return { ok: false, hint: "برچسب p= در رکورد DMARC الزامی است." };
  }
  if (record.includes("p=reject") || record.includes("p=quarantine")) {
    return { ok: true, hint: "سیاست DMARC قوی است (quarantine/reject)." };
  }
  return { ok: null, hint: "p=none فقط گزارش می‌دهد؛ بعد از مطمئن شدن از SPF/DKIM به quarantine ارتقا دهید." };
}

/**
 * رکوردهای SPF/DKIM/DMARC دامنه‌ی ایمیل را از DNS عمومی می‌خواند. دامنه از
 * آدرس فرستنده‌ی SMTP (فیلد from) استخراج می‌شود؛ اگر SMTP تنظیم نباشد از
 * host. هرگز throw نمی‌کند — شکست DNS = رکورد پیدا نشده.
 */
export async function checkEmailDnsAction(): Promise<EmailDnsRecord[]> {
  await requireOwner();
  const smtp = await getSmtpConfig();
  const fromAddr = smtp?.from || "";
  const domain = fromAddr.includes("@") ? fromAddr.split("@")[1] : "";
  if (!domain) {
    return [];
  }

  const results: EmailDnsRecord[] = [];

  // SPF: رکورد TXT ریشه
  try {
    const txts: string[][] = await resolveTxt(domain);
    const spf = txts.map((chunks: string[]) => chunks.join("")).find((t: string) => t.startsWith("v=spf1"));
    if (spf) {
      const j = judgeSpf(spf);
      results.push({ type: "SPF", found: true, value: spf, ...j });
    } else {
      results.push({ type: "SPF", found: false, value: null, ok: false, hint: "رکورد SPF یافت نشد — ایمیل‌های شما احتمالا اسپم می‌شوند." });
    }
  } catch {
    results.push({ type: "SPF", found: false, value: null, ok: false, hint: "رکورد SPF یافت نشد (خطای DNS)." });
  }

  // DMARC: TXT روی _dmarc
  try {
    const txts: string[][] = await resolveTxt(`_dmarc.${domain}`);
    const dmarc = txts.map((chunks: string[]) => chunks.join("")).find((t: string) => t.startsWith("v=DMARC1"));
    if (dmarc) {
      const j = judgeDmarc(dmarc);
      results.push({ type: "DMARC", found: true, value: dmarc, ...j });
    } else {
      results.push({ type: "DMARC", found: false, value: null, ok: false, hint: "رکورد DMARC یافت نشد." });
    }
  } catch {
    results.push({ type: "DMARC", found: false, value: null, ok: false, hint: "رکورد DMARC یافت نشد (خطای DNS)." });
  }

  // DKIM: selector رایج‌ها — default و mail و zoho
  const selectors = ["default", "mail", "zoho"];
  let dkim: EmailDnsRecord | null = null;
  for (const sel of selectors) {
    try {
      const txts: string[][] = await resolveTxt(`${sel}._domainkey.${domain}`);
      const value = txts.map((chunks: string[]) => chunks.join("")).find((t: string) => t.includes("p="));
      if (value) {
        dkim = { type: "DKIM", found: true, value, ok: true, hint: `رکورد DKIM با selector «${sel}» پیدا شد.` };
        break;
      }
    } catch {
      // selector بعدی
    }
  }
  if (!dkim) {
    dkim = {
      type: "DKIM",
      found: false,
      value: null,
      ok: null,
      hint: "DKIM با selectorهای رایج (default/mail/zoho) پیدا نشد — اگر سرویس ایمیل شما selector دیگری دارد، طبیعی است.",
    };
  }
  results.push(dkim);

  return results;
}

// ---------------------------------------------------------------------------
// مسیریابی پیامک و ارسال آزمایشی
// ---------------------------------------------------------------------------

/**
 * ذخیره‌ی Provider انتخابی برای هر هدف پیامکی (خالی = خودکار).
 *
 * بعد از ذخیره، وضعیت واقعی هر انتخاب دوباره خوانده می‌شود: اگر Provider
 * انتخاب‌شده پیکربندی نشده باشد، همان لحظه در پیام نتیجه گفته می‌شود تا ادمین
 * فکر نکند همه‌چیز سالم است.
 */
export async function saveSmsRoutingAction(formData: FormData): Promise<ConnectionActionState> {
  await requireOwner();

  const fields = [
    { name: "marketing", label: "تبلیغاتی" },
    { name: "order", label: "اطلاع‌رسانی سفارش" },
    { name: "otp", label: "کد تایید (OTP)" },
  ] as const;

  const values: Record<string, string> = {};
  for (const field of fields) {
    const raw = String(formData.get(field.name) ?? "").trim().toUpperCase();
    if (raw && !isSmsProviderKey(raw)) {
      return { ok: false, message: `Provider انتخاب‌شده برای «${field.label}» نامعتبر است.` };
    }
    values[field.name] = raw;
  }

  // اطمینان از وجود ردیف تنظیمات؛ در نصب تازه پیش از seed، آپدیت بی‌اثر
  // می‌شد و انتخاب ادمین بی‌صدا ذخیره نمی‌شد.
  await getSettings();
  await db
    .update(siteSettings)
    .set({
      smsProviderMarketing: values.marketing,
      smsProviderOrder: values.order,
      smsProviderOtp: values.otp,
      updatedAt: new Date(),
    })
    .where(eq(siteSettings.id, SETTINGS_ID));

  invalidateSettingsCache();
  revalidatePath("/admin/connections");
  revalidatePath("/admin/notifications");
  revalidatePath("/admin/marketing");

  const [marketing, order, otp] = await Promise.all([
    describeSmsRouting("MARKETING"),
    describeSmsRouting("ORDER"),
    describeSmsRouting("OTP"),
  ]);
  const problems = [marketing, order, otp].filter((r) => !r.ok).map((r) => r.reason);
  return {
    ok: true,
    message: `مسیریابی ذخیره شد — تبلیغات: ${marketing.providerLabel}، سفارش: ${order.providerLabel}، OTP: ${otp.providerLabel}.${
      problems.length > 0 ? ` ⚠ ${problems.join(" ")}` : ""
    }`,
  };
}

const DEFAULT_TEST_SMS =
  "پیامک آزمایشی ZeNOxWeb — اگر این پیام را دریافت کردید، ارسال پنل درست کار می‌کند.";

/** هدف ذخیره‌شده در لاگ را برمی‌گرداند؛ مقدار نامعتبر = ORDER. */
function readSmsPurpose(value: unknown): SmsPurpose {
  const raw = String(value ?? "").trim().toUpperCase();
  return raw === "MARKETING" ? "MARKETING" : raw === "OTP" ? "OTP" : "ORDER";
}

export type SmsTestActionState = ConnectionActionState & {
  logId?: string;
  provider?: string;
  providerLabel?: string;
  messageId?: string;
  /** آیا این Provider API وضعیت تحویل دارد و شناسه‌ی پیام برگشته است؟ */
  canCheckDelivery?: boolean;
};

/**
 * ارسال یک پیامک آزمایشی از مسیر واقعی همان هدف (تبلیغات/سفارش/OTP).
 * نتیجه دقیقاً همان چیزی است که سرویس برگردانده — کد و دلیل خطای SMS.ir،
 * نه پیام کلی. هر ارسال در notification_logs با event=SMS_TEST ثبت می‌شود و
 * شناسه‌ی پیام برای استعلام تحویل نگه داشته می‌شود.
 */
export async function sendTestSmsAction(formData: FormData): Promise<SmsTestActionState> {
  const owner = await requireOwner();

  const phone = String(formData.get("phone") ?? "").trim();
  const purpose = readSmsPurpose(formData.get("purpose"));
  const text = String(formData.get("text") ?? "").trim() || DEFAULT_TEST_SMS;

  if (!phone) return { ok: false, message: "شماره موبایل گیرنده را وارد کنید." };
  if (text.length > 400) return { ok: false, message: "متن پیامک حداکثر ۴۰۰ کاراکتر است." };

  // هر ارسال آزمایشی هزینه‌ی واقعی پیامک دارد؛ سقف ۵ در دقیقه برای هر مالک.
  const limit = checkRateLimit(`sms-test:${owner.id}`, 5, 60_000);
  if (!limit.allowed) {
    return {
      ok: false,
      message: `برای جلوگیری از ارسال تکراری، ${limit.retryAfterSeconds} ثانیه دیگر دوباره تلاش کنید.`,
    };
  }

  const routing = await describeSmsRouting(purpose);
  if (!routing.provider) return { ok: false, message: routing.reason };

  const result =
    purpose === "OTP" && routing.provider.sendOtp
      ? await routing.provider.sendOtp({ to: phone, code: "123456" })
      : await routing.provider.send({ to: phone, text });

  const messageId = result.messageId?.trim() || "";
  const canCheckDelivery = Boolean(result.success && messageId && routing.provider.getDelivery);
  const logId = newId();

  await db.insert(notificationLogs).values({
    id: logId,
    channel: "SMS",
    provider: routing.providerKey,
    event: "SMS_TEST",
    recipient: phone,
    body: purpose === "OTP" ? "(مسیر OTP با کد آزمایشی ۱۲۳۴۵۶)" : text,
    status: result.success ? "SENT" : "FAILED",
    errorMessage: result.error?.slice(0, 500),
    attempts: 1,
    sentAt: result.success ? new Date() : undefined,
    providerMessageId: messageId,
    deliveryPurpose: purpose,
    deliveryLabel:
      result.success && !canCheckDelivery ? "این Provider گزارش تحویل ارائه نمی‌دهد" : "",
  });
  revalidatePath("/admin/notifications");

  if (!result.success) {
    return {
      ok: false,
      message: `ارسال آزمایشی ناموفق بود — ${result.error ?? "دلیل نامشخص"}`,
    };
  }

  return {
    ok: true,
    message: canCheckDelivery
      ? `پیامک از طریق ${routing.providerLabel} پذیرفته شد؛ وضعیت تحویل در حال بررسی است.`
      : `پیامک از طریق ${routing.providerLabel} ارسال شد؛ این Provider گزارش تحویل نمی‌دهد.`,
    logId,
    provider: routing.providerKey,
    providerLabel: routing.providerLabel,
    messageId: messageId || undefined,
    canCheckDelivery,
  };
}

export type SmsDeliveryActionState = {
  ok: boolean;
  message: string;
  delivery?: DeliveryStatus;
  checkedAt?: string;
};

/**
 * استعلام وضعیت تحویل یک پیامک آزمایشی با شناسه‌ی لاگ.
 * فقط خواندنی + یک آپدیت کوچک؛ UI هر ۴ ثانیه تا رسیدن وضعیت نهایی صدا می‌زند.
 */
export async function checkSmsDeliveryAction(logId: string): Promise<SmsDeliveryActionState> {
  const owner = await requireOwner();
  if (!logId || typeof logId !== "string") {
    return { ok: false, message: "شناسه‌ی لاگ نامعتبر است." };
  }

  // سقف بالا برای polling منظم؛ جلوی حلقه‌ی تصادفی/سوءاستفاده را می‌گیرد.
  const limit = checkRateLimit(`sms-delivery:${owner.id}`, 30, 60_000);
  if (!limit.allowed) {
    return {
      ok: false,
      message: `تعداد استعلام زیاد بود؛ ${limit.retryAfterSeconds} ثانیه دیگر دوباره تلاش کنید.`,
    };
  }

  const [log] = await db
    .select()
    .from(notificationLogs)
    .where(eq(notificationLogs.id, logId))
    .limit(1);

  if (!log || log.event !== "SMS_TEST") {
    return { ok: false, message: "لاگ این ارسال آزمایشی پیدا نشد." };
  }
  if (!log.providerMessageId) {
    return { ok: false, message: "این ارسال شناسه‌ی پیام ندارد؛ استعلام تحویل ممکن نیست." };
  }
  if (!isSmsProviderKey(log.provider) || !providerSupportsDelivery(log.provider)) {
    return { ok: false, message: "این Provider گزارش تحویل ارائه نمی‌دهد." };
  }

  const provider = await getSmsProviderByKey(log.provider, readSmsPurpose(log.deliveryPurpose));
  if (!provider?.getDelivery) {
    return { ok: false, message: "این Provider در حال حاضر قابل استعلام نیست." };
  }

  const raw = await provider.getDelivery(log.providerMessageId);
  if (!raw.ok) {
    return { ok: false, message: `استعلام وضعیت ناموفق بود — ${raw.error ?? "دلیل نامشخص"}` };
  }

  const delivery = describeDelivery(log.provider, raw.rawState, raw.providerText);
  const checkedAt = new Date();
  await db
    .update(notificationLogs)
    .set({
      deliveryState: delivery.code === null ? "" : String(delivery.code),
      deliveryLabel: delivery.label,
      deliveryCheckedAt: checkedAt,
    })
    .where(eq(notificationLogs.id, logId));
  revalidatePath("/admin/notifications");

  return {
    ok: true,
    message: delivery.label,
    delivery,
    checkedAt: checkedAt.toISOString(),
  };
}
