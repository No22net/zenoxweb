"use client";

import { useMemo, useState } from "react";

import {
  SEO_REDIRECT_MAX,
  SEO_REDIRECT_STATUSES,
  normalizeRedirectFrom,
  type SeoRedirectRule,
} from "@/lib/seo-redirects";
import { toFa } from "@/lib/format";

/**
 * ویرایشگر ریدایرکت‌های سئو — نسخه ۳.۳
 *
 * کل جدول به‌صورت یک JSON مخفی به اکشن می‌رود و اکشن همان را جایگزین می‌کند؛
 * بنابراین «حذف ردیف + ذخیره» یعنی حذف واقعی قاعده. اعتبارسنجی نهایی سمت سرور
 * در parseSeoRedirects انجام می‌شود و این‌جا فقط راهنمای زنده نشان می‌دهیم.
 */

function emptyRule(): SeoRedirectRule {
  return {
    id: typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `rd-${Date.now()}`,
    fromPath: "",
    toPath: "",
    statusCode: 301,
    enabled: true,
    note: "",
  };
}

export default function SeoRedirectsEditor({ rules: initial }: { rules: SeoRedirectRule[] }) {
  const [rules, setRules] = useState<SeoRedirectRule[]>(initial);

  const problems = useMemo(() => {
    const counts = new Map<string, number>();
    for (const rule of rules) {
      const from = normalizeRedirectFrom(rule.fromPath);
      if (!from) continue;
      counts.set(from, (counts.get(from) ?? 0) + 1);
    }
    const duplicates = [...counts.entries()].filter(([, count]) => count > 1).map(([path]) => path);
    const self = rules
      .filter((rule) => {
        const from = normalizeRedirectFrom(rule.fromPath);
        const to = rule.toPath.trim();
        return Boolean(from && to && from === to);
      })
      .map((rule) => rule.fromPath);
    return { duplicates, self };
  }, [rules]);

  const update = (id: string, patch: Partial<SeoRedirectRule>) => {
    setRules((rows) => rows.map((row) => (row.id === id ? { ...row, ...patch } : row)));
  };

  const payload = JSON.stringify(
    rules.map((rule) => ({
      id: rule.id,
      fromPath: rule.fromPath,
      toPath: rule.toPath,
      statusCode: rule.statusCode,
      enabled: rule.enabled,
      note: rule.note,
    })),
  );

  return (
    <div className="@container space-y-4">
      <input type="hidden" name="seoRedirectsJson" value={payload} readOnly />

      <div className="glass card space-y-3 p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold text-[var(--text-primary)]">ریدایرکت‌های ۳۰۱</h2>
            <p className="mt-1 max-w-3xl text-[11px] leading-6 text-[var(--text-tertiary)]">
              وقتی آدرس یک مقاله/نمونه‌کار/صفحه عوض می‌شود، مسیر قدیمی را این‌جا به مسیر جدید وصل
              کن تا اعتبار لینک و رتبه‌ی گوگل از دست نرود. مبدأ فقط مسیر داخلی است؛ مقصد می‌تواند
              مسیر داخلی یا آدرس کامل <span dir="ltr">https</span> باشد.
            </p>
          </div>
          <span className="rounded-full bg-[var(--brand-soft)] px-3 py-1 text-[11px] font-bold text-[var(--brand)]">
            {toFa(rules.length)} قاعده
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setRules((rows) => [...rows, emptyRule()])}
            disabled={rules.length >= SEO_REDIRECT_MAX}
            className="btn btn-primary px-3 py-2 text-xs disabled:cursor-not-allowed disabled:opacity-50"
          >
            + افزودن ریدایرکت
          </button>
          <p className="text-[10px] text-[var(--text-tertiary)]">
            حداکثر {toFa(SEO_REDIRECT_MAX)} قاعده. تغییرات فقط بعد از «ذخیره ریدایرکت‌ها» اعمال
            می‌شود.
          </p>
        </div>

        {problems.duplicates.length > 0 && (
          <p className="rounded-lg border border-amber-300 bg-amber-50 p-2 text-[11px] leading-5 text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
            مسیر مبدأ تکراری: {problems.duplicates.join("، ")} — فقط اولین ردیف ذخیره می‌شود.
          </p>
        )}
        {problems.self.length > 0 && (
          <p className="rounded-lg border border-rose-300 bg-rose-50 p-2 text-[11px] leading-5 text-rose-800 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-200">
            ریدایرکت به خودِ همان مسیر (حلقه): {problems.self.join("، ")} — ذخیره نمی‌شود.
          </p>
        )}

        {rules.length === 0 ? (
          <div className="rounded-xl border border-dashed border-[var(--border-subtle)] p-6 text-center">
            <p className="text-xs font-bold text-[var(--text-secondary)]">هنوز ریدایرکتی ندارید</p>
            <p className="mt-1 text-[11px] leading-6 text-[var(--text-tertiary)]">
              برای شروع، «افزودن ریدایرکت» را بزن و مسیر قدیمی و مقصد جدید را وارد کن. نمونه:
              <span dir="ltr" className="mx-1 font-mono">
                /blog/old-post → /blog/new-post
              </span>
            </p>
          </div>
        ) : (
          <ul className="space-y-3">
            {rules.map((rule, index) => {
              const from = normalizeRedirectFrom(rule.fromPath);
              const duplicate = Boolean(from) && problems.duplicates.includes(from);
              return (
                <li
                  key={rule.id}
                  className={`rounded-xl border p-3 ${
                    duplicate
                      ? "border-amber-300 bg-amber-50/50 dark:border-amber-500/30 dark:bg-amber-500/5"
                      : "border-[var(--border-subtle)]"
                  }`}
                >
                  <div className="grid gap-2 @4xl:grid-cols-[1.15fr_1.15fr_0.95fr_1fr_auto] @4xl:items-start">
                    <div>
                      <label className="label text-[10px]" htmlFor={`from-${index}`}>
                        مسیر قدیمی (مبدأ)
                      </label>
                      <input
                        id={`from-${index}`}
                        value={rule.fromPath}
                        onChange={(event) =>
                          update(rule.id, { fromPath: event.target.value })
                        }
                        className="input text-xs"
                        dir="ltr"
                        placeholder="/blog/old-post"
                        spellCheck={false}
                      />
                    </div>

                    <div>
                      <label className="label text-[10px]" htmlFor={`to-${index}`}>
                        مقصد جدید
                      </label>
                      <input
                        id={`to-${index}`}
                        value={rule.toPath}
                        onChange={(event) => update(rule.id, { toPath: event.target.value })}
                        className="input text-xs"
                        dir="ltr"
                        placeholder="/blog/new-post"
                        spellCheck={false}
                      />
                    </div>

                    <div>
                      <label className="label text-[10px]" htmlFor={`status-${index}`}>
                        کد وضعیت
                      </label>
                      <select
                        id={`status-${index}`}
                        value={rule.statusCode}
                        onChange={(event) =>
                          update(rule.id, { statusCode: Number(event.target.value) })
                        }
                        className="input text-xs"
                      >
                        {SEO_REDIRECT_STATUSES.map((status) => (
                          <option key={status.code} value={status.code}>
                            {status.label}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="label text-[10px]" htmlFor={`note-${index}`}>
                        یادداشت (اختیاری)
                      </label>
                      <input
                        id={`note-${index}`}
                        value={rule.note}
                        onChange={(event) => update(rule.id, { note: event.target.value })}
                        className="input text-xs"
                        placeholder="مثلاً: تغییر اسلاگ مقاله"
                        maxLength={160}
                      />
                    </div>

                    <div className="flex items-center justify-between gap-2 @4xl:flex-col @4xl:items-end">
                      <label className="flex cursor-pointer items-center gap-1.5 text-[11px] font-bold text-[var(--text-secondary)]">
                        <input
                          type="checkbox"
                          checked={rule.enabled}
                          onChange={(event) =>
                            update(rule.id, { enabled: event.target.checked })
                          }
                        />
                        فعال
                      </label>
                      <button
                        type="button"
                        onClick={() =>
                          setRules((rows) => rows.filter((row) => row.id !== rule.id))
                        }
                        className="rounded-lg px-2 py-1 text-[11px] font-bold text-rose-600 hover:bg-rose-50 dark:text-rose-300 dark:hover:bg-rose-500/10"
                      >
                        حذف
                      </button>
                    </div>
                  </div>

                  <div className="mt-2 flex flex-wrap items-center gap-2 text-[10px] text-[var(--text-tertiary)]">
                    <span className="rounded-md bg-[var(--glass-soft-bg)] px-2 py-0.5 font-mono" dir="ltr">
                      {from || "/…"} → {rule.toPath || "/…"}
                    </span>
                    <span>
                      {rule.statusCode === 301 || rule.statusCode === 308
                        ? "دائمی — اعتبار لینک به مقصد منتقل می‌شود."
                        : "موقت — برای تست یا تغییرات کوتاه‌مدت."}
                    </span>
                  </div>
                </li>
              );
            })}
          </ul>
        )}

        <p className="text-[10px] leading-5 text-[var(--text-tertiary)]">
          نکته: بعد از تغییر مسیر یک صفحه در سئو، ریدایرکت ۳۰۱ بساز و لینک‌های داخلی/سایتمپ را هم
          به مقصد جدید به‌روز کن. ریدایرکت زنجیره‌ای (A→B و B→C) برای گوگل کند است؛ مستقیم به
          مقصد نهایی وصل کن.
        </p>
      </div>
    </div>
  );
}
