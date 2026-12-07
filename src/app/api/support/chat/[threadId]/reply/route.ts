import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { chatThreads, chatMessages } from "@/db/schema";
import { getCurrentUser, newId } from "@/lib/auth";
import { getChatMessages } from "@/lib/queries-v2";
import { notifyChatReply } from "@/lib/chat-notify";
import { claimTaskForSupportRef } from "@/lib/tasks";
import { auditLogInBackground } from "@/lib/audit";
import { isSameOriginRequest } from "@/lib/request-guard";
import { checkRateLimit } from "@/lib/rate-limit";

/**
 * پاسخ کارشناس به یک مکالمه چت.
 * دسترسی: SUPPORT / ADMIN / OWNER (سشن).
 */
export async function POST(
  req: Request,
  { params }: { params: Promise<{ threadId: string }> },
) {
  const user = await getCurrentUser();
  if (!user || !["SUPPORT", "ADMIN", "OWNER"].includes(user.role)) {
    return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  }

  // نسخه ۳.۲.۲ — این endpoint کوکی‌محور است و قبلاً هیچ بررسی Origin و هیچ
  // محدودیت نرخی نداشت؛ فقط SameSite=Lax مانع CSRF بود. حالا هر دو صریح‌اند.
  if (!isSameOriginRequest(req)) {
    return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  }
  const limit = checkRateLimit(`support-reply:${user.id}`, 60, 60_000);
  if (!limit.allowed) {
    return NextResponse.json(
      { error: "TOO_MANY_REQUESTS" },
      { status: 429, headers: { "retry-after": String(limit.retryAfterSeconds) } },
    );
  }

  const { threadId } = await params;
  const raw = await req.text().catch(() => "");
  if (raw.length > 8 * 1024) return NextResponse.json({ error: "PAYLOAD_TOO_LARGE" }, { status: 413 });
  let body: { body?: string } = {};
  try {
    body = raw ? (JSON.parse(raw) as { body?: string }) : {};
  } catch {
    return NextResponse.json({ error: "BAD_REQUEST" }, { status: 400 });
  }
  const text = (body.body ?? "").trim();
  if (!threadId || !text) return NextResponse.json({ error: "BAD_REQUEST" }, { status: 400 });
  if (text.length > 4000) return NextResponse.json({ error: "PAYLOAD_TOO_LARGE" }, { status: 413 });

  const rows = await db.select().from(chatThreads).where(eq(chatThreads.id, threadId)).limit(1);
  if (!rows[0]) return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });

  // گفتگوی بسته‌شده (با دکمه‌ی «بستن گفتگو» یا تبدیل به تیکت) دیگر پیام نمی‌پذیرد.
  if (rows[0].status === "CLOSED") {
    return NextResponse.json({ error: "CLOSED" }, { status: 409 });
  }

  await db.insert(chatMessages).values({ id: newId(), threadId, sender: "STAFF", body: text });
  await db
    .update(chatThreads)
    .set({ status: "ANSWERED", lastMessageAt: new Date() })
    .where(eq(chatThreads.id, threadId));

  // اتوماسیون (نسخه ۲.۰.۳): اولین پاسخ کارشناس، تسکِ گفتگو را برای او شروع می‌کند
  // + پاسخ در لاگ فعالیت ثبت می‌شود.
  void claimTaskForSupportRef({ chatRef: threadId, actorId: user.id });
  auditLogInBackground({
    actorId: user.id,
    actorName: user.name,
    action: "CHAT_REPLIED",
    entityType: "chat",
    entityId: threadId,
    details: { label: "پاسخ در چت آنلاین", preview: text.slice(0, 120) },
  });

  const messages = await getChatMessages(threadId);

  // اطلاع‌رسانی به بازدیدکننده (رفع باگ «پاسخ پشتیبان به مشتری نمی‌رسد»):
  // اگر مکالمه به حساب کاربری وصل است یا شماره/ایمیل معتبر دارد، پس از ثبت
  // پاسخ، پیامک/ایمیل اطلاع‌رسانی می‌رود تا مخاطب بداند پاسخ آمده (بدون این،
  // پاسخ فقط وقتی دیده می‌شد که خودش ویجت را باز نگه می‌داشت). شکست اطلاع‌
  // رسانی هرگز خود پاسخ را ناموفق نمی‌کند — fire-and-forget است.
  void notifyChatReply({
    threadId,
    userId: rows[0].userId,
    visitorContact: rows[0].visitorContact,
    staffName: user.name,
  });

  return NextResponse.json({ messages });
}
