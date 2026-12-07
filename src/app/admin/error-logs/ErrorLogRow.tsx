"use client";

import { useState, useTransition } from "react";
import { faDateTime } from "@/lib/format";
import { resendErrorToTelegramAction } from "@/app/actions/admin";

type Log = {
  id: string;
  message: string;
  stack: string;
  digest: string;
  source: string;
  severity: string;
  path: string;
  method: string;
  statusCode: number | null;
  userRole: string;
  userName: string;
  ip: string;
  userAgent: string;
  deviceLabel: string;
  context: unknown;
  notifiedAt: Date | null;
  createdAt: Date;
};

/**
 * ردیف بازشوی لاگ خطا — باز شدن جزئیات (استک کامل، UA، IP، کانتکست) +
 * دکمه‌ی «ارسال مجدد به تلگرام» برای خطاهایی که ارسال‌شان ناموفق بوده.
 */
export default function ErrorLogRow({ log, sourceLabel, userRole }: { log: Log; sourceLabel: string; userRole: string }) {
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const [sent, setSent] = useState<boolean | null>(null);

  const isCritical = log.severity === "CRITICAL";

  const resend = () => {
    startTransition(async () => {
      const result = await resendErrorToTelegramAction(log.id);
      setSent(result?.ok ?? false);
    });
  };

  return (
    <div className={`glass card overflow-hidden ${isCritical ? "border-r-4 !border-r-rose-500" : ""}`}>
      <button type="button" onClick={() => setOpen(!open)} className="flex w-full items-center gap-3 p-4 text-right" aria-expanded={open}>
        <span
          className={`grid h-8 w-8 shrink-0 place-items-center rounded-full text-sm font-black ${
            isCritical ? "bg-rose-100 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300" : "bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300"
          }`}
        >
          {isCritical ? "🔴" : "🟠"}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-xs font-bold text-[var(--text-primary)]">{log.message}</span>
          <span className="mt-0.5 block text-[11px] text-[var(--text-tertiary)]">
            {faDateTime(log.createdAt)} — {sourceLabel}
            {log.path && ` — ${log.path}`}
            {log.userName ? ` — ${log.userName} (${userRole})` : " — مهمان"}
          </span>
        </span>
        <span className="material-symbols shrink-0 text-[var(--text-tertiary)] transition-transform" aria-hidden>
          {open ? "expand_less" : "expand_more"}
        </span>
      </button>

      {open && (
        <div className="space-y-3 border-t border-[var(--border-subtle)] px-4 py-4 text-[11px] leading-6">
          <div className="grid gap-x-6 gap-y-2 @2xl:grid-cols-2">
            <p>
              <b>یوزر:</b> {log.userName ? `${log.userName} (${userRole})` : "مهمان"} {log.userRole !== "GUEST" && <span dir="ltr" className="text-[var(--text-tertiary)]">({log.userRole})</span>}
            </p>
            <p>
              <b>IP:</b> <span dir="ltr">{log.ip}</span>
            </p>
            <p>
              <b>دستگاه:</b> {log.deviceLabel || "ناشناس"}
            </p>
            <p>
              <b>مسیر:</b> <span dir="ltr">{log.method} {log.path || "—"}</span> {log.statusCode ? `(${log.statusCode})` : ""}
            </p>
            {log.digest && (
              <p>
                <b>کد پیگیری:</b> <span dir="ltr">{log.digest}</span>
              </p>
            )}
            <p>
              <b>ارسال تلگرام:</b>{" "}
              {log.notifiedAt ? (
                <span className="text-emerald-700 dark:text-emerald-300">موفق ✅</span>
              ) : (
                <span className="text-amber-700 dark:text-amber-300">ارسال نشده</span>
              )}
            </p>
          </div>

          {log.userAgent && (
            <p className="break-all text-[var(--text-tertiary)]">
              <b>User-Agent:</b> <span dir="ltr">{log.userAgent}</span>
            </p>
          )}

          {log.context != null && Object.keys(log.context as object).length > 0 && (
            <div>
              <b>جزئیات بیشتر:</b>
              <pre dir="ltr" className="mt-1 max-h-40 overflow-auto rounded bg-[var(--bg-sunken)] p-3 text-[10px]">
                {JSON.stringify(log.context, null, 2)}
              </pre>
            </div>
          )}

          {log.stack && (
            <div>
              <b>استک خطا (۵ فریم اول):</b>
              <pre dir="ltr" className="mt-1 max-h-56 overflow-auto rounded bg-[var(--bg-sunken)] p-3 text-[10px] leading-5">
                {log.stack}
              </pre>
            </div>
          )}

          {!log.notifiedAt && (
            <button type="button" onClick={resend} disabled={pending} className="btn btn-ghost !py-1.5 text-[11px]">
              {pending ? "در حال ارسال..." : sent === true ? "ارسال شد ✅" : sent === false ? "ارسال ناموفق — دوباره تلاش کنید" : "ارسال مجدد به تلگرام"}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
