import { NextResponse } from "next/server";
import { eq, lt } from "drizzle-orm";

import { db } from "@/db";
import { siteVisits, visitBeacons } from "@/db/schema";
import { newId } from "@/lib/auth";
import { ensureFreshStats } from "@/lib/analytics";
import { checkRateLimit, rateLimitIpFromRequest } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

/** واکشی کوکی‌ها از هدر Cookie به‌صورت امن (بدون وابستگی به API تجربی) */
function parseCookies(request: Request): Record<string, string> {
  const header = request.headers.get("cookie") ?? "";
  const out: Record<string, string> = {};
  for (const part of header.split(";")) {
    const idx = part.indexOf("=");
    if (idx > 0) out[part.slice(0, idx).trim()] = decodeURIComponent(part.slice(idx + 1).trim());
  }
  return out;
}

/** تجزیه‌ی سبک User-Agent — بدون کتابخانه، بدون خطای رگرکسی؛ فقط سه برچسب لازم است */
function parseUserAgent(ua: string): { device: string; browser: string; os: string } {
  const s = ua || "";
  const isTablet = /iPad|Tablet|PlayBook|Silk/i.test(s) || (/Android/i.test(s) && !/Mobile/i.test(s));
  const isMobile = /Mobi|Android|iPhone|iPod|Windows Phone/i.test(s) && !isTablet;
  const device = isTablet ? "tablet" : isMobile ? "mobile" : "desktop";

  let browser = "دیگر";
  if (/Edg\//i.test(s)) browser = "Edge";
  else if (/OPR\/|Opera/i.test(s)) browser = "Opera";
  else if (/SamsungBrowser/i.test(s)) browser = "Samsung Internet";
  else if (/Chrome\//i.test(s)) browser = "Chrome";
  else if (/Safari\//i.test(s) && /Version\//i.test(s)) browser = "Safari";
  else if (/Firefox\//i.test(s)) browser = "Firefox";

  let os = "دیگر";
  if (/Windows/i.test(s)) os = "Windows";
  else if (/Android/i.test(s)) os = "Android";
  else if (/iPhone|iPad|iPod/i.test(s)) os = "iOS";
  else if (/Mac OS X/i.test(s)) os = "macOS";
  else if (/Linux/i.test(s)) os = "Linux";

  return { device, browser, os };
}

/**
 * شناسه‌ی بازدیدکننده — نسخه ۴.۰.۲
 *
 * قبلاً فقط طول آن (≤۶۴) چک می‌شد؛ کلید جدول/مقدار دلخواه کلاینتی بود. حالا
 * فقط شناسه‌ی تصادفی استاندارد (UUID/هش، ۸ تا ۶۴ نویسه از الفبای امن) پذیرفته
 * می‌شود تا نه ردیف زامبی ساخته شود و نه مقدار عجیب در گزارش‌های پنل بنشیند.
 */
const VISITOR_ID_PATTERN = /^[A-Za-z0-9_-]{8,64}$/;

function safeVisitorId(value: string | undefined): string {
  const id = (value ?? "").trim();
  return VISITOR_ID_PATTERN.test(id) ? id : "";
}

/** مسیر ذخیره‌شده باید یک path داخلی کوتاه و بدون کاراکتر کنترلی باشد. */
function safePath(value: unknown): string {
  const raw = typeof value === "string" ? value : "/";
  const cleaned = raw.slice(0, 200).replace(/[\u0000-\u001f]/g, "");
  return cleaned.startsWith("/") ? cleaned : "/";
}

/** طبقه‌بندی دامنه‌ی ارجاع‌دهنده به منبع ورودی */
function classifySource(referrerHost: string): string {
  if (!referrerHost) return "direct";
  const h = referrerHost.toLowerCase();
  if (h.includes("google.")) return "google";
  if (h.includes("bing.")) return "bing";
  if (h.includes("telegram.") || h.includes("t.me")) return "telegram";
  if (h.includes("instagram.")) return "instagram";
  if (h.includes("youtube.") || h.includes("youtu.be")) return "youtube";
  if (h.includes("twitter.") || h.includes("x.com")) return "twitter";
  if (h.includes("linkedin.")) return "linkedin";
  if (h.includes("whatsapp.")) return "whatsapp";
  if (h.includes("duckduckgo.")) return "duckduckgo";
  return "referral";
}

/**
 * POST /api/track — ثبت بازدید غنی‌شده (فاز ۴).
 * body: { path, ref?, v? } — v فقط برای حالت پالس زنده (heartbeat ۶۰ثانیه‌ای).
 * بدون PII: visitorId یک UUID تصادفی سمت کلاینت است، نه هویت کاربر.
 * NOTE: از insert ها صرف‌نظر نمی‌کنیم؛ بازدید هر مسیر مستقل ثبت می‌شود.
 */
export async function POST(request: Request) {
  try {
    // محافظت flood: endpoint عمومی است و بدون محدودیت، هر IP می‌تواند با
    // درخواست‌های مکرر دیتابیس را درگیر کند. پنجره‌ی سبک: حداکثر ۶۰ درخواست
    // در دقیقه برای هر IP — برای ترافیک واقعی انسانی به‌مراتب بیشتر از کافی است.
    const ip = rateLimitIpFromRequest(request);
    const rl = checkRateLimit(`track:${ip}`, 60, 60_000);
    if (!rl.allowed) {
      return NextResponse.json(
        { ok: false },
        { status: 429, headers: { "Retry-After": String(rl.retryAfterSeconds) } },
      );
    }

    const body = (await request.json().catch(() => ({}))) as {
      path?: string;
      ref?: string;
      v?: boolean; // beacon mode
      vid?: string; // visitor id (کلاینت آن را در localStorage نگه می‌دارد)
    };
    const path = safePath(body.path);
    if (path.startsWith("/admin")) return NextResponse.json({ ok: true });

    const { device, browser, os } = parseUserAgent(request.headers.get("user-agent") ?? "");
    const cfCountry = request.headers.get("cf-ipcountry");
    const cfCity = request.headers.get("cf-ipcity");
    const cookies = parseCookies(request);

    // visitorId: اولویت با بدنه‌ی درخواست (localStorage) سپس کوکی zvx_v
    const visitorId = safeVisitorId(body.vid) || safeVisitorId(cookies["zvx_v"]) || "";

    // --- حالت پالس زنده: فقط به‌روزرسانی/درج beacon، بدون رکورد بازدید جدید ---
    if (body.v && visitorId) {
      const existing = await db
        .select({ id: visitBeacons.id })
        .from(visitBeacons)
        .where(eq(visitBeacons.visitorId, visitorId))
        .limit(1);
      if (existing.length > 0) {
        await db
          .update(visitBeacons)
          .set({ lastSeenAt: new Date(), path })
          .where(eq(visitBeacons.id, existing[0].id));
      } else {
        // نسخه ۴.۰.۲ — سقف ساخت beacon تازه برای هر IP. قبلاً هر شناسه‌ی
        // دلخواه یک ردیف جدید می‌ساخت و شمارنده‌ی بازدیدکنندگان زنده با
        // درخواست‌های ساختگی قابل باد کردن بود (API4:2023).
        const beaconQuota = checkRateLimit(`track-beacon:${ip}`, 20, 60 * 60_000);
        if (!beaconQuota.allowed) return NextResponse.json({ ok: true });
        await db.insert(visitBeacons).values({ id: newId(), visitorId, path });
      }
      // پاک‌سازی سبک beaconهای قدیمی — این جدول فقط «آنلاین‌ها» را نگه می‌دارد
      // و رشد دائمی آن هیچ ارزش تحلیلی ندارد.
      if (Math.random() < 0.02) {
        await db
          .delete(visitBeacons)
          .where(lt(visitBeacons.lastSeenAt, new Date(Date.now() - 2 * 24 * 60 * 60_000)))
          .catch(() => undefined);
      }
      return NextResponse.json({ ok: true });
    }

    const refUrl = (body.ref ?? request.headers.get("referer") ?? "").slice(0, 500);
    let referrerHost = "";
    try {
      if (refUrl) referrerHost = new URL(refUrl).hostname || "";
    } catch {
      referrerHost = "";
    }
    // ارجاع هم‌دامنه‌ای یعنی ناوبری داخلی — منبع واقعی نیست
    const requestHost = request.headers.get("host") ?? "";
    if (referrerHost && (referrerHost === requestHost || referrerHost.endsWith(`.${requestHost}`))) {
      referrerHost = "";
    }

    const source = classifySource(referrerHost);

    await db.insert(siteVisits).values({
      id: newId(),
      path,
      visitorId: visitorId || null,
      referrerHost: referrerHost || null,
      source,
      device,
      browser,
      os,
      country: cfCountry || null,
      city: cfCity || null,
    });
    // کلاینت کوکی یک‌ساله را خودش ست می‌کند (بدون Set-Cookie تا کش نشود)

    // تازگی خلاصه‌ی روز جاری — fire-and-forget، درخواست را کند نمی‌کند
    void ensureFreshStats();

    return NextResponse.json({ ok: true });
  } catch {
    // ترکینگ هرگز نباید تجربه‌ی کاربر عادی سایت را خراب کند
    return NextResponse.json({ ok: false }, { status: 200 });
  }
}

