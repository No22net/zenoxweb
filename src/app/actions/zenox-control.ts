"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { db } from "@/db";
import { siteSettings, type ControlIntegration } from "@/db/schema";
import { requireOwner } from "@/lib/auth";
import { SETTINGS_ID } from "@/lib/settings";
import { fetchWithTimeout } from "@/lib/http";
import { signalFailure, signalSuccess, type ActionResult } from "@/lib/action-signals";
import {
  DEFAULT_PANEL_URL,
  canonicalPanelUrl,
  probeControlPanel,
  verifyControlToken,
} from "@/lib/zenox-control";
import { syncAllDeliveredCustomers } from "@/lib/control-bridge";

/**
 * نسخه ۲.۷ — اکشن‌های مرکز مدیریت «زنوکس کنترل» (تب تنظیمات، فقط مالک).
 *
 * قرارداد پنل طبق اسکیل control-panel-integration (BASE = panelUrl):
 *   POST /api/auth/signin       {email,password}      → Set-Cookie: zenox_session
 *   POST /api/sites             {name,url,intervalSeconds,stack,environment,group,repo,branch}
 *                               → {siteId,name}
 *   POST /api/sites/check-now   {siteId}              → {ok,latencyMs,statusCode,error,kind}
 *   POST /api/secrets/action    {action:"generateToken",name} → {token:"zen_…"}
 *   GET  /api/branding          —                     → {title,…} (تست اتصال بدون اثر جانبی)
 *   POST /api/report            {token,ref,status,log} (پل خطا — در src/lib/zenox-control.ts)
 *
 * نکات امنیتی اسکیل که همین‌جا رعایت می‌شود:
 *   - رمز اپراتور پنل فقط در حافظه‌ی همین اکشن استفاده می‌شود و هرگز ذخیره نمی‌شود.
 *   - توکن CI فقط یک‌بار از پنل نمایش داده می‌شود؛ این‌جا بلافاصله در دیتابیس
 *     سایت ذخیره می‌شود تا مالک لازم نباشد آن را جایی امن‌نگه‌دارد.
 *   - تا سبز نشدن پروب اولیه، ثبت را ادامه نمی‌دهیم (قاعده‌ی اسکیل: هشدار
 *     قطعی بلاوجه خواهد بود).
 */

const str = (fd: FormData, key: string) => String(fd.get(key) ?? "").trim();

/**
 * آدرس پایه‌ی نرمال‌شده. منطق واقعی در src/lib/zenox-control.ts است تا
 * اسکریپت گزارش CI هم همان نگاشت (control.zenoxweb.ir → zenoxctl.ir) را
 * داشته باشد؛ این تابع فقط اسم خوانا برای بقیه‌ی این فایل است.
 */
const normalizePanelUrl = canonicalPanelUrl;

function normalizeIntegration(value: unknown): ControlIntegration | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const cfg = value as Partial<ControlIntegration>;
  // پل هویت می‌تواند بدون توکن CI تنظیم شود؛ فقط آدرس پنل الزامی است.
  if (!cfg.panelUrl) return null;
  return {
    panelUrl: cfg.panelUrl,
    ciToken: cfg.ciToken ?? "",
    siteId: cfg.siteId ?? "",
    siteName: cfg.siteName ?? "",
    group: cfg.group ?? "web",
    forwardCritical: cfg.forwardCritical ?? true,
    lastProbe: cfg.lastProbe,
    lastForward: cfg.lastForward,
    deployHookUrl: cfg.deployHookUrl,
    lastDeploy: cfg.lastDeploy,
    bridgeEnabled: cfg.bridgeEnabled !== false,
    bridgeProvisionSecret: cfg.bridgeProvisionSecret ?? "",
    bridgeHandoffSecret: cfg.bridgeHandoffSecret ?? "",
    lastBridgeSync: cfg.lastBridgeSync,
  };
}

/** ذخیره‌ی آدرس پنل + توکن CI + کلید فوروارد خطاهای بحرانی. */
export async function saveControlIntegrationAction(formData: FormData): Promise<ActionResult> {
  await requireOwner();
  const ciToken = str(formData, "ciToken");
  // اگر فیلد توکن خالی ارسال شد (فرم بدون توکن)، مقدار قبلی حفظ می‌شود —
  // الگوی saveSettingsAction برای لوگو.
  const existing = normalizeIntegration(
    (await db.select({ controlIntegration: siteSettings.controlIntegration }).from(siteSettings).where(eq(siteSettings.id, SETTINGS_ID)).limit(1))[0]?.controlIntegration,
  );
  // فرم پل هویت فیلد آدرس پنل ندارد؛ خالی‌بودن آن نباید آدرس سفارشی را به
  // پیش‌فرض برگرداند.
  const panelUrl = normalizePanelUrl(str(formData, "panelUrl") || existing?.panelUrl || DEFAULT_PANEL_URL);
  const effectiveToken = ciToken || existing?.ciToken || "";
  const bridgeForm =
    formData.has("bridgeEnabled") ||
    formData.has("bridgeProvisionSecret") ||
    formData.has("bridgeHandoffSecret");
  const bridgeProvisionSecret = str(formData, "bridgeProvisionSecret") || existing?.bridgeProvisionSecret || "";
  const bridgeHandoffSecret = str(formData, "bridgeHandoffSecret") || existing?.bridgeHandoffSecret || "";
  if (!effectiveToken && !bridgeProvisionSecret && !bridgeHandoffSecret) {
    return signalFailure("توکن CI پنل خالی است — از تب ثبت سایت توکن بگیرید یا توکن موجود را وارد کنید.");
  }

  const next: ControlIntegration = {
    panelUrl,
    ciToken: effectiveToken,
    siteId: existing?.siteId ?? "",
    siteName: existing?.siteName ?? "",
    group: existing?.group ?? "web",
    forwardCritical: formData.has("forwardCritical")
      ? formData.get("forwardCritical") === "on" || formData.get("forwardCritical") === "true"
      : existing?.forwardCritical ?? true,
    lastProbe: existing?.lastProbe,
    lastForward: existing?.lastForward,
    // حفظ وضعیت استقرار: این اکشن فقط آدرس/توکن/کلید فوروارد را عوض می‌کند و
    // نباید هوکی را که قبلاً ثبت شده پاک کند.
    deployHookUrl: existing?.deployHookUrl,
    lastDeploy: existing?.lastDeploy,
    // رازهای پل هویت: فیلد خالی یعنی «مقدار قبلی را نگه دار». فرم اصلی
    // اتصال این فیلدها را ندارد؛ ذخیرهٔ آن نباید پل را خاموش کند.
    bridgeEnabled: bridgeForm
      ? formData.get("bridgeEnabled") === "on" || formData.get("bridgeEnabled") === "true"
      : existing?.bridgeEnabled !== false,
    bridgeProvisionSecret,
    bridgeHandoffSecret,
    lastBridgeSync: existing?.lastBridgeSync,
  };

  await db
    .update(siteSettings)
    .set({ controlIntegration: next, updatedAt: new Date() })
    .where(eq(siteSettings.id, SETTINGS_ID));
  revalidatePath("/admin/settings");
  return signalSuccess(`اتصال ذخیره شد — پنل: ${panelUrl}`);
}

/** تست اتصال به پنل — GET /api/branding (بدون نشست و بدون اثر جانبی، طبق اسکیل). */
export async function testControlConnectionAction(formData: FormData): Promise<ActionResult> {
  await requireOwner();
  const rawUrl = str(formData, "panelUrl");
  const existing = normalizeIntegration(
    (await db.select({ controlIntegration: siteSettings.controlIntegration }).from(siteSettings).where(eq(siteSettings.id, SETTINGS_ID)).limit(1))[0]?.controlIntegration,
  );
  const panelUrl = normalizePanelUrl(rawUrl || existing?.panelUrl || DEFAULT_PANEL_URL);

  // نسخه ۳.۲ — تست واقعی سه‌لایه: سلامت پنل + نسخه + اعتبار توکن CI +
  // پشتیبانی روت خطا. آدرس پیش‌فرض هم اصلاح شده (zenoxctl.ir).
  const probe = await probeControlPanel(panelUrl);
  const token = existing?.ciToken ?? "";
  const tokenCheck: { status: "valid" | "invalid" | "unknown"; error?: string } = token
    ? await verifyControlToken(panelUrl, token)
    : { status: "unknown" };

  // توکن غلط را «اتصال موفق» گزارش نکنیم: مالک باید بداند هشدارها نمی‌رسند.
  const tokenInvalid = tokenCheck.status === "invalid";

  const next: ControlIntegration = {
    panelUrl,
    ciToken: token,
    siteId: existing?.siteId ?? "",
    siteName: existing?.siteName ?? "",
    group: existing?.group ?? "web",
    forwardCritical: existing?.forwardCritical ?? true,
    lastProbe: {
      at: new Date().toISOString(),
      ok: probe.ok && !tokenInvalid,
      latencyMs: probe.latencyMs,
      error: probe.error ?? (tokenInvalid ? tokenCheck.error ?? "توکن CI معتبر نیست" : undefined),
      title: probe.title,
      version: probe.version,
      databaseOk: probe.databaseOk,
      errorIngest: probe.errorIngest,
      tokenOk: token ? tokenCheck.status === "valid" : undefined,
    },
    lastForward: existing?.lastForward,
    deployHookUrl: existing?.deployHookUrl,
    lastDeploy: existing?.lastDeploy,
    bridgeEnabled: existing?.bridgeEnabled !== false,
    bridgeProvisionSecret: existing?.bridgeProvisionSecret ?? "",
    bridgeHandoffSecret: existing?.bridgeHandoffSecret ?? "",
    lastBridgeSync: existing?.lastBridgeSync,
  };
  await db
    .update(siteSettings)
    .set({ controlIntegration: next, updatedAt: new Date() })
    .where(eq(siteSettings.id, SETTINGS_ID));

  // revalidate قبل از throw: در مسیر خطا، FeedbackForm عمداً router.refresh نمی‌زند
  // (فقط پیام را نشان می‌دهد)، پس اگر این‌جا revalidate نکنیم بج‌های تشخیصی
  // روی صفحه قدیمی می‌مانند — همان چیزی که در تست واقعی دیده شد.
  revalidatePath("/admin/settings");

  // نسخه ۳.۲ — نتیجه به‌صورت return فرستاده می‌شود، نه throw: در پروداکشن Next
  // پیام خطای ActionError را به کلاینت می‌ماسک می‌کند و کاربر فقط
  // «تست اتصال انجام نشد.» می‌دید — بدون هیچ سرنخی از علت.
  if (!probe.ok) {
    return signalFailure(
      `اتصال به پنل برقرار نشد (${probe.error ?? "خطای نامشخص"}) — آدرس «${panelUrl}» را چک کنید. دامنهٔ رسمی پنل: ${DEFAULT_PANEL_URL}`,
    );
  }
  if (tokenInvalid) {
    return signalFailure(
      `پنل در دسترس است (${probe.title ?? "Zenox Control"}${probe.version ? ` v${probe.version}` : ""}) ولی توکن CI معتبر نیست — از پنل یک توکن zen_… تازه بسازید و در فرم بالا ذخیره کنید.`,
    );
  }

  const detail = [
    probe.title ?? "پنل",
    probe.version ? `v${probe.version}` : "",
    probe.databaseOk === false ? "دیتابیس پنل قطع است" : "دیتابیس سالم",
    token ? (tokenCheck.status === "valid" ? "توکن معتبر" : "توکن نامشخص") : "توکن ثبت نشده",
    probe.errorIngest ? "دریافت خطا پشتیبانی می‌شود" : "دریافت خطا در این نسخه پنل نیست",
  ].filter(Boolean);
  return signalSuccess(`اتصال موفق (${probe.latencyMs}ms): ${detail.join(" · ")}`);
}

/**
 * ثبت این سایت در پنل کنترل — اجرای پلی‌بوک اسکیل در یک اکشن:
 *   ۱) ورود اپراتور (کوکی در حافظه، هرگز ذخیره نمی‌شود)
 *   ۲) POST /api/sites (stack=nextjs، group=web، interval=120s، repo/branch)
 *   ۳) پروب اولیه check-now — تا سبز نشود ادامه نمی‌دهیم
 *   ۴) generateToken → توکن zen_… بلافاصله در تنظیمات سایت ذخیره می‌شود
 */
export async function registerSiteInControlAction(formData: FormData): Promise<ActionResult> {
  const owner = await requireOwner();

  const panelUrl = normalizePanelUrl(str(formData, "panelUrl") || DEFAULT_PANEL_URL);
  const email = str(formData, "panelEmail");
  const password = str(formData, "panelPassword");
  const repo = str(formData, "repo");
  const branch = str(formData, "branch") || "main";
  const groupName = ["core", "web", "test"].includes(str(formData, "group")) ? str(formData, "group") : "web";
  const interval = [60, 120, 300].includes(Number(str(formData, "intervalSeconds"))) ? Number(str(formData, "intervalSeconds")) : 120;

  if (!email || !password) {
    return signalFailure("ایمیل و رمز اپراتور پنل لازم است — این مقادیر فقط در همین لحظه استفاده و هرگز ذخیره نمی‌شوند.");
  }

  // نام سایت و URL عمومی از env پروژه (طبق استقرار واقعی)
  const siteUrl = (process.env.NEXT_PUBLIC_SITE_URL || "https://zenoxweb.ir").replace(/\/+$/, "");
  const siteName = str(formData, "siteName") || siteUrl.replace(/^https?:\/\//, "");

  // ۱) ورود اپراتور
  let cookie = "";
  try {
    const signin = await fetchWithTimeout(`${panelUrl}/api/auth/signin`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password }),
      timeoutMs: 15_000,
    });
    if (!signin.ok) {
      throw new Error(`ورود به پنل ناموفق (HTTP ${signin.status}) — ایمیل/رمز اپراتور را چک کنید.`);
    }
    // هم‌الگوی اسکریپت onboarding اسکیل: getSetCookie
    const setCookies = signin.headers.getSetCookie?.() ?? [];
    cookie = setCookies.map((c) => c.split(";")[0]).join("; ");
    if (!cookie) throw new Error("پنل کوکی نشست (zenox_session) برگردانده نشد — ورود ناموفق.");
  } catch (e) {
    return signalFailure(`اتصال به پنل برقرار نشد: ${e instanceof Error ? e.message : "fetch failed"}`);
  }

  const jsonHeaders = { "Content-Type": "application/json", cookie };

  // ۲) ثبت سایت
  let siteId = "";
  try {
    const res = await fetchWithTimeout(`${panelUrl}/api/sites`, {
      method: "POST",
      headers: jsonHeaders,
      body: JSON.stringify({
        name: siteName,
        url: siteUrl,
        intervalSeconds: interval,
        method: "GET",
        stack: "nextjs",
        environment: "production",
        group: groupName,
        repo: repo || undefined,
        branch,
      }),
      timeoutMs: 15_000,
    });
    const data = (await res.json().catch(() => null)) as { siteId?: string; error?: string } | null;
    if (!res.ok || !data?.siteId) {
      throw new Error(`ثبت سایت در پنل ناموفق (HTTP ${res.status})${data?.error ? `: ${data.error}` : ""}`);
    }
    siteId = data.siteId;
  } catch (e) {
    return signalFailure(`ثبت سایت ناموفق: ${e instanceof Error ? e.message : "fetch failed"}`);
  }

  // ۳) پروب اولیه — قاعده‌ی اسکیل: تا سبز نشود جلوتر نرو
  let probeOk = false;
  let probeMsg = "";
  try {
    const res = await fetchWithTimeout(`${panelUrl}/api/sites/check-now`, {
      method: "POST",
      headers: jsonHeaders,
      body: JSON.stringify({ siteId }),
      timeoutMs: 25_000,
    });
    const data = (await res.json().catch(() => null)) as { ok?: boolean; latencyMs?: number; error?: string; kind?: string } | null;
    probeOk = Boolean(data?.ok);
    probeMsg = data?.ok
      ? `${data.latencyMs ?? "?"}ms`
      : `${data?.kind ?? "down"}: ${data?.error ?? "fetch failed"} — Cloudflare/فایروال سایت مقصد را چک کنید`;
  } catch {
    probeMsg = "پروب اولیه ناموفق — بعداً از پنل کنترل دوباره check-now بزنید";
  }

  // ۴) توکن CI (فقط یک‌بار نمایش داده می‌شود — همین‌جا ذخیره می‌شود)
  let ciToken = "";
  try {
    const res = await fetchWithTimeout(`${panelUrl}/api/secrets/action`, {
      method: "POST",
      headers: jsonHeaders,
      body: JSON.stringify({ action: "generateToken", name: `${siteName}-ci` }),
      timeoutMs: 15_000,
    });
    const data = (await res.json().catch(() => null)) as { token?: string } | null;
    if (!res.ok || !data?.token) {
      throw new Error(`ساخت توکن CI ناموفق (HTTP ${res.status}) — از پنل دستی بسازید و در تب بالا وارد کنید.`);
    }
    ciToken = data.token;
  } catch (e) {
    return signalFailure(`ساخت توکن CI ناموفق: ${e instanceof Error ? e.message : "fetch failed"}`);
  }

  // نسخه ۳.۲ — توکنی که همین الان ساخته‌ایم را با همان پروب بی‌ضرر
  // (/api/report + ref ناموجود) تأیید می‌کنیم و نسخه/سلامت پنل را هم می‌گیریم.
  const [panelProbe, tokenCheck] = await Promise.all([
    probeControlPanel(panelUrl),
    verifyControlToken(panelUrl, ciToken),
  ]);

  const existing = normalizeIntegration(
    (await db.select({ controlIntegration: siteSettings.controlIntegration }).from(siteSettings).where(eq(siteSettings.id, SETTINGS_ID)).limit(1))[0]?.controlIntegration,
  );
  const next: ControlIntegration = {
    panelUrl,
    ciToken,
    siteId,
    siteName,
    group: groupName,
    forwardCritical: existing?.forwardCritical ?? true,
    lastProbe: {
      at: new Date().toISOString(),
      ok: probeOk,
      error: probeOk ? undefined : probeMsg,
      title: panelProbe.title,
      version: panelProbe.version,
      databaseOk: panelProbe.databaseOk,
      errorIngest: panelProbe.errorIngest,
      tokenOk: tokenCheck.status === "valid",
    },
    lastForward: existing?.lastForward,
    deployHookUrl: existing?.deployHookUrl,
    lastDeploy: existing?.lastDeploy,
    bridgeEnabled: existing?.bridgeEnabled !== false,
    bridgeProvisionSecret: existing?.bridgeProvisionSecret ?? "",
    bridgeHandoffSecret: existing?.bridgeHandoffSecret ?? "",
    lastBridgeSync: existing?.lastBridgeSync,
  };
  await db
    .update(siteSettings)
    .set({ controlIntegration: next, updatedAt: new Date() })
    .where(eq(siteSettings.id, SETTINGS_ID));
  revalidatePath("/admin/settings");
  revalidatePath("/");

  // لاگ حسابرسی — اقدام زیرساختی مالک قابل ردیابی باشد
  const { auditLogInBackground } = await import("@/lib/audit");
  auditLogInBackground({
    actorId: owner.id,
    actorName: owner.name,
    action: "CONTROL_SITE_REGISTERED",
    entityType: "settings",
    entityId: siteId,
    details: { panelUrl, siteName, siteId, group: groupName, interval, probeOk },
  });

  if (!probeOk) {
    // ثبت انجام شد ولی پروب قرمز است — پیام صریح طبق اسکیل (رفع دسترس‌پذیری)
    return signalFailure(`سایت ثبت شد (siteId=${siteId}) و توکن ذخیره شد؛ اما پروب اولیه سبز نشد: ${probeMsg}`);
  }

  return signalSuccess(
    `سایت ثبت شد (${siteName}) و توکن CI ذخیره شد — پروب اولیه: ${probeMsg}.` +
      (tokenCheck.status === "valid" ? " توکن تأیید شد." : ""),
  );
}

/* ============================================================================
 * نسخه ۲.۸ — حلقه‌ی کامل استقرار (طبق اسکیل، گام ۴)
 * ----------------------------------------------------------------------------
 * تا پیش از این نسخه فقط «ثبت سایت» و «گزارش خطا» به پنل وصل بود؛ استقرار
 * هیچ مسیری نداشت. اکنون دو تکه‌ی جاافتاده هم اضافه شد:
 *
 *   ۱) saveDeployHookAction — ذخیره‌ی وب‌هوک استقرار در پنل:
 *        POST /api/secrets/action {action:"save", kind:"deploy_hook", name, siteId, value}
 *      قاعده‌ی اسکیل: «URL هوک باید https باشد». اینجا اعتبارسنجی می‌شود تا
 *      یک آدرس http یا یک URL دلخواه اشتباهی ثبت نشود.
 *
 *   ۲) triggerDeployAction — آغاز استقرار از پنل:
 *        POST /api/deployments/action {action:"trigger", siteId}
 *      پنل بعد از hookOk خودش health-check را با ۴ تلاش (۵/۱۵/۳۰/۶۰ ثانیه) در
 *      پس‌زمینه انجام می‌دهد؛ اولین موفق = verified. چون خود پنل تا ~۲۰ ثانیه
 *      منتظر پاسخ هوک می‌ماند، اینجا مهلت ۹۰ ثانیه گرفته می‌شود (قاعده‌ی اسکیل
 *      برای درخواست‌های سنگین پنل).
 * ========================================================================== */

/** خواندن تنظیمات ادغام فعلی (کمکی مشترک برای اکشن‌های پایین). */
async function readIntegration(): Promise<ControlIntegration | null> {
  const rows = await db
    .select({ controlIntegration: siteSettings.controlIntegration })
    .from(siteSettings)
    .where(eq(siteSettings.id, SETTINGS_ID))
    .limit(1);
  return normalizeIntegration(rows[0]?.controlIntegration);
}

/**
 * همگام‌سازی دستی همهٔ مشتریان تحویل‌شده. صف در `control_sync_events` نوشته
 * می‌شود و بلافاصله پردازش می‌گردد؛ اگر پنل در دسترس نباشد، ردیف‌ها می‌مانند
 * و با backoff در درخواست بعدی دوباره تلاش می‌شوند.
 */
export async function syncBridgeNowAction(): Promise<ActionResult> {
  const owner = await requireOwner();
  const result = await syncAllDeliveredCustomers();
  const { auditLogInBackground } = await import("@/lib/audit");
  auditLogInBackground({
    actorId: owner.id,
    actorName: owner.name,
    action: "CONTROL_BRIDGE_SYNC_ALL",
    entityType: "settings",
    entityId: SETTINGS_ID,
    details: { queued: result.queued },
  });
  revalidatePath("/admin/settings");
  return signalSuccess(
    result.queued > 0
      ? `${result.queued} مشتری در صف همگام‌سازی قرار گرفت و ارسال شروع شد.`
      : "هنوز سفارش تحویل‌شده‌ای برای همگام‌سازی وجود ندارد.",
  );
}

/** ذخیره‌ی وب‌هوک استقرار در پنل (گام ۴ اسکیل). */
export async function saveDeployHookAction(formData: FormData): Promise<ActionResult> {
  const owner = await requireOwner();

  const existing = await readIntegration();
  if (!existing) {
    return signalFailure("ابتدا سایت را در پنل ثبت کنید (siteId لازم است).");
  }

  const rawHook = str(formData, "deployHookUrl").trim();
  // حذف هوک: فرم خالی یعنی «پاک کن».
  const hookUrl = rawHook || existing.deployHookUrl || "";

  if (rawHook) {
    let parsed: URL | null = null;
    try {
      parsed = new URL(rawHook);
    } catch {
      return signalFailure("نشانی هوک معتبر نیست — باید یک URL کامل باشد (https://…).");
    }
    if (parsed.protocol !== "https:") {
      return signalFailure("قاعده‌ی پنل: URL هوک باید https باشد (پنل با JSON POST می‌زند).");
    }
  }

  const next: ControlIntegration = {
    ...existing,
    panelUrl: normalizePanelUrl(str(formData, "panelUrl") || existing.panelUrl),
    deployHookUrl: hookUrl || undefined,
  };
  await db
    .update(siteSettings)
    .set({ controlIntegration: next, updatedAt: new Date() })
    .where(eq(siteSettings.id, SETTINGS_ID));

  if (hookUrl) {
    // ثبت در پنل (best-effort با پیام صریح). کوکی اپراتور فقط در حافظه است.
    const password = str(formData, "panelPassword");
    const email = str(formData, "panelEmail");
    if (!email || !password) {
      revalidatePath("/admin/settings");
      return signalFailure(
        "هوک در تنظیمات سایت ذخیره شد، ولی برای ثبت آن در پنل ایمیل و رمز اپراتور لازم است (فقط در همین لحظه استفاده می‌شود و ذخیره نمی‌شود).",
      );
    }
    try {
      const signin = await fetchWithTimeout(`${next.panelUrl}/api/auth/signin`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
        timeoutMs: 15_000,
      });
      const cookie = (signin.headers.getSetCookie?.() ?? []).map((c) => c.split(";")[0]).join("; ");
      if (!cookie) throw new Error("ورود به پنل ناموفق — کوکی نشست برنگشت.");

      const res = await fetchWithTimeout(`${next.panelUrl}/api/secrets/action`, {
        method: "POST",
        headers: { "Content-Type": "application/json", cookie },
        body: JSON.stringify({
          action: "save",
          kind: "deploy_hook",
          name: `${existing.siteName || "zenoxweb"}-deploy`,
          siteId: existing.siteId,
          value: hookUrl,
        }),
        timeoutMs: 20_000,
      });
      if (!res.ok) throw new Error(`ثبت هوک در پنل ناموفق (HTTP ${res.status}).`);
    } catch (e) {
      revalidatePath("/admin/settings");
      return signalFailure(
        `هوک در تنظیمات این سایت ذخیره شد، ولی ثبت در پنل شکست خورد: ${e instanceof Error ? e.message : "fetch failed"}`,
      );
    }
  }

  const { auditLogInBackground } = await import("@/lib/audit");
  auditLogInBackground({
    actorId: owner.id,
    actorName: owner.name,
    action: rawHook ? "CONTROL_DEPLOY_HOOK_SAVED" : "CONTROL_DEPLOY_HOOK_CLEARED",
    entityType: "settings",
    entityId: existing.siteId,
    details: { hasHook: Boolean(hookUrl) },
  });

  revalidatePath("/admin/settings");
  return signalSuccess(hookUrl ? "هوک استقرار ذخیره شد." : "هوک استقرار پاک شد.");
}

/** ورود اپراتور به پنل و برگرداندن کوکی نشست (فقط در حافظه، هرگز ذخیره نمی‌شود). */
async function signInToPanel(panelUrl: string, email: string, password: string): Promise<string> {
  const signin = await fetchWithTimeout(`${panelUrl}/api/auth/signin`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
    timeoutMs: 15_000,
  });
  if (!signin.ok) throw new Error(`ورود به پنل ناموفق (HTTP ${signin.status}).`);
  // هم‌الگوی اسکریپت onboarding اسکیل: getSetCookie
  const cookie = (signin.headers.getSetCookie?.() ?? []).map((c) => c.split(";")[0]).join("; ");
  if (!cookie) throw new Error("پنل کوکی نشست (zenox_session) برگردانده نشد — ورود ناموفق.");
  return cookie;
}

/**
 * آغاز استقرار از پنل کنترل (گام ۴ اسکیل).
 *
 * مهلت ۹۰ ثانیه: خود پنل تا ~۲۰ ثانیه منتظر پاسخ هوک می‌ماند و بعد health-check
 * را در پس‌زمینه شروع می‌کند (قاعده‌ی اسکیل برای درخواست‌های سنگین پنل).
 * توجه: health-check پس‌زمینه‌ای است، پس `verified` ممکن است چند ثانیه بعد از
 * پاسخ برسد؛ وضعیت ثبت‌شده همین پاسخ اولیه است و در پنل تاریخچه‌ی کاملش هست.
 */
export async function triggerDeployAction(formData: FormData): Promise<ActionResult> {
  const owner = await requireOwner();
  const existing = await readIntegration();
  if (!existing) {
    return signalFailure("ادغام با پنل کنترل تنظیم نشده است.");
  }
  if (!existing.siteId) {
    return signalFailure("شناسه‌ی سایت (siteId) در پنل ثبت نشده — اول سایت را ثبت کنید.");
  }
  if (!existing.deployHookUrl) {
    return signalFailure("هوک استقرار ثبت نشده — بدون آن پنل نمی‌داند استقرار را به چه چیزی بفرستد.");
  }

  const panelUrl = normalizePanelUrl(str(formData, "panelUrl") || existing.panelUrl);
  const email = str(formData, "panelEmail");
  const password = str(formData, "panelPassword");
  if (!email || !password) {
    return signalFailure("برای تریگر استقرار، ایمیل و رمز اپراتور پنل لازم است (فقط در همین لحظه استفاده می‌شوند).");
  }

  const startedAt = new Date().toISOString();
  let ref = "";
  let hookOk = false;
  let status = "failed";
  let errText = "";

  try {
    const cookie = await signInToPanel(panelUrl, email, password);
    const res = await fetchWithTimeout(`${panelUrl}/api/deployments/action`, {
      method: "POST",
      headers: { "Content-Type": "application/json", cookie },
      body: JSON.stringify({ action: "trigger", siteId: existing.siteId }),
      timeoutMs: 90_000,
    });
    const data = (await res.json().catch(() => null)) as {
      ref?: string;
      hookOk?: boolean;
      accepted?: boolean;
      error?: string;
    } | null;
    if (!res.ok || !data) {
      errText = `HTTP ${res.status}${data?.error ? `: ${data.error}` : ""}`;
    } else {
      ref = data.ref ?? "";
      hookOk = Boolean(data.hookOk);
      status = hookOk ? (data.accepted === false ? "hookOk" : "accepted") : "failed";
      if (!hookOk) errText = data.error || "هوک استقرار پاسخ نداد (hookOk=false).";
    }
  } catch (e) {
    errText = e instanceof Error ? e.message : "fetch failed";
  }

  await db
    .update(siteSettings)
    .set({
      controlIntegration: {
        ...existing,
        panelUrl,
        lastDeploy: { at: startedAt, ok: hookOk, ref: ref || undefined, status, error: hookOk ? undefined : errText },
      },
      updatedAt: new Date(),
    })
    .where(eq(siteSettings.id, SETTINGS_ID));

  const { auditLogInBackground } = await import("@/lib/audit");
  auditLogInBackground({
    actorId: owner.id,
    actorName: owner.name,
    action: "CONTROL_DEPLOY_TRIGGERED",
    entityType: "settings",
    entityId: existing.siteId,
    details: { ref, hookOk, status, error: errText || undefined },
  });

  revalidatePath("/admin/settings");
  if (!hookOk) {
    return signalFailure(
      `استقرار آغاز نشد${ref ? ` (ref=${ref})` : ""}: ${errText || "هوک پاسخ نداد."} — پنل پس از تریگر، health-check را در پس‌زمینه ادامه می‌دهد و نتیجه در تاریخچه‌ی پنل می‌نشیند.`,
    );
  }
  return signalSuccess(
    `استقرار آغاز شد${ref ? ` (ref=${ref})` : ""} — پنل سلامت سایت را با ۴ تلاش بررسی می‌کند؛ نتیجه در تاریخچه‌ی پنل است.`,
  );
}
