"use client";

/**
 * مرکز اعلان‌های زنده‌ی پنل (نسخه ۳.۱ — بازنویسی کامل نمایش + منطق)
 *
 * ── باگ‌هایی که این بازنویسی برایشان انجام شد ──
 * ۱) «پنل می‌رود زیر بعضی قسمت‌ها»: پنل با `absolute z-50` داخل `aside` رندر
 *    می‌شد؛ چون `aside` هیچ z-index/stacking-context کنترل‌شده‌ای نداشت،
 *    خواهرهای بعدی (محتوای صفحه) رویش نقاشی می‌شدند. حالا پنل با **Portal به
 *    document.body** و `position: fixed` + `z-[130]` می‌آید و سایدبار هم
 *    `relative z-30` گرفته است.
 * ۲) «وقتی روی یک اکشن کلیک می‌کنی که برود به بخش خودش، قفل می‌شود»: کلیک روی
 *    اعلان با `<a href>` یک ناوبری کامل صفحه بود و هم‌زمان mark-read + دو
 *    refetch سنگین را وسط رفتن قطع می‌کرد. حالا ناوبری با `next/link` (کلاینتی،
 *    بدون لود کامل) و mark-read **خوش‌بینانه** روی کش React Query انجام می‌شود.
 * ۳) مرز viewport: پنل همیشه پایین باز می‌شد و در انتهای صفحه از کادر بیرون
 *    می‌زد. حالا موقعیت با اندازه‌ی واقعی دکمه محاسبه می‌شود، در صورت نبود
 *    فضا به **بالا** باز می‌شود، به لبه‌ی راست/چپ clamp می‌شود و در موبایل به
 *    شیت پایین‌صفحه با backdrop تبدیل می‌شود.
 * ۴) دو درخواست جدا برای badge و لیست ( یکی هم با pageSize=1 ) حذف شد؛ همان
 *    پاسخ لیست `unread` را هم برمی‌گرداند ⇒ نصف شدن درخواست‌های واقعی.
 * ۵) بستن با Escape و بازگشت فوکوس به دکمه + `aria-*` درست.
 */

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

import { useAdminRealtime } from "@/providers/AdminRealtimeProvider";
import { adminQueryKeys } from "@/lib/admin-query-keys";

type NotificationItem = {
  id: string;
  type: string;
  title: string;
  body: string;
  link: string;
  actorName: string;
  createdAt: string;
  readAt: string | null;
};

type NotificationPage = {
  items: NotificationItem[];
  total: number;
  unread: number;
  page: number;
  pageSize: number;
};

const TYPE_LABELS: Record<string, string> = {
  new_order: "سفارش جدید",
  order_status_changed: "تغییر وضعیت سفارش",
  new_payment: "پرداخت جدید",
  new_ticket: "تیکت جدید",
  new_ticket_message: "پاسخ جدید تیکت",
  new_user: "کاربر جدید",
  new_contact_message: "پیام تماس جدید",
  task_updated: "تغییر تسک",
  reminder_due: "یادآوری",
  lead_stage_changed: "تغییر مرحله سرنخ",
  // نسخه ۲.۰.۳ — رویدادهای پشتیبانی و CRM (نام‌ها دقیقا با lib/realtime.ts)
  consultation_new: "درخواست مشاوره",
  chat_new: "گفتگوی چت جدید",
  new_lead: "سرنخ جدید",
  invoice_paid: "پرداخت فاکتور",
  contract_approved: "تایید قرارداد",
};

const TYPE_COLORS: Record<string, string> = {
  new_order: "bg-sky-100 text-sky-700 dark:bg-sky-900/50 dark:text-sky-300",
  new_payment: "bg-emerald-100 text-emerald-700 dark:bg-emerald-900/50 dark:text-emerald-300",
  new_ticket: "bg-amber-100 text-amber-700 dark:bg-amber-900/50 dark:text-amber-300",
  new_ticket_message: "bg-amber-100 text-amber-700 dark:bg-amber-900/50 dark:text-amber-300",
  new_user: "bg-violet-100 text-violet-700 dark:bg-violet-900/50 dark:text-violet-300",
  new_contact_message: "bg-indigo-100 text-indigo-700 dark:bg-indigo-900/50 dark:text-indigo-300",
  task_updated: "bg-[var(--surface-2)] text-[var(--text-primary)]",
  reminder_due: "bg-rose-100 text-rose-700 dark:bg-rose-900/50 dark:text-rose-300",
  lead_stage_changed: "bg-teal-100 text-teal-700 dark:bg-teal-900/50 dark:text-teal-300",
  order_status_changed: "bg-sky-100 text-sky-700 dark:bg-sky-900/50 dark:text-sky-300",
  consultation_new: "bg-fuchsia-100 text-fuchsia-700 dark:bg-fuchsia-900/50 dark:text-fuchsia-300",
  chat_new: "bg-teal-100 text-teal-700 dark:bg-teal-900/50 dark:text-teal-300",
  invoice_paid: "bg-emerald-100 text-emerald-700 dark:bg-emerald-900/50 dark:text-emerald-300",
  contract_approved: "bg-emerald-100 text-emerald-700 dark:bg-emerald-900/50 dark:text-emerald-300",
  new_lead: "bg-teal-100 text-teal-700 dark:bg-teal-900/50 dark:text-teal-300",
};

const PAGE_SIZE = 12;
/** فاصله‌ی پنل از دکمه و از لبه‌های viewport */
const GAP = 8;
/** حداقل فضای لازم زیر دکمه تا پنل پایین باز شود (وگرنه به بالا می‌چرخد) */
const MIN_SPACE_BELOW = 300;

function toFa(n: number | string): string {
  return String(n).replace(/\d/g, (d) => "۰۱۲۳۴۵۶۷۸۹"[Number(d)]);
}

function relativeTime(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  const m = Math.floor(diff / 60_000);
  if (m < 1) return "همین حالا";
  if (m < 60) return `${toFa(m)} دقیقه پیش`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${toFa(h)} ساعت پیش`;
  const d = Math.floor(h / 24);
  if (d < 30) return `${toFa(d)} روز پیش`;
  return new Intl.DateTimeFormat("fa-IR", { dateStyle: "short" }).format(new Date(iso));
}

/** موقعیت محاسبه‌شده‌ی پنل — از دکمه و مرزهای viewport مشتق می‌شود. */
type PanelStyle = {
  position: "fixed";
  top?: number;
  bottom?: number;
  right?: number;
  left?: number;
  width: number;
  maxHeight: number;
  isSheet: boolean;
};

export default function NotificationCenter() {
  const { connection, soundEnabled, setSoundEnabled } = useAdminRealtime();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [page, setPage] = useState(1);
  const [style, setStyle] = useState<PanelStyle | null>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  const q = useQuery({
    queryKey: adminQueryKeys.notifications(page),
    queryFn: async (): Promise<NotificationPage> => {
      const res = await fetch(`/api/admin/notifications?page=${page}&pageSize=${PAGE_SIZE}`);
      if (!res.ok) throw new Error("failed");
      return res.json();
    },
  });

  // بجاژ از دو درخواست قبلی: همان پاسخ لیست، شمارِ خوانده‌نشده را هم دارد.
  // (کلید `admin-notifications` با SSE و پولینگ Provider باطل می‌شود.)
  const unread = q.data?.unread ?? 0;
  const items = q.data?.items ?? [];
  const total = q.data?.total ?? 0;

  /**
   * mark-read خوش‌بینانه: کش React Query بلافاصله آپدیت می‌شود (هم ردیف، هم
   * شمارِ badge) و درخواست شبکه در پس‌زمینه می‌رود. اگر شکست بخورد، کش
   * باطل می‌شود و سرور حقیقت را برمی‌گرداند — یعنی UI هرگز در دروغ نمی‌ماند.
   */
  const markRead = useMutation({
    mutationFn: async (id: string | null) => {
      const res = await fetch("/api/admin/notifications/read", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(id ? { id } : { all: true }),
        // اگر کاربر هم‌زمان صفحه را ببندد/رفرش کند، درخواست abort نشود
        keepalive: true,
      });
      if (!res.ok) throw new Error("failed");
      return res.json();
    },
    onError: () => {
      void queryClient.invalidateQueries({ queryKey: adminQueryKeys.notificationsRoot });
    },
  });

  const applyReadOptimistically = useCallback(
    (id: string | null) => {
      queryClient.setQueriesData<NotificationPage>(
        { queryKey: adminQueryKeys.notificationsRoot },
        (old) => {
          if (!old) return old;
          if (id === null) {
            return {
              ...old,
              unread: 0,
              items: old.items.map((n) => (n.readAt ? n : { ...n, readAt: new Date().toISOString() })),
            };
          }
          const target = old.items.find((n) => n.id === id);
          if (!target || target.readAt) return old;
          return {
            ...old,
            unread: Math.max(0, old.unread - 1),
            items: old.items.map((n) => (n.id === id ? { ...n, readAt: new Date().toISOString() } : n)),
          };
        },
      );
    },
    [queryClient],
  );

  /** محاسبه‌ی موقعیت پنل از روی مستطیل واقعی دکمه (RTL-aware + clamp). */
  const reposition = useCallback(() => {
    const trigger = triggerRef.current;
    if (!trigger || typeof window === "undefined") return;
    const rect = trigger.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const isSheet = vw < 640;

    if (isSheet) {
      setStyle({
        position: "fixed",
        isSheet: true,
        left: GAP,
        right: GAP,
        bottom: GAP,
        width: vw - GAP * 2,
        maxHeight: Math.round(vh * 0.7),
      });
      return;
    }

    const width = Math.min(380, vw - GAP * 2);
    // در RTL لبه‌ی راست دکمه لنگر است؛ بعد به داخل viewport clamp می‌شود.
    let right = vw - rect.right;
    right = Math.min(Math.max(right, GAP), Math.max(GAP, vw - width - GAP));

    const spaceBelow = vh - rect.bottom - GAP * 2;
    const spaceAbove = rect.top - GAP * 2;
    const openUp = spaceBelow < MIN_SPACE_BELOW && spaceAbove > spaceBelow;

    setStyle(
      openUp
        ? {
            position: "fixed",
            isSheet: false,
            bottom: Math.round(vh - rect.top + GAP),
            right: Math.round(right),
            width,
            maxHeight: Math.max(200, Math.round(Math.min(spaceAbove, vh * 0.7))),
          }
        : {
            position: "fixed",
            isSheet: false,
            top: Math.round(rect.bottom + GAP),
            right: Math.round(right),
            width,
            maxHeight: Math.max(200, Math.round(Math.min(spaceBelow, vh * 0.7))),
          },
    );
  }, []);

  useLayoutEffect(() => {
    if (!open) return;
    reposition();
  }, [open, reposition]);

  // با اسکرول (هر ظرفی) و تغییر اندازه، پنل جای دکمه را دنبال می‌کند.
  useEffect(() => {
    if (!open) return;
    const onChange = () => reposition();
    window.addEventListener("scroll", onChange, { capture: true, passive: true });
    window.addEventListener("resize", onChange);
    return () => {
      window.removeEventListener("scroll", onChange, { capture: true });
      window.removeEventListener("resize", onChange);
    };
  }, [open, reposition]);

  // بستن با کلیک بیرون — پنل پورتال شده است، پس باید هم trigger و هم panel
  // چک شوند (قبلاً چون پنل داخل همان ref بود این تفاوت معنا نداشت).
  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent | TouchEvent) => {
      const target = e.target as Node | null;
      if (!target) return;
      if (panelRef.current?.contains(target) || triggerRef.current?.contains(target)) return;
      setOpen(false);
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("touchstart", onPointerDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("touchstart", onPointerDown);
    };
  }, [open]);

  // بستن با Escape + بازگشت فوکوس به دکمه (دسترس‌پذیری کیبورد)
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);

  // صفحه‌ی لیست هنگام بسته‌شدن به ۱ برمی‌گردد تا دفعه‌ی بعد از ابتدا باز شود.
  useEffect(() => {
    if (!open) setPage(1);
  }, [open]);

  const toggleOpen = () => {
    setOpen((v) => {
      const next = !v;
      if (next) {
        setPage(1);
        // داده‌ی کهنه نشان ندهیم: با باز شدن، لیست تازه می‌شود.
        void queryClient.invalidateQueries({ queryKey: adminQueryKeys.notificationsRoot });
      }
      return next;
    });
  };

  const closeAndFocusTrigger = () => {
    setOpen(false);
    triggerRef.current?.focus();
  };

  const panel =
    open && style ? (
      <>
        {/* backdrop فقط در موبایل (شیت پایین‌صفحه) */}
        {style.isSheet && (
          <div
            className="fixed inset-0 z-[129] bg-black/40"
            aria-hidden
            onClick={closeAndFocusTrigger}
          />
        )}
        <div
          ref={panelRef}
          role="dialog"
          aria-label="اعلان‌ها"
          tabIndex={-1}
          style={{
            position: style.position,
            top: style.top,
            bottom: style.bottom,
            right: style.right,
            left: style.left,
            width: style.width,
            maxHeight: style.maxHeight,
          }}
          className="glass card z-[130] flex flex-col overflow-hidden shadow-xl outline-none"
        >
          <div className="flex shrink-0 items-center justify-between border-b border-[var(--border-subtle)] px-4 py-3">
            <div>
              <p className="text-sm font-extrabold text-[var(--text-primary)]">اعلان‌ها</p>
              <div className="mt-0.5 flex items-center gap-2 text-[11px]">
                <span
                  className={`inline-block h-1.5 w-1.5 rounded-full ${connection === "live" ? "bg-emerald-500" : connection === "polling" ? "bg-amber-500" : "bg-[var(--text-tertiary)]"}`}
                />
                <span className="text-[var(--text-tertiary)]">
                  {connection === "live" ? "اتصال زنده" : connection === "polling" ? "حالت پولینگ" : "در حال اتصال"}
                </span>
              </div>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setSoundEnabled(!soundEnabled)}
                className="grid h-8 w-8 place-items-center rounded-lg bg-[var(--surface-2)]/70 text-[var(--text-secondary)] transition hover:bg-[var(--surface-hover)]"
                aria-label={soundEnabled ? "قطع صدا" : "وصل صدا"}
                title={soundEnabled ? "صدا روشن است" : "صدا خاموش است"}
              >
                {soundEnabled ? (
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <path d="M11 5L6 9H2v6h4l5 4V5z" />
                    <path d="M15.5 8.5a5 5 0 0 1 0 7" />
                  </svg>
                ) : (
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <path d="M11 5L6 9H2v6h4l5 4V5z" />
                    <line x1="23" y1="9" x2="17" y2="15" />
                    <line x1="17" y1="9" x2="23" y2="15" />
                  </svg>
                )}
              </button>
              <button
                type="button"
                onClick={() => {
                  if (unread === 0) return;
                  // خوش‌بینانه: badge فوراً صفر می‌شود، درخواست در پس‌زمینه می‌رود.
                  applyReadOptimistically(null);
                  markRead.mutate(null);
                }}
                className="rounded-lg bg-[var(--surface-2)]/70 px-2.5 py-1.5 text-[11px] font-bold text-[var(--text-secondary)] transition hover:bg-[var(--surface-hover)] disabled:opacity-50"
                disabled={unread === 0}
              >
                خواندن همه
              </button>
            </div>
          </div>

          {/* لیست: تنها ناحیه‌ی اسکرول داخلی پنل (overscroll-contain تا اسکرول
              به صفحه‌ی زیر نشت نکند) */}
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
            {q.isLoading ? (
              <div className="space-y-2 p-4">
                {[0, 1, 2].map((i) => (
                  <div key={i} className="h-14 animate-pulse rounded-xl bg-[var(--surface-2)]/60" />
                ))}
              </div>
            ) : q.isError ? (
              <div className="p-8 text-center">
                <p className="text-sm font-bold text-[var(--text-primary)]">بارگذاری اعلان‌ها ناموفق بود</p>
                <p className="mt-1 text-xs text-[var(--text-tertiary)]">اتصال را بررسی کنید یا دوباره تلاش کنید.</p>
                <button type="button" onClick={() => void q.refetch()} className="btn btn-ghost mt-3 text-xs">
                  تلاش مجدد
                </button>
              </div>
            ) : items.length > 0 ? (
              <ul className="divide-y divide-[var(--border-subtle)]">
                {items.map((n) => (
                  <li key={n.id}>
                    {/* ناوبری کلاینتی (Link) — لود کامل صفحه ندارد؛ mark-read هم
                        خوش‌بینانه و از قبل ثبت شده است. */}
                    <Link
                      href={n.link || "/admin/notifications"}
                      onClick={() => {
                        if (!n.readAt) {
                          applyReadOptimistically(n.id);
                          markRead.mutate(n.id);
                        }
                        setOpen(false);
                      }}
                      className={`block px-4 py-3 transition hover:bg-[var(--surface-hover)]/60 ${!n.readAt ? "bg-sky-50/60 dark:bg-sky-900/10" : ""}`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className={`rounded-md px-1.5 py-0.5 text-[10px] font-bold ${TYPE_COLORS[n.type] ?? TYPE_COLORS.task_updated}`}>
                          {TYPE_LABELS[n.type] ?? n.type}
                        </span>
                        <span className="text-[10px] text-[var(--text-tertiary)]">{relativeTime(n.createdAt)}</span>
                      </div>
                      <p className="mt-1 text-[13px] font-bold text-[var(--text-primary)]">{n.title}</p>
                      {n.body ? <p className="mt-0.5 line-clamp-2 text-xs text-[var(--text-secondary)]">{n.body}</p> : null}
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <div className="p-8 text-center">
                <p className="text-sm font-bold text-[var(--text-primary)]">اعلانی وجود ندارد</p>
                <p className="mt-1 text-xs text-[var(--text-tertiary)]">
                  رویدادهای مهم (سفارش، پرداخت، تیکت و...) همین‌جا زنده نمایش داده می‌شوند.
                </p>
              </div>
            )}
          </div>

          {total > PAGE_SIZE && (
            <div className="flex shrink-0 items-center justify-between border-t border-[var(--border-subtle)] px-4 py-2">
              <button
                type="button"
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                disabled={page === 1}
                className="rounded-lg px-2 py-1 text-xs font-bold text-[var(--brand)] disabled:opacity-40 dark:text-indigo-400"
              >
                قبلی
              </button>
              <span className="text-[11px] text-[var(--text-tertiary)]">
                صفحه {toFa(page)} از {toFa(Math.max(1, Math.ceil(total / PAGE_SIZE)))}
              </span>
              <button
                type="button"
                onClick={() => setPage((p) => p + 1)}
                disabled={page * PAGE_SIZE >= total}
                className="rounded-lg px-2 py-1 text-xs font-bold text-[var(--brand)] disabled:opacity-40 dark:text-indigo-400"
              >
                بعدی
              </button>
            </div>
          )}
        </div>
      </>
    ) : null;

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        onClick={toggleOpen}
        className="glass card relative grid h-10 w-10 place-items-center rounded-full transition hover:shadow-md"
        aria-label="اعلان‌ها"
        aria-haspopup="dialog"
        aria-expanded={open}
      >
        {/* آیکون زنگ — inline SVG سبک بدون وابستگی آیکون‌گراف */}
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="text-[var(--text-primary)]">
          <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
          <path d="M13.73 21a2 2 0 0 1-3.46 0" />
        </svg>
        {unread > 0 && (
          <span className="absolute -top-1 -left-1 grid min-w-[18px] place-items-center rounded-full bg-rose-500 px-1 text-[10px] font-black text-white">
            {toFa(unread > 99 ? "99+" : unread)}
          </span>
        )}
      </button>
      {/* پورتال به body: پنل از هر stacking-context/overflow والد (سایدبار) آزاد
          می‌شود و همیشه روی محتوا می‌نشیند. */}
      {typeof document !== "undefined" && panel ? createPortal(panel, document.body) : null}
    </>
  );
}
