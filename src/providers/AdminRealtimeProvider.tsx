"use client";

/**
 * Provider مرکزی Realtime پنل ادمین (فاز ۱).
 *
 * مسئولیت‌ها:
 * 1) QueryClientProvider تانک‌استک React Query (کل پنل از همین استفاده می‌کند)
 * 2) اتصال SSE به /api/admin/realtime با reconnect خودکار مرورگر
 * 3) در صورت قطعی SSE: fallback به polling هوشمند ۱۵ ثانیه‌ای
 * 4) invalidation خودکار queryها بر اساس رویداد (admin-events.ts)
 * 5) toast برای رویداد جدید + صدای اختیاری
 * 6) وضعیت اتصال (زنده/قطع/پولینگ) برای نمایش در NotificationCenter
 */

import { QueryClient, QueryClientProvider, useQueryClient } from "@tanstack/react-query";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";

import { playNotifySound } from "@/lib/admin-sound";
import { computeInvalidationKeys } from "@/lib/admin-events";
import { adminQueryKeys } from "@/lib/admin-query-keys";
import type { AdminEventPayload } from "@/lib/realtime";

export type ConnectionState = "connecting" | "live" | "polling";

type RealtimeContextValue = {
  connection: ConnectionState;
  soundEnabled: boolean;
  setSoundEnabled: (v: boolean) => void;
};

const RealtimeContext = createContext<RealtimeContextValue>({
  connection: "connecting",
  soundEnabled: true,
  setSoundEnabled: () => {},
});

export function useAdminRealtime(): RealtimeContextValue {
  return useContext(RealtimeContext);
}

// حداقل فاصله بین دو toast یکسان تا از شلوغی جلوگیری شود
const TOAST_MIN_GAP_MS = 1500;

function RealtimeEvents({ children }: { children: React.ReactNode }) {
  const queryClient = useQueryClient();
  const [connection, setConnection] = useState<ConnectionState>("connecting");
  const [soundEnabled, setSoundEnabledState] = useState(true);
  const [toasts, setToasts] = useState<{ id: string; title: string; body: string; link: string; type: string }[]>([]);
  const lastToastAt = useRef(0);
  const pollTimer = useRef<ReturnType<typeof setInterval> | null>(null);

  // بارگذاری تنظیم صدا (localStorage + هم‌گام با سرور در فاز تنظیمات)
  useEffect(() => {
    try {
      const saved = localStorage.getItem("admin_sound_enabled");
      if (saved !== null) setSoundEnabledState(saved === "1");
    } catch {
      /* private mode — بی‌اهمیت */
    }
  }, []);

  const setSoundEnabled = useCallback((v: boolean) => {
    setSoundEnabledState(v);
    try {
      localStorage.setItem("admin_sound_enabled", v ? "1" : "0");
    } catch {
      /* بی‌اهمیت */
    }
    // هم‌گام‌سازی با سرور — best-effort
    void fetch("/api/admin/prefs", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ soundEnabled: v }),
    }).catch(() => {});
  }, []);

  const pushToast = useCallback((event: AdminEventPayload) => {
    const now = Date.now();
    if (now - lastToastAt.current < TOAST_MIN_GAP_MS) return;
    lastToastAt.current = now;
    const toast = {
      id: event.id ?? String(now),
      title: event.title,
      body: event.body ?? "",
      link: event.link ?? "",
      type: event.type,
    };
    setToasts((prev) => [...prev.slice(-3), toast]);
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
      if (!event?.type) return;

      // ۱) invalidation خودکار queryهای مرتبط
      for (const key of computeInvalidationKeys(event.type)) {
        void queryClient.invalidateQueries({ queryKey: key as unknown[] });
      }
      // نسخه ۳.۱ — لیست/شمار اعلان‌ها برای **هر** رویداد باطل می‌شود.
      // قبلاً فقط کلید مجزای unreadCount باطل می‌شد و لیست اعلان‌ها تا رویداد
      // یادآوری کهنه می‌ماند (اعلان تازه زنگ می‌خورد ولی در پنل دیده نمی‌شد).
      void queryClient.invalidateQueries({ queryKey: adminQueryKeys.notificationsRoot });

      // ۲) toast + صدا
      pushToast(event);
      if (soundEnabled) playNotifySound();
    },
    [queryClient, pushToast, soundEnabled],
  );

  // --- اتصال SSE + fallback polling ---
  useEffect(() => {
    let es: EventSource | null = null;
    let disposed = false;
    let pollStarted = false;

    const startPolling = () => {
      if (pollStarted || disposed) return;
      pollStarted = true;
      setConnection("polling");
      // fallback: وقتی SSE در دسترس نیست، هر ۱۵ ثانیه unread count تازه می‌شود؛
      // invalidation کامل هم انجام می‌شود تا هیچ لیستی کهنه نماند.
      pollTimer.current = setInterval(() => {
        void queryClient.invalidateQueries({ queryKey: adminQueryKeys.notificationsRoot });
        // در حالت polling، داده‌های اصلی هم تازه می‌شوند (سبک — فقط queryهای mount شده رفرش می‌گیرند)
        void queryClient.invalidateQueries({ queryKey: ["admin-dashboard"] });
        void queryClient.invalidateQueries({ queryKey: adminQueryKeys.orders() });
        void queryClient.invalidateQueries({ queryKey: adminQueryKeys.tasks });
      }, 15_000);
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
      setConnection((c) => (c === "live" ? c : "connecting"));
      es = new EventSource("/api/admin/realtime");
      es.addEventListener("connected", () => {
        stopPolling();
        setConnection("live");
      });
      es.addEventListener("event", (e) => {
        stopPolling();
        setConnection("live");
        handleEvent((e as MessageEvent).data);
      });
      es.onerror = () => {
        // EventSource خودش reconnect می‌کند؛ اما اگر قطعی طولانی شد polling شروع می‌شود.
        setConnection("polling");
        startPolling();
      };
    };

    connect();

    // اگر تب hidden است، مرورگر ممکن است SSE را موقتا متوقف کند؛ موقع بازگشت
    // تب، همه‌چیز فوری تازه می‌شود.
    const onVisible = () => {
      if (document.visibilityState === "visible") {
        void queryClient.invalidateQueries({ queryKey: adminQueryKeys.notificationsRoot });
      }
    };
    document.addEventListener("visibilitychange", onVisible);

    return () => {
      disposed = true;
      stopPolling();
      document.removeEventListener("visibilitychange", onVisible);
      if (es) es.close();
    };
  }, [queryClient, handleEvent]);

  const ctxValue = useMemo(
    () => ({ connection, soundEnabled, setSoundEnabled }),
    [connection, soundEnabled, setSoundEnabled],
  );

  return (
    <RealtimeContext.Provider value={ctxValue}>
      {children}
      {/* --- Toasts --- */}
      <div className="pointer-events-none fixed bottom-4 left-4 z-[100] flex w-[min(92vw,360px)] flex-col gap-2">
        {toasts.map((t) => (
          <a
            key={t.id}
            href={t.link || "#"}
            className="glass card pointer-events-auto block border-r-4 border-emerald-400 p-3 shadow-lg transition hover:shadow-xl"
            onClick={() => setToasts((prev) => prev.filter((x) => x.id !== t.id))}
          >
            <div className="flex items-start gap-2">
              <span className="mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-full bg-emerald-100 text-emerald-700 dark:bg-emerald-900/50 dark:text-emerald-300">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                  <path d="M20 6L9 17l-5-5" />
                </svg>
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-bold text-[var(--text-primary)]">{t.title}</p>
                {t.body ? (
                  <p className="mt-0.5 line-clamp-2 text-xs text-[var(--text-secondary)]">{t.body}</p>
                ) : null}
              </div>
            </div>
          </a>
        ))}
      </div>
    </RealtimeContext.Provider>
  );
}

export function AdminRealtimeProvider({ children }: { children: React.ReactNode }) {
  // QueryClient باید در client component و بیرون رندر شرطی ساخته شود
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            // داده‌ها تا ۳۰ ثانیه fresh حساب می‌شوند؛ بعد فقط با invalidate دوباره
            // fetch می‌شوند. staleTime کوتاه اما صفر نیست تا رندرهای پشت‌سرهم
            // یک صفحه، fetch تکراری نسازند.
            staleTime: 30_000,
            // بدون retryهای طولانی — پنل ادمین است، خطا سریع دیده شود
            retry: 1,
            refetchOnWindowFocus: true,
          },
        },
      }),
  );

  return (
    <QueryClientProvider client={queryClient}>
      <RealtimeEvents>{children}</RealtimeEvents>
    </QueryClientProvider>
  );
}
