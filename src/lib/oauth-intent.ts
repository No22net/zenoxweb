import { cookies, headers } from "next/headers";
import { createToken, readToken } from "@/lib/auth";

/**
 * «کوکی قصد» برای اتصال گوگل — نسخه ۳.۶
 *
 * چرا لازم است؟ یک callback گوگل به‌تنهایی نمی‌گوید کاربر می‌خواهد «وارد شود»
 * یا «گوگل را به حساب فعلی‌اش وصل کند». اگر این را از روی وجود کوکی سشن حدس
 * بزنیم، هر کاربری که همین حالا لاگین است و روی «ورود با گوگل» می‌زند (مثلاً
 * برای ورود به حساب دیگری) به‌اشتباه به حساب فعلی وصل می‌شود.
 *
 * راه‌حل: دکمه‌ی «اتصال گوگل» قبل از رفتن به گوگل یک توکن کوتاه‌عمر امضاشده
 * (۱۰ دقیقه، HMAC با AUTH_SECRET) در کوکی httpOnly می‌گذارد که فقط شامل
 * `sub` کاربر جاری است. در callback، اتصال تنها وقتی انجام می‌شود که این
 * کوکی معتبر باشد و sub با سشن فعلی یکی باشد. بعد از مصرف، کوکی حذف می‌شود.
 */
export const OAUTH_INTENT_COOKIE = "zenox_oauth_intent";
const INTENT_TTL_DAYS = 10 / 1440; // ۱۰ دقیقه

export async function setOAuthConnectIntent(userId: string): Promise<void> {
  const store = await cookies();
  // همان استثنای host محلی که کوکی سشن دارد: در Docker با production اما
  // http://localhost، کوکی Secure عملاً ارسال نمی‌شد و اتصال گوگل با پیام
  // «نشست منقضی شد» شکست می‌خورد.
  const host = (await headers()).get("host") ?? "";
  const localHost = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i.test(host);
  const secure = process.env.NODE_ENV === "production" && !localHost;
  store.set(OAUTH_INTENT_COOKIE, createToken({ sub: userId, purpose: "oauth-connect" }, INTENT_TTL_DAYS), {
    httpOnly: true,
    sameSite: "lax",
    secure,
    path: "/",
    maxAge: 600,
  });
}

/** شناسه‌ی کاربرِ قصدکننده، یا null اگر کوکی نبود/معتبر نبود. */
export async function readOAuthIntent(): Promise<string | null> {
  try {
    const token = (await cookies()).get(OAUTH_INTENT_COOKIE)?.value;
    if (!token) return null;
    const payload = readToken(token);
    if (payload?.purpose !== "oauth-connect") return null;
    return typeof payload.sub === "string" ? payload.sub : null;
  } catch {
    return null;
  }
}

export async function clearOAuthIntent(): Promise<void> {
  try {
    (await cookies()).delete(OAUTH_INTENT_COOKIE);
  } catch {
    // پاک‌نشدن کوکی امنیت را به‌هم نمی‌زند: توکن ۱۰ دقیقه‌ای است و در همان
    // callback مصرف/بی‌اعتبار می‌شود.
  }
}
