"use client";

import { useState, useTransition } from "react";

import { checkSeoAssetAction, saveIndexNowSettingsAction, saveSeoVerificationAction, submitSitemapIndexNowAction } from "@/app/actions/seo";
import FeedbackForm from "@/components/admin/FeedbackForm";
import { readActionResult } from "@/lib/action-signals";
import { toFa } from "@/lib/format";
import {
  SEO_FILE_CONTENT_MAX,
  SEO_VERIFICATION_FILES_MAX,
  generateIndexNowKey,
  type SeoVerificationFile,
} from "@/lib/seo-config";
import { emitError, emitPending, emitSuccess } from "@/lib/ui-feedback";

/**
 * تأیید مالکیت + IndexNow — نسخه ۳.۳
 *
 * سه کارت مستقل:
 *  ۱) کدهای متای گوگل/بینگ + فایل‌های تأیید ریشه (Google HTML / BingSiteAuth.xml)
 *  ۲) کلید IndexNow و ارسال خودکار
 *  ۳) ارسال همه‌ی URLهای سایتمپ به IndexNow
 *
 * نکته‌ی مهم محصولی: گوگل IndexNow را نمی‌شناسد. تأیید گوگل با متا/فایل HTML
 * و کشف آدرس‌ها با سایتمپ انجام می‌شود؛ IndexNow مسیر بینگ/یاندکس/ناور/سزنم
 * است. این تفکیک در UI صریح نوشته شده تا کسی تصور نکند ارسال IndexNow جای
 * Search Console را می‌گیرد.
 */

function uid(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) return crypto.randomUUID();
  return `vf-${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
}

export default function SeoVerificationSection({
  googleSiteVerification,
  bingSiteVerification,
  files: initialFiles,
  indexNowKey: initialKey,
  indexNowCustom,
  indexNowAutoSubmit,
  siteUrl,
}: {
  googleSiteVerification: string;
  bingSiteVerification: string;
  files: SeoVerificationFile[];
  indexNowKey: string;
  indexNowCustom: boolean;
  indexNowAutoSubmit: boolean;
  siteUrl: string;
}) {
  const [files, setFiles] = useState<SeoVerificationFile[]>(initialFiles);
  const [key, setKey] = useState(initialKey);
  const [checkingKey, startCheckingKey] = useTransition();
  const [keyCheck, setKeyCheck] = useState<{ ok: boolean; message: string } | null>(null);
  const [checkingPath, setCheckingPath] = useState("");

  const keyPath = `/${key}.txt`;
  const keyUrl = `${siteUrl}${keyPath}`;

  function addFile(name = "", content = "") {
    setFiles((prev) => {
      if (!name.trim() || !content.trim()) return prev;
      if (prev.length >= SEO_VERIFICATION_FILES_MAX) return prev;
      return [...prev, { id: uid(), name: name.trim(), content: content.slice(0, SEO_FILE_CONTENT_MAX) }];
    });
  }

  async function importFile(file: File) {
    const text = (await file.text()).slice(0, SEO_FILE_CONTENT_MAX);
    addFile(file.name, text);
  }

  function updateFile(id: string, patch: Partial<SeoVerificationFile>) {
    setFiles((prev) => prev.map((file) => (file.id === id ? { ...file, ...patch } : file)));
  }

  function runCheck(path: string) {
    setCheckingPath(path);
    startCheckingKey(async () => {
      emitPending(`در حال بررسی ${path}...`);
      try {
        const result = await checkSeoAssetAction(path);
        if (path === keyPath) setKeyCheck({ ok: result.ok, message: result.message });
        if (result.ok) emitSuccess(result.message);
        else emitError(result.message);
      } catch {
        emitError("بررسی فایل انجام نشد.");
      } finally {
        setCheckingPath("");
      }
    });
  }

  return (
    <div className="@container space-y-4">
      <FeedbackForm
        action={saveSeoVerificationAction}
        label="ذخیره تأیید مالکیت"
        className="glass card space-y-4 p-6"
      >
        <div>
          <h2 className="text-sm font-bold text-[var(--text-primary)]">تأیید مالکیت</h2>
          <p className="mt-1 max-w-3xl text-[11px] leading-6 text-[var(--text-tertiary)]">
            برای گوگل سرچ کنسول و بینگ وبمستر دو راه هست: کد متا (ساده‌تر) یا فایل در ریشه‌ی
            دامنه. هر دو را می‌توانی هم‌زمان داشته باشی؛ هیچ‌کدام به دیگری آسیب نمی‌زند.
          </p>
        </div>

        <div className="grid gap-4 @4xl:grid-cols-2">
          <div>
            <label className="label" htmlFor="googleSiteVerification">
              کد متای گوگل سرچ کنسول
            </label>
            <input
              id="googleSiteVerification"
              name="googleSiteVerification"
              className="input"
              dir="ltr"
              defaultValue={googleSiteVerification}
              placeholder="AbCdEfGhIjKlMnOpQrStUvWxYz"
            />
            <p className="mt-1 text-[10px] leading-5 text-[var(--text-tertiary)]">
              مقدار داخل <code dir="ltr">content</code> تگ{" "}
              <code dir="ltr">google-site-verification</code>.
            </p>
          </div>
          <div>
            <label className="label" htmlFor="bingSiteVerification">
              کد متای بینگ وبمستر
            </label>
            <input
              id="bingSiteVerification"
              name="bingSiteVerification"
              className="input"
              dir="ltr"
              defaultValue={bingSiteVerification}
              placeholder="1234567890ABCDEF"
            />
            <p className="mt-1 text-[10px] leading-5 text-[var(--text-tertiary)]">
              همان مقدار تگ <code dir="ltr">msvalidate.01</code>.
            </p>
          </div>
        </div>

        <div className="border-t border-[var(--border-subtle)] pt-4">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h3 className="text-xs font-black text-[var(--text-secondary)]">فایل‌های تأیید در ریشه</h3>
              <p className="mt-1 max-w-2xl text-[11px] leading-5 text-[var(--text-tertiary)]">
                فایل‌ها در آدرس <code dir="ltr">{siteUrl}/&lt;name&gt;</code> سرو می‌شوند (بدون
                آپلود فیزیکی؛ محتوا در دیتابیس ذخیره می‌شود). نام فقط حروف/عدد/نقطه/خط‌تیره با
                پسوند <code dir="ltr">txt|html|xml</code>.
              </p>
            </div>
            <span className="rounded-full bg-[var(--glass-soft-bg)] px-2 py-1 text-[10px] font-bold text-[var(--text-tertiary)]">
              {toFa(files.length)} از {toFa(SEO_VERIFICATION_FILES_MAX)}
            </span>
          </div>

          <div className="mt-3 flex flex-wrap items-center gap-2">
            <label className="btn btn-ghost cursor-pointer px-3 py-2 text-xs">
              انتخاب فایل از سیستم
              <input
                type="file"
                accept=".txt,.html,.xml,text/plain,text/html,application/xml"
                className="hidden"
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  if (file) void importFile(file);
                  event.target.value = "";
                }}
              />
            </label>
            <button
              type="button"
              onClick={() => addFile("BingSiteAuth.xml", '<?xml version="1.0"?>\n<users>\n  <user>REPLACE_WITH_BING_CODE</user>\n</users>')}
              className="btn btn-ghost px-3 py-2 text-xs"
            >
              + قالب BingSiteAuth.xml
            </button>
            <button
              type="button"
              onClick={() => addFile("googleXXXXXXXX.html", "google-site-verification: googleXXXXXXXX.html")}
              className="btn btn-ghost px-3 py-2 text-xs"
            >
              + قالب فایل گوگل
            </button>
            <button
              type="button"
              onClick={() => addFile("verify.txt", "verification-content")}
              className="btn btn-ghost px-3 py-2 text-xs"
            >
              + فایل خالی
            </button>
          </div>

          {files.length === 0 ? (
            <p className="mt-3 rounded-lg border border-dashed border-[var(--border-strong)] px-4 py-5 text-center text-[11px] text-[var(--text-tertiary)]">
              هنوز فایل تأییدی اضافه نشده. اگر از روش «کد متا» استفاده می‌کنی، همین کافی است.
            </p>
          ) : (
            <div className="mt-3 space-y-2">
              {files.map((file) => {
                const path = `/${file.name}`;
                const url = `${siteUrl}${path}`;
                const busy = checkingPath === path;
                return (
                  <div key={file.id} className="rounded-xl border border-[var(--border-subtle)] p-3">
                    <div className="grid gap-2 @3xl:grid-cols-[1fr_auto]">
                      <input
                        value={file.name}
                        onChange={(event) => updateFile(file.id, { name: event.target.value })}
                        className="input text-xs"
                        dir="ltr"
                        placeholder="BingSiteAuth.xml"
                        aria-label="نام فایل تأیید"
                      />
                      <button
                        type="button"
                        onClick={() => setFiles((prev) => prev.filter((row) => row.id !== file.id))}
                        className="rounded-lg px-2 py-1 text-[11px] font-bold text-rose-600 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-500/10"
                      >
                        حذف
                      </button>
                    </div>
                    <textarea
                      value={file.content}
                      onChange={(event) => updateFile(file.id, { content: event.target.value })}
                      className="input mt-2 min-h-20 font-mono text-[11px] leading-5"
                      dir="ltr"
                      maxLength={SEO_FILE_CONTENT_MAX}
                      aria-label="محتوای فایل تأیید"
                    />
                    <div className="mt-2 flex flex-wrap items-center gap-2 text-[10px]">
                      <code dir="ltr" className="min-w-0 flex-1 truncate rounded bg-[var(--glass-soft-bg)] px-2 py-1 text-[var(--text-tertiary)]">
                        {url}
                      </code>
                      <button
                        type="button"
                        onClick={() => copyToClipboard(url)}
                        className="rounded-lg px-2 py-1 font-bold text-[var(--brand)] hover:bg-[var(--brand-soft)]"
                      >
                        کپی
                      </button>
                      <button
                        type="button"
                        onClick={() => runCheck(path)}
                        disabled={busy || !file.name.trim()}
                        className="rounded-lg px-2 py-1 font-bold text-[var(--brand)] hover:bg-[var(--brand-soft)] disabled:opacity-50"
                      >
                        {busy ? "در حال بررسی…" : "بررسی دسترس‌پذیری"}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <input type="hidden" name="seoVerificationFilesJson" value={JSON.stringify(files)} readOnly />

        <div className="flex flex-wrap items-center gap-3">
          <button type="submit" className="btn btn-primary">
            ذخیره تأیید مالکیت و فایل‌ها
          </button>
          <p className="text-[11px] text-[var(--text-tertiary)]">
            بعد از ذخیره، فایل‌ها بلافاصله در همان آدرس‌ها سرو می‌شوند.
          </p>
        </div>
      </FeedbackForm>

      {/* ── IndexNow ───────────────────────────────────────────────── */}
      <FeedbackForm
        action={saveIndexNowSettingsAction}
        label="ذخیره تنظیمات IndexNow"
        className="glass card space-y-4 p-6"
      >
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-[var(--text-primary)]">IndexNow (بینگ، یاندکس، ناور، سزنم)</h2>
            <p className="mt-1 max-w-3xl text-[11px] leading-6 text-[var(--text-tertiary)]">
              کلید مالکیت دامنه را ثابت می‌کند. فایل کلید به‌صورت خودکار در{" "}
              <code dir="ltr">/{key ? `${key}.txt` : "<key>.txt"}</code> سرو می‌شود؛ لازم نیست
              چیزی در هاست آپلود کنی.
            </p>
          </div>
          <span
            className={`rounded-full px-2.5 py-1 text-[10px] font-bold ${
              indexNowCustom
                ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300"
                : "bg-amber-100 text-amber-700 dark:bg-amber-500/10 dark:text-amber-300"
            }`}
          >
            {indexNowCustom ? "کلید اختصاصی" : "کلید پیش‌فرض قدیمی"}
          </span>
        </div>

        <div>
          <div className="flex flex-wrap items-end gap-2">
            <div className="min-w-0 flex-1">
              <label className="label" htmlFor="indexNowKey">
                کلید IndexNow
              </label>
              <input
                id="indexNowKey"
                name="indexNowKey"
                value={key}
                onChange={(event) => setKey(event.target.value)}
                className="input font-mono text-xs"
                dir="ltr"
                placeholder="8 تا 128 کاراکتر: حروف، عدد، خط تیره"
                autoComplete="off"
                spellCheck={false}
              />
            </div>
            <button
              type="button"
              onClick={() => setKey(generateIndexNowKey())}
              className="btn btn-ghost px-3 py-2 text-xs"
            >
              تولید کلید تازه
            </button>
          </div>
          <p className="mt-1 text-[10px] leading-5 text-[var(--text-tertiary)]">
            بعد از تولید کلید تازه، «ذخیره» را بزن؛ کلید قبلی تا وقتی ذخیره نکنی دست‌نخورده می‌ماند.
          </p>
        </div>

        <div className="rounded-xl border border-[var(--border-subtle)] p-3">
          <p className="text-[10px] font-bold text-[var(--text-tertiary)]">آدرس عمومی فایل کلید</p>
          <div className="mt-1 flex flex-wrap items-center gap-2">
            <code dir="ltr" className="min-w-0 flex-1 truncate rounded bg-[var(--glass-soft-bg)] px-2 py-1 text-[11px] text-[var(--text-secondary)]">
              {keyUrl}
            </code>
            <button
              type="button"
              onClick={() => copyToClipboard(keyUrl)}
              className="rounded-lg px-2 py-1 text-[10px] font-bold text-[var(--brand)] hover:bg-[var(--brand-soft)]"
            >
              کپی
            </button>
            <button
              type="button"
              onClick={() => runCheck(keyPath)}
              disabled={checkingKey || !key.trim()}
              className="rounded-lg px-2 py-1 text-[10px] font-bold text-[var(--brand)] hover:bg-[var(--brand-soft)] disabled:opacity-50"
            >
              {checkingKey ? "در حال بررسی…" : "بررسی فایل کلید"}
            </button>
          </div>
          {keyCheck && (
            <p
              className={`mt-2 text-[10px] leading-5 ${
                keyCheck.ok ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400"
              }`}
            >
              {keyCheck.message}
            </p>
          )}
        </div>

        <label className="flex cursor-pointer items-start gap-2 rounded-lg border border-[var(--border-subtle)] p-3 text-xs">
          <input
            type="checkbox"
            name="indexNowAutoSubmit"
            defaultChecked={indexNowAutoSubmit}
            className="mt-0.5"
          />
          <span>
            <span className="font-bold text-[var(--text-primary)]">ارسال خودکار پس از انتشار</span>
            <span className="block text-[11px] leading-5 text-[var(--text-tertiary)]">
              با انتشار/ویرایش مقاله و نمونه‌کار، آدرس‌ها فوری به موتورها اعلام می‌شوند. خاموش‌کردن
              آن فقط مسیر خودکار را می‌بندد؛ ارسال دستی پایین همیشه کار می‌کند.
            </span>
          </span>
        </label>

        <div className="flex flex-wrap items-center gap-3">
          <button type="submit" className="btn btn-primary">
            ذخیره تنظیمات IndexNow
          </button>
        </div>
      </FeedbackForm>

      <IndexNowSubmitCard />
    </div>
  );
}

function IndexNowSubmitCard() {
  const [pending, start] = useTransition();
  const [result, setResult] = useState<{ ok: boolean; message: string } | null>(null);

  function submitAll() {
    start(async () => {
      emitPending("در حال ساخت سایتمپ و ارسال به IndexNow...");
      try {
        const value = await submitSitemapIndexNowAction();
        const signal = readActionResult(value);
        if (!signal) {
          setResult({ ok: false, message: "پاسخ نامشخص از سرور." });
          emitError("ارسال انجام نشد.");
          return;
        }
        setResult({ ok: signal.ok, message: signal.ok ? signal.message : signal.error });
        if (signal.ok) emitSuccess(signal.message);
        else emitError(signal.error);
      } catch {
        setResult({ ok: false, message: "ارسال انجام نشد (خطای شبکه)." });
        emitError("ارسال انجام نشد.");
      }
    });
  }

  return (
    <div className="glass card space-y-3 p-6">
      <h2 className="text-sm font-bold text-[var(--text-primary)]">ارسال همه‌ی آدرس‌های سایتمپ</h2>
      <p className="max-w-3xl text-[11px] leading-6 text-[var(--text-tertiary)]">
        سایتمپ همین سایت ساخته و همه‌ی URLهای عمومی (صفحه‌های ثابت، مقالات و نمونه‌کارها) یک‌جا
        ارسال می‌شوند. پاسخ ۲۰۰ یعنی دریافت شد، ۲۰۲ یعنی اعتبارسنجی کلید در حال انجام است، و ۴۰۳
        یعنی فایل کلید در دسترس نیست (دکمه‌ی «بررسی فایل کلید» بالا را بزن).
      </p>
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={submitAll}
          disabled={pending}
          className="btn btn-primary px-3 py-2 text-xs disabled:opacity-60"
        >
          {pending ? "در حال ارسال…" : "ارسال به IndexNow"}
        </button>
        {result && (
          <p
            className={`text-[11px] leading-5 ${
              result.ok ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400"
            }`}
          >
            {result.message}
          </p>
        )}
      </div>
      <p className="rounded-lg bg-[var(--glass-soft-bg)] px-3 py-2 text-[10px] leading-5 text-[var(--text-tertiary)]">
        گوگل IndexNow را پشتیبانی نمی‌کند؛ برای گوگل سایتمپ (همین فایل) و Search Console را
        استفاده کن. IndexNow برای بینگ/یاندکس/ناور/سزنم است.
      </p>
    </div>
  );
}

async function copyToClipboard(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    emitSuccess("آدرس کپی شد.");
  } catch {
    emitError("کپی نشد؛ آدرس را دستی انتخاب کن.");
  }
}
