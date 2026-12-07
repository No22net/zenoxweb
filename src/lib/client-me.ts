/**
 * هلپر مشترک سمت کلاینت برای «شخصی‌سازی کلاینتی» — نسخه ۲.۵.۱
 *
 * پوسته‌ی HTML صفحات عمومی دیگر نام/نقش کاربر ندارد (شرط کش‌پذیری عمومی)؛
 * Navbar، BottomNav و StaffGate بعد از هیدریشن هویت را از /api/me می‌خوانند.
 * این ماژول سه کار کوچک انجام می‌دهد:
 *
 * ۱) readUidHint — خواندن کوکی zenox_uid_hint (هش یک‌طرفه‌ی id کاربر که هنگام
 *    ورود ست می‌شود). حضور/تغییر آن یعنی لاگین/خروج جدید رخ داده؛ کلید کشِ
 *    پاسخ /api/me بر همین اساس است تا بعد از ورود/خروج بدون رفرش کامل هم
 *    درست شود (کلاینت با تغییر مسیر دوباره چک می‌کند).
 * ۲) fetchMe — یک promise به‌ازای هر hint نگه می‌دارد؛ یعنی چند کامپوننت
 *    (Navbar + BottomNav + StaffGate) در یک صفحه فقط «یک» درخواست شبکه
 *    می‌زنند، نه سه‌تا.
 * ۳) هر خطا = مهمان (null) — شخصی‌سازی هرگز نباید سایت را بشکند.
 *
 * فقط از کامپوننت‌های "use client" صدا زده می‌شود (document.cookie در SSR
 * وجود ندارد و readUidHint در سرور null برمی‌گرداند).
 */
export type MeUser = { name: string; role: string } | null;

const inflight = new Map<string, Promise<MeUser>>();

export function readUidHint(): string | null {
  if (typeof document === "undefined") return null;
  const m = document.cookie.match(/(?:^|; )zenox_uid_hint=([^;]*)/);
  return m ? decodeURIComponent(m[1]) : null;
}

export function fetchMe(hint: string | null): Promise<MeUser> {
  const key = hint ?? "";
  let p = inflight.get(key);
  if (!p) {
    p = fetch("/api/me", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : { user: null }))
      .then((d: { user?: MeUser }) => d.user ?? null)
      .catch(() => null);
    inflight.set(key, p);
  }
  return p;
}
