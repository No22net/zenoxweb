import { ImapFlow } from "imapflow";
import { simpleParser } from "mailparser";
import { getImapConfig } from "@/lib/integrations";

/**
 * خواندن ایمیل‌های *دریافتی* صندوق info@zenoxweb.ir (یا هر mailbox دیگری که
 * env مشخص کند) از طریق IMAP — کاملاً مجزا از src/lib/notifications/providers/smtp.ts
 * که فقط برای *ارسال* ایمیل است.
 *
 * چرا این‌جا و نه در دیتابیس: بر خلاف تنظیمات عمومی سایت، این‌ها اطلاعات
 * اتصال به یک صندوق پستی واقعی (رمز عبور واقعی ایمیل) هستند؛ مثل بقیه‌ی
 * secretهای پروژه (SMTP_HOST، توکن‌های آموت) از env خوانده می‌شوند، نه از
 * جدول siteSettings که در پنل تنظیمات قابل مشاهده است.
 *
 * پیش‌نیاز واقعی روی سرور: باید یک صندوق پستی با پشتیبانی IMAP برای
 * info@zenoxweb.ir وجود داشته باشد (مثلاً با نصب Dovecot کنار Postfix، یا با
 * یک سرویس ایمیل‌هاستینگ جدا مثل Zoho Mail) — این ماژول فقط *مصرف‌کننده*ی
 * چنین صندوقی است و خودش صندوق نمی‌سازد.
 */

export type InboxMessage = {
  uid: number;
  from: string;
  subject: string;
  text: string;
  date: Date | null;
  isSeen: boolean;
};

export type InboxFetchResult =
  | { ok: true; messages: InboxMessage[] }
  | { ok: false; error: string };

export function isInboxConfigured(): boolean {
  return Boolean(process.env.IMAP_HOST && process.env.IMAP_USER && process.env.IMAP_PASS);
}

/**
 * آخرین `limit` ایمیل صندوق ورودی را برمی‌گرداند (جدیدترین اول).
 * هرگز throw نمی‌کند — شکست اتصال IMAP (که ممکن است رایج باشد: صندوق هنوز
 * ساخته نشده، رمز اشتباه، فایروال) به‌صورت { ok: false, error } برمی‌گردد تا
 * صفحه‌ی ادمین بتواند پیام خطای روشن نشان دهد، نه یک صفحه‌ی کرش‌شده.
 */
export async function fetchRecentInboxMessages(limit = 30): Promise<InboxFetchResult> {
  const cfg = await getImapConfig();
  if (!cfg) {
    return {
      ok: false,
      error: "اطلاعات اتصال IMAP تنظیم نشده است (مرکز اتصالات پنل یا IMAP_HOST/IMAP_USER/IMAP_PASS در .env).",
    };
  }

  const client = new ImapFlow({
    host: cfg.host,
    port: cfg.port,
    secure: cfg.secure, // پیش‌فرض true (پورت 993/TLS مستقیم)
    auth: {
      user: cfg.user,
      pass: cfg.pass,
    },
    logger: false,
    // بدون این مهلت‌ها، اگر سرور IMAP در دسترس نباشد یا شبکه کند باشد،
    // بارگذاری صفحه‌ی ادمین می‌تواند برای مدت طولانی معلق بماند.
    socketTimeout: 15_000,
    greetingTimeout: 15_000,
  });

  try {
    await client.connect();
    const lock = await client.getMailboxLock("INBOX");
    try {
      // imapflow 2 — status می‌تواند false برگرداند (وقتی صندوق در دسترس نیست)؛
      // قبلاً تایپ قدیمی این حالت را نداشت و مقدار خطا بی‌سر‌و‌صدا ۰ می‌شد.
      const status = await client.status("INBOX", { messages: true });
      const total = status ? (status.messages ?? 0) : 0;
      if (total === 0) return { ok: true, messages: [] };

      const start = Math.max(1, total - limit + 1);
      const range = `${start}:${total}`;

      const messages: InboxMessage[] = [];
      for await (const msg of client.fetch(range, { envelope: true, flags: true, source: true })) {
        let text = "";
        try {
          const parsed = await simpleParser(msg.source as Buffer);
          text = (parsed.text ?? "").trim();
        } catch {
          text = "";
        }
        const fromAddr = msg.envelope?.from?.[0];
        const fromLabel = fromAddr
          ? fromAddr.name
            ? `${fromAddr.name} <${fromAddr.address}>`
            : (fromAddr.address ?? "نامشخص")
          : "نامشخص";

        // imapflow 2 — تاریخ پاکت می‌تواند رشته باشد (نه فقط Date)؛ برای
        // یکدستی خروجی به Date نرمال می‌شود تا مرتب‌سازی/فرمت در UI نشکند.
        const rawDate = msg.envelope?.date ?? null;
        messages.push({
          uid: msg.uid,
          from: fromLabel,
          subject: msg.envelope?.subject ?? "(بدون موضوع)",
          text: text.slice(0, 5000), // جلوگیری از رندر پیام‌های خیلی حجیم در UI
          date: rawDate ? new Date(rawDate) : null,
          isSeen: msg.flags?.has("\\Seen") ?? false,
        });
      }

      messages.reverse(); // جدیدترین اول
      return { ok: true, messages };
    } finally {
      lock.release();
    }
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "خطای ناشناخته در اتصال IMAP" };
  } finally {
    try {
      await client.logout();
    } catch {
      // اگر اتصال از قبل قطع شده، logout هم شکست می‌خورد — بی‌اهمیت است
    }
  }
}
