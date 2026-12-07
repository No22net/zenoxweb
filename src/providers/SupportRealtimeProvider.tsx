"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { AdminEventPayload } from "@/lib/realtime";

/**
 * Provider زنده‌ی پنل پشتیبانی — نسخه ۲.۵ (تصمیم مالک: «بخش پشتیبانی کاملاً
 * پویا بشه تا هر اتفاقی افتاد فوراً دیده بشه و نیاز به رفرش نباشه»).
 *
 * پنل ادمین از قبل React Query + invalidation بر اساس رویداد SSE دارد؛ اما
 * صفحات پشتیبانی Server Component اند و داده را مستقیم از دیتابیس می‌خوانند.
 * این provider به همان endpoint متمرکز /api/admin/realtime (که نقش SUPPORT
 * هم مجازش کرده) گوش می‌دهد و روی هر رویداد مرتبط، یک router.refresh()
 * دیبانس‌شده صدا می‌زند — یعنی داده‌ی سرور تازه می‌شود بدون رفرش کامل صفحه
 * و بدون از دست رفتن state/اسکرول/فرم باز.
 *
 * - حداقل فاصله بین refreshها: ۱.۵ ثانیه (چند رویداد هم‌زمان = یک refresh).
 * - فقط وقتی تب در پیش‌زمینه است refresh می‌زند (روی بازگشت به تب، فوری).
 * - fallback: اگر SSE قطع شود، پولینگ ۳۰ ثانیه‌ای (LivePollerهای صفحات هم
 *   مستقل باقی می‌مانند) — بعد از وصل‌شدن دوباره، یک refresh فوری می‌زنیم
 *   تا هیچ رویدادی که در قطعی از دست رفته جبران شود.
 * - toast سبک رویداد جدید (بدون صدا — تصمیم مالک فقط برای نمایش).
 */

const REFRESH_MIN_GAP_MS = 1500;
const FALLBACK_POLL_MS = 30_000;

/** رویدادهایی که برای پنل پشتیبانی مهم‌اند (بقیه نادیده گرفته می‌شوند). */
const RELEVANT_TYPES = new Set([
  "new_order",
  "order_status_changed",
  "new_payment",
  "new_ticket",
  "new_ticket_message",
  "new_user",
  "new_contact_message",
  "task_updated",
  "lead_stage_changed",
  "new_lead",
  "consultation_new",
  "chat_new",
  "invoice_paid",
  "contract_approved",
]);

type ToastItem = { id: string; title: string; body: string };

export default function SupportRealtimeProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const [connection, setConnection] = useState<"connecting" | "live" | "polling">("connecting");
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const lastRefreshAt = useRef(0);
  const refreshTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pollTimer = useRef<ReturnType<typeof setInterval> | null>(null);

  const scheduleRefresh = useCallback(() => {
    const now = Date.now();
    const elapsed = now - lastRefreshAt.current;
    const run = () => {
      lastRefreshAt.current = Date.now();
      router.refresh();
    };
    if (elapsed >= REFRESH_MIN_GAP_MS) {
      run();
    } else {
      // دیبانس: رویدادهای هم‌زمان به یک refresh تبدیل می‌شوند
      if (refreshTimer.current) clearTimeout(refreshTimer.current);
      refreshTimer.current = setTimeout(run, REFRESH_MIN_GAP_MS - elapsed);
    }
  }, [router]);

  const pushToast = useCallback((event: AdminEventPayload) => {
    const toast = { id: event.id || String(Date.now()), title: event.title, body: event.body ?? "" };
    setToasts((prev) => [...prev.slice(-2), toast]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== toast.id));
    }, 6000);
  }, []);

  const handleEvent = useCallback(
    (raw: unknown) => {
      let event: AdminEventPayload;
      try {
        event = (typeof raw === "string" ? JSON.parse(raw) : raw) as AdminEventPayload;
      } catch {
        return;
      }
      if (!event?.type || !RELEVANT_TYPES.has(event.type)) return;
      scheduleRefresh();
      pushToast(event);
    },
    [scheduleRefresh, pushToast],
  );

  useEffect(() => {
    let es: EventSource | null = null;
    let disposed = false;
    let pollStarted = false;

    const startPolling = () => {
      if (pollStarted || disposed) return;
      pollStarted = true;
      setConnection("polling");
      pollTimer.current = setInterval(() => {
        if (document.visibilityState === "visible") scheduleRefresh();
      }, FALLBACK_POLL_MS);
    };

    const stopPolling = () => {
      if (pollTimer.current) {
        clearInterval(pollTimer.current);
        pollTimer.current = null;
      }
      pollStarted = false;
    };

    const connect = () => {
      if (disposed) return;
      es = new EventSource("/api/admin/realtime");
      es.addEventListener("connected", () => {
        stopPolling();
        setConnection("live");
        // بعد از هر اتصال موفق (اولین یا بعد از قطعی) یک refresh فوری تا
        // چیزی که در قطعی از دست رفته جبران شود.
        scheduleRefresh();
      });
      es.addEventListener("event", (e) => {
        stopPolling();
        setConnection("live");
        handleEvent((e as MessageEvent).data);
      });
      es.onerror = () => {
        setConnection("polling");
        startPolling();
        // EventSource خودش reconnect می‌کند؛ اگر اتصال برقرار شد رویداد
        // «connected» دوباره می‌آید و polling متوقف می‌شود.
      };
    };

    connect();

    const onVisible = () => {
      if (document.visibilityState === "visible") scheduleRefresh();
    };
    document.addEventListener("visibilitychange", onVisible);

    return () => {
      disposed = true;
      stopPolling();
      if (refreshTimer.current) clearTimeout(refreshTimer.current);
      document.removeEventListener("visibilitychange", onVisible);
      if (es) es.close();
    };
  }, [handleEvent, scheduleRefresh]);

  return (
    <>
      {children}
      {/* نشانگر وضعیت اتصال — گوشه‌ی پایین چپ، نامرئی وقتی زنده است */}
      {connection !== "live" && (
        <div
          className="fixed bottom-4 left-4 z-[90] flex items-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-raised)] px-3 py-1.5 text-[10px] font-bold text-[var(--text-tertiary)] shadow-sm"
          role="status"
        >
          <span className={`inline-block h-1.5 w-1.5 rounded-full ${connection === "polling" ? "bg-amber-500" : "bg-[var(--text-tertiary)]"}`} aria-hidden />
          {connection === "polling" ? "اتصال زنده قطع است — حالت پولینگ" : "در حال اتصال زنده..."}
        </div>
      )}
      {/* toast رویدادهای جدید */}
      <div className="pointer-events-none fixed bottom-4 right-4 z-[105] flex w-[min(92vw,340px)] flex-col gap-2">
        {toasts.map((t) => (
          <div
            key={t.id}
            className="glass card pointer-events-auto border-r-4 border-emerald-400 p-3 shadow-lg"
            role="status"
          >
            <div className="flex items-start gap-2">
              <span className="mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-full bg-emerald-100 text-sm font-black text-emerald-700 dark:bg-emerald-900/50 dark:text-emerald-300">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                  <path d="M20 6L9 17l-5-5" />
                </svg>
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-[13px] font-bold text-[var(--text-primary)]">{t.title}</p>
                {t.body ? <p className="mt-0.5 line-clamp-2 text-xs text-[var(--text-secondary)]">{t.body}</p> : null}
              </div>
            </div>
          </div>
        ))}
      </div>
    </>
  );
}
