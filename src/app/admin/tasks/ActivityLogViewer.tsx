"use client";

import { useMemo, useState } from "react";
import { faDateTime } from "@/lib/format";
import { TASK_ACTIVITY_LABELS, TASK_STATUS_LABELS } from "@/lib/tasks-shared";
import type { TaskActivityLog } from "@/lib/tasks";

const PAGE_SIZE = 40;

export default function ActivityLogViewer({ logs }: { logs: TaskActivityLog[] }) {
  const [actionFilter, setActionFilter] = useState<string>("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);

  const filtered = useMemo(() => {
    return logs.filter((log) => {
      if (actionFilter && log.action !== actionFilter) return false;
      if (search) {
        const q = search.trim().toLowerCase();
        const haystack = `${log.actorName} ${log.note} ${log.taskId}`.toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [logs, actionFilter, search]);

  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const pageItems = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  return (
    <div className="glass card space-y-3 p-6">
      <div className="flex flex-wrap gap-2">
        <input
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setPage(1);
          }}
          placeholder="جستجو (نام ادمین، یادداشت، شناسه تسک)..."
          className="input max-w-xs"
        />
        <select
          value={actionFilter}
          onChange={(e) => {
            setActionFilter(e.target.value);
            setPage(1);
          }}
          className="input max-w-[220px]"
        >
          <option value="">همه اقدام‌ها</option>
          {Object.entries(TASK_ACTIVITY_LABELS).map(([key, label]) => (
            <option key={key} value={key}>
              {label}
            </option>
          ))}
        </select>
        <span className="mr-auto self-center text-[11px] text-[var(--text-tertiary)] dark:text-[var(--text-tertiary)]">{filtered.length} رکورد</span>
      </div>

      <div className="max-h-[560px] overflow-y-auto rounded-2xl bg-[#0d1117] p-4 font-mono text-[12px] leading-7 text-emerald-300">
        {pageItems.length === 0 && <p className="text-[var(--text-tertiary)]">رکوردی با این فیلتر یافت نشد.</p>}
        {pageItems.map((log) => (
          <div key={log.id} className="border-b border-white/5 /20 py-1.5 last:border-0">
            <span className="text-[var(--text-tertiary)]">[{faDateTime(log.createdAt)}]</span>{" "}
            <span className="text-cyan-300">{log.actorName || "سیستم"}</span>{" "}
            <span className="text-[var(--text-tertiary)] dark:text-[var(--text-tertiary)]">({log.actorRole})</span>{" "}
            <span className="text-amber-300">
              {TASK_ACTIVITY_LABELS[log.action as keyof typeof TASK_ACTIVITY_LABELS] ?? log.action}
            </span>{" "}
            <span className="text-[var(--text-tertiary)]">task:</span>{" "}
            <span className="text-[var(--text-secondary)]">{log.taskId.slice(0, 8)}</span>
            {log.fromStatus && log.toStatus && (
              <span className="text-[var(--text-tertiary)] dark:text-[var(--text-tertiary)]">
                {" "}
                {TASK_STATUS_LABELS[log.fromStatus as keyof typeof TASK_STATUS_LABELS] ?? log.fromStatus} →{" "}
                {TASK_STATUS_LABELS[log.toStatus as keyof typeof TASK_STATUS_LABELS] ?? log.toStatus}
              </span>
            )}
            {log.note && <div className="text-[var(--text-primary)]">↳ {log.note}</div>}
          </div>
        ))}
      </div>

      {pageCount > 1 && (
        <div className="flex items-center justify-center gap-2 text-xs">
          <button
            type="button"
            disabled={page <= 1}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            className="btn btn-ghost !py-1 !px-3 disabled:opacity-40"
          >
            قبلی
          </button>
          <span className="text-[var(--text-tertiary)]">
            صفحه {page} از {pageCount}
          </span>
          <button
            type="button"
            disabled={page >= pageCount}
            onClick={() => setPage((p) => Math.min(pageCount, p + 1))}
            className="btn btn-ghost !py-1 !px-3 disabled:opacity-40"
          >
            بعدی
          </button>
        </div>
      )}
    </div>
  );
}
