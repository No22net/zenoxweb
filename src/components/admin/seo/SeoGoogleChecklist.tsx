"use client";

import { useEffect, useMemo, useState } from "react";

import { checkSeoAssetAction } from "@/app/actions/seo";
import { toFa } from "@/lib/format";

/**
 * چک‌لیست گوگل — ثبت سایتمپ، خطاهای خزش و درخواست ایندکس
 *
 * چرا این صفحه؟
 *  - هیچ API عمومی‌ای برای «خواندن» وضعیت Search Console بدون OAuth مالک وجود
 *    ندارد؛ پس چیزی که واقعاً می‌توان خودکار کرد، «بررسی خود فایل‌ها» است و
 *    بقیه باید یک راهنمای گام‌به‌گام با لینک مستقیم باشد، نه ادعای ساختگی.
 *  - تیک‌ها در localStorage همین مرورگر ذخیره می‌شوند تا مالک بداند کدام گام
 *    را انجام داده است (داده‌ی حساسی نیست و به دیتابیس نمی‌رود).
 *
 * دو نوع کار انجام می‌شود:
 *   ۱) بررسی واقعی HTTP همه‌ی فایل‌های سایتمپ و robots.txt (server action).
 *   ۲) راهنمای گام‌به‌گام با لینک مستقیم به بخش مربوطه‌ی Search Console و
 *      کپی سریع آخرین آدرس‌ها برای URL Inspection.
 */

type SectionInfo = { key: string; label: string; path: string; count: number };
type LatestUrl = { url: string; label: string; kind: string };

type CheckResult = { ok: boolean; status: number; message: string };

/**
 * یک گام چک‌لیست. فیلدها اختیاری‌اند چون همه‌ی گام‌ها لینک/کپی ندارند؛
 * یک تایپ صریح بهتر از استنتاج اتحاد شیءهای ناهمگون است (و شرط‌های
 * `"x" in step` را غیرضروری می‌کند).
 */
type Step = {
  id: string;
  title: string;
  detail: string;
  href?: string;
  hrefLabel?: string;
  secondHref?: string;
  secondHrefLabel?: string;
  copyValue?: string;
  copyKey?: string;
  state?: "ok" | "warn" | "todo";
  stateLabel?: string;
};

const STORAGE_KEY = "zenox:seo:gsc-checklist:v1";

function trimBase(url: string): string {
  return url.replace(/\/+$/, "");
}

function resourceId(siteUrl: string): string {
  return encodeURIComponent(trimBase(siteUrl));
}

export default function SeoGoogleChecklist({
  siteUrl,
  sections,
  latestUrls,
  robotsBlockAll,
  metaGoogle,
  metaBing,
  indexNowAutoSubmit,
}: {
  siteUrl: string;
  sections: SectionInfo[];
  latestUrls: LatestUrl[];
  robotsBlockAll: boolean;
  metaGoogle: boolean;
  metaBing: boolean;
  indexNowAutoSubmit: boolean;
}) {
  const base = trimBase(siteUrl);
  const rid = resourceId(siteUrl);

  const [done, setDone] = useState<Record<string, boolean>>({});
  const [results, setResults] = useState<Record<string, CheckResult>>({});
  const [busy, setBusy] = useState<string>("");
  const [copied, setCopied] = useState("");

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (raw) setDone(JSON.parse(raw) as Record<string, boolean>);
    } catch {
      // localStorage غیرفعال/پر → چک‌لیست فقط در همین نشست کار می‌کند
    }
  }, []);

  function toggle(id: string) {
    setDone((prev) => {
      const next = { ...prev, [id]: !prev[id] };
      try {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      } catch {
        // بی‌صدا
      }
      return next;
    });
  }

  function resetDone() {
    setDone({});
    try {
      window.localStorage.removeItem(STORAGE_KEY);
    } catch {
      // بی‌صدا — بدون localStorage هم وضعیت همین نشست پاک می‌شود
    }
  }

  async function copy(value: string, key: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(key);
      window.setTimeout(() => setCopied(""), 1800);
    } catch {
      // Clipboard API ممکن است در http غیرامن در دسترس نباشد؛ ورودی‌ها دستی
      // قابل انتخاب‌اند، پس خطا نمایش داده نمی‌شود.
    }
  }

  async function check(path: string, key: string) {
    setBusy(key);
    try {
      const result = await checkSeoAssetAction(path);
      setResults((prev) => ({ ...prev, [key]: result }));
    } catch {
      setResults((prev) => ({
        ...prev,
        [key]: { ok: false, status: 0, message: "بررسی انجام نشد (خطای شبکه)." },
      }));
    } finally {
      setBusy("");
    }
  }

  const sitemapPath = "/sitemap.xml";
  const totalCount = sections.reduce((sum, section) => sum + section.count, 0);

  const steps = useMemo<Step[]>(
    () => [
      {
        id: "verify",
        title: "تأیید مالکیت دامنه",
        detail:
          "بدون تأیید مالکیت، Search Console هیچ گزارشی نمی‌دهد. کد متا گوگل/بینگ یا فایل تأیید را از تب «تأیید و IndexNow» ثبت کن.",
        state: metaGoogle || metaBing ? ("ok" as const) : ("todo" as const),
        stateLabel: metaGoogle || metaBing ? "کد تأیید ثبت شده" : "کد تأیید ثبت نشده",
        href: "/admin/seo?tab=verification",
        hrefLabel: "رفتن به تب تأیید",
      },
      {
        id: "sitemap",
        title: "ثبت sitemap.xml",
        detail:
          "در Search Console → Sitemaps همین آدرس را اضافه کن. فایل را عمداً به index تقسیم کرده‌ایم؛ گوگل خودش چهار فایل فرزند را می‌خواند.",
        href: `https://search.google.com/search-console/sitemaps?resource_id=${rid}`,
        hrefLabel: "باز کردن Sitemaps در Search Console",
        copyValue: `${base}${sitemapPath}`,
        copyKey: "copy-sitemap",
      },
      {
        id: "sitemap-children",
        title: "بررسی چهار فایل فرزند",
        detail:
          "اگر گوگل در Sitemaps خطای «Couldn't fetch» داد، هر فایل را جدا باز کن. خطای یک منبع بقیه را خراب نمی‌کند، ولی همان بخش ایندکس نمی‌شود.",
        href: `${base}${sitemapPath}`,
        hrefLabel: "دیدن index سایتمپ",
      },
      {
        id: "crawl",
        title: "بررسی خطاهای خزش",
        detail:
          "در گزارش «Page indexing» وضعیت‌ها را ببین: «Discovered – currently not indexed» یعنی کشف شده ولی هنوز خزش نشده؛ «Crawled – currently not indexed» یعنی محتوا ضعیف/تکراری است. در «Crawl stats» افت ناگهانی درخواست‌ها معمولاً یعنی خطای سرور یا مسدودشدن.",
        href: `https://search.google.com/search-console/index?resource_id=${rid}`,
        hrefLabel: "Page indexing",
        secondHref: `https://search.google.com/search-console/settings/crawl-stats?resource_id=${rid}`,
        secondHrefLabel: "Crawl stats",
      },
      {
        id: "index-request",
        title: "درخواست ایندکس صفحه‌های تازه",
        detail:
          "آدرس هر صفحه را کپی کن، در URL Inspection بگذار و «Request indexing» را بزن. گوگل سهمیه‌ی روزانه دارد؛ فقط صفحه‌های تازه/ویرایش‌شده را بفرست (نه همه‌چیز).",
        href: `https://search.google.com/search-console/inspect?resource_id=${rid}`,
        hrefLabel: "باز کردن URL Inspection",
      },
      {
        id: "bing",
        title: "اعلام به Bing و Yandex",
        detail: indexNowAutoSubmit
          ? "ارسال خودکار IndexNow بعد از انتشار مقاله/نمونه‌کار روشن است؛ برای اطمینان یک‌بار هم دستی از تب «تأیید و IndexNow» بفرست."
          : "ارسال خودکار IndexNow خاموش است. یک‌بار از تب «تأیید و IndexNow» کل سایتمپ را بفرست.",
        href: "/admin/seo?tab=verification",
        hrefLabel: "ارسال به IndexNow",
      },
      {
        id: "robots",
        title: "اطمینان از باز بودن robots.txt",
        detail: robotsBlockAll
          ? "هشدار: robots.txt در حالت «بستن کامل» است؛ تا وقتی روشن باشد هیچ صفحه‌ای ایندکس نمی‌شود."
          : "متن robots.txt در تب مربوطه قابل‌ویرایش است؛ مطمئن شو Disallow: / ناخواسته در آن نیست.",
        state: robotsBlockAll ? ("warn" as const) : ("ok" as const),
        stateLabel: robotsBlockAll ? "سایت بسته است" : "خزنده‌ها مجازند",
        href: "/admin/seo?tab=robots",
        hrefLabel: "مشاهده robots",
      },
      {
        id: "after-deploy",
        title: "بعد از هر دیپلوی",
        detail:
          "کش HTML صفحه‌ی اصلی و آدرس‌های تغییرکرده را Purge کن (فایل‌های hashed عوض می‌شوند) و یک‌بار فایل‌های سایتمپ را همین‌جا بررسی کن.",
        state: "todo" as const,
      },
    ],
    [base, rid, metaGoogle, metaBing, robotsBlockAll, indexNowAutoSubmit],
  );

  const completed = steps.filter((step) => done[step.id]).length;

  return (
    <div className="@container space-y-4">
      {/* ── سربرگ ─────────────────────────────────────────────────── */}
      <div className="glass card p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold text-[var(--text-primary)]">
              چک‌لیست گوگل — سایتمپ، خزش و ایندکس
            </h2>
            <p className="mt-1 max-w-3xl text-[11px] leading-6 text-[var(--text-tertiary)]">
              وضعیت فایل‌های واقعی سایت از همین‌جا قابل بررسی است (کد HTTP). بقیه‌ی گام‌ها به
              Search Console مربوط‌اند و گوگل API عمومی برای خواندنشان نمی‌دهد؛ پس با لینک مستقیم و
              تیک دستی پیش می‌رود. تیک‌ها فقط در همین مرورگر ذخیره می‌شوند.
            </p>
          </div>
          <span className="rounded-full bg-[var(--brand-soft)] px-3 py-1 text-[11px] font-bold text-[var(--brand)]">
            {toFa(completed)} از {toFa(steps.length)} گام انجام شده
          </span>
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={resetDone}
            className="rounded-lg px-2 py-1 text-[10px] font-bold text-[var(--text-tertiary)] hover:bg-[var(--surface-hover)]"
          >
            پاک‌کردن تیک‌ها
          </button>
          {robotsBlockAll && (
            <span className="rounded-full bg-rose-100 px-2 py-0.5 text-[10px] font-bold text-rose-700 dark:bg-rose-500/10 dark:text-rose-300">
              robots.txt سایت را بسته است
            </span>
          )}
          {!metaGoogle && !metaBing && (
            <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-700 dark:bg-amber-500/10 dark:text-amber-300">
              کد تأیید مالکیت ثبت نشده
            </span>
          )}
        </div>
      </div>

      {/* ── وضعیت فایل‌های سایتمپ ──────────────────────────────────── */}
      <div className="glass card space-y-3 p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-xs font-black text-[var(--text-secondary)]">وضعیت فایل‌های سایتمپ</h3>
          <span className="text-[10px] text-[var(--text-tertiary)]">
            {toFa(totalCount)} آدرس در {toFa(sections.length)} فایل
          </span>
        </div>

        <div className="grid gap-2 @3xl:grid-cols-2">
          {[{ key: "index", label: "index (sitemap.xml)", path: sitemapPath, count: totalCount }, ...sections].map(
            (section) => {
              const result = results[section.key];
              return (
                <div
                  key={section.key}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border-subtle)] p-3"
                >
                  <div className="min-w-0">
                    <a
                      href={section.path}
                      target="_blank"
                      rel="noreferrer"
                      dir="ltr"
                      className="block truncate font-mono text-[11px] font-bold text-[var(--brand)] hover:underline"
                    >
                      {section.path}
                    </a>
                    <p className="mt-0.5 text-[10px] text-[var(--text-tertiary)]">
                      {section.label} · {toFa(section.count)} آدرس
                      {result && (
                        <span
                          className={`mr-2 font-bold ${
                            result.ok
                              ? "text-emerald-600 dark:text-emerald-400"
                              : "text-rose-600 dark:text-rose-400"
                          }`}
                        >
                          {result.ok ? `۲۰۰` : `خطا ${toFa(result.status)}`}
                        </span>
                      )}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      onClick={() => copy(`${base}${section.path}`, `copy-${section.key}`)}
                      className="rounded-lg px-2 py-1 text-[10px] font-bold text-[var(--text-tertiary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]"
                    >
                      {copied === `copy-${section.key}` ? "کپی شد" : "کپی"}
                    </button>
                    <button
                      type="button"
                      onClick={() => check(section.path, section.key)}
                      disabled={busy === section.key}
                      className="btn btn-ghost px-2 py-1 text-[10px] disabled:opacity-50"
                    >
                      {busy === section.key ? "…" : "بررسی"}
                    </button>
                  </div>
                </div>
              );
            },
          )}
        </div>

        {Object.values(results).some((item) => !item.ok) && (
          <p className="rounded-lg bg-rose-50 px-3 py-2 text-[11px] leading-5 text-rose-700 dark:bg-rose-500/10 dark:text-rose-300">
            {Object.entries(results)
              .filter(([, item]) => !item.ok)
              .map(([key, item]) => `${key}: ${item.message}`)
              .join(" · ")}
          </p>
        )}
      </div>

      {/* ── گام‌ها ────────────────────────────────────────────────── */}
      <div className="glass card space-y-2 p-4">
        {steps.map((step, index) => {
          const isDone = Boolean(done[step.id]);
          return (
            <div
              key={step.id}
              className={`rounded-xl border p-3 transition ${
                isDone
                  ? "border-emerald-200 bg-emerald-50/50 dark:border-emerald-500/30 dark:bg-emerald-500/5"
                  : "border-[var(--border-subtle)]"
              }`}
            >
              <div className="flex items-start gap-3">
                <label className="mt-0.5 flex cursor-pointer items-center gap-2">
                  <input
                    type="checkbox"
                    checked={isDone}
                    onChange={() => toggle(step.id)}
                    aria-label={`تیک گام ${step.title}`}
                  />
                  <span className="stat-number text-[10px] text-[var(--text-tertiary)]">
                    {toFa(index + 1)}
                  </span>
                </label>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h4
                      className={`text-xs font-bold ${
                        isDone ? "text-emerald-700 dark:text-emerald-300" : "text-[var(--text-primary)]"
                      }`}
                    >
                      {step.title}
                    </h4>
                    {step.stateLabel && (
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                          step.state === "warn"
                            ? "bg-rose-100 text-rose-700 dark:bg-rose-500/10 dark:text-rose-300"
                            : step.state === "ok"
                              ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300"
                              : "bg-[var(--surface-2)] text-[var(--text-tertiary)]"
                        }`}
                      >
                        {step.stateLabel}
                      </span>
                    )}
                  </div>
                  <p className="mt-1 text-[11px] leading-6 text-[var(--text-tertiary)]">{step.detail}</p>
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    {step.href && (
                      <a
                        href={step.href}
                        target={step.href.startsWith("http") ? "_blank" : undefined}
                        rel={step.href.startsWith("http") ? "noreferrer" : undefined}
                        className="rounded-lg bg-[var(--glass-soft-bg)] px-2.5 py-1 text-[10px] font-bold text-[var(--text-secondary)] hover:bg-[var(--surface-hover)]"
                      >
                        {step.hrefLabel}
                      </a>
                    )}
                    {step.secondHref && (
                      <a
                        href={step.secondHref}
                        target="_blank"
                        rel="noreferrer"
                        className="rounded-lg bg-[var(--glass-soft-bg)] px-2.5 py-1 text-[10px] font-bold text-[var(--text-secondary)] hover:bg-[var(--surface-hover)]"
                      >
                        {step.secondHrefLabel}
                      </a>
                    )}
                    {step.copyValue && (
                      <button
                        type="button"
                        onClick={() => copy(step.copyValue ?? "", step.copyKey ?? step.id)}
                        className="rounded-lg px-2 py-1 text-[10px] font-bold text-[var(--brand)] hover:bg-[var(--brand-soft)]"
                      >
                        {copied === step.copyKey ? "کپی شد" : "کپی آدرس سایتمپ"}
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* ── آخرین آدرس‌ها برای درخواست ایندکس ──────────────────────── */}
      <div className="glass card space-y-3 p-5">
        <div>
          <h3 className="text-xs font-black text-[var(--text-secondary)]">
            آخرین صفحه‌هایی که ارزش درخواست ایندکس دارند
          </h3>
          <p className="mt-1 max-w-3xl text-[11px] leading-6 text-[var(--text-tertiary)]">
            مرتب‌شده بر اساس آخرین تغییر. آدرس را کپی کن و در URL Inspection همان صفحه
            «Request indexing» را بزن. صفحه‌ای که همین حالا ایندکس و تازه است نیازی به درخواست دوباره
            ندارد.
          </p>
        </div>

        {latestUrls.length === 0 ? (
          <p className="rounded-lg border border-dashed border-[var(--border-strong)] px-4 py-5 text-center text-xs text-[var(--text-tertiary)]">
            هنوز مقاله یا نمونه‌کار منتشرشده‌ای برای ایندکس وجود ندارد.
          </p>
        ) : (
          <div className="divide-y divide-[var(--border-subtle)]">
            {latestUrls.map((item) => (
              <div key={item.url} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <div className="flex min-w-0 items-center gap-2">
                  <span className="shrink-0 rounded-full bg-[var(--surface-2)] px-2 py-0.5 text-[10px] font-bold text-[var(--text-tertiary)]">
                    {item.kind}
                  </span>
                  <span dir="ltr" className="truncate font-mono text-[11px] text-[var(--text-secondary)]">
                    {item.label}
                  </span>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <button
                    type="button"
                    onClick={() => copy(item.url, `url-${item.url}`)}
                    className="rounded-lg px-2 py-1 text-[10px] font-bold text-[var(--text-tertiary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]"
                  >
                    {copied === `url-${item.url}` ? "کپی شد" : "کپی"}
                  </button>
                  <a
                    href={`https://search.google.com/search-console/inspect?resource_id=${rid}&id=${encodeURIComponent(item.url)}`}
                    target="_blank"
                    rel="noreferrer"
                    className="rounded-lg bg-[var(--glass-soft-bg)] px-2 py-1 text-[10px] font-bold text-[var(--text-secondary)] hover:bg-[var(--surface-hover)]"
                  >
                    بررسی در گوگل
                  </a>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
