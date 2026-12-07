import { headers } from "next/headers";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { errorLogs, siteSettings } from "@/db/schema";
import { SETTINGS_ID } from "@/lib/settings";
import { ensureSchema } from "@/lib/migrate";
import { newId } from "@/lib/auth";
import { parseUserAgent, roleLabelFa } from "@/lib/device";
import { fetchWithTimeout } from "@/lib/http";
import { clientIpFromHeaders } from "@/lib/rate-limit";

/**
 * نسخه ۲.۴ — گزارشگر مرکزی خطاها (ارور-چک کامل مالک).
 *
 * هر خطا با «چرا، چه یوزری، کجا، چطوری» در error_logs ثبت می‌شود و طبق
 * تصمیم مالک، **همه‌ی خطاها** همزمان به ربات تلگرام اطلاع‌رسانی هم می‌شوند —
 * با throttle ضداسپم: خطای هم‌نوع (همان message+source) حداکثر هر ۱۰ ثانیه
 * یک‌بار پیام تلگرامی می‌گیرد؛ در بین آن، تکرارها شمرده می‌شوند و در پیام
 * بعدی با «تکرار ×N» گزارش می‌شوند. خطاهای بحرانی همیشه بدون throttle.
 *
 * ایمنی: هیچ تابعی از این ماژول throw نمی‌کند — شکست لاگ‌گیری هرگز نباید
 * فرآیند اصلی (سفارش/پرداخت/رندر) را بشکند.
 */

export type ErrorSource =
  | "PAGE_ERROR"
  | "GLOBAL_ERROR"
  | "SERVER_ACTION"
  | "API_ROUTE"
  | "UNHANDLED_REJECTION"
  | "SCHEDULER"
  | "TELEGRAM_BOT"
  | "BACKUP"
  | "PAYMENT";

export type ErrorReportInput = {
  error: unknown;
  source: ErrorSource;
  severity?: "ERROR" | "CRITICAL";
  path?: string;
  method?: string;
  statusCode?: number;
  digest?: string;
  /** جزئیات آزاد — مثلا orderId، ticketId و... */
  context?: Record<string, unknown>;
  /** اگر کاربر لاگین از پیش مشخص است (مثلا در requireX گیرفتیم) */
  user?: { id: string; name: string; role: string } | null;
};

type RequestMeta = {
  path: string;
  method: string;
  ip: string;
  userAgent: string;
  deviceLabel: string;
};

/** خواندن متادیتای درخواست جاری — بیرون از درخواست (مثلا scheduler) هم امن است. */
async function getRequestMeta(): Promise<RequestMeta> {
  const empty: RequestMeta = { path: "", method: "", ip: "unknown", userAgent: "", deviceLabel: "" };
  try {
    const h = await headers();
    // نسخه ۴.۰.۲ — همان زنجیره‌ی اعتماد IP که rate-limit استفاده می‌کند؛
    // قبلاً این‌جا هم اولین XFF (قابل جعل) خوانده می‌شد و IP ثبت‌شده در
    // error_logs و متن هشدار تلگرام قابل دستکاری بود.
    const ip = clientIpFromHeaders(h);
    const userAgent = h.get("user-agent") ?? "";
    return {
      path: h.get("x-invoke-path") ?? h.get("referer")?.replace(/^https?:\/\/[^/]+/, "") ?? "",
      method: h.get("x-forwarded-method") ?? "",
      ip,
      userAgent,
      deviceLabel: parseUserAgent(userAgent).label,
    };
  } catch {
    return empty;
  }
}

/** استک خطا را کوتاه و خوانا می‌کند (۵ فریم اول). */
function shortStack(error: unknown): string {
  if (error instanceof Error && error.stack) {
    return error.stack.split("\n").slice(0, 6).join("\n").slice(0, 1500);
  }
  return String(error).slice(0, 1500);
}

function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message.slice(0, 500);
  return String(error).slice(0, 500);
}

// ---------------- throttle ضداسپم تلگرام ----------------
const THROTTLE_MS = 10_000;
const throttleMap = new Map<string, { count: number; lastSent: number }>();

function shouldNotifyTelegram(key: string, severity: string): { notify: boolean; repeats: number } {
  if (severity === "CRITICAL") return { notify: true, repeats: 0 };
  const now = Date.now();
  const entry = throttleMap.get(key);
  if (!entry || now - entry.lastSent >= THROTTLE_MS) {
    const repeats = entry && now - entry.lastSent < THROTTLE_MS ? entry.count : 0;
    throttleMap.set(key, { count: 0, lastSent: now });
    // پاکسازی نگاشت — جلوگیری از رشد نامحدود
    if (throttleMap.size > 500) {
      for (const [k, v] of throttleMap) {
        if (now - v.lastSent > 60_000) throttleMap.delete(k);
      }
    }
    return { notify: true, repeats };
  }
  entry.count += 1;
  return { notify: false, repeats: entry.count };
}

/** متن پیام تلگرامی از رکورد دیتابیس (برای ارسال مجدد از پنل). */
export function buildErrorTelegramText(log: {
  message: string;
  stack: string;
  digest: string;
  source: string;
  severity: string;
  path: string;
  method: string;
  statusCode: number | null;
  userRole: string;
  userName: string;
  ip: string;
  deviceLabel: string;
}): string {
  return buildTelegramText({
    message: log.message,
    source: log.source,
    severity: log.severity,
    path: log.path,
    method: log.method,
    statusCode: log.statusCode,
    ip: log.ip,
    deviceLabel: log.deviceLabel,
    userName: log.userName,
    userRole: log.userRole,
    digest: log.digest,
    stack: log.stack,
    repeats: 0,
  });
}

/** متن پیام تلگرامی یک خطا — «چرا / چه کسی / کجا / چطوری». */
function buildTelegramText(params: {
  message: string;
  source: string;
  severity: string;
  path: string;
  method: string;
  statusCode: number | null;
  ip: string;
  deviceLabel: string;
  userName: string;
  userRole: string;
  digest: string;
  stack: string;
  repeats: number;
}): string {
  const p = params;
  const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const sevIcon = p.severity === "CRITICAL" ? "🔴" : "🟠";
  const lines = [
    `${sevIcon} <b>خطای ${p.severity === "CRITICAL" ? "بحرانی" : "سیستم"}</b>${p.repeats > 0 ? ` (تکرار ×${p.repeats + 1})` : ""}`,
    ``,
    `<b>چرا:</b> ${esc(p.message)}`,
    `<b>کجا:</b> ${esc(p.source)} ${p.path ? `→ ${esc(p.path)}` : ""}${p.method ? ` [${esc(p.method)}]` : ""}${p.statusCode ? ` (${p.statusCode})` : ""}`,
    `<b>چه کسی:</b> ${p.userName ? `${esc(p.userName)} (${roleLabelFa(p.userRole)})` : "مهمان (لاگین نبوده)"}`,
    `<b>چطوری:</b> IP ${esc(p.ip)} — ${esc(p.deviceLabel || "دستگاه ناشناس")}`,
  ];
  if (p.digest) lines.push(`<b>کد پیگیری:</b> ${esc(p.digest)}`);
  if (p.stack) lines.push(``, `<pre>${esc(p.stack.slice(0, 600))}</pre>`);
  return lines.join("\n");
}

/** ارسال به بات تلگرام — با تنظیمات بات داخلی سایت. */
export async function sendTelegramErrorReport(text: string): Promise<boolean> {
  try {
    await ensureSchema();
    const rows = await db.select().from(siteSettings).where(eq(siteSettings.id, SETTINGS_ID)).limit(1);
    const token = rows[0]?.telegramNotifyBotToken?.trim();
    const chatIds = (rows[0]?.telegramNotifyChatIds ?? []).filter(Boolean);
    if (!token || chatIds.length === 0) return false;
    let ok = true;
    await Promise.all(
      chatIds.map(async (chatId) => {
        try {
          const res = await fetchWithTimeout(`https://api.telegram.org/bot${token}/sendMessage`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ chat_id: chatId, text, parse_mode: "HTML" }),
            timeoutMs: 12_000,
          });
          if (!res.ok) ok = false;
        } catch {
          ok = false;
        }
      }),
    );
    return ok;
  } catch {
    return false;
  }
}

/** ثبت کامل یک خطا (insert + تلگرام). هرگز throw نمی‌کند. */
export async function reportError(input: ErrorReportInput): Promise<void> {
  try {
    const meta = await getRequestMeta();
    const message = errorMessage(input.error);
    const stack = shortStack(input.error);
    const severity = input.severity ?? "ERROR";
    const source = input.source;

    // کاربر: از ورودی مستقیم یا از کوکی (اگر در درخواست هستیم)
    let user = input.user ?? null;
    if (!user) {
      try {
        const { getCurrentUser } = await import("@/lib/auth");
        const cu = await getCurrentUser().catch(() => null);
        user = cu ? { id: cu.id, name: cu.name, role: cu.role } : null;
      } catch {
        user = null;
      }
    }

    const telegramText = buildTelegramText({
      message,
      source,
      severity,
      path: input.path || meta.path,
      method: input.method || meta.method,
      statusCode: input.statusCode ?? null,
      ip: meta.ip,
      deviceLabel: meta.deviceLabel,
      userName: user?.name ?? "",
      userRole: user?.role ?? "GUEST",
      digest: input.digest ?? "",
      stack,
      repeats: 0,
    });

    const throttleKey = `${source}:${message.slice(0, 80)}`;
    const { notify, repeats } = shouldNotifyTelegram(throttleKey, severity);
    const finalText =
      repeats > 0
        ? buildTelegramText({
            message,
            source,
            severity,
            path: input.path || meta.path,
            method: input.method || meta.method,
            statusCode: input.statusCode ?? null,
            ip: meta.ip,
            deviceLabel: meta.deviceLabel,
            userName: user?.name ?? "",
            userRole: user?.role ?? "GUEST",
            digest: input.digest ?? "",
            stack,
            repeats,
          })
        : telegramText;

    let notified = false;
    if (notify) notified = await sendTelegramErrorReport(finalText);

    // نسخه ۳.۴ — اول در دیتابیس ثبت می‌شود، بعد فوروارد بیرونی. قبلاً فوروارد
    // پیش از insert انجام می‌شد و یک throw از آن (after خارج از request scope)
    // کل ثبت خطا را از بین می‌برد؛ نتیجه این بود که error_logs خالی می‌ماند.
    await db.insert(errorLogs).values({
      id: newId(),
      message,
      stack,
      digest: input.digest ?? "",
      source,
      severity,
      path: input.path || meta.path,
      method: input.method || meta.method,
      statusCode: input.statusCode ?? null,
      userId: user?.id ?? null,
      userRole: user?.role ?? "GUEST",
      userName: user?.name ?? "",
      ip: meta.ip,
      userAgent: meta.userAgent.slice(0, 300),
      deviceLabel: meta.deviceLabel,
      context: input.context ?? null,
      notifiedAt: notified ? new Date() : null,
    });

    // نسخه ۲.۷ — فوروارد خطاهای بحرانی به پنل کنترل زنوکس (تب «زنوکس کنترل»
    // در /admin/settings). نسخه ۳.۴: این بلوک بعد از موفقیت insert اجرا می‌شود
    // و خودش خطا-بلع است — قبلاً یک throw از `after()` در آن، ثبت همه‌ی
    // خطاهای CRITICAL را از بین می‌برد (جدول error_logs خالی می‌ماند).
    if (severity === "CRITICAL") {
      try {
        const { forwardErrorToControlInBackground } = await import("@/lib/zenox-control");
        forwardErrorToControlInBackground({
          message,
          source,
          digest: input.digest ?? "",
          path: input.path || meta.path,
        });
      } catch {
        /* فوروارد هرگز ثبت خطا را نمی‌شکند */
      }
    }

    // پاکسازی یک‌در-میان: خطاهای قدیمی‌تر از ۳۰ روز
    if (Math.random() < 0.02) {
      await db.execute(`DELETE FROM "error_logs" WHERE "created_at" < now() - interval '30 days'`).catch(() => undefined);
    }
  } catch (reportFailure) {
    // لاگ‌گیری هرگز نباید بشکند — فقط در کنسول
    console.error("[error-reporter] ثبت خطا ناموفق:", reportFailure);
  }
}
