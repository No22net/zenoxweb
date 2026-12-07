"use client";

import { useMemo, useState } from "react";

import { toFa } from "@/lib/format";
import type { SeoAuditField, SeoAuditItem, SeoAuditSummary } from "@/lib/seo-health";

/**
 * گزارش سلامت سئو — فهرست کامل نمونه‌کارها و مقالات با مشکل‌های عنوان،
 * توضیح، کاور و تگ.
 *
 * محاسبه‌ی امتیاز و مشکل‌ها در `src/lib/seo-health.ts` انجام شده است (در سرور؛
 * همان تابع خالص است) و این کامپوننت فقط نمایش/فیلتر می‌کند تا صفحه‌ی ادمین
 * برای صدها آیتم هم سبک بماند.
 */

const FIELD_LABELS: Record<SeoAuditField, string> = {
  title: "عنوان",
  description: "توضیح",
  cover: "کاور",
  tags: "تگ",
  category: "دسته",
  slug: "آدرس",
};


type KindFilter = "all" | "portfolio" | "post";
type FieldFilter = "all" | SeoAuditField;

function scoreColor(score: number): string {
  if (score >= 85) return "text-emerald-600 dark:text-emerald-400";
  if (score >= 60) return "text-amber-600 dark:text-amber-400";
  return "text-rose-600 dark:text-rose-400";
}

function gradeLabel(grade: SeoAuditItem["grade"]): string {
  if (grade === "ok") return "سالم";
  if (grade === "improve") return "نیاز به بهبود";
  return "مشکل‌دار";
}

export default function SeoHealthReport({
  items,
  summary,
  portfolioBase = "/admin/templates",
}: {
  items: SeoAuditItem[];
  summary: SeoAuditSummary;
  portfolioBase?: string;
}) {
  const [kind, setKind] = useState<KindFilter>("all");
  const [field, setField] = useState<FieldFilter>("all");
  const [onlyProblems, setOnlyProblems] = useState(false);
  const [query, setQuery] = useState("");

  const shown = useMemo(() => {
    const needle = query.replace(/\s+/g, " ").trim().toLowerCase();
    return items
      .filter((item) => (kind === "all" ? true : item.kind === kind))
      .filter((item) =>
        field === "all" ? true : item.issues.some((issue) => issue.field === field),
      )
      .filter((item) => (onlyProblems ? item.grade !== "ok" : true))
      .filter((item) =>
        needle
          ? `${item.title} ${item.slug} ${item.categoryName}`.toLowerCase().includes(needle)
          : true,
      )
      // بدترین‌ها اول؛ بعد تازه‌ترین‌ها — مالک از بالا شروع می‌کند.
      .sort(
        (a, b) =>
          b.issues.filter((issue) => issue.severity === "error").length -
            a.issues.filter((issue) => issue.severity === "error").length ||
          a.score - b.score ||
          (b.updatedAt?.getTime() ?? 0) - (a.updatedAt?.getTime() ?? 0),
      );
  }, [items, kind, field, onlyProblems, query]);

  const fieldOrder: SeoAuditField[] = ["title", "description", "cover", "tags", "category", "slug"];

  return (
    <div className="@container space-y-4">
      {/* ── خلاصه ─────────────────────────────────────────────────── */}
      <div className="glass card p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold text-[var(--text-primary)]">گزارش سلامت سئو</h2>
            <p className="mt-1 max-w-3xl text-[11px] leading-6 text-[var(--text-tertiary)]">
              همه‌ی نمونه‌کارها و مقالات منتشرشده یک‌بار بررسی می‌شوند: عنوان متا، توضیح متا،
              تصویر پیش‌نمایش و تگ‌ها. هر مورد امتیاز می‌گیرد و لینک ویرایش مستقیم دارد؛ عددها از
              دیتابیس خوانده می‌شوند، نه از گزارش دستی.
            </p>
          </div>
          <div className="flex flex-col items-end gap-1">
            <span className="stat-number text-3xl font-black text-[var(--text-primary)]">
              {toFa(summary.averageScore)}
              <span className="text-xs font-bold text-[var(--text-tertiary)]"> / ۱۰۰</span>
            </span>
            <span className="text-[10px] text-[var(--text-tertiary)]">میانگین امتیاز</span>
          </div>
        </div>

        <div className="mt-4 grid gap-2 @2xl:grid-cols-4">
          <div className="rounded-xl border border-[var(--border-subtle)] p-3">
            <p className="text-[10px] text-[var(--text-tertiary)]">کل آیتم‌ها</p>
            <p className="stat-number mt-1 text-lg font-black text-[var(--text-primary)]">
              {toFa(summary.total)}
            </p>
            <p className="mt-0.5 text-[10px] text-[var(--text-tertiary)]">
              {toFa(summary.byKind.portfolio)} نمونه‌کار · {toFa(summary.byKind.post)} مقاله
            </p>
          </div>
          <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-3 dark:border-emerald-500/30 dark:bg-emerald-500/5">
            <p className="text-[10px] text-emerald-700 dark:text-emerald-300">سالم</p>
            <p className="stat-number mt-1 text-lg font-black text-emerald-700 dark:text-emerald-300">
              {toFa(summary.clean)}
            </p>
            <p className="mt-0.5 text-[10px] text-emerald-700/70 dark:text-emerald-300/70">
              بدون ایراد جدی
            </p>
          </div>
          <div className="rounded-xl border border-amber-200 bg-amber-50/40 p-3 dark:border-amber-500/30 dark:bg-amber-500/5">
            <p className="text-[10px] text-amber-700 dark:text-amber-300">نیاز به بهبود</p>
            <p className="stat-number mt-1 text-lg font-black text-amber-700 dark:text-amber-300">
              {toFa(summary.improve)}
            </p>
            <p className="mt-0.5 text-[10px] text-amber-700/70 dark:text-amber-300/70">
              {toFa(summary.problemPortfolio)} نمونه‌کار · {toFa(summary.problemPost)} مقاله
            </p>
          </div>
          <div className="rounded-xl border border-rose-200 bg-rose-50/40 p-3 dark:border-rose-500/30 dark:bg-rose-500/5">
            <p className="text-[10px] text-rose-700 dark:text-rose-300">مشکل‌دار</p>
            <p className="stat-number mt-1 text-lg font-black text-rose-700 dark:text-rose-300">
              {toFa(summary.bad)}
            </p>
            <p className="mt-0.5 text-[10px] text-rose-700/70 dark:text-rose-300/70">
              {toFa(summary.errors)} خطا · {toFa(summary.warnings)} هشدار
            </p>
          </div>
        </div>
      </div>

      {/* ── فیلترها ───────────────────────────────────────────────── */}
      <div className="glass card space-y-3 p-5">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex rounded-lg bg-[var(--glass-soft-bg)] p-0.5">
            {(
              [
                { key: "all", label: "همه" },
                { key: "portfolio", label: "نمونه‌کار" },
                { key: "post", label: "مقاله" },
              ] as const
            ).map((option) => (
              <button
                key={option.key}
                type="button"
                onClick={() => setKind(option.key)}
                className={`rounded-md px-3 py-1 text-[11px] font-bold transition ${
                  kind === option.key
                    ? "bg-[var(--bg-base)] text-[var(--text-primary)] shadow-sm"
                    : "text-[var(--text-tertiary)]"
                }`}
              >
                {option.label}
              </button>
            ))}
          </div>

          <label className="flex items-center gap-1.5 text-[11px] font-bold text-[var(--text-secondary)]">
            <input
              type="checkbox"
              checked={onlyProblems}
              onChange={(event) => setOnlyProblems(event.target.checked)}
            />
            فقط مشکل‌دارها
          </label>

          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            className="input mr-auto max-w-56 text-xs"
            placeholder="جستجو در عنوان یا آدرس…"
            aria-label="جستجو در گزارش سلامت سئو"
          />
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setField("all")}
            className={`rounded-full px-2.5 py-1 text-[10px] font-bold ${
              field === "all"
                ? "brand-gradient text-[var(--text-invert)]"
                : "bg-[var(--glass-soft-bg)] text-[var(--text-tertiary)]"
            }`}
          >
            همه‌ی فیلدها
          </button>
          {fieldOrder.map((key) => {
            const count = summary.byField[key] ?? 0;
            return (
              <button
                key={key}
                type="button"
                onClick={() => setField(key)}
                disabled={count === 0}
                className={`rounded-full px-2.5 py-1 text-[10px] font-bold transition disabled:opacity-40 ${
                  field === key
                    ? "brand-gradient text-[var(--text-invert)]"
                    : "bg-[var(--glass-soft-bg)] text-[var(--text-secondary)]"
                }`}
              >
                {FIELD_LABELS[key]} · {toFa(count)}
              </button>
            );
          })}
        </div>

        <p className="text-[10px] text-[var(--text-tertiary)]">
          نمایش {toFa(shown.length)} از {toFa(items.length)} آیتم
          {summary.notes > 0 && ` · ${toFa(summary.notes)} نکته‌ی اختیاری`}
        </p>
      </div>

      {/* ── فهرست ─────────────────────────────────────────────────── */}
      {shown.length === 0 ? (
        <div className="glass card p-8 text-center">
          <p className="text-xs text-[var(--text-tertiary)]">
            {items.length === 0
              ? "هنوز نمونه‌کار یا مقاله‌ی منتشرشده‌ای برای بررسی وجود ندارد."
              : "با این فیلتر موردی پیدا نشد — یعنی این بخش تمیز است."}
          </p>
        </div>
      ) : (
        <div className="space-y-2">
          {shown.map((item) => (
            <div key={`${item.kind}-${item.id}`} className="glass card space-y-2 p-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-full bg-[var(--surface-2)] px-2 py-0.5 text-[10px] font-bold text-[var(--text-tertiary)]">
                      {item.kind === "portfolio" ? "نمونه‌کار" : "مقاله"}
                    </span>
                    <h3 className="text-xs font-bold text-[var(--text-primary)]">{item.title}</h3>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                        item.grade === "ok"
                          ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300"
                          : item.grade === "improve"
                            ? "bg-amber-100 text-amber-700 dark:bg-amber-500/10 dark:text-amber-300"
                            : "bg-rose-100 text-rose-700 dark:bg-rose-500/10 dark:text-rose-300"
                      }`}
                    >
                      {gradeLabel(item.grade)}
                    </span>
                  </div>
                  <p
                    dir="ltr"
                    className="mt-1 truncate font-mono text-[10px] text-[var(--text-tertiary)]"
                  >
                    {item.path}
                  </p>
                  {item.kind === "portfolio" && item.categoryName && (
                    <p className="mt-0.5 text-[10px] text-[var(--text-tertiary)]">
                      دسته: {item.categoryName}
                    </p>
                  )}
                </div>

                <div className="flex shrink-0 items-center gap-2">
                  <span className={`stat-number text-lg font-black ${scoreColor(item.score)}`}>
                    {toFa(item.score)}
                  </span>
                  <a
                    href={item.editHref}
                    className="rounded-lg bg-[var(--glass-soft-bg)] px-2.5 py-1 text-[10px] font-bold text-[var(--text-secondary)] hover:bg-[var(--surface-hover)]"
                  >
                    ویرایش
                  </a>
                  <a
                    href={item.path}
                    target="_blank"
                    rel="noreferrer"
                    className="rounded-lg px-2 py-1 text-[10px] font-bold text-[var(--brand)] hover:bg-[var(--brand-soft)]"
                  >
                    صفحه
                  </a>
                </div>
              </div>

              {item.issues.length === 0 ? (
                <p className="rounded-lg bg-emerald-50 px-3 py-1.5 text-[10px] font-bold text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300">
                  عنوان، توضیح، کاور و تگ‌ها درست‌اند.
                </p>
              ) : (
                <div className="flex flex-wrap gap-1.5">
                  {item.issues.map((issue) => (
                    <span
                      key={`${item.id}-${issue.code}`}
                      title={issue.message}
                      className={`rounded-lg px-2 py-1 text-[10px] leading-4 ${
                        issue.severity === "error"
                          ? "bg-rose-50 text-rose-700 dark:bg-rose-500/10 dark:text-rose-300"
                          : issue.severity === "warn"
                            ? "bg-amber-50 text-amber-800 dark:bg-amber-500/10 dark:text-amber-300"
                            : "bg-[var(--surface-2)] text-[var(--text-tertiary)]"
                      }`}
                    >
                      <span className="font-black">{FIELD_LABELS[issue.field]}:</span>{" "}
                      {issue.message}
                    </span>
                  ))}
                </div>
              )}

              {item.tags.length > 0 && (
                <div className="flex flex-wrap items-center gap-1">
                  {item.tags.slice(0, 6).map((tag) => (
                    <span
                      key={`${item.id}-tag-${tag}`}
                      className="rounded-full border border-[var(--border-subtle)] px-2 py-0.5 text-[10px] text-[var(--text-tertiary)]"
                    >
                      {tag}
                    </span>
                  ))}
                  {item.tags.length > 6 && (
                    <span className="text-[10px] text-[var(--text-tertiary)]">
                      +{toFa(item.tags.length - 6)}
                    </span>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      <p className="px-1 text-[10px] leading-5 text-[var(--text-tertiary)]">
        مرجع امتیاز: هر خطا ۲۲، هر هشدار ۹ و هر نکته ۳ از ۱۰۰ کم می‌کند (حداقل صفر). فهرست
        نمونه‌کارها از {portfolioBase} و مقالات از فرم ویرایش هر مقاله اصلاح می‌شوند؛ بعد از
        ذخیره، همین گزارش بلافاصله تازه می‌شود.
      </p>
    </div>
  );
}
