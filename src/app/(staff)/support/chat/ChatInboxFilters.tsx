"use client";

import { useRouter, usePathname, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";

/**
 * فیلتر اینباکس چت — چیپ‌های وضعیت با شمارشگر + جستجوی نام/راه‌تماس بازدیدکننده.
 * همه با query string و router.replace بدون از‌دست‌رفتن اسکرول.
 */

const STATUS_CHIPS: { key: string; label: string }[] = [
  { key: "", label: "همه" },
  { key: "OPEN", label: "در انتظار پاسخ" },
  { key: "ANSWERED", label: "پاسخ داده شد" },
  { key: "CLOSED", label: "بسته" },
];

export default function ChatInboxFilters({ counts }: { counts: Record<string, number> }) {
  const router = useRouter();
  const pathname = usePathname();
  const sp = useSearchParams();

  const status = sp.get("status") ?? "";
  const q = sp.get("q") ?? "";
  const [search, setSearch] = useState(q);
  useEffect(() => setSearch(q), [q]);

  const setParams = (pairs: Record<string, string>) => {
    const next = new URLSearchParams(sp.toString());
    for (const [k, v] of Object.entries(pairs)) {
      if (v) next.set(k, v);
      else next.delete(k);
    }
    const qs = next.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  };

  const total = (counts.OPEN ?? 0) + (counts.ANSWERED ?? 0) + (counts.CLOSED ?? 0);
  const hasFilter = Boolean(status || q);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-1.5">
        {STATUS_CHIPS.map((c) => {
          const n = c.key === "" ? total : (counts[c.key] ?? 0);
          const active = status === c.key;
          return (
            <button
              key={c.key || "all"}
              type="button"
              onClick={() => setParams({ status: c.key })}
              className={`rounded-full border px-3 py-1 text-[11px] font-bold transition ${
                active
                  ? "border-transparent bg-[var(--brand)] text-[var(--text-invert)]"
                  : "border-[var(--border-subtle)] bg-[var(--bg-raised)] text-[var(--text-secondary)] hover:border-[var(--border-strong)]"
              }`}
            >
              {c.label}
              <span className={`ms-1.5 ${active ? "opacity-80" : "text-[var(--text-tertiary)]"}`}>{n}</span>
            </button>
          );
        })}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            setParams({ q: search.trim() });
          }}
          className="flex items-center gap-1.5"
        >
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="جستجو در نام یا راه‌تماس بازدیدکننده..."
            aria-label="جستجوی گفتگو"
            className="w-60 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-raised)] px-3 py-1.5 text-xs text-[var(--text-primary)] outline-none focus:border-[var(--brand)]"
          />
          <button type="submit" className="btn btn-ghost px-3 py-1.5 text-xs">
            جستجو
          </button>
        </form>
        {hasFilter && (
          <button
            type="button"
            onClick={() => router.replace(pathname, { scroll: false })}
            className="text-[11px] font-bold text-rose-600 hover:underline dark:text-rose-400"
          >
            حذف فیلترها
          </button>
        )}
      </div>
    </div>
  );
}
