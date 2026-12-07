import type { SmsDeliveryRaw, SmsProvider } from "../types";
import { fetchWithTimeout } from "@/lib/http";
import type { KavenegarConfig } from "@/lib/integrations";

/**
 * Provider پیامک کاوه‌نگار.
 * پیکربندی: مرکز اتصالات (تزریق‌شده) یا env قدیمی — KAVENEGAR_API_KEY الزامی،
 * KAVENEGAR_SENDER اختیاری.
 */
export class KavenegarProvider implements SmsProvider {
  readonly key = "KAVENEGAR";
  readonly label = "کاوه‌نگار";

  constructor(private readonly config?: KavenegarConfig) {}

  private resolveApiKey(): string {
    return this.config?.apiKey || process.env.KAVENEGAR_API_KEY || "";
  }

  isConfigured(): boolean {
    return Boolean(this.resolveApiKey());
  }

  async send(params: { to: string; text: string }): Promise<{ success: boolean; error?: string; messageId?: string }> {
    const apiKey = this.resolveApiKey();
    if (!apiKey) return { success: false, error: "KAVENEGAR_API_KEY تنظیم نشده است." };

    try {
      const url = new URL(`https://api.kavenegar.com/v1/${apiKey}/sms/send.json`);
      url.searchParams.set("receptor", params.to);
      url.searchParams.set("message", params.text);
      const sender = this.config?.sender || process.env.KAVENEGAR_SENDER;
      if (sender) {
        url.searchParams.set("sender", sender);
      }
      const res = await fetchWithTimeout(url.toString());
      const data = (await res.json()) as {
        return?: { status?: number; message?: string };
        entries?: { messageid?: number | string }[];
      };
      if (res.ok && data?.return?.status === 200) {
        const id = data.entries?.[0]?.messageid;
        return { success: true, messageId: id ? String(id) : undefined };
      }
      return { success: false, error: data?.return?.message ?? `HTTP ${res.status}` };
    } catch (error) {
      return { success: false, error: error instanceof Error ? error.message : "خطای ناشناخته" };
    }
  }

  /** وضعیت تحویل: GET /sms/status.json?messageid=… (فقط ۴۸ ساعت اخیر). */
  async getDelivery(messageId: string): Promise<SmsDeliveryRaw> {
    const apiKey = this.resolveApiKey();
    if (!apiKey) return { ok: false, error: "KAVENEGAR_API_KEY تنظیم نشده است." };
    if (!messageId.trim()) return { ok: false, error: "شناسه‌ی پیام کاوه‌نگار خالی است." };

    try {
      const url = new URL(`https://api.kavenegar.com/v1/${apiKey}/sms/status.json`);
      url.searchParams.set("messageid", messageId);
      const res = await fetchWithTimeout(url.toString());
      const data = (await res.json()) as {
        return?: { status?: number; message?: string };
        entries?: { status?: number; statustext?: string }[];
      };
      if (!res.ok || data?.return?.status !== 200) {
        return { ok: false, error: data?.return?.message ?? `HTTP ${res.status}` };
      }
      const entry = data.entries?.[0];
      return {
        ok: true,
        rawState: typeof entry?.status === "number" ? entry.status : null,
        providerText: entry?.statustext,
      };
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : "خطای ناشناخته" };
    }
  }

  /**
   * تست اعتبار کلید بدون ارسال پیامک — متد رایگان AccountInfo کاوه‌نگار.
   * هرگز throw نمی‌کند.
   */
  async verifyConnection(): Promise<{ ok: boolean; error?: string }> {
    const apiKey = this.resolveApiKey();
    if (!apiKey) return { ok: false, error: "KAVENEGAR_API_KEY تنظیم نشده است." };
    try {
      const res = await fetchWithTimeout(`https://api.kavenegar.com/v1/${apiKey}/account/info.json`);
      const data = (await res.json()) as { return?: { status?: number; message?: string } };
      if (res.ok && data?.return?.status === 200) {
        return { ok: true };
      }
      return { ok: false, error: data?.return?.message ?? `HTTP ${res.status}` };
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : "خطای ناشناخته" };
    }
  }
}
