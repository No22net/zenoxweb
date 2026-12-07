"use client";

import { useRef, useState } from "react";

type RestoreReport = {
  ok: boolean;
  error?: string;
  mode?: "full" | "db" | "legacy";
  tablesImported: number;
  tablesSkipped?: string[];
  rowsImported: number;
  skippedRows: number;
  backupGeneratedAt: string | null;
  mediaRestored?: number;
  mediaBytes?: number;
  deliverablesRestored?: number;
  settingsRestored?: boolean;
};

/** تبدیل اعداد به فارسی برای نمایش گزارش */
function fa(n: number): string {
  return n.toLocaleString("fa-IR");
}

function faBytes(bytes: number): string {
  if (bytes < 1024) return `${fa(bytes)} بایت`;
  if (bytes < 1024 * 1024) return `${fa(Math.round(bytes / 1024))} کیلوبایت`;
  return `${fa(Math.round((bytes / 1024 / 1024) * 10) / 10)} مگابایت`;
}

/**
 * بخش «وارد کردن بک‌آپ» — مکمل بک‌آپ ZIP کامل.
 *
 * فایل‌های پذیرفته‌شده:
 *  - `.zip` / `.zip.enc` (خروجی کامل: دیتابیس + تصاویر/لوگو + فایل‌های تحویل)
 *  - `.json.gz` / `.json.gz.enc` / `.json` (فرمت قدیمی، فقط دیتابیس)
 *
 * چون این عملیات «جایگزینی داده‌های فعلی» است، دو محافظ دارد:
 *  - فقط OWNER به endpoint دسترسی دارد (سمت سرور)
 *  - تایپ کلمه‌ی «بازگردانی» لازم است
 */
export default function BackupRestore() {
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [restoreSettings, setRestoreSettings] = useState(true);
  const [report, setReport] = useState<RestoreReport | null>(null);

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (busy) return;
    const file = inputRef.current?.files?.[0];
    if (!file) {
      setReport({
        ok: false,
        error: "اول فایل بک‌آپ را انتخاب کنید.",
        tablesImported: 0,
        rowsImported: 0,
        skippedRows: 0,
        backupGeneratedAt: null,
      });
      return;
    }

    const word = window.prompt(
      "این عملیات داده‌های فعلی دیتابیس را با محتوای فایل بک‌آپ جایگزین می‌کند و قابل برگشت فوری نیست.\nبرای تایید، کلمه‌ی «بازگردانی» را دقیقاً تایپ کنید:",
    );
    if (word !== "بازگردانی") {
      setReport({
        ok: false,
        error: "تایید انجام نشد؛ بازیابی لغو شد.",
        tablesImported: 0,
        rowsImported: 0,
        skippedRows: 0,
        backupGeneratedAt: null,
      });
      return;
    }

    setBusy(true);
    setReport(null);
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("restoreSettings", restoreSettings ? "true" : "false");
      const res = await fetch("/api/admin/backup-restore", { method: "POST", body: fd });
      const data = (await res.json()) as RestoreReport;
      setReport(data);
      if (data.ok) {
        if (inputRef.current) inputRef.current.value = "";
        // بعد از بازیابی، کاربران/سشن‌ها ممکن است عوض شده باشند.
        window.setTimeout(() => window.location.reload(), 2500);
      }
    } catch {
      setReport({
        ok: false,
        error: "ارتباط با سرور برقرار نشد؛ دیتابیس تغییری نکرده است.",
        tablesImported: 0,
        rowsImported: 0,
        skippedRows: 0,
        backupGeneratedAt: null,
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="rounded-xl border border-amber-300/60 bg-amber-50/60 p-4 dark:border-amber-500/30 dark:bg-amber-500/5">
      <h3 className="text-sm font-bold text-[var(--text-primary)]">وارد کردن بک‌آپ (بازیابی)</h3>
      <p className="mt-1 text-xs leading-6 text-[var(--text-secondary)]">
        فایل <span className="font-mono" dir="ltr">.zip</span> کامل (دیتابیس + تصاویر/لوگو + فایل‌های تحویل)،
        نسخه‌ی رمزشده‌ی <span className="font-mono" dir="ltr">.zip.enc</span>، یا بک‌آپ قدیمی{" "}
        <span className="font-mono" dir="ltr">.json.gz</span> را انتخاب کنید. برای انتقال به سرور جدید،
        ZIP کامل را با گزینه‌ی «بازگردانی تنظیمات سایت» روشن بارگذاری کنید.
      </p>
      <ul className="mt-2 list-inside list-disc text-[11px] leading-5 text-[var(--text-tertiary)]">
        <li>
          بازیابی <b className="text-amber-700 dark:text-amber-400">جایگزین داده‌های فعلی</b> است — قبل از این
          کار از وضعیت فعلی هم یک بک‌آپ کامل دانلود بگیرید.
        </li>
        <li>
          اگر تنظیمات سایت را برنمی‌گردانید، نام سایت/لوگو/کلیدهای فعلی حفظ می‌شوند؛ اما داده‌های کاربران و
          سفارش‌ها از فایل جایگزین می‌شوند.
        </li>
        <li>
          جدول‌های state زنده (کدهای تایید، تلاش ورود، beacon و سشن‌ها) از فایل وارد نمی‌شوند. ممکن است
          بعد از بازیابی لازم باشد دوباره وارد شوید.
        </li>
        <li>عملیات دیتابیس تراکنشی است؛ خطای وسط کار = rollback کامل.</li>
      </ul>

      <form onSubmit={handleSubmit} className="mt-3 space-y-3" aria-busy={busy}>
        <div className="flex flex-wrap items-center gap-3">
          <input
            ref={inputRef}
            type="file"
            name="file"
            accept=".zip,.zip.enc,.gz,.json,.enc,application/zip,application/gzip,application/json,application/octet-stream"
            disabled={busy}
            className="input max-w-sm text-xs"
          />
          <button type="submit" disabled={busy} className="btn btn-primary text-xs disabled:opacity-50">
            {busy ? "در حال بازیابی... (صفحه را نبندید)" : "بازیابی از فایل بک‌آپ"}
          </button>
        </div>
        <label className="flex items-center gap-2 text-xs font-bold text-[var(--text-primary)]">
          <input
            type="checkbox"
            checked={restoreSettings}
            onChange={(event) => setRestoreSettings(event.target.checked)}
            disabled={busy}
            className="h-4 w-4"
          />
          بازگردانی تنظیمات سایت (نام، لوگو، متن‌ها و کلیدهای ذخیره‌شده در پنل)
        </label>
      </form>

      {report && (
        <div
          className={`mt-3 rounded-lg border p-3 text-xs leading-6 ${
            report.ok
              ? "border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300"
              : "border-rose-300 bg-rose-50 text-rose-800 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300"
          }`}
          role="status"
        >
          {report.ok ? (
            <>
              <p className="font-bold">✅ بازیابی با موفقیت انجام شد.</p>
              <p>
                {fa(report.tablesImported)} جدول و {fa(report.rowsImported)} ردیف وارد شد
                {report.skippedRows > 0 && <> — {fa(report.skippedRows)} ردیف ناسازگار با ساختار فعلی صرف‌نظر شد</>}
                .
              </p>
              {(report.mediaRestored ?? 0) > 0 && (
                <p>
                  {fa(report.mediaRestored ?? 0)} فایل تصویری/لوگو ({faBytes(report.mediaBytes ?? 0)}) بازگردانی شد.
                </p>
              )}
              {(report.deliverablesRestored ?? 0) > 0 && (
                <p>{fa(report.deliverablesRestored ?? 0)} فایل تحویل سفارش روی دیسک بازنویسی شد.</p>
              )}
              <p>
                تنظیمات سایت: {report.settingsRestored ? "بازگردانی شد" : "دست‌نخورده ماند"}
                {report.backupGeneratedAt && (
                  <> — تاریخ فایل بک‌آپ: {new Date(report.backupGeneratedAt).toLocaleString("fa-IR")}</>
                )}
                .
              </p>
              {report.tablesSkipped && report.tablesSkipped.length > 0 && (
                <p>
                  جدول‌های سیستمی که عمداً وارد نشدند:{" "}
                  <span className="font-mono" dir="ltr">{report.tablesSkipped.join(", ")}</span>.
                </p>
              )}
              <p className="mt-1">صفحه تا چند لحظه دیگر خودکار رفرش می‌شود.</p>
            </>
          ) : (
            <>
              <p className="font-bold">❌ بازیابی انجام نشد.</p>
              <p>{report.error}</p>
            </>
          )}
        </div>
      )}
    </section>
  );
}
