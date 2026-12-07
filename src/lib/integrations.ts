import { eq } from "drizzle-orm";
import { db } from "@/db";
import { integrationConfigs } from "@/db/schema";
import { ensureSchema } from "@/lib/migrate";

/**
 * مرکز اتصالات (نسخه ۲.۲.۰) — یک منبع حقیقت برای همه‌ی کلیدهای API.
 *
 * تا پیش از این هر سرویس خارجی کلیدش را از process.env می‌خواند که یعنی
 * برای عوض کردن یک توکن باید SSH می‌زدیم، .env را ویرایش و سایت را rebuild
 * می‌کردیم. حالا ادمین همه را از صفحه‌ی /admin/connections در دیتابیس
 * (جدول integration_configs) ذخیره می‌کند و این ماژول آن را می‌خواند.
 *
 * سازگاری کامل با گذشته: اگر برای یک سرویس رکوردی در دیتابیس نباشد، همان
 * env قدیمی استفاده می‌شود — پس دیپلوی‌های موجود بدون هیچ تغییری کار می‌کنند.
 */

export type IntegrationKey = "SMTP" | "IMAP" | "SMSIR" | "KAVENEGAR" | "MELIPAYAMAK" | "AMOOT" | "AI";

export type SmtpConfig = {
  host: string;
  port: number;
  user: string;
  pass: string;
  from: string;
  strictTls: boolean;
};

export type ImapConfig = {
  host: string;
  port: number;
  user: string;
  pass: string;
  secure: boolean;
};

export type KavenegarConfig = {
  apiKey: string;
  sender: string;
};

export type MelipayamakConfig = {
  username: string;
  password: string;
  sender: string;
};

export type AmootConfig = {
  token: string;
  line: string;
};

export type SmsIrConfig = {
  apiKey: string;
  /** شماره خط عددی SMS.ir (مثلاً 30007732000000) */
  lineNumber: string;
  /** کلید اختیاری مخصوص Verify؛ خالی یعنی همان apiKey */
  otpApiKey: string;
  /** Template ID قالب Verify؛ خالی یعنی OTP با پیامک متنی عمومی */
  otpTemplateId: string;
  /** نام پارامتر کد در قالب Verify (پیش‌فرض Code) */
  otpParameterName: string;
  /** کلید اختیاری خط تبلیغاتی؛ خالی یعنی همان apiKey */
  marketingApiKey: string;
  /** شماره خط اختیاری تبلیغات؛ خالی یعنی همان lineNumber */
  marketingLineNumber: string;
};

export type AiConfig = {
  /** کلیدهای z.ai — چند کلید با کاما */
  zaiKeys: string;
  /** کلیدهای Qwen/DashScope — چند کلید با کاما */
  qwenKeys: string;
  /** کلیدهای Google Gemini (AI Studio) — چند کلید با کاما (نسخه ۲.۴) */
  googleKeys: string;
};

/** خواندن خام یک رکورد از جدول integration_configs — null اگر ثبت نشده باشد. */
export async function loadIntegrationConfig(key: IntegrationKey): Promise<Record<string, unknown> | null> {
  try {
    await ensureSchema();
    const rows = await db
      .select()
      .from(integrationConfigs)
      .where(eq(integrationConfigs.key, key))
      .limit(1);
    const row = rows[0];
    if (!row) return null;
    const config = (row.config as Record<string, unknown> | null) ?? null;
    return config && Object.keys(config).length > 0 ? config : null;
  } catch {
    // دیتابیس هنوز migrate نشده — به env برمی‌گردیم.
    return null;
  }
}

function str(v: unknown): string {
  return typeof v === "string" ? v.trim() : "";
}

// --------------------------- SMTP (ارسال ایمیل) ------------------------------

export async function getSmtpConfig(): Promise<SmtpConfig | null> {
  const raw = await loadIntegrationConfig("SMTP");
  if (raw) {
    const host = str(raw.host);
    if (host) {
      return {
        host,
        port: Number(raw.port) || 25,
        user: str(raw.user),
        pass: str(raw.pass),
        from: str(raw.from) || `support@${host.split(".").slice(-2).join(".")}`,
        strictTls: raw.strictTls === true,
      };
    }
  }
  if (!process.env.SMTP_HOST) return null;
  return {
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT ?? 25),
    user: process.env.SMTP_USER ?? "",
    pass: process.env.SMTP_PASS ?? "",
    from: process.env.MAIL_FROM ?? "support@zenoxweb.ir",
    strictTls: process.env.SMTP_STRICT_TLS === "true",
  };
}

// --------------------------- IMAP (صندوق ورودی) ------------------------------

export async function getImapConfig(): Promise<ImapConfig | null> {
  const raw = await loadIntegrationConfig("IMAP");
  if (raw) {
    const host = str(raw.host);
    const user = str(raw.user);
    if (host && user) {
      return {
        host,
        port: Number(raw.port) || 993,
        user,
        pass: str(raw.pass),
        secure: raw.secure !== false,
      };
    }
  }
  if (!(process.env.IMAP_HOST && process.env.IMAP_USER && process.env.IMAP_PASS)) return null;
  return {
    host: process.env.IMAP_HOST!,
    port: Number(process.env.IMAP_PORT ?? 993),
    user: process.env.IMAP_USER!,
    pass: process.env.IMAP_PASS!,
    secure: process.env.IMAP_SECURE !== "false",
  };
}

// ------------------------------ پیامک‌ها --------------------------------------

export async function getKavenegarConfig(): Promise<KavenegarConfig | null> {
  const raw = await loadIntegrationConfig("KAVENEGAR");
  if (raw) {
    const apiKey = str(raw.apiKey);
    if (apiKey) return { apiKey, sender: str(raw.sender) };
  }
  if (!process.env.KAVENEGAR_API_KEY) return null;
  return { apiKey: process.env.KAVENEGAR_API_KEY, sender: process.env.KAVENEGAR_SENDER ?? "" };
}

export async function getMelipayamakConfig(): Promise<MelipayamakConfig | null> {
  const raw = await loadIntegrationConfig("MELIPAYAMAK");
  if (raw) {
    const username = str(raw.username);
    const password = str(raw.password);
    const sender = str(raw.sender);
    if (username && password && sender) return { username, password, sender };
  }
  if (!(process.env.MELIPAYAMAK_USERNAME && process.env.MELIPAYAMAK_PASSWORD && process.env.MELIPAYAMAK_SENDER)) {
    return null;
  }
  return {
    username: process.env.MELIPAYAMAK_USERNAME,
    password: process.env.MELIPAYAMAK_PASSWORD,
    sender: process.env.MELIPAYAMAK_SENDER,
  };
}

export async function getAmootConfig(): Promise<AmootConfig | null> {
  const raw = await loadIntegrationConfig("AMOOT");
  if (raw) {
    const token = str(raw.token);
    if (token) return { token, line: str(raw.line) || "Public" };
  }
  if (!process.env.AMOOT_TOKEN) return null;
  return { token: process.env.AMOOT_TOKEN, line: process.env.AMOOT_LINE_NUMBER || "Public" };
}

export async function getSmsIrConfig(): Promise<SmsIrConfig | null> {
  const raw = await loadIntegrationConfig("SMSIR");
  if (raw) {
    const apiKey = str(raw.apiKey);
    const lineNumber = str(raw.lineNumber);
    if (apiKey && lineNumber) {
      return {
        apiKey,
        lineNumber,
        otpApiKey: str(raw.otpApiKey),
        otpTemplateId: str(raw.otpTemplateId),
        otpParameterName: str(raw.otpParameterName) || "Code",
        marketingApiKey: str(raw.marketingApiKey),
        marketingLineNumber: str(raw.marketingLineNumber),
      };
    }
  }
  const apiKey = (process.env.SMSIR_API_KEY || "").trim();
  const lineNumber = (process.env.SMSIR_LINE_NUMBER || "").trim();
  if (!apiKey || !lineNumber) return null;
  return {
    apiKey,
    lineNumber,
    otpApiKey: (process.env.SMSIR_OTP_API_KEY || "").trim(),
    otpTemplateId: (process.env.SMSIR_OTP_TEMPLATE_ID || "").trim(),
    otpParameterName: (process.env.SMSIR_OTP_PARAMETER_NAME || "Code").trim() || "Code",
    marketingApiKey: (process.env.SMSIR_MARKETING_API_KEY || "").trim(),
    marketingLineNumber: (process.env.SMSIR_MARKETING_LINE_NUMBER || "").trim(),
  };
}

// --------------------------- هوش مصنوعی ---------------------------------------

export async function getAiConfig(): Promise<AiConfig | null> {
  const raw = await loadIntegrationConfig("AI");
  if (raw) {
    const zaiKeys = str(raw.zaiKeys);
    const qwenKeys = str(raw.qwenKeys);
    const googleKeys = str(raw.googleKeys);
    if (zaiKeys || qwenKeys || googleKeys) return { zaiKeys, qwenKeys, googleKeys };
  }
  const zaiEnv = (process.env.ZAI_API_KEYS || process.env.ZAI_API_KEY || "").trim();
  const qwenEnv = (process.env.QWEN_API_KEYS || process.env.QWEN_API_KEY || "").trim();
  const googleEnv = (process.env.GOOGLE_API_KEYS || process.env.GOOGLE_API_KEY || "").trim();
  if (!zaiEnv && !qwenEnv && !googleEnv) return null;
  return { zaiKeys: zaiEnv, qwenKeys: qwenEnv, googleKeys: googleEnv };
}/** ذخیره‌سازی رکورد یک سرویس (upsert). از اکشن ادمین فراخوانی می‌شود. */
export async function saveIntegrationConfig(
  key: IntegrationKey,
  config: Record<string, unknown>,
): Promise<void> {
  await ensureSchema();
  await db
    .insert(integrationConfigs)
    .values({ key, config, updatedAt: new Date() })
    .onConflictDoUpdate({
      target: integrationConfigs.key,
      set: { config, updatedAt: new Date() },
    });
}

/** حذف رکورد یک سرویس (بازگشت به env). */
export async function deleteIntegrationConfig(key: IntegrationKey): Promise<void> {
  await ensureSchema();
  await db.delete(integrationConfigs).where(eq(integrationConfigs.key, key));
}
