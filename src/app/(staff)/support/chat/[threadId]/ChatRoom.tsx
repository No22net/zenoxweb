"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { closeChatThreadAction } from "@/app/actions/public-v2";
import { convertChatToTicketAction } from "@/app/actions/public-v2";
import { toFa } from "@/lib/format";
import { emitError, emitPending, emitSuccess } from "@/lib/ui-feedback";

type Msg = { id: string; sender: string; body: string; createdAt: string | Date };

/**
 * اتاق گفتگو سمت کارشناس — polling هر ۵ ثانیه + ارسال پاسخ.
 * نسخه ۲.۰.۳: نوار اکشن کارشناس — بستن گفتگو (تسکش را تمام می‌کند) و
 * تبدیل گفتگو به تیکت پیگیری. تا پیش از این اکشن بستن سرور داشت ولی هیچ
 * دکمه‌ای در UI وجود نداشت (سوتی گزارش‌شده توسط مالک).
 */
export default function ChatRoom({
  threadId,
  initialMessages,
  threadStatus,
}: {
  threadId: string;
  initialMessages: Msg[];
  /** وضعیت فعلی گفتگو برای غیرفعال‌کردن اکشن‌ها وقتی بسته است */
  threadStatus?: string;
}) {
  const [messages, setMessages] = useState<Msg[]>(initialMessages);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [closed, setClosed] = useState(threadStatus === "CLOSED");
  const [banner, setBanner] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const listRef = useRef<HTMLDivElement>(null);
  const router = useRouter();

  useEffect(() => {
    let alive = true;
    const poll = async () => {
      try {
        const res = await fetch(`/api/chat/${threadId}/messages`, { cache: "no-store" });
        if (res.ok && alive) setMessages(((await res.json()) as { messages: Msg[] }).messages ?? []);
      } catch { /* ignore */ }
    };
    const t = setInterval(poll, 5000);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, [threadId]);

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight });
  }, [messages]);

  const send = async () => {
    const body = draft.trim();
    if (!body || sending) return;
    setSending(true);
    emitPending("در حال ارسال پاسخ...");
    try {
      // ارسال پیام کارشناس — از همان API عمومی با نشانگر STAFF استفاده
      // نمی‌کنیم؛ یک route محافظت‌شده اختصاصی دارد.
      const res = await fetch(`/api/support/chat/${threadId}/reply`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ body }),
      });
      if (res.ok) {
        setDraft("");
        emitSuccess("پاسخ ارسال شد.");
        const data = (await res.json()) as { messages?: Msg[] };
        if (data.messages) setMessages(data.messages);
      } else {
        emitError("ارسال پاسخ انجام نشد.");
      }
    } catch {
      emitError("ارسال پاسخ انجام نشد — اتصال را بررسی کنید.");
    } finally {
      setSending(false);
    }
  };

  /** بستن گفتگو — اکشن سرور؛ تسک متصل را DONE می‌کند و در لاگ فعالیت ثبت می‌شود. */
  const closeThread = () => {
    if (closed || isPending) return;
    if (!window.confirm("گفتگو بسته شود؟ تسکِ آن به «انجام شد» می‌رود و بازدیدکننده دیگر نمی‌تواند پیام بفرستد.")) return;
    emitPending("در حال بستن گفتگو...");
    startTransition(async () => {
      const fd = new FormData();
      fd.set("threadId", threadId);
      const result = await closeChatThreadAction({ ok: false, message: "" }, fd);
      if (result.ok) {
        setClosed(true);
        setBanner(result.message || "گفتگو بسته شد و تسک آن تمام شد.");
        emitSuccess("گفتگو بسته شد و تسک آن تمام شد.");
        router.refresh();
      } else {
        setBanner(result.message || "بستن گفتگو انجام نشد.");
        emitError(result.message || "بستن گفتگو انجام نشد.");
      }
    });
  };

  /** تبدیل گفتگو به تیکت — پیگیری بعدی داخل تیکت انجام می‌شود. */
  const convertToTicket = () => {
    if (isPending) return;
    emitPending("در حال تبدیل گفتگو به تیکت...");
    startTransition(async () => {
      const result = await convertChatToTicketAction(threadId);
      if (result.ok && result.ticketId) {
        emitSuccess("گفتگو به تیکت تبدیل شد.");
        setBanner(`گفتگو به تیکت تبدیل شد — در حال انتقال...`);
        router.push(`/support/tickets/${result.ticketId}`);
      } else {
        setBanner(result.message || "تبدیل گفتگو به تیکت ممکن نشد.");
        emitError(result.message || "تبدیل گفتگو به تیکت ممکن نشد.");
      }
    });
  };

  return (
    <div className="flex h-[32rem] flex-col overflow-hidden rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-raised)]">
      {/* نوار اکشن کارشناس */}
      <div className="flex items-center justify-between gap-2 border-b border-[var(--border-subtle)] px-3 py-2">
        <span className="flex items-center gap-1.5 text-[11px] font-bold text-[var(--text-secondary)]">
          <span
            className={`inline-block h-2 w-2 rounded-full ${closed ? "bg-rose-500" : "bg-emerald-500"}`}
            aria-hidden
          />
          {closed ? "گفتگو بسته است" : "گفتگوی باز"}
        </span>
        <div className="flex items-center gap-1.5">
          {!closed && (
            <>
              <button
                type="button"
                onClick={convertToTicket}
                disabled={isPending}
                className="rounded-lg border border-[var(--border-subtle)] px-2.5 py-1 text-[11px] font-bold text-[var(--text-secondary)] transition hover:bg-[var(--surface-hover)] disabled:opacity-50"
              >
                تبدیل به تیکت
              </button>
              <button
                type="button"
                onClick={closeThread}
                disabled={isPending}
                className="rounded-lg border border-rose-300 px-2.5 py-1 text-[11px] font-bold text-rose-600 transition hover:bg-rose-50 dark:border-rose-500/40 dark:text-rose-300 dark:hover:bg-rose-500/10 disabled:opacity-50"
              >
                {isPending ? "در حال انجام..." : "بستن گفتگو"}
              </button>
            </>
          )}
          {closed && (
            <span className="text-[10px] text-[var(--text-tertiary)]">برای پیگیری، از تیکت استفاده کنید</span>
          )}
        </div>
      </div>

      {banner && (
        <div className="border-b border-emerald-200 bg-emerald-50 px-3 py-2 text-[11px] font-bold text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300">
          {toFa(banner) === banner ? banner : banner}
        </div>
      )}

      <div ref={listRef} className="flex-1 space-y-2 overflow-y-auto p-4">
        {messages.map((m) => (
          <div
            key={m.id}
            className={`max-w-[80%] rounded-lg px-3 py-2 text-xs leading-6 ${
              m.sender === "STAFF"
                ? "ms-auto bg-[var(--brand)] text-[var(--text-invert)]"
                : "me-auto bg-[var(--surface-2)] text-[var(--primary, var(--text-primary))] text-[var(--text-primary)]"
            }`}
          >
            {m.body}
          </div>
        ))}
      </div>
      <div className="flex items-center gap-2 border-t border-[var(--border-subtle)] p-3">
        <input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              void send();
            }
          }}
          className="input !py-2 text-xs"
          placeholder={closed ? "گفتگو بسته است — ارسال پیام ممکن نیست" : "پاسخ..."}
          disabled={sending || closed}
        />
        <button
          type="button"
          onClick={() => void send()}
          disabled={sending || closed || !draft.trim()}
          className="btn btn-primary !px-3 !py-2"
          aria-label="ارسال پاسخ"
        >
          <span className="material-symbols text-base" aria-hidden>send</span>
        </button>
      </div>
    </div>
  );
}
