"use client";

import { useState, useTransition } from "react";
import { checkEmailDnsAction, type EmailDnsRecord } from "@/app/actions/connections";

/**
 * چک سلامت ایمیل سرور (نسخه ۲.۲.۰) — SPF/DKIM/DMARC دامنه‌ی فرستنده را از
 * DNS عمومی می‌خواند تا ادمین بفهمد چرا ایمیل‌های سایت به اسپم می‌روند.
 * نتیجه سمت کلاینت کش نمی‌شود؛ هر بار دکمه بزنید چک تازه انجام می‌شود.
 */

function badgeFor(rec: EmailDnsRecord) {
  if (!rec.found) return "bg-rose-100 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300";
  if (rec.ok === true) return "bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300";
  if (rec.ok === false) return "bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300";
  return "bg-[var(--glass-soft-bg)] text-[var(--text-secondary)]";
}

function labelFor(rec: EmailDnsRecord): string {
  if (!rec.found) return "یافت نشد";
  if (rec.ok === true) return "سالم";
  if (rec.ok === false) return "نیاز به اصلاح";
  return "اطلاع";
}

export default function EmailDnsChecker() {
  const [records, setRecords] = useState<EmailDnsRecord[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const run = () => {
    setError(null);
    startTransition(async () => {
      try {
        const result = await checkEmailDnsAction();
        if (result.length === 0) {
          setError("اول SMTP را ذخیره کنید — دامنه از آدرس فرستنده (from) استخراج می‌شود.");
          setRecords(null);
          return;
        }
        setRecords(result);
      } catch {
        setError("بررسی DNS ناموفق بود. دوباره تلاش کنید.");
      }
    });
  };

  return (
    <section className="glass card space-y-3 p-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-bold text-[var(--text-primary)]">سلامت ایمیل سرور (SPF / DKIM / DMARC)</h2>
          <p className="mt-1 text-xs leading-6 text-[var(--text-secondary)]">
            رکوردهای DNS دامنه‌ی فرستنده‌ی ایمیل را بررسی می‌کند. اگر SPF یا DMARC نباشد،
            ایمیل‌های سایت (تایید سفارش، کد ورود، تیکت) مستقیم به پوشه‌ی اسپم مشتری می‌روند.
          </p>
        </div>
        <button
          type="button"
          onClick={run}
          disabled={pending}
          className="rounded-lg bg-[var(--brand)] px-4 py-2 text-xs font-bold text-white transition hover:opacity-90 disabled:opacity-50 dark:text-[var(--text-invert)]"
        >
          {pending ? "در حال بررسی..." : "بررسی رکوردهای DNS"}
        </button>
      </div>

      {error && (
        <p className="rounded-lg bg-amber-100 px-3 py-2 text-xs font-bold text-amber-700 dark:bg-amber-500/15 dark:text-amber-300">
          {error}
        </p>
      )}

      {records && (
        <div className="space-y-2">
          {records.map((rec) => (
            <div key={rec.type} className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-raised)] p-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-black text-[var(--text-primary)]">{rec.type}</span>
                <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${badgeFor(rec)}`}>
                  {labelFor(rec)}
                </span>
              </div>
              {rec.value && (
                <p className="mt-2 break-all rounded-lg bg-[var(--glass-soft-bg)] px-2.5 py-1.5 font-mono text-[11px] leading-5 text-[var(--text-secondary)]" dir="ltr">
                  {rec.value.length > 140 ? `${rec.value.slice(0, 140)}…` : rec.value}
                </p>
              )}
              <p className="mt-2 text-[11px] leading-5 text-[var(--text-secondary)]">{rec.hint}</p>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
