import { after } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { siteSettings, type ControlIntegration } from "@/db/schema";
import { SETTINGS_ID } from "@/lib/settings";
import { ensureSchema } from "@/lib/migrate";
import { fetchWithTimeout } from "@/lib/http";

/**
 * نسخه ۳.۲ — پل «زنوکس کنترل» (Zenox Control — zenoxctl.ir)
 *
 * ── دو باگی که این نسخه رفع می‌کند (کشف‌شده با تست واقعی روی پنل زنده) ──
 *
 * ۱) آدرس پیش‌فرض پنل اشتباه بود: `control.zenoxweb.ir` حتی DNS هم ندارد
 *    (curl → 000). پنل واقعی روی `https://zenoxctl.ir` است و همان‌جا
 *    `GET /api/healthz` و `GET /api/branding` با ۲۰۰ جواب می‌دهند. یعنی هر
 *    کسی که آدرس را دستی عوض نکرده بود، در همان «تست اتصال» می‌ماند.
 *    حالا پیش‌فرض درست است و آدرس‌های قدیمی خودکار به دامنهٔ رسمی نگاشت
 *    می‌شوند (پایین‌تر: PANEL_HOST_ALIASES).
 *
 * ۲) فوروارد خطا هرگز نمی‌توانست موفق شود: پنل در `POST /api/report` کلید را
 *    با `ref` یا نام سایت در جدول **deployments** جست‌وجو می‌کند
 *    (`findDeploymentByRef`). ما `ref="zen-err-…"` می‌ساختیم که هیچ رکورد
 *    استقرار متناظری ندارد ⇒ همیشه ۴۰۰ `deployment not found`.
 *    پنل v1.0.3 هیچ endpoint دریافت خطای اپ ندارد؛ پس این نسخه:
 *      • برای «گزارش نتیجهٔ استقرار از CI» همان `/api/report` را با ref واقعی
 *        استفاده می‌کند (اسکریپت scripts/zenox-report.mjs)؛
 *      • برای خطاهای بحرانی اپ، endpoint استاندارد `/api/errors/report` را
 *        صدا می‌زند (قراردادش در ریپوی پنل کنترل است) و اگر پنل آن را
 *        نداشته باشد، وضعیت را صادقانه در تنظیمات ثبت می‌کند به‌جای اینکه
 *        هر دو دقیقه یک ۴۰۰ بی‌فایده بفرستد.
 *
 * هیچ تابعی از این ماژول throw نمی‌کند — شکست فوروارد هرگز نباید فرآیند
 * اصلی (رندر/پرداخت/ثبت خطا) را بشکند.
 */

/** پیش‌فرض آدرس پنل — قابل تغییر از تب «زنوکس کنترل» تنظیمات */
export const DEFAULT_PANEL_URL = "https://zenoxctl.ir";

/**
 * میزبان‌های از کار افتاده/اشتباه → دامنهٔ رسمی پنل.
 * `control.zenoxweb.ir` هرگز DNS نداشت و نسخه‌های قبلی همین را پیش‌فرض
 * گذاشته بودند؛ تنظیمات ذخیره‌شدهٔ قدیمی هم با همین نگاشت خودترمیم می‌شود.
 */
const PANEL_HOST_ALIASES: Record<string, string> = {
  "control.zenoxweb.ir": "zenoxctl.ir",
  "control.zenoxweb.com": "zenoxctl.ir",
  "zenox-control.ir": "zenoxctl.ir",
};

/**
 * آدرس پایهٔ پنل را به شکل قطعی برگرداند: origin خالص، بدون اسلش/مسیر،
 * با نگاشت میزبان‌های قدیمی. `http://127.0.0.1:4000` (پنل محلی طبق اسکیل)
 * دست‌نخورده می‌ماند تا توسعه روی همان پورت ممکن باشد.
 */
export function canonicalPanelUrl(raw?: string | null): string {
  let value = (raw ?? "").trim();
  if (!value) return DEFAULT_PANEL_URL;
  if (!/^https?:\/\//i.test(value)) value = `https://${value}`;
  try {
    const url = new URL(value);
    const host = url.hostname.toLowerCase().replace(/^www\./, "");
    const mapped = PANEL_HOST_ALIASES[host];
    if (mapped) {
      url.hostname = mapped;
      url.port = "";
    }
    // مسیر (مثل /sites) جزو آدرس پایه نیست
    return `${url.protocol}//${url.host}`;
  } catch {
    return DEFAULT_PANEL_URL;
  }
}/** throttle ضداسپم: هر خطای هم‌نوع (message+source) حداکثر هر ۲ دقیقه فوروارد می‌شود */
const FORWARD_THROTTLE_MS = 120_000;
const throttleMap = new Map<string, number>();

/**
 * مدارشکن برای «پنل این روت را ندارد»: بعد از یک ۴۰۴/۴۰۵، یک ساعت هیچ
 * درخواستی نمی‌فرستیم. بدون این، هر خطای بحرانی یک ۴۰۴ بی‌فایده به پنل
 * می‌زد و لاگ پنل را پر می‌کرد.
 */
const ERROR_INGEST_RECHECK_MS = 60 * 60_000;
let errorIngestUnsupportedAt = 0;

function shouldForward(key: string): boolean {
  const now = Date.now();
  const last = throttleMap.get(key);
  if (last && now - last < FORWARD_THROTTLE_MS) return false;
  throttleMap.set(key, now);
  // پاکسازی نگاشت — جلوگیری از رشد نامحدود
  if (throttleMap.size > 300) {
    for (const [k, t] of throttleMap) {
      if (now - t > 10 * FORWARD_THROTTLE_MS) throttleMap.delete(k);
    }
  }
  return true;
}

/** تنظیمات ادغام را می‌خواند؛ اگر خالی/غیرفعال باشد null برمی‌گرداند. */
export async function getControlIntegration(): Promise<ControlIntegration | null> {
  try {
    await ensureSchema();
    const rows = await db
      .select({ controlIntegration: siteSettings.controlIntegration })
      .from(siteSettings)
      .where(eq(siteSettings.id, SETTINGS_ID))
      .limit(1);
    const cfg = rows[0]?.controlIntegration;
    if (!cfg || !cfg.panelUrl || !cfg.ciToken) return null;
    // خودترمیمی آدرس قدیمی/اشتباه (control.zenoxweb.ir → zenoxctl.ir) هنگام
    // خواندن؛ بدین ترتیب تنظیمات ذخیره‌شده پیش از این نسخه هم بی‌دستکاری کار می‌کند.
    const panelUrl = canonicalPanelUrl(cfg.panelUrl);
    return panelUrl === cfg.panelUrl ? cfg : { ...cfg, panelUrl };
  } catch {
    return null;
  }
}

/* ============================================================================
 * پروب‌های واقعی پنل — نسخه ۳.۲
 * ----------------------------------------------------------------------------
 * «تست اتصال» قبلاً فقط GET /api/branding می‌زد و هیچ‌چیز درباره‌ی توکن یا
 * هم‌خوانی نسخه نمی‌گفت. با این سه پروب، دکمه‌ی تست واقعاً می‌گوید:
 *   • پنل در دسترس است؟ (و روی چه دامنه‌ای)
 *   • دیتابیس پنل سالم است؟ (/api/healthz → version)
 *   • توکن CI معتبر است؟ (تنها راه بدون‌نشست: POST /api/report با ref ناموجود؛
 *     «invalid token» یعنی توکن غلط، «deployment not found» یعنی توکن سالم،
 *     چون هر دو خطای ۴۰۰ تفکیک‌پذیرند — بدون هیچ اثر جانبی.)
 *   • پنل روت دریافت خطای اپ را دارد؟ (GET روی /api/errors/report؛ ۴۰۵ یعنی
 *     روت هست ولی فقط POST می‌پذیرد، ۴۰۴ یعنی نسخهٔ پنل قدیمی است.)
 * ========================================================================== */

export type PanelProbe = {
  ok: boolean;
  latencyMs: number;
  /** عنوان برند پنل (اختیاری — برای اطمینان از اینکه به پنل درست وصل شدیم) */
  title?: string;
  /** نسخه‌ی گزارش‌شده توسط /api/healthz (اختیاری) */
  version?: string;
  /** دیتابیس پنل سالم است؟ (از /api/healthz) */
  databaseOk?: boolean;
  /** آیا نسخه‌ی پنل روت دریافت خطای اپ را دارد؟ */
  errorIngest?: boolean;
  error?: string;
};

/** پینگ پنل: /api/healthz (سلامت + نسخه) و /api/branding (هویت) — بدون نشست. */
export async function probeControlPanel(panelUrl: string): Promise<PanelProbe> {
  const base = canonicalPanelUrl(panelUrl);
  const started = Date.now();
  const result: PanelProbe = { ok: false, latencyMs: 0 };

  // هر دو درخواست موازی‌اند تا «تست» با دو round-trip کند نشود؛ هرکدام
  // مستقل شکست می‌خورد و نتیجه‌ی هرکدام که رسید در گزارش می‌نشیند.
  const [healthz, branding] = await Promise.all([
    fetchWithTimeout(`${base}/api/healthz`, { timeoutMs: 10_000 })
      .then(async (res) => ({ res, data: (await res.json().catch(() => null)) as { ok?: boolean; database?: string; version?: string } | null }))
      .catch(() => null),
    fetchWithTimeout(`${base}/api/branding`, { timeoutMs: 10_000 })
      .then(async (res) => ({ res, data: (await res.json().catch(() => null)) as { title?: string } | null }))
      .catch(() => null),
  ]);

  result.latencyMs = Date.now() - started;

  const healthOk = Boolean(healthz?.res.ok && healthz.data && healthz.data.ok !== false);
  const brandOk = Boolean(branding?.res.ok && branding.data);

  if (healthz?.data) {
    result.databaseOk = healthz.data.database !== undefined
      ? healthz.data.database === "ok"
      : healthOk;
    result.version = healthz.data.version;
  }
  if (branding?.data?.title) result.title = branding.data.title;

  if (healthOk || brandOk) {
    result.ok = true;
  } else {
    // پیام دقیق‌تر از «fetch failed»: اگر پاسخ HTTP داشتیم، کد را نشان بده.
    const status = healthz?.res.status ?? branding?.res.status;
    result.error = status ? `HTTP ${status}` : "پنل در دسترس نیست (DNS/شبکه/فایروال) — آدرس را چک کنید";
  }

  // قابلیت دریافت خطا — بعد از موفقیت اتصال، یک GET بی‌ضرر روی روت POST-only.
  if (result.ok) {
    try {
      const res = await fetchWithTimeout(`${base}/api/errors/report`, {
        method: "GET",
        timeoutMs: 8_000,
      });
      result.errorIngest = res.status !== 404;
    } catch {
      result.errorIngest = false;
    }
  }

  return result;
}

/**
 * اعتبارسنجی توکن CI بدون اثر جانبی.
 * `POST /api/report` با یک ref قطعاً ناموجود: اگر توکن غلط باشد پنل اول
 * «invalid token» می‌دهد؛ اگر توکن درست باشد به مرحله‌ی جست‌وجوی استقرار
 * می‌رسد و «deployment not found» می‌دهد ⇒ توکن سالم است. هیچ رکوردی نوشته
 * نمی‌شود چون استقراری پیدا نمی‌شود و audit/آلرت هم بعد از آن اجرا می‌شود.
 */
export async function verifyControlToken(
  panelUrl: string,
  token: string,
): Promise<{ status: "valid" | "invalid" | "unknown"; error?: string }> {
  if (!token) return { status: "unknown", error: "توکن خالی است" };
  const base = canonicalPanelUrl(panelUrl);
  try {
    const res = await fetchWithTimeout(`${base}/api/report`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        token: token.trim(),
        ref: "__zenox-token-check__",
        status: "failed",
        log: "token check (no deployment)",
      }),
      timeoutMs: 12_000,
    });
    const data = (await res.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
    if (res.ok && data?.ok) return { status: "valid" };
    const message = (data?.error ?? "").toLowerCase();
    if (message.includes("invalid token")) return { status: "invalid", error: "توکن CI معتبر نیست" };
    if (message.includes("deployment not found") || message.includes("ref ") || message.includes("یافت")) {
      return { status: "valid" };
    }
    if (res.status === 404) return { status: "unknown", error: "پنل روت /api/report را ندارد" };
    return { status: "unknown", error: data?.error ?? `HTTP ${res.status}` };
  } catch (error) {
    return { status: "unknown", error: error instanceof Error ? error.message : "fetch failed" };
  }
}

/** ثبت نتیجه‌ی آخرین فوروارد در تنظیمات (best-effort؛ هرگز throw نمی‌کند). */
async function recordForward(ok: boolean, error?: string): Promise<void> {
  try {
    const current = await getControlIntegration();
    if (!current) return;
    await db
      .update(siteSettings)
      .set({
        controlIntegration: {
          ...current,
          lastForward: { at: new Date().toISOString(), ok, error: error ?? "" },
        },
        updatedAt: new Date(),
      })
      .where(eq(siteSettings.id, SETTINGS_ID));
  } catch {
    // بی‌صدا — ثبت وضعیت حیاتی نیست
  }
}

/**
 * فوروارد یک خطای بحرانی اپ به پنل کنترل.
 *
 * قرارداد (نیازمند پنل zenoxctl ≥ نسخه‌ای که این روت را دارد؛ متن کامل در
 * ریپوی پنل کنترل):
 *
 *   POST {panelUrl}/api/errors/report
 *   { token, site, severity:"critical", message, source, path?, digest?, log, at }
 *   → 200 {ok:true, id, alerted?:boolean}
 *   → 401 {error:"invalid token"}
 *   → 200 {ignored:"paused"}  (سایت متوقف — مثل heartbeat)
 *
 * اگر پنل ۴۰۴ بدهد (نسخهٔ فعلی، v1.0.3، این روت را ندارد) یا ۴۰۵، نتیجه به‌
 * صورت «پشتیبانی نشده» در تنظیمات ثبت می‌شود تا مالک بداند چرا هشدار
 * تلگرامی از این مسیر نمی‌آید؛ اما دیگر هر دو دقیقه یک درخواست بی‌فایده
 * فرستاده نمی‌شود.
 *
 * برمی‌گرداند: آیا فوروارد انجام و پذیرفته شد.
 */
export async function forwardErrorToControl(params: {
  message: string;
  source: string;
  digest?: string;
  path?: string;
}): Promise<boolean> {
  try {
    const cfg = await getControlIntegration();
    if (!cfg || !cfg.forwardCritical) return false;

    const throttleKey = `${params.source}:${params.message.slice(0, 80)}`;
    if (!shouldForward(throttleKey)) return true; // throttle — مثل موفق در نظر بگیر تا خطای زنجیره‌ای نسازد

    const ref = `zen-err-${Date.now().toString(36)}`;
    const logLines = [
      `منبع خطا: ${params.source}${params.path ? ` → ${params.path}` : ""}`,
      `پیام: ${params.message.slice(0, 500)}`,
      params.digest ? `کد پیگیری: ${params.digest}` : "",
      `سایت: ${cfg.siteName || "zenoxweb.ir"}`,
    ].filter(Boolean);

    let ok = false;
    let errText = "";

    // پنل تازه‌تر نصب شده؟ هر ساعت یک‌بار دوباره امتحان می‌شود.
    if (errorIngestUnsupportedAt && Date.now() - errorIngestUnsupportedAt < ERROR_INGEST_RECHECK_MS) {
      return false;
    }

    try {
      const res = await fetchWithTimeout(`${canonicalPanelUrl(cfg.panelUrl)}/api/errors/report`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          token: cfg.ciToken,
          site: cfg.siteName || undefined,
          severity: "critical",
          message: params.message.slice(0, 500),
          source: params.source,
          path: params.path,
          digest: params.digest,
          ref,
          log: logLines.join("\n").slice(0, 2000),
          at: new Date().toISOString(),
        }),
        timeoutMs: 12_000,
      });
      const data = (await res.json().catch(() => null)) as {
        ok?: boolean;
        error?: string;
        ignored?: string;
      } | null;
      if (res.status === 404 || res.status === 405) {
        errorIngestUnsupportedAt = Date.now();
        errText = "پنل این نسخه روت دریافت خطای اپ (/api/errors/report) را ندارد — خطا فقط در لاگ همین سایت ماند.";
      } else if (!res.ok) {
        errText = `${data?.error ?? "panel rejected"} (HTTP ${res.status})`;
      } else if (data?.ignored === "paused") {
        // سایت در پنل متوقف است — درخواست عمداً نادیده گرفته شد، مثل heartbeat.
        ok = true;
      } else {
        ok = data?.ok !== false;
        if (!ok) errText = data?.error ?? "پنل درخواست را نپذیرفت";
      }
    } catch (error) {
      errText = error instanceof Error ? error.message : "fetch failed";
    }

    await recordForward(ok, ok ? undefined : errText || "ناموفق");
    return ok;
  } catch {
    return false;
  }
}

/**
 * نسخه ۳.۴ — نسخه‌ی پس‌زمینه: اگر داخل scope یک درخواست باشیم، `after()` کار را
 * بعد از پاسخ به کاربر اجرا می‌کند؛ بیرون از درخواست (scheduler، callback خطای
 * process، یا afterی که خودش پس از بسته‌شدن پاسخ اجرا شده) فراخوانی `after()`
 * خطای «`after` was called outside a request scope» می‌داد و همین خطا ثبت
 * خطای اصلی در دیتابیس را هم می‌شکست. حالا هر دو مسیر خطا-بلع‌اند.
 */
export function forwardErrorToControlInBackground(params: {
  message: string;
  source: string;
  digest?: string;
  path?: string;
}): void {
  try {
    after(() => forwardErrorToControl(params));
  } catch {
    // بیرون از درخواست: به‌جای شکستن جریان، بی‌صدا و بدون انتظار اجرا شود.
    void forwardErrorToControl(params).catch(() => undefined);
  }
}
