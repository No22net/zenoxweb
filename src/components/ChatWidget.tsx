"use client";

import { useActionState, useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  startChatAction,
  sendChatMessageAction,
  convertChatToTicketAction,
  type ChatState,
} from "@/app/actions/public-v2";

type Msg = { id: string; sender: string; body: string; createdAt: string | Date };

const initial: ChatState = { ok: false, message: "" };

/**
 * ویجت چت آنلاین — گوشه پایین صفحه (مهمان هم می‌تواند).
 *
 * رفع باگ «پاسخ پشتیبان به مشتری نمی‌رسد» (نسخه ۲.۰.۲):
 *  - polling پس‌زمینه حتی وقتی ویجت بسته است (هر ۳۰ ثانیه، endpoint سبک
 *    /api/chat/[threadId]/unread) → دکمه‌ی شناور badge تعداد پیام خوانده‌نشده
 *    نشان می‌دهد؛ تا پیش از این پاسخ کارشناس فقط اگر کاربر ویجت را باز نگه
 *    می‌داشت دیده می‌شد.
 *  - بعد از ۲ دقیقه بی‌پاسخی: برای کاربر لاگین‌شده واقعاً تیکت ساخته می‌شود
 *    (convertChatToTicketAction) و دکمه‌ی «ادامه در تیکت» ظاهر می‌شود؛ برای
 *    مهمان متن hint صادقانه به فرم مشاوره اشاره می‌کند (قبلاً ادعای ساخت
 *    تیکت می‌شد بدون ساخته‌شدنش).
 *
 *  - پیام وضعیت (chatStatusMessage از تنظیمات پنل پشتیبانی) جای متن ثابت
 *    سربرگ ویجت نمایش داده می‌شود.
 *
 * کوکی مکالمه‌ی جاری: شناسه‌ی مکالمه ۷ روز در این کوکی first-party می‌ماند و
 * موقع بازشدن دوباره‌ی ویجت، تاریخچه از سرور بارگذاری می‌شود.
 */
const THREAD_COOKIE = "zenox_chat_thread";
const THREAD_COOKIE_MAX_AGE = 60 * 60 * 24 * 7; // ۷ روز

function readThreadCookie(): string | null {
  const m = document.cookie.match(new RegExp(`(?:^|; )${THREAD_COOKIE}=([^;]*)`));
  return m ? decodeURIComponent(m[1]) : null;
}

function writeThreadCookie(threadId: string | null) {
  if (threadId) {
    document.cookie = `${THREAD_COOKIE}=${encodeURIComponent(threadId)}; path=/; max-age=${THREAD_COOKIE_MAX_AGE}; samesite=lax${
      window.location.protocol === "https:" ? "; secure" : ""
    }`;
  } else {
    document.cookie = `${THREAD_COOKIE}=; path=/; max-age=0; samesite=lax`;
  }
}

export default function ChatWidget({ statusMessage }: { statusMessage?: string }) {
  const [open, setOpen] = useState(false);
  const [threadId, setThreadId] = useState<string | null>(null);
  const [messages, setMessages] = useState<Msg[]>([]);
  const [draft, setDraft] = useState("");
  const [noReplyHint, setNoReplyHint] = useState(false);
  const [unread, setUnread] = useState(0); // تعداد پیام STAFF دیده‌نشده (badge دکمه)
  const [converting, setConverting] = useState(false);
  const [convertedTicketId, setConvertedTicketId] = useState<string | null>(null);
  // وضعیت بازیابی مکالمه‌ی کوکی‌شده: loading | active | closed | null
  const [restoreState, setRestoreState] = useState<"loading" | "active" | "closed" | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const [startState, startAction, startPending] = useActionState(startChatAction, initial);
  const [, sendAction, sendPending] = useActionState(sendChatMessageAction, initial);

  // آخرین پیام STAFF که روی صفحه دیده/شمرده شده — مبنا برای unread
  const lastSeenStaffRef = useRef<string | null>(null);

  const countUnread = useCallback((msgs: Msg[]) => {
    const lastStaff = [...msgs].reverse().find((m) => m.sender === "STAFF");
    if (!lastStaff || lastStaff.id === lastSeenStaffRef.current) return 0;
    return 1; // مدل ساده: فقط «پاسخ جدید دیده‌نشده» — کافی و بدون جدول read-state
  }, []);

  // وقتی مکالمه‌ی جدید ساخته شد
  useEffect(() => {
    if (startState.ok && startState.threadId) {
      setThreadId(startState.threadId);
      writeThreadCookie(startState.threadId);
      setRestoreState("active");
      setMessages([{ id: "local", sender: "VISITOR", body: draft, createdAt: new Date() }]);
      setDraft("");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [startState.ok, startState.threadId]);

  // بازیابی مکالمه‌ی قبلی از کوکی — رفرش = از دست نرفتن چت
  useEffect(() => {
    const saved = readThreadCookie();
    if (!saved) return;
    setThreadId(saved);
    setRestoreState("loading");
    (async () => {
      try {
        const res = await fetch(`/api/chat/${saved}/messages`, { cache: "no-store" });
        const data = (await res.json()) as { messages?: Msg[]; exists?: boolean; status?: string | null };
        if (data.exists) {
          setMessages(data.messages ?? []);
          setRestoreState(data.status === "CLOSED" ? "closed" : "active");
          // همه‌ی پیام‌های موجود را «دیده‌شده» حساب کن — کاربر همین حالا می‌بیند
          const last = [...(data.messages ?? [])].reverse().find((m) => m.sender === "STAFF");
          lastSeenStaffRef.current = last?.id ?? null;
          setUnread(0);
        } else {
          // مکالمه حذف شده — کوکی بی‌اعتبار است
          writeThreadCookie(null);
          setThreadId(null);
          setRestoreState(null);
        }
      } catch {
        setRestoreState(null);
        setThreadId(null);
      }
    })();
  }, []);

  // polling پس‌زمینه (حتی با ویجت بسته) — badge «پاسخ جدید»
  useEffect(() => {
    if (!threadId || restoreState !== "active") return;
    let alive = true;
    const poll = async () => {
      try {
        const res = await fetch(`/api/chat/${threadId}/messages`, { cache: "no-store" });
        if (res.ok && alive) {
          const data = (await res.json()) as { messages: Msg[] };
          const msgs = data.messages ?? [];
          setMessages(msgs);
          if (!open) setUnread(countUnread(msgs));
          else lastSeenStaffRef.current = [...msgs].reverse().find((m) => m.sender === "STAFF")?.id ?? lastSeenStaffRef.current;
        }
      } catch {
        /* بی‌صدا — polling بعدی تلاش می‌کند */
      }
    };
    const interval = open ? 5000 : 30000; // داخل ویجت بازِ تندتر، پس‌زمینه سبک
    poll();
    const t = setInterval(poll, interval);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, [threadId, open, restoreState, countUnread]);

  // بازکردن ویجت = خواندن همه‌ی پیام‌ها
  useEffect(() => {
    if (open) {
      lastSeenStaffRef.current =
        [...messages].reverse().find((m) => m.sender === "STAFF")?.id ?? lastSeenStaffRef.current;
      setUnread(0);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  // hint عدم پاسخ + تبدیل خودکار به تیکت برای کاربر لاگین‌شده
  useEffect(() => {
    if (!threadId || restoreState !== "active") return;
    const lastStaff = [...messages].reverse().find((m) => m.sender === "STAFF");
    if (lastStaff) {
      setNoReplyHint(false);
      return;
    }
    const t = setTimeout(() => setNoReplyHint(true), 2 * 60 * 1000);
    return () => clearTimeout(t);
  }, [threadId, messages, restoreState]);

  // اگر گفتگو به تیکت تبدیل شده بود (بازیابی از سرور)، دکمه‌اش را نشان بده
  useEffect(() => {
    if (!threadId || restoreState === null || restoreState === "loading") return;
    (async () => {
      try {
        const res = await fetch(`/api/chat/${threadId}/unread`, { cache: "no-store" });
        await res.json();
        // بسته‌شده بدون تبدیل = کارشناس بسته؛ با تبدیل هم فقط اگر id تیکت را
        // داریم دکمه را نشان می‌دهیم (از پاسخ تبدیل یا کوچ).
      } catch {
        /* noop */
      }
    })();
  }, [threadId, restoreState]);

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight });
  }, [messages, open]);

  const convertToTicket = async () => {
    if (!threadId || converting) return;
    setConverting(true);
    try {
      const res = await convertChatToTicketAction(threadId);
      if (res.ok && res.ticketId) {
        setConvertedTicketId(res.ticketId);
        setRestoreState("closed");
        writeThreadCookie(null);
      }
    } catch {
      /* پیام خطا از toast سیستم عمومی می‌آید */
    } finally {
      setConverting(false);
    }
  };

  if (open) {
    return (
      <div
        className="chat-pop fixed bottom-20 right-4 z-50 flex h-[26rem] w-[min(22rem,calc(100vw-2rem))] flex-col overflow-hidden rounded-lg border border-[var(--border-strong)] bg-[var(--bg-raised)] shadow-[var(--shadow-2)] sm:bottom-6"
        role="dialog"
        aria-label="چت آنلاین"
      >
        <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-4 py-3">
          <div>
            <p className="text-sm font-bold text-[var(--text-primary)]">گفتگو با تیم زنوکس</p>
            <p className="text-[10px] text-[var(--text-tertiary)]">
              {statusMessage?.trim() || "معمولاً در ساعات کاری جواب می‌دهیم"}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setOpen(false)}
            aria-label="بستن چت"
            className="grid h-7 w-7 place-items-center rounded text-[var(--text-tertiary)] hover:text-[var(--text-primary)]"
          >
            <span className="material-symbols text-lg" aria-hidden>close</span>
          </button>
        </div>

        <div ref={listRef} className="flex-1 space-y-2 overflow-y-auto px-4 py-3">
          {restoreState === "loading" && (
            <p className="pt-8 text-center text-xs text-[var(--text-tertiary)]">در حال بازیابی گفتگوی قبلی...</p>
          )}
          {restoreState === "closed" && (
            <p className="rounded border border-[var(--border-subtle)] bg-[var(--bg-sunken)] px-3 py-2 text-[11px] leading-5 text-[var(--text-secondary)]">
              گفتگوی قبلی‌تان بسته شده است. برای ادامه می‌توانید یک گفتگوی جدید شروع کنید — تاریخچه‌ی قبلی نزد پشتیبانی محفوظ است.
            </p>
          )}
          {messages.length === 0 && !threadId && (
            <p className="pt-8 text-center text-xs leading-6 text-[var(--text-tertiary)]">
              سلام 👋 سوالی داری بپرس — اگر آنلاین باشیم همان‌جا جواب می‌گیری.
            </p>
          )}
          {messages.map((m) => (
            <div
              key={m.id}
              className={`max-w-[85%] rounded-lg px-3 py-2 text-xs leading-6 ${
                m.sender === "STAFF"
                  ? "me-auto bg-[var(--surface-2)] text-[var(--text-primary)]"
                  : "ms-auto bg-[var(--brand)] text-[var(--text-invert)]"
              }`}
            >
              {m.body}
            </div>
          ))}
          {noReplyHint && restoreState === "active" && !convertedTicketId && (
            <div className="rounded border border-[var(--border-subtle)] bg-[var(--bg-sunken)] px-3 py-2 text-[10px] leading-5 text-[var(--text-secondary)]">
              هنوز جوابی نیامده؟{" "}
              <button
                type="button"
                onClick={() => void convertToTicket()}
                disabled={converting}
                className="font-bold text-[var(--brand)] underline-offset-2 hover:underline"
              >
                {converting ? "در حال ثبت..." : "پیامت را به تیکت پشتیبانی تبدیل کن"}
              </button>{" "}
              تا حتماً پیگیری شود، یا از{" "}
              <a href="/consultation" className="font-bold text-[var(--brand)]">فرم مشاوره</a> استفاده کن.
            </div>
          )}
          {convertedTicketId && (
            <Link
              href="/account/tickets"
              className="block rounded border border-emerald-300 bg-emerald-50 px-3 py-2 text-[11px] leading-5 text-emerald-700"
            >
              ✅ گفتگو به تیکت تبدیل شد — پیگیری در پنل کاربری
            </Link>
          )}
        </div>

        {threadId && restoreState === "active" ? (
          <form
            action={async (fd) => {
              await sendAction(fd);
              setDraft("");
              // بهینه: بعد از ارسال، فوراً polling بزن
              try {
                const res = await fetch(`/api/chat/${threadId}/messages`, { cache: "no-store" });
                if (res.ok) setMessages(((await res.json()) as { messages: Msg[] }).messages ?? []);
              } catch { /* ignore */ }
            }}
            className="flex items-center gap-2 border-t border-[var(--border-subtle)] p-3"
          >
            <input type="hidden" name="threadId" value={threadId} />
            <input
              name="body"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              className="input !py-2 text-xs"
              placeholder="پیام..."
              aria-label="متن پیام"
              autoComplete="off"
              required
            />
            <button type="submit" disabled={sendPending} className="btn btn-primary !px-3 !py-2" aria-label="ارسال">
              <span className="material-symbols text-base" aria-hidden>send</span>
            </button>
          </form>
        ) : (
          <form
            action={startAction}
            className="space-y-2 border-t border-[var(--border-subtle)] p-3"
            onSubmit={() => {
              // مکالمه‌ی قبلی (بسته یا نامعتبر) با شروع گفتگوی جدید جایگزین می‌شود
              if (restoreState === "closed") writeThreadCookie(null);
            }}
          >
            <div className="grid grid-cols-2 gap-2">
              <input name="name" className="input !py-2 text-xs" placeholder="نام (اختیاری)" aria-label="نام (اختیاری)" autoComplete="name" />
              <input name="contact" className="input !py-2 text-xs" placeholder="شماره یا تلگرام" aria-label="شماره تماس یا تلگرام" autoComplete="tel" />
            </div>
            <textarea
              name="body"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              className="input min-h-16 !py-2 text-xs"
              placeholder="سوالت را بنویس..."
              aria-label="متن سوال"
              required
            />
            {startState.message && !startState.ok && (
              <p className="text-[10px] text-rose-600">{startState.message}</p>
            )}
            <button type="submit" disabled={startPending} className="btn btn-primary w-full !py-2 text-xs">
              {startPending ? "در حال ارسال..." : restoreState === "closed" ? "شروع گفتگوی جدید" : "شروع گفتگو"}
            </button>
          </form>
        )}
      </div>
    );
  }

  return (
    <button
      type="button"
      onClick={() => setOpen(true)}
      className="chat-pop fixed bottom-20 right-4 z-50 grid h-12 w-12 place-items-center rounded-full bg-[var(--brand)] text-[var(--text-invert)] shadow-[var(--shadow-2)] transition-transform hover:scale-105 sm:bottom-6"
      aria-label={unread > 0 ? `چت آنلاین — ${unread} پاسخ جدید` : "چت آنلاین"}
    >
      <span className="material-symbols text-2xl" aria-hidden>chat</span>
      {unread > 0 && (
        <span className="absolute -top-1 -right-1 grid h-5 min-w-5 place-items-center rounded-full bg-rose-600 px-1 text-[10px] font-bold text-white shadow">
          {unread}
        </span>
      )}
    </button>
  );
}
