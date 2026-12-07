import { timingSafeEqual } from "node:crypto";
import { revalidatePath } from "next/cache";

import { internalRevalidateToken } from "@/lib/internal-revalidate-token";

/**
 * تازه‌سازی صفحات ایستا پس از بوت — نسخه ۲.۶
 *
 * چرا لازم است؟ HTML صفحات عمومی در build (بدون دیتابیس واقعی) با داده‌ی
 * fallback prerender می‌شود. این endpoint که فقط از خود سرور (instrumentation
 * بعد از Ready شدن) صدا زده می‌شود، revalidatePath همه‌ی صفحات عمومی را
 * می‌زند تا بازتولید پس‌زمینه‌ای با دیتابیس واقعی انجام شود.
 *
 * امنیت: علاوه بر چک IP (loopback/شبکه‌ی خصوصی)، هدر `x-internal-token`
 * باید با HMAC مشتق‌شده از AUTH_SECRET بخواند. چک IP تنها کافی نیست چون
 * اولین مقدار X-Forwarded-For پشت Reverse Proxy می‌تواند جعل شود؛ توکن
 * باعث می‌شود درخواست اینترنتی حتی با IP جعلی هم ۴۰۱ بگیرد.
 */

const PUBLIC_PATHS = ["/", "/platform", "/ideas", "/services", "/faq", "/contact", "/consultation", "/blog", "/login"];

/**
 * نرمال‌سازی هدرهای IP — نسخه ۲.۸.۴
 *
 * باگی که این را اضافه کرد: این endpoint از بدو تعریف (۲.۶) **همیشه ۴۰۳**
 * جواب می‌داد و تازه‌سازی ISR بعد از بوت هرگز انجام نمی‌شد. علت این بود که
 * Next.js برای هر درخواست ورودی خودش `x-forwarded-for` را از سوکتِ اتصال پر
 * می‌کند و روی ویندوز/لینوکس مقدارش به شکل **IPv4-mapped IPv6** یعنی
 * `::ffff:127.0.0.1` است، نه `127.0.0.1`. شرط قدیمی این فرمت را نمی‌شناخت،
 * پس حتی فراخوانی داخلیِ خود سرور هم رد می‌شد (تست عملی با curl هم تأیید کرد:
 * `::ffff:127.0.0.1` ⇒ 403 ولی `127.0.0.1` ⇒ ok).
 *
 * این تابع هر شکلی را که پروکسی/Next ممکن است بدهد به یک IP ساده تبدیل می‌کند.
 */
function normalizeIp(raw: string): string {
  let ip = raw.trim();
  if (!ip) return "";

  // 1) براکت‌دار IPv6 همراه پورت: [::1]:8080 ⇒ ::1
  if (ip.startsWith("[")) {
    const end = ip.indexOf("]");
    ip = end === -1 ? ip.slice(1) : ip.slice(1, end);
  } else if ((ip.match(/:/g) || []).length <= 1) {
    // 2) IPv4 (بدون پورت، یا با پورت): 127.0.0.1:3130 ⇒ 127.0.0.1
    //
    // شرط «حداکثر یک دونقطه» عمدی است: در IPv6 بدون براکت، دو دونقطه به بعد
    // همیشه بخشی از خود آدرس است نه پورت. اگر این شرط را نگذاریم، `::1`
    // به اشتباه `:` + پورت=1 تلقی می‌شود و به `:` تبدیل می‌گردد (باگی که
    // همین ماتریس تست عملی گرفت).
    const lastColon = ip.lastIndexOf(":");
    if (lastColon > 0 && /^\d+$/.test(ip.slice(lastColon + 1))) {
      ip = ip.slice(0, lastColon);
    }
  }

  // 3) IPv4-mapped IPv6 ⇒ خود IPv4 (شکلی که Next تولید می‌کند)
  const mapped = /^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/i.exec(ip);
  if (mapped) return mapped[1];

  return ip.toLowerCase();
}

/** آیا این IP از خود سرور یا شبکه‌ی داخلی است؟ */
function isLocalIp(ip: string): boolean {
  if (!ip) return false;
  // loopback: 127.0.0.0/8 و ::1 (و شکل کامل آن)
  if (ip === "::1" || ip === "0:0:0:0:0:0:0:1") return true;
  if (/^127\./.test(ip)) return true;
  // شبکه‌ی خصوصی RFC1918 — بازه‌های واقعی، نه هر چیزی که با 172. شروع شود
  if (/^10\./.test(ip)) return true;
  if (/^192\.168\./.test(ip)) return true;
  if (/^172\.(1[6-9]|2\d|3[01])\./.test(ip)) return true;
  return false;
}

export async function POST(request: Request) {
  // دفاع: فقط فراخوانی از خود سرور (loopback / شبکه داخلی داکر).
  //
  // نکته: قبلاً `ip === ""` هم «محلی» شمرده می‌شد. آن شاخه در عمل هرگز اجرا
  // نمی‌شد چون Next همیشه x-forwarded-for را پر می‌کند (تست عملی: درخواست بدون
  // هدر هم ۴۰۳ گرفت، یعنی ip خالی نبود) — پس فقط یک راه دور زدن بی‌استفاده بود
  // و حذفش امنیت را سخت‌تر می‌کند بدون هیچ ریسکی برای مسیر سالم.
  const rawIp =
    request.headers.get("x-forwarded-for")?.split(",")[0] ??
    request.headers.get("x-real-ip") ??
    "";
  const ip = normalizeIp(rawIp);

  if (!isLocalIp(ip)) {
    return Response.json({ ok: false, error: "forbidden" }, { status: 403 });
  }

  // لایه‌ی دوم و اصلی: توکن مشتق‌شده از AUTH_SECRET. چک IP تنها کافی نیست،
  // چون پشت Reverse Proxy مقدار اول X-Forwarded-For می‌تواند از سمت کلاینت
  // جعل شود. هیچ‌کدام از دو مقدار در پاسخ برگردانده نمی‌شوند.
  const expected = internalRevalidateToken();
  if (!expected) {
    return Response.json({ ok: false, error: "unconfigured" }, { status: 503 });
  }
  const provided = request.headers.get("x-internal-token") ?? "";
  const a = Buffer.from(expected);
  const b = Buffer.from(provided);
  if (a.length !== b.length || !timingSafeEqual(a, b)) {
    return Response.json({ ok: false, error: "unauthorized" }, { status: 401 });
  }

  for (const path of PUBLIC_PATHS) {
    try {
      revalidatePath(path);
    } catch {
      // بی‌ضرر — بازتولید ساعتی خودش جبران می‌کند
    }
  }
  return Response.json({ ok: true, revalidated: PUBLIC_PATHS.length });
}