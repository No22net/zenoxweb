/**
 * گاردهای مشترک route handler ها — نسخه ۳.۲.۲
 *
 * چرا لازم شد: Server Action ها به‌طور پیش‌فرض توسط Next در برابر CSRF
 * (بررسی Origin/Host) محافظت می‌شوند، اما route handler های معمولی چنین
 * محافظی ندارند. تا پیش از این، امنیت مسیرهای حساسِ کوکی‌محور (بازیابی
 * بک‌آپ، آپلودها، خواندن اعلان) فقط به `SameSite=Lax` کوکی سشن وابسته بود —
 * اگر روزی همان‌سایت زیردامنه‌ی آلوده داشته باشد یا تنظیم SameSite عوض شود،
 * این درخواست‌ها از دامنه‌ی دیگر قابل ارسال می‌شوند.
 *
 * این فایل یک بررسی same-origin سبک و بدون وابستگی می‌دهد که در هر mutation
 * کوکی‌محور صدا زده می‌شود. مقایسه روی host انجام می‌شود (نه origin کامل)
 * چون پشت reverse proxy، پروتکل داخلی ممکن است http و دامنه‌ی عمومی https
 * باشد. هاست‌های مورد قبول: دامنه‌ی تنظیم‌شده‌ی سایت، `x-forwarded-host` و
 * `host` خود درخواست.
 */

function hostOf(value: string): string {
  try {
    return new URL(value).host.toLowerCase();
  } catch {
    return "";
  }
}

/**
 * hostهای مجاز — بازنویسی نسخه ۴.۰.۲ (اصلاح امنیتی)
 *
 * نسخه‌ی قبل `host` و `x-forwarded-host` خود درخواست را هم به مجموعه‌ی مجاز
 * اضافه می‌کرد. نتیجه این بود که بررسی در عمل به «Origin == Host» تنزل می‌کرد
 * و اگر درخواست با Host جعلی (مثلاً دامنه‌ای که DNS آن به همین سرور اشاره
 * می‌کند) برسد، گارد same-origin عبور می‌داد. حالا فقط دامنه‌های پیکربندی‌شده
 * (`NEXT_PUBLIC_SITE_URL`/`AUTH_URL`/`ALLOWED_ORIGIN_HOSTS`)، نسخه‌ی `www` هر
 * کدام، و loopback مجازند؛ هیچ مقداری از خود درخواست به allow-list اضافه
 * نمی‌شود.
 *
 * loopback همیشه مجاز است چون مرورگر با Origin دامنه‌ی واقعی نمی‌تواند برای
 * آن درخواست بفرستد و تست محلی داکر/توسعه به آن نیاز دارد.
 */
const LOOPBACK_HOSTNAMES = new Set(["localhost", "127.0.0.1", "[::1]"]);

/** ورودی ENV ممکن است بدون پروتکل باشد (`example.com`)؛ hostOf به scheme نیاز دارد. */
function withScheme(value: string): string {
  const v = value.trim();
  if (!v) return "";
  return /^[a-z][a-z0-9+.-]*:\/\//i.test(v) ? v : `https://${v}`;
}

/**
 * نسخه ۴.۰.۲ — دامنه و نسخه‌ی www آن هر دو مجازند.
 *
 * چرا: مرورگری که سایت را روی `www.zenoxweb.ir` باز کرده، `Origin` را همان
 * `www` می‌فرستد. اگر فقط دامنه‌ی بدون www در allow-list باشد، گزارش خطا و
 * آپلودها روی www خطای ۴۰۳ می‌گیرند (حتی اگر لبه فعلاً www را ۳۰۱ کند، یک
 * قاعده‌ی CDN نباید تنها خط دفاع باشد). اپ دامنه‌ی لیترال/IP را www نمی‌کند.
 */
function withWwwVariants(host: string): string[] {
  if (!host) return [];
  // IPv6 یا `host:port`: نسخه‌ی www ندارد (دامنه‌ی واقعی روی پورت استاندارد
  // می‌آید، پس همان host کافی است).
  if (host.includes(":") || /^\d{1,3}(\.\d{1,3}){3}$/.test(host)) return [host];
  const base = host.startsWith("www.") ? host.slice(4) : host;
  return [base, `www.${base}`];
}

function configuredHosts(): Set<string> {
  const hosts = new Set<string>();
  const sources = [
    process.env.NEXT_PUBLIC_SITE_URL,
    process.env.AUTH_URL,
    // دامنه‌های اضافی (مثلاً دامنه‌ی کوتاه یا دامنه‌ی قدیمی) — با کاما جدا شوند.
    ...(process.env.ALLOWED_ORIGIN_HOSTS ?? "").split(","),
  ];
  for (const value of sources) {
    const host = hostOf(withScheme(value ?? ""));
    if (!host) continue;
    for (const variant of withWwwVariants(host)) hosts.add(variant);
  }
  return hosts;
}

function isAllowedHost(value: string): boolean {
  const host = hostOf(value);
  if (!host) return false;
  if (configuredHosts().has(host)) return true;

  // حذف پورت برای مقایسه‌ی loopback: 127.0.0.1:3000 / [::1]:3000
  const hostname = host.replace(/:\d+$/, "");
  return LOOPBACK_HOSTNAMES.has(hostname);
}

/**
 * آیا این درخواست از همان origin سایت آمده است؟
 *
 * برای درخواست‌های mutation (POST/PUT/PATCH/DELETE) اگر هیچ Origin/Referer
 * قابل‌اعتمادی نباشد، پاسخ `false` است (fail closed). مرورگرها برای
 * درخواست‌های cross-origin همیشه Origin می‌فرستند؛ نبودنِ آن یعنی درخواست
 * از یک کلاینت غیرمرورگری آمده و باید صریحاً مجاز شود، نه به‌صورت پیش‌فرض.
 */
export function isSameOriginRequest(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (origin) {
    // Origin: null یعنی iframe sandbox/فایل محلی — هرگز مجاز نیست.
    if (origin === "null") return false;
    return isAllowedHost(origin);
  }

  const referer = request.headers.get("referer");
  if (referer) return isAllowedHost(referer);

  return false;
}

/**
 * خواندن بدنه‌ی JSON با سقف بایت — برای endpointهایی که بدنه‌شان چند فیلد
 * کوچک است. `request.json()` خام هیچ سقفی ندارد و بدنه‌ی چندمگابایتی را
 * کامل در حافظه می‌خواند.
 */
export async function readJsonBody<T>(
  request: Request,
  maxBytes = 8 * 1024,
): Promise<{ ok: true; data: T } | { ok: false; tooLarge: boolean }> {
  const declared = Number(request.headers.get("content-length") ?? "0");
  if (Number.isFinite(declared) && declared > maxBytes) {
    return { ok: false, tooLarge: true };
  }
  const text = await request.text().catch(() => "");
  if (text.length > maxBytes) return { ok: false, tooLarge: true };
  try {
    return { ok: true, data: (text ? JSON.parse(text) : {}) as T };
  } catch {
    return { ok: true, data: {} as T };
  }
}
