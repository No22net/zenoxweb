"use client";

import { useState } from "react";

import { faDateTime } from "@/lib/format";

type InboxMessage = {
  uid: number;
  from: string;
  subject: string;
  text: string;
  date: string | null;
  isSeen: boolean;
};

type State =
  | { kind: "idle" }
  | { kind: "loading" }
  | { kind: "not-configured" }
  | { kind: "error"; message: string }
  | { kind: "ready"; messages: InboxMessage[] };

/**
 * پیش‌نمایش صندوق ورودی — نسخه ۳.۱ (کلاینتی و درخواستی)
 *
 * قبلاً این بخش یک Server Component بود که موقع **رندر صفحه** به IMAP وصل
 * می‌شد؛ هر بازدید و هر `router.refresh()` بعد از اکشن‌ها منتظر آن می‌ماند و
 * صفحه حس «قفل‌شدن» می‌داد. حالا بارگذاری فقط با کلیک کاربر و یک‌بار انجام
 * می‌شود (سمت سرور هم ۶۰ ثانیه کش می‌شود) و خودِ صفحه فوراً تعاملی است.
 */
export default function InboxPanel() {
  const [state, setState] = useState<State>({ kind: "idle" });

  const load = async () => {
    setState({ kind: "loading" });
    try {
      const res = await fetch("/api/admin/inbox", { cache: "no-store" });
      if (!res.ok) {
        setState({ kind: "error", message: "دسترسی به صندوق ایمیل ممکن نشد." });
        return;
      }
      const data = (await res.json()) as {
        ok: boolean;
        configured?: boolean;
        messages?: InboxMessage[];
        error?: string;
      };
      if (data.configured === false) {
        setState({ kind: "not-configured" });
        return;
      }
      if (!data.ok) {
        setState({ kind: "error", message: data.error ?? "اتصال به صندوق ایمیل ناموفق بود." });
        return;
      }
      setState({ kind: "ready", messages: data.messages ?? [] });
    } catch {
      setState({ kind: "error", message: "خطا در ارتباط با سرور." });
    }
  };

  if (state.kind === "idle") {
    return (
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" onClick={() => void load()} className="btn btn-ghost text-xs">
          دریافت ایمیل‌های جدید
        </button>
        <p className="text-[11px] leading-5 text-[var(--text-tertiary)]">
          این بخش به‌صورت درخواستی از سرور IMAP خوانده می‌شود تا سرعت خودِ این صفحه پایین نیاید.
        </p>
      </div>
    );
  }

  if (state.kind === "loading") {
    return (
      <div className="space-y-2" aria-busy>
        {[0, 1, 2].map((i) => (
          <div key={i} className="h-14 animate-pulse rounded-xl bg-[var(--surface-2)]/60" />
        ))}
        <p className="text-xs text-[var(--text-tertiary)]">در حال اتصال به صندوق ایمیل...</p>
      </div>
    );
  }

  if (state.kind === "not-configured") {
    return (
      <div className="rounded-xl bg-amber-50 p-4 text-xs leading-6 text-amber-800 dark:bg-amber-500/10 dark:text-amber-300">
        هنوز اطلاعات اتصال IMAP در سرور تنظیم نشده است (متغیرهای{" "}
        <code dir="ltr">IMAP_HOST</code>, <code dir="ltr">IMAP_USER</code>,{" "}
        <code dir="ltr">IMAP_PASS</code> در فایل <code dir="ltr">.env</code>). ارسال ایمیل از
        سایت مستقل از این تنظیمات کار می‌کند.
      </div>
    );
  }

  if (state.kind === "error") {
    return (
      <div className="space-y-2">
        <div className="rounded-xl bg-rose-50 p-4 text-xs leading-6 text-rose-700 dark:bg-rose-500/10 dark:text-rose-300">
          {state.message}
        </div>
        <button type="button" onClick={() => void load()} className="btn btn-ghost text-xs">
          تلاش مجدد
        </button>
      </div>
    );
  }

  if (state.messages.length === 0) {
    return <p className="text-xs text-[var(--text-tertiary)]">صندوق ورودی خالی است.</p>;
  }

  return (
    <div className="space-y-2">
      {state.messages.map((m) => (
        <details key={m.uid} className="rounded-xl bg-[var(--glass-soft-bg)] p-3">
          <summary className="flex cursor-pointer flex-wrap items-center justify-between gap-2 text-xs">
            <span className="flex items-center gap-2">
              {!m.isSeen && (
                <span className="rounded-full bg-indigo-100 px-2 py-0.5 text-[10px] font-bold text-[var(--brand)] dark:bg-indigo-500/15">
                  خوانده‌نشده
                </span>
              )}
              <span className="font-bold text-[var(--text-primary)]">{m.subject}</span>
            </span>
            <span className="text-[var(--text-tertiary)]">{faDateTime(m.date)}</span>
          </summary>
          <p className="mt-2 font-mono text-[11px] text-[var(--text-tertiary)]" dir="ltr">
            {m.from}
          </p>
          <p className="mt-2 whitespace-pre-line text-xs leading-6 text-[var(--text-primary)]">
            {m.text || "(بدون متن قابل نمایش)"}
          </p>
        </details>
      ))}
    </div>
  );
}
