import nodemailer from "nodemailer";
import type { EmailProvider } from "../types";
import type { SmtpConfig } from "@/lib/integrations";

/**
 * Provider ایمیل از طریق SMTP ساده (nodemailer).
 *
 * پیکربندی (نسخه ۲.۲.۰ — مرکز اتصالات): می‌تواند از مرکز اتصالات دیتابیس
 * (تزریق‌شده از registry) یا از env قدیمی بیاید — SMTP_HOST الزامی است،
 * SMTP_USER/SMTP_PASS اختیاری (برای رله‌ی داخلی Postfix معمولاً لازم نیست).
 * برای تست اتصال بدون ارسال، از verifyConnection استفاده کنید.
 */
export class SmtpEmailProvider implements EmailProvider {
  readonly key = "SMTP";
  readonly label = "ایمیل (SMTP)";

  constructor(private readonly config?: SmtpConfig) {}

  isConfigured(): boolean {
    return Boolean(this.config?.host || process.env.SMTP_HOST);
  }

  private resolve(): { host: string; port: number; user: string; pass: string; from: string; strictTls: boolean } {
    const c = this.config;
    const host = c?.host || process.env.SMTP_HOST || "";
    const port = c?.port ?? Number(process.env.SMTP_PORT ?? 25);
    const user = c?.user || process.env.SMTP_USER || "";
    const pass = c?.pass || process.env.SMTP_PASS || "";
    const from =
      c?.from ||
      process.env.MAIL_FROM ||
      (host ? `support@${host.split(".").slice(-2).join(".")}` : "support@zenoxweb.ir");
    const strictTls = c?.strictTls ?? process.env.SMTP_STRICT_TLS === "true";
    return { host, port, user, pass, from, strictTls };
  }

  private buildTransport() {
    const c = this.resolve();
    const hasAuth = Boolean(c.user && c.pass);
    return nodemailer.createTransport({
      host: c.host,
      port: c.port,
      secure: c.port === 465, // پورت 465 معمولا نیازمند SSL مستقیم است
      auth: hasAuth ? { user: c.user, pass: c.pass } : undefined,
      // برای رله‌ی داخلی Postfix معمولاً گواهی TLS معتبر عمومی وجود ندارد؛
      // اگر strictTls تنظیم شود، بررسی گواهی TLS سخت‌گیرانه می‌شود.
      tls: c.strictTls ? undefined : { rejectUnauthorized: false },
      // بدون این سه مهلت، اگر سرور SMTP در دسترس نباشد یا کند جواب بدهد،
      // ارسال ایمیل (و به‌تبع آن کل درخواستی که منتظرش است، مثل ثبت تیکت یا
      // تایید سفارش) می‌تواند برای مدت طولانی معلق بماند.
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 10_000,
    });
  }

  async send(params: {
    to: string;
    subject: string;
    html: string;
  }): Promise<{ success: boolean; error?: string }> {
    if (!this.isConfigured()) {
      return { success: false, error: "SMTP_HOST تنظیم نشده است." };
    }
    try {
      const transport = this.buildTransport();
      await transport.sendMail({
        from: this.resolve().from,
        to: params.to,
        subject: params.subject,
        html: params.html,
      });
      return { success: true };
    } catch (error) {
      return { success: false, error: error instanceof Error ? error.message : "خطای ناشناخته SMTP" };
    }
  }

  /**
   * تست اتصال بدون ارسال ایمیل — برای دکمه‌ی «تست اتصال» مرکز اتصالات.
   * هرگز throw نمی‌کند.
   */
  async verifyConnection(): Promise<{ ok: boolean; error?: string }> {
    if (!this.isConfigured()) {
      return { ok: false, error: "SMTP_HOST تنظیم نشده است." };
    }
    try {
      await this.buildTransport().verify();
      return { ok: true };
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : "خطای ناشناخته SMTP" };
    }
  }
}
