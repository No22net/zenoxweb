/**
 * نسخه ۲.۱۰ — رنگ برند قابل‌کنترل از پنل تنظیمات.
 *
 * کل سایت روی متغیرهای CSS ساخته شده (`--brand`, `--brand-ink`, `--brand-soft`
 * در src/app/globals.css). این فایل تنها جای محاسبه‌ی مقادیر سفارشی مالک است:
 *  - `--brand`: همان رنگی که ادمین انتخاب می‌کند؛
 *  - `--brand-ink`: نسخه‌ی تیره‌تر (تم روشن) / روشن‌تر (تم تاریک) برای حالت
 *    hover و متن‌های تأکیدی؛
 *  - `--brand-soft`: همان رنگ با شفافیت کم برای پس‌زمینه‌های ملایم.
 *
 * ورودی نامعتبر (هر چیزی جز رنگ hex) بی‌صدا نادیده گرفته می‌شود؛ یعنی اگر
 * ادمین اشتباه تایپ کند، سایت همان رنگ پیش‌فرض خودش را نگه می‌دارد و هیچ‌وقت
 * یک مقدار خراب وارد CSS نمی‌شود.
 */

const HEX = /^#?(?:([0-9a-f]{3})|([0-9a-f]{6}))$/i;

type Rgb = { r: number; g: number; b: number };

/** نرمال‌سازی رنگ hex → «#rrggbb» یا null اگر نامعتبر باشد */
export function normalizeHexColor(value: unknown): string | null {
  const raw = String(value ?? "").trim();
  const m = raw.match(HEX);
  if (!m) return null;
  const hex = m[1]
    ? m[1]
        .split("")
        .map((c) => c + c)
        .join("")
    : m[2];
  return `#${hex.toLowerCase()}`;
}

function toRgb(hex: string): Rgb {
  return {
    r: parseInt(hex.slice(1, 3), 16),
    g: parseInt(hex.slice(3, 5), 16),
    b: parseInt(hex.slice(5, 7), 16),
  };
}

const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
const toHex = ({ r, g, b }: Rgb) =>
  `#${[r, g, b].map((c) => clamp(c).toString(16).padStart(2, "0")).join("")}`;

/** مخلوط‌کردن با سفید (amount مثبت) یا مشکی (amount منفی) — ۰ تا ۱ */
function shade(hex: string, amount: number): string {
  const { r, g, b } = toRgb(hex);
  const target = amount >= 0 ? 255 : 0;
  const t = Math.abs(amount);
  return toHex({
    r: r + (target - r) * t,
    g: g + (target - g) * t,
    b: b + (target - b) * t,
  });
}

/** همان رنگ با شفافیت دلخواه — برای `--brand-soft` */
function withAlpha(hex: string, alpha: number): string {
  const { r, g, b } = toRgb(hex);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

/**
 * ساخت CSS سفارشی برند (محتوای یک تگ <style>، بدون خود تگ). خروجی رشته‌ی
 * خالی است اگر هیچ رنگی تنظیم نشده باشد (یعنی سایت دقیقاً مثل قبل با مقادیر
 * globals.css کار می‌کند و هیچ بایتی به HTML اضافه نمی‌شود).
 *
 * انتخابگر تم تاریک در این پروژه `[data-theme="dark"]` است (نه media query)
 * — همان چیزی که `@custom-variant dark` در globals.css می‌شناسد.
 */
export function buildBrandStyleOverride(brandLight?: string | null, brandDark?: string | null): string {
  const light = normalizeHexColor(brandLight);
  const dark = normalizeHexColor(brandDark) ?? light;
  if (!light && !dark) return "";

  const parts: string[] = [];
  if (light) {
    parts.push(
      `:root{--brand:${light};--brand-ink:${shade(light, -0.14)};--brand-soft:${withAlpha(light, 0.08)};}`,
    );
  }
  if (dark) {
    parts.push(
      `[data-theme="dark"]{--brand:${dark};--brand-ink:${shade(dark, 0.16)};--brand-soft:${withAlpha(dark, 0.1)};}`,
    );
  }
  return parts.join("");
}