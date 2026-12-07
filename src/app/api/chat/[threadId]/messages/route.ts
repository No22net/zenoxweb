import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { chatThreads } from "@/db/schema";
import { getChatMessages } from "@/lib/queries-v2";
import { getCurrentUser } from "@/lib/auth";
import { checkRateLimit, clientIpFromRequest } from "@/lib/rate-limit";

/**
 * پیام‌های یک مکالمه چت — برای polling ویجت.
 * امنیت: شناسه‌ی مکالمه یک رشته‌ی تصادفی (newId) است که فقط سازنده‌ی آن
 * (همان مرورگر) آن را می‌داند — الگوی capability token. هیچ داده‌ی حساس
 * دیگری این‌جا برگردانده نمی‌شود.
 *
 * فاز ۲.۰.۱: خروجی شامل exists و status هم هست تا ویجت بتواند تشخیص دهد
 * مکالمه‌ی ذخیره‌شده در کوکی هنوز معتبر است یا بسته/حذف شده (و به‌جای
 * ساختن بی‌صدا از یک مکالمه‌ی جدید، پیام مناسب نشان دهد).
 */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ threadId: string }> },
) {
  const { threadId } = await params;
  if (!threadId) return NextResponse.json({ messages: [], exists: false }, { status: 400 });

  // نسخه ۳.۲.۲ — این endpoint برای مهمان‌ها بدون احراز هویت باز است، پس
  // حداقل نرخ درخواست را محدود می‌کنیم تا کسی نتواند پشت سر هم شناسه‌ها را
  // بخواند/حدس بزند.
  const limit = checkRateLimit(`chat-read:${clientIpFromRequest(request)}`, 120, 60_000);
  const headers = { "cache-control": "no-store" };
  if (!limit.allowed) {
    return NextResponse.json(
      { messages: [], exists: false, status: null },
      { status: 429, headers: { ...headers, "retry-after": String(limit.retryAfterSeconds) } },
    );
  }

  try {
    const threadRows = await db
      .select({ userId: chatThreads.userId, status: chatThreads.status })
      .from(chatThreads)
      .where(eq(chatThreads.id, threadId))
      .limit(1);
    const thread = threadRows[0];
    if (!thread) return NextResponse.json({ messages: [], exists: false, status: null }, { headers });

    // نسخه ۳.۲.۲ — مکالمه‌ی وصل‌شده به حساب کاربری فقط برای همان کاربر.
    // پیش از این هر کسی با دانستن threadId (که ممکن است در لاگ/رفرر نشت کند)
    // کل تاریخچه‌ی مکالمه‌ی یک کاربر را می‌خواند. مکالمه‌ی مهمان (userId=null)
    // همان الگوی capability را دارد و با شناسه‌ی تصادفی باز می‌ماند.
    if (thread.userId) {
      const user = await getCurrentUser();
      if (!user || user.id !== thread.userId) {
        return NextResponse.json({ messages: [], exists: false, status: null }, { status: 404, headers });
      }
    }

    const messages = await getChatMessages(threadId);
    return NextResponse.json({ messages, exists: true, status: thread.status }, { headers });
  } catch {
    return NextResponse.json({ messages: [], exists: false, status: null }, { status: 200, headers });
  }
}
