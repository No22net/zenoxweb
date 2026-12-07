"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useTransition } from "react";

/**
 * فیلترهای لاگ اطلاع‌رسانی — نسخه ۳.۱
 *
 * چرا کلاینتی شد؟ قبلاً این‌ها `<a href>` ساده بودند؛ هر کلیک = یک **لود کامل
 * صفحه**. چون صفحه `force-dynamic` است و قبلاً بلوک IMAP را هم در بدنه داشت،
 * هر فیلتر زدن یعنی انتظار چندثانیه‌ای و حس «قفل‌شدن» صفحه. حالا ناوبری
 * کلاینتی است (`router.push` با `scroll: false`)، حالت pending دارد و اسکرول
 * کاربر هم نمی‌پرد.
 */
const FILTERS: { label: string; status?: string; channel?: string }[] = [
  { label: "همه" },
  { label: "فقط ناموفق‌ها", status: "FAILED" },
  { label: "فقط پیامک", channel: "SMS" },
  { label: "فقط ایمیل", channel: "EMAIL" },
];

export default function NotificationFilters() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [pending, startTransition] = useTransition();

  const status = searchParams.get("status") ?? "";
  const channel = searchParams.get("channel") ?? "";

  const go = (next: { status?: string; channel?: string }) => {
    const params = new URLSearchParams();
    if (next.status) params.set("status", next.status);
    if (next.channel) params.set("channel", next.channel);
    const qs = params.toString();
    startTransition(() => {
      router.push(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
    });
  };

  return (
    <div className={`glass card flex flex-wrap gap-2 p-4 text-xs transition-opacity ${pending ? "opacity-60" : ""}`}>
      {FILTERS.map((f) => {
        const isActive = (f.status ?? "") === status && (f.channel ?? "") === channel;
        return (
          <button
            key={f.label}
            type="button"
            onClick={() => go({ status: f.status, channel: f.channel })}
            aria-pressed={isActive}
            disabled={pending && isActive}
            className={`btn ${isActive ? "btn-primary" : "btn-ghost"}`}
          >
            {f.label}
          </button>
        );
      })}
      {pending && <span className="self-center text-[11px] text-[var(--text-tertiary)]">در حال به‌روزرسانی…</span>}
    </div>
  );
}
