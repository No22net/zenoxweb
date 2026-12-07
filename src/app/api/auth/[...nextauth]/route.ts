import { handlers } from "@/auth";

/**
 * مسیرهای Auth.js — نسخه ۳.۶
 *
 * فقط جریان OAuth گوگل از این‌جا عبور می‌کند (signin/callback/session/csrf).
 * runtime عمداً nodejs است: callbackها به PostgreSQL (pg) دسترسی دارند و در
 * edge runtime کار نمی‌کنند.
 */
export const runtime = "nodejs";

export const { GET, POST } = handlers;
