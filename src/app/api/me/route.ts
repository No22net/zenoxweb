import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";

/**
 * GET /api/me — نسخه ۲.۵.۱ (کش پوسته‌ی عمومی)
 *
 * تا پیش از این نسخه، نام و نقش کاربر لاگین‌شده مستقیماً داخل HTML سمت سرور
 * رندر می‌شد (Navbar/BottomNav). به همین دلیل هیچ HTML عمومی قابل کش‌شدن نبود
 * — ریسک «HTML کاربر A برای کاربر B» همه‌چیز را no-store نگه داشته بود.
 *
 * حالا HTML صفحات عمومی یک «پوسته‌ی بی‌طرف» است و هویت کاربر بعد از لود،
 * با همین endpoint سبک (بدون کش) خوانده می‌شود:
 *  - خروجی فقط نام نمایشی + نقش است (نه ایمیل/داده‌ی حساس) — همان چیزی که
 *    قبلاً هم داخل HTML عمومی رندر می‌شد.
 *  - هدر no-store صریح: هرگز در مرورگر/CDN کش نمی‌شود.
 *  - وقتی لاگین نیستیم user: null برمی‌گردد (کلاینت دکمه‌ی «ورود» می‌گذارد).
 */
export const dynamic = "force-dynamic";

export async function GET() {
  const user = await getCurrentUser().catch(() => null);
  return NextResponse.json(
    { user: user ? { name: user.name, role: user.role } : null },
    { headers: { "Cache-Control": "no-store" } },
  );
}
