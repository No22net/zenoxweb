import { NextResponse } from "next/server";
import { and, eq, gt, sql } from "drizzle-orm";
import { db } from "@/db";
import { chatMessages, chatThreads } from "@/db/schema";
import { getChatMessages } from "@/lib/queries-v2";
import { getCurrentUser } from "@/lib/auth";
import { checkRateLimit, clientIpFromRequest } from "@/lib/rate-limit";

/**
 * شمار پیام‌های خوانده‌نشده‌ی یک مکالمه از دید بازدیدکننده — برای badge دکمه‌ی
 * ویجت چت وقتی ویجت بسته است (رفع باگ «پاسخ پشتیبان به مشتری نمی‌رسد»: تا
 * پیش از این، پاسخ کارشناس فقط اگر کاربر تصادفاً ویجت را باز نگه می‌داشت
 * دیده می‌شد؛ حالا حتی با ویجت بسته، badge تعداد پیام جدید را نشان می‌دهد).
 *
 * امنیت (نسخه ۳.۲.۲): برای مکالمه‌ی وصل‌شده به حساب، فقط صاحب مکالمه.
 * مکالمه‌ی مهمان همان الگوی capability-token را دارد (threadId تصادفی).
 * خروجی فقط شمار و شناسه است، هیچ متن پیامی برنمی‌گردد.
 *
 * مصرف‌کردن: POST با { seenMessageId } — مرورگر آخرین پیام دیده‌شده را اعلام
 * می‌کند و پیام‌های STAFF بعد از آن «خوانده‌شده» حساب می‌شوند.
 *
 * نکته: همین بررسی مالکیت در GET و POST لازم است؛ بدون آن، شمارنده‌ی یک
 * مکالمه‌ی دیگر (و حتی وضعیت بسته‌بودن آن) قابل مشاهده بود.
 */
async function readableThread(threadId: string) {
  const rows = await db
    .select({ userId: chatThreads.userId, status: chatThreads.status })
    .from(chatThreads)
    .where(eq(chatThreads.id, threadId))
    .limit(1);
  const thread = rows[0];
  if (!thread) return null;
  if (thread.userId) {
    const user = await getCurrentUser();
    if (!user || user.id !== thread.userId) return null;
  }
  return thread;
}

const NO_STORE = { "cache-control": "no-store" } as const;

export async function GET(request: Request, { params }: { params: Promise<{ threadId: string }> }) {
  const { threadId } = await params;
  if (!threadId) {
    return NextResponse.json({ unread: 0, lastMessageId: null, closed: false }, { status: 400 });
  }

  const limit = checkRateLimit(`chat-unread:${clientIpFromRequest(request)}`, 120, 60_000);
  if (!limit.allowed) {
    return NextResponse.json(
      { unread: 0, lastMessageId: null, closed: false },
      { status: 429, headers: { ...NO_STORE, "retry-after": String(limit.retryAfterSeconds) } },
    );
  }

  try {
    const thread = await readableThread(threadId);
    if (!thread) {
      return NextResponse.json(
        { unread: 0, lastMessageId: null, closed: false },
        { status: 404, headers: NO_STORE },
      );
    }
    const msgs = await getChatMessages(threadId);
    const lastStaff = [...msgs].reverse().find((m) => m.sender === "STAFF");
    return NextResponse.json(
      {
        unread: lastStaff ? 1 : 0,
        lastMessageId: msgs[msgs.length - 1]?.id ?? null,
        lastStaffMessageId: lastStaff?.id ?? null,
        closed: thread.status === "CLOSED",
      },
      { headers: NO_STORE },
    );
  } catch {
    return NextResponse.json({ unread: 0, lastMessageId: null, closed: false }, { status: 200, headers: NO_STORE });
  }
}

/** اعلام «تا این پیام را دیدم» — خروجی سبک؛ پیام‌های بعد از seenMessageId شمرده می‌شوند. */
export async function POST(req: Request, { params }: { params: Promise<{ threadId: string }> }) {
  const { threadId } = await params;
  if (!threadId) return NextResponse.json({ unread: 0 }, { status: 400 });

  const limit = checkRateLimit(`chat-unread:${clientIpFromRequest(req)}`, 120, 60_000);
  if (!limit.allowed) {
    return NextResponse.json({ unread: 0 }, { status: 429, headers: { ...NO_STORE, "retry-after": String(limit.retryAfterSeconds) } });
  }

  try {
    // بدنه فقط یک شناسه است؛ سقف کوچک تا بدنه‌ی حجیم در حافظه خوانده نشود.
    const raw = await req.text();
    if (raw.length > 2048) return NextResponse.json({ unread: 0 }, { status: 413, headers: NO_STORE });
    const body = (raw ? JSON.parse(raw) : {}) as { seenMessageId?: string };
    const seenMessageId = typeof body.seenMessageId === "string" ? body.seenMessageId.slice(0, 64) : "";

    const thread = await readableThread(threadId);
    if (!thread) return NextResponse.json({ unread: 0 }, { status: 404, headers: NO_STORE });

    let unread = 0;
    if (seenMessageId) {
      const seen = await db
        .select({ createdAt: chatMessages.createdAt })
        .from(chatMessages)
        .where(and(eq(chatMessages.id, seenMessageId), eq(chatMessages.threadId, threadId)))
        .limit(1);
      if (seen[0]) {
        const after = await db
          .select({ c: sql<number>`count(*)::int` })
          .from(chatMessages)
          .where(
            and(
              eq(chatMessages.threadId, threadId),
              eq(chatMessages.sender, "STAFF"),
              gt(chatMessages.createdAt, seen[0].createdAt),
            ),
          );
        unread = after[0]?.c ?? 0;
        return NextResponse.json({ unread }, { headers: NO_STORE });
      }
    }
    // بدون seen معتبر: فقط پیام STAFF آخر را به‌عنوان خوانده‌نشده پیشنهاد بده
    const msgs = await getChatMessages(threadId);
    const lastStaff = [...msgs].reverse().find((m) => m.sender === "STAFF");
    unread = lastStaff ? 1 : 0;
    return NextResponse.json({ unread }, { headers: NO_STORE });
  } catch {
    return NextResponse.json({ unread: 0 }, { status: 200, headers: NO_STORE });
  }
}
