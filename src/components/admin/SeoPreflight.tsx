"use client";

import { useRef, useState, useTransition } from "react";

import { checkContentSeoAction } from "@/app/actions/content";
import { toFa } from "@/lib/format";
import type { ContentSeoVerdict } from "@/lib/seo-check";

/**
 * دکمه‌ی «بررسی سئو قبل از انتشار» — مشترک بین مقاله و نمونه‌کار.
 *
 * چرا FormData واقعی فرم؟ مالک همان چیزی را بررسی می‌کند که دم دستش است،
 * بدون ذخیره‌ی پیش‌نویس. سرور هم برای انتشار، همین قاعده را دوباره می‌سنجد؛
 * پس غیرفعال‌کردن جاوااسکریپت هم راه دورزدن گیت نیست.
 */

const GRADE_STYLE: Record<ContentSeoVerdict["grade"], string> = {
  ok: "bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300",
  improve: "bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300",
  bad: "bg-rose-100 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300",
};

const GRADE_LABEL: Record<ContentSeoVerdict["grade"], string> = {
  ok: "سالم",
  improve: "نیاز به بهبود",
  bad: "مشکل‌دار",
};

const SEVERITY_STYLE: Record<string, string> = {
  error: "border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-500/40 dark:bg-rose-500/10 dark:text-rose-200",
  warn: "border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-200",
  info: "border-sky-200 bg-sky-50 text-sky-800 dark:border-sky-500/40 dark:bg-sky-500/10 dark:text-sky-200",
};

const SEVERITY_LABEL: Record<string, string> = { error: "خطا", warn: "هشدار", info: "نکته" };

export default function SeoPreflight({ kind }: { kind: "post" | "portfolio" }) {
  const buttonRef = useRef<HTMLButtonElement>(null);
  const [verdict, setVerdict] = useState<ContentSeoVerdict | null>(null);
  const [error, setError] = useState("");
  const [pending, startTransition] = useTransition();

  const run = () => {
    const form = buttonRef.current?.closest("form");
    if (!form) return;
    const formData = new FormData(form);
    formData.set("seoKind", kind);
    setError("");
    startTransition(async () => {
      try {
        const result = await checkContentSeoAction(formData);
        if (!result.ok) {
          setVerdict(null);
          setError(result.error);
          return;
        }
        setVerdict(result.verdict);
      } catch {
        setVerdict(null);
        setError("بررسی سئو انجام نشد؛ دوباره تلاش کنید.");
      }
    });
  };

  return (
    <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--glass-soft-bg)] p-3">
      <input type="hidden" name="seoKind" value={kind} />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-xs font-bold text-[var(--text-primary)]">بررسی سئو قبل از انتشار</p>
          <p className="mt-0.5 text-[10px] leading-5 text-[var(--text-tertiary)]">
            عنوان، توضیح، کاور، تگ، دسته، آدرس، تکرار و طول محتوا سنجیده می‌شود.
          </p>
        </div>
        <button
          ref={buttonRef}
          type="button"
          onClick={run}
          disabled={pending}
          className="btn btn-ghost text-xs"
        >
          <span className="material-symbols text-base" aria-hidden>
            {pending ? "hourglass_top" : "troubleshoot"}
          </span>
          {pending ? "در حال بررسی…" : "بررسی سئو"}
        </button>
      </div>

      {error && (
        <p className="mt-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-[11px] font-bold text-rose-700 dark:border-rose-500/40 dark:bg-rose-500/10 dark:text-rose-200">
          {error}
        </p>
      )}

      {verdict && (
        <div className="mt-3 space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className={`rounded-full px-2 py-1 text-[11px] font-bold ${GRADE_STYLE[verdict.grade]}`}>
              امتیاز {toFa(verdict.score)} — {GRADE_LABEL[verdict.grade]}
            </span>
            <span className="text-[10px] text-[var(--text-tertiary)]">
              {toFa(verdict.wordCount)} کلمه · {toFa(verdict.errors.length)} خطا ·{" "}
              {toFa(verdict.warnings.length)} هشدار · {toFa(verdict.notes.length)} نکته
            </span>
          </div>

          {verdict.issues.length > 0 ? (
            <ul className="space-y-1.5">
              {verdict.issues.map((issue, index) => (
                <li
                  key={`${issue.code}-${index}`}
                  className={`rounded-lg border px-3 py-1.5 text-[11px] leading-5 ${SEVERITY_STYLE[issue.severity] ?? ""}`}
                >
                  <span className="font-black">[{SEVERITY_LABEL[issue.severity]}]</span> {issue.message}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
              هیچ ایرادی پیدا نشد؛ برای انتشار آماده است.
            </p>
          )}

          {verdict.blocked ? (
            <label className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 p-2.5 text-[11px] leading-5 text-rose-800 dark:border-rose-500/40 dark:bg-rose-500/10 dark:text-rose-200">
              <input type="checkbox" name="seoOverride" value="on" className="mt-0.5 h-4 w-4" />
              <span>
                می‌خواهم با همین وضعیت منتشر شود. این تصمیم با جزئیات در لاگ حسابرسی ثبت
                می‌شود؛ تا وقتی این را نزنید ذخیره به‌صورت پیش‌نویس انجام می‌شود.
              </span>
            </label>
          ) : null}
        </div>
      )}
    </div>
  );
}
