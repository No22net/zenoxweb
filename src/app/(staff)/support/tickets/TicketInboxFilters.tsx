"use client";

import { useRouter, usePathname, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";

/**
 * نوار فیلتر اینباکس تیکت‌ها — همه‌ی کنترل‌ها با query string (server-rendered)
 * و بدون رفرش کامل: router.replace با scroll:false تا جای اسکرول حفظ شود.
 * چیپ‌های وضعیت شمارشگر زنده دارند (از سرور می‌آید) تا بدون باز کردن صفحه
 * بدانید چند تیکت «بدون پاسخ» مانده است.
 */

const STATUS_CHIPS: { key: string; label: string }[] = [
  { key: "", label: "همه" },
  { key: "OPEN", label: "باز (در انتظار ما)" },
  { key: "ANSWERED", label: "پاسخ داده شده" },
  { key: "CLOSED", label: "بسته شده" },
];

const PRIORITIES: { key: string; label: string }[] = [
  { key: "", label: "هر اولویتی" },
  { key: "URGENT", label: "فوری" },
  { key: "HIGH", label: "بالا" },
  { key: "NORMAL", label: "عادی" },
  { key: "LOW", label: "کم" },
];

const SORTS: { key: string; label: string }[] = [
  { key: "newest", label: "آخرین فعالیت" },
  { key: "oldest", label: "قدیمی‌ترین" },
  { key: "priority", label: "اولویت‌محور" },
];

const INPUT_CLS =
  "rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-raised)] px-3 py-1.5 text-xs text-[var(--text-primary)] outline-none focus:border-[var(--brand)]";

export default function TicketInboxFilters({ counts }: { counts: Record<string, number> }) {
  const router = useRouter();
  const pathname = usePathname();
  const sp = useSearchParams();

  const status = sp.get("status") ?? "";
  const priority = sp.get("priority") ?? "";
  const sort = sp.get("sort") ?? "newest";
  const q = sp.get("q") ?? "";

  const [search, setSearch] = useState(q);
  // وقتی از بیرون (مثلا لینک میز کار) با q دیگری وارد شدیم، فیلد را همگام کن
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
  const activeFilters = Boolean(status || priority || q);

  return (
    <div className="space-y-3">
      {/* چیپ‌های وضعیت + شمارشگر */}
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

      {/* جستجو + اولویت + مرتب‌سازی */}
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
            placeholder="جستجو در موضوع یا نام مشتری..."
            className={`${INPUT_CLS} w-56`}
            aria-label="جستجوی تیکت"
          />
          <button type="submit" className="btn btn-ghost px-3 py-1.5 text-xs">
            جستجو
          </button>
          {q && (
            <button
              type="button"
              onClick={() => {
                setSearch("");
                setParams({ q: "" });
              }}
              className="text-[11px] font-bold text-[var(--brand)] hover:underline"
            >
              پاک کردن
            </button>
          )}
        </form>

        <select
          value={priority}
          onChange={(e) => setParams({ priority: e.target.value })}
          className={INPUT_CLS}
          aria-label="فیلتر اولویت"
        >
          {PRIORITIES.map((p) => (
            <option key={p.key || "any"} value={p.key}>
              {p.label}
            </option>
          ))}
        </select>

        <select
          value={sort}
          onChange={(e) => setParams({ sort: e.target.value })}
          className={INPUT_CLS}
          aria-label="مرتب‌سازی"
        >
          {SORTS.map((s) => (
            <option key={s.key} value={s.key}>
              مرتب: {s.label}
            </option>
          ))}
        </select>

        {activeFilters && (
          <button
            type="button"
            onClick={() => router.replace(pathname, { scroll: false })}
            className="text-[11px] font-bold text-rose-600 hover:underline dark:text-rose-400"
          >
            حذف همه‌ی فیلترها
          </button>
        )}
      </div>
    </div>
  );
}
