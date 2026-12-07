import Link from "next/link";
import { notFound } from "next/navigation";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { chatThreads } from "@/db/schema";
import { getChatMessages } from "@/lib/queries-v2";
import { ArrowLink } from "@/components/editorial";
import ChatRoom from "./ChatRoom";

export const dynamic = "force-dynamic";

type Params = Promise<{ threadId: string }>;

export default async function SupportChatThreadPage({ params }: { params: Params }) {
  const { threadId } = await params;
  const rows = await db.select().from(chatThreads).where(eq(chatThreads.id, threadId)).limit(1);
  const thread = rows[0];
  if (!thread) notFound();
  const messages = await getChatMessages(threadId);

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-3">
        <div>
          <p className="eyebrow">چت آنلاین</p>
          <h1 className="display mt-1 text-xl text-[var(--text-primary)]">{thread.visitorName}</h1>
          {thread.visitorContact && (
            <p className="mt-0.5 text-xs text-[var(--text-tertiary)]" dir="ltr">{thread.visitorContact}</p>
          )}
        </div>
        <ArrowLink href="/support/chat">همه گفتگوها</ArrowLink>
      </div>

      <ChatRoom threadId={threadId} initialMessages={messages} threadStatus={thread.status} />

      <p className="text-[11px] leading-6 text-[var(--text-tertiary)]">
        اگر گفتگو به درخواست رسمی تبدیل شد، از بخش «فاکتور و قرارداد» برایش پیش‌فاکتور صادر کنید یا از{" "}
        <Link href="/support/consultations" className="font-bold text-[var(--brand)]">درخواست‌های مشاوره</Link> پیگیری‌اش کنید.
      </p>
    </div>
  );
}
