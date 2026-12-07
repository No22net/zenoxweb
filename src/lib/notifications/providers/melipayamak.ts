import type { SmsProvider } from "../types";
import { fetchWithTimeout } from "@/lib/http";
import type { MelipayamakConfig } from "@/lib/integrations";

/**
 * Provider پیامک ملی‌پیامک (REST API ساده).
 * پیکربندی: مرکز اتصالات (تزریق‌شده) یا env قدیمی —
 * MELIPAYAMAK_USERNAME، MELIPAYAMAK_PASSWORD، MELIPAYAMAK_SENDER.
 */
export class MelipayamakProvider implements SmsProvider {
  readonly key = "MELIPAYAMAK";
  readonly label = "ملی‌پیامک";

  constructor(private readonly config?: MelipayamakConfig) {}

  private resolve(): { username: string; password: string; sender: string } {
    return {
      username: this.config?.username || process.env.MELIPAYAMAK_USERNAME || "",
      password: this.config?.password || process.env.MELIPAYAMAK_PASSWORD || "",
      sender: this.config?.sender || process.env.MELIPAYAMAK_SENDER || "",
    };
  }

  isConfigured(): boolean {
    const c = this.resolve();
    return Boolean(c.username && c.password && c.sender);
  }

  async send(params: { to: string; text: string }): Promise<{ success: boolean; error?: string }> {
    const { username, password, sender } = this.resolve();
    if (!username || !password || !sender) {
      return { success: false, error: "تنظیمات ملی‌پیامک کامل نیست." };
    }

    try {
      const res = await fetchWithTimeout("https://rest.payamak-panel.com/api/SendSMS/SendSMS", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          username,
          password,
          to: params.to,
          from: sender,
          text: params.text,
          isFlash: false,
        }),
      });
      const data = (await res.json()) as { RetStatus?: number; StrRetStatus?: string };
      // در API ملی‌پیامک، RetStatus === 1 یعنی موفق
      if (res.ok && data?.RetStatus === 1) {
        return { success: true };
      }
      return { success: false, error: data?.StrRetStatus ?? `HTTP ${res.status}` };
    } catch (error) {
      return { success: false, error: error instanceof Error ? error.message : "خطای ناشناخته" };
    }
  }

  /**
   * تست اعتبار حساب بدون ارسال پیامک — متد رایگان GetDeliveries2 با محدوده‌ی
   * خالی/دقیقه‌ی جاری صدا زده می‌شود؛ فقط صحت username/password را می‌سنجد.
   * هرگز throw نمی‌کند.
   */
  async verifyConnection(): Promise<{ ok: boolean; error?: string }> {
    const { username, password } = this.resolve();
    if (!username || !password) {
      return { ok: false, error: "MELIPAYAMAK_USERNAME/MELIPAYAMAK_PASSWORD تنظیم نشده است." };
    }
    try {
      const res = await fetchWithTimeout("https://rest.payamak-panel.com/api/SendSMS/GetDeliveries2", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, password, recId: "0" }),
      });
      const data = (await res.json()) as { RetStatus?: number; Value?: string; StrRetStatus?: string };
      // RetStatus 1 = اعتبارنامه‌ی درست؛ 11/17/… = نامعتبر
      if (res.ok && data?.RetStatus === 1) {
        return { ok: true };
      }
      return { ok: false, error: data?.StrRetStatus ?? `HTTP ${res.status}` };
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : "خطای ناشناخته" };
    }
  }
}
