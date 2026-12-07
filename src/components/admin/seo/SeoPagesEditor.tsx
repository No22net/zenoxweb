"use client";

import { useState } from "react";

import { toFa } from "@/lib/format";
import {
  SEO_PAGES,
  SEO_PAGE_DEFAULTS,
  keywordMapForPage,
  type SeoKeywordTarget,
  type SeoPageEntry,
  type SeoPageKey,
  type SeoPages,
} from "@/lib/seo-pages";

/**
 * ویرایشگر متای همه‌ی صفحات — نسخه ۳.۳
 *
 * چرا کلاینتی؟ مالک باید هم‌زمان که تیتر/توضیح را می‌نویسد، طول واقعی و
 * پیش‌نمایش گوگل/شبکه‌های اجتماعی را ببیند. خودِ ذخیره با FeedbackForm و
 * server action انجام می‌شود و کل وضعیت در یک فیلد JSON مخفی می‌رود
 * (`seoPagesJson`)؛ سرور همان را با parseSeoPages دوباره اعتبارسنجی می‌کند.
 *
 * فیلد خالی = «از پیش‌فرض طراحی استفاده کن»، پس هیچ صفحه‌ای با خالی‌کردن یک
 * فیلد متای بد نمی‌گیرد.
 */

type Draft = {
  title: string;
  description: string;
  /** کلیدواژه‌های دستی همین صفحه — به‌صورت چیپ ویرایش می‌شوند، نه فیلد کاما */
  keywords: string[];
  canonical: string;
  ogImage: string;
  ogTitle: string;
  ogDescription: string;
  noindex: boolean;
  nofollow: boolean;
};

function draftFrom(entry?: Partial<SeoPageEntry>): Draft {
  return {
    title: entry?.title ?? "",
    description: entry?.description ?? "",
    keywords: entry?.keywords ?? [],
    canonical: entry?.canonical ?? "",
    ogImage: entry?.ogImage ?? "",
    ogTitle: entry?.ogTitle ?? "",
    ogDescription: entry?.ogDescription ?? "",
    noindex: entry?.noindex === true,
    nofollow: entry?.nofollow === true,
  };
}

function serialize(drafts: Record<string, Draft>): SeoPages {
  const out: SeoPages = {};
  for (const page of SEO_PAGES) {
    const draft = drafts[page.key];
    if (!draft) continue;
    const entry: Partial<SeoPageEntry> = {};
    if (draft.title.trim()) entry.title = draft.title.trim().slice(0, 120);
    if (draft.description.trim()) entry.description = draft.description.trim().slice(0, 320);
    const keywords = draft.keywords.map((keyword) => keyword.replace(/\s+/g, " ").trim()).filter(Boolean);
    if (keywords.length > 0) entry.keywords = Array.from(new Set(keywords)).slice(0, 40);
    if (draft.canonical.trim()) entry.canonical = draft.canonical.trim().slice(0, 300);
    if (draft.ogImage.trim()) entry.ogImage = draft.ogImage.trim().slice(0, 500);
    if (draft.ogTitle.trim()) entry.ogTitle = draft.ogTitle.trim().slice(0, 120);
    if (draft.ogDescription.trim()) entry.ogDescription = draft.ogDescription.trim().slice(0, 320);
    if (draft.noindex) entry.noindex = true;
    if (draft.nofollow) entry.nofollow = true;
    if (Object.keys(entry).length > 0) out[page.key] = entry;
  }
  return out;
}

const GROUPS: { key: "core" | "service" | "legal"; label: string; hint: string }[] = [
  { key: "core", label: "صفحات اصلی", hint: "صفحه‌هایی که مستقیم روی جذب مشتری اثر دارند." },
  { key: "service", label: "صفحات تخصصی خدمات", hint: "شش صفحه‌ی مستقل خدمات؛ هر کدام عنوان و توضیح سئوی خودش را دارد." },
  { key: "legal", label: "صفحات حقوقی", hint: "برای اعتماد و الزامات گوگل/OAuth؛ ایندکس‌پذیر بمانند." },
];

export default function SeoPagesEditor({
  savedPages,
  targets,
  siteName,
  siteUrl,
  defaultOgImage,
}: {
  savedPages: SeoPages;
  targets: SeoKeywordTarget[];
  siteName: string;
  siteUrl: string;
  defaultOgImage: string;
}) {
  const [drafts, setDrafts] = useState<Record<string, Draft>>(() => {
    const out: Record<string, Draft> = {};
    for (const page of SEO_PAGES) out[page.key] = draftFrom(savedPages[page.key]);
    return out;
  });

  const payload = JSON.stringify(serialize(drafts));
  const host = siteUrl.replace(/^https?:\/\//, "").replace(/\/+$/, "");
  // بودجه‌ی عنوان: قالب ریشه `%s | Brand` اضافه می‌شود؛ ۶۰ کاراکتر کل است.
  const titleBudget = Math.max(24, 60 - ` | ${siteName}`.length);

  function update(key: SeoPageKey, patch: Partial<Draft>) {
    setDrafts((prev) => ({ ...prev, [key]: { ...prev[key], ...patch } }));
  }

  function reset(key: SeoPageKey) {
    setDrafts((prev) => ({ ...prev, [key]: draftFrom({}) }));
  }

  return (
    <div className="@container space-y-5">
      <div className="glass card p-6">
        <h2 className="text-sm font-bold text-[var(--text-primary)]">متای صفحات</h2>
        <p className="mt-1 max-w-3xl text-[11px] leading-6 text-[var(--text-tertiary)]">
          برای هر صفحه عنوان، توضیح، کلیدواژه، canonical و کارت شبکه‌های اجتماعی را جدا تنظیم کن.
          فیلد خالی یعنی «همان متن پیش‌فرض طراحی»؛ دکمه‌ی «پیش‌فرض» همه را به همان حالت برمی‌گرداند.
          عبارت‌های نقشه‌ی کلمات خودکار به متای همان صفحه اضافه می‌شوند و با ذخیره‌ی این فرم، کلیدواژه‌های دستی هر صفحه در نقشه هم ثبت می‌شوند.
        </p>
      </div>

      {GROUPS.map((group) => {
        const groupPages = SEO_PAGES.filter((page) => page.group === group.key);
        return (
          <section key={group.key} className="space-y-2">
            <div className="px-1">
              <h3 className="text-xs font-black text-[var(--text-secondary)]">{group.label}</h3>
              <p className="mt-0.5 text-[10px] text-[var(--text-tertiary)]">{group.hint}</p>
            </div>
            {groupPages.map((page) => {
              const draft = drafts[page.key];
              const def = SEO_PAGE_DEFAULTS[page.key];
              const mapped = keywordMapForPage(targets, page.key);
              const effectiveTitle = draft.title.trim() || def.title;
              const effectiveDescription = draft.description.trim() || def.description;
              const socialImage = draft.ogImage.trim() || defaultOgImage;
              const socialTitle = draft.ogTitle.trim() || effectiveTitle;
              const socialDescription = draft.ogDescription.trim() || effectiveDescription;

              return (
                <details
                  key={page.key}
                  className="glass card overflow-hidden"
                  open={page.key === "home"}
                >
                  <summary className="flex cursor-pointer list-none flex-wrap items-center justify-between gap-2 px-5 py-4">
                    <div className="flex min-w-0 items-center gap-2">
                      <span className="material-symbols text-base text-[var(--brand)]" aria-hidden>
                        seo
                      </span>
                      <span className="text-sm font-bold text-[var(--text-primary)]">
                        {page.label}
                      </span>
                      <span dir="ltr" className="font-mono text-[10px] text-[var(--text-tertiary)]">
                        {page.path}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-bold">
                      {draft.title.trim() ? <Badge ok>عنوان</Badge> : <Badge>عنوان پیش‌فرض</Badge>}
                      {draft.description.trim() ? <Badge ok>توضیح</Badge> : <Badge>توضیح پیش‌فرض</Badge>}
                      {mapped.length > 0 && <Badge ok>{toFa(mapped.length)} هدف</Badge>}
                      {draft.noindex && <Badge warn>noindex</Badge>}
                      {draft.nofollow && <Badge warn>nofollow</Badge>}
                    </div>
                  </summary>

                  <div className="grid gap-4 border-t border-[var(--border-subtle)] p-5 @4xl:grid-cols-[1.3fr_1fr]">
                    <div className="space-y-3">
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <label className="label" htmlFor={`seo_${page.key}_title`}>
                            عنوان سئو (Title)
                          </label>
                          <button
                            type="button"
                            onClick={() => reset(page.key)}
                            className="rounded-lg px-2 py-1 text-[10px] font-bold text-[var(--text-tertiary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]"
                          >
                            بازگرداندن به پیش‌فرض
                          </button>
                        </div>
                        <input
                          id={`seo_${page.key}_title`}
                          value={draft.title}
                          onChange={(event) => update(page.key, { title: event.target.value })}
                          maxLength={120}
                          className="input"
                          placeholder={def.title}
                        />
                        <LengthHint
                          value={effectiveTitle.length}
                          good={titleBudget}
                          max={120}
                          label="عنوان (با احتساب «| برند»)"
                        />
                      </div>

                      <div>
                        <label className="label" htmlFor={`seo_${page.key}_description`}>
                          توضیح متا (Description)
                        </label>
                        <textarea
                          id={`seo_${page.key}_description`}
                          value={draft.description}
                          onChange={(event) => update(page.key, { description: event.target.value })}
                          maxLength={320}
                          className="input min-h-20"
                          placeholder={def.description}
                        />
                        <LengthHint
                          value={effectiveDescription.length}
                          good={160}
                          max={320}
                          label="توضیح (ایده‌آل ۱۰۰ تا ۱۶۰)"
                          min={100}
                        />
                      </div>

                      <div>
                        <label className="label" htmlFor={`seo_${page.key}_keyword_input`}>
                          کلیدواژه‌های همین صفحه
                        </label>
                        <KeywordChips
                          id={`seo_${page.key}_keyword_input`}
                          value={draft.keywords}
                          onChange={(next) => update(page.key, { keywords: next })}
                          placeholder={def.keywords[0] ?? "کلیدواژه‌ی تازه…"}
                        />
                        <p className="mt-1 text-[11px] leading-5 text-[var(--text-tertiary)]">
                          بنویس و Enter بزن؛ هر کلیدواژه چیپ می‌شود و با × حذف. خالی = کلیدواژه‌های
                          پیش‌فرض همین صفحه.
                        </p>
                        {mapped.length > 0 && (
                          <div className="mt-2 rounded-lg bg-[var(--glass-soft-bg)] p-2">
                            <p className="text-[10px] font-bold text-[var(--text-tertiary)]">
                              از نقشه‌ی جستجو (خودکار، بدون نیاز به کپی):
                            </p>
                            <div className="mt-1 flex flex-wrap gap-1">
                              {mapped.map((keyword) => (
                                <span
                                  key={keyword}
                                  className="rounded-full bg-[var(--brand-soft)] px-2 py-0.5 text-[10px] font-bold text-[var(--brand)]"
                                >
                                  {keyword}
                                </span>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>

                      <div className="grid gap-3 @2xl:grid-cols-2">
                        <div>
                          <label className="label" htmlFor={`seo_${page.key}_canonical`}>
                            canonical (اختیاری)
                          </label>
                          <input
                            id={`seo_${page.key}_canonical`}
                            value={draft.canonical}
                            onChange={(event) => update(page.key, { canonical: event.target.value })}
                            className="input text-xs"
                            dir="ltr"
                            placeholder={def.canonical}
                          />
                        </div>
                        <div>
                          <label className="label" htmlFor={`seo_${page.key}_ogImage`}>
                            تصویر OG (اختیاری)
                          </label>
                          <input
                            id={`seo_${page.key}_ogImage`}
                            value={draft.ogImage}
                            onChange={(event) => update(page.key, { ogImage: event.target.value })}
                            className="input text-xs"
                            dir="ltr"
                            placeholder={defaultOgImage}
                          />
                        </div>
                        <div>
                          <label className="label" htmlFor={`seo_${page.key}_ogTitle`}>
                            عنوان OG (اختیاری)
                          </label>
                          <input
                            id={`seo_${page.key}_ogTitle`}
                            value={draft.ogTitle}
                            onChange={(event) => update(page.key, { ogTitle: event.target.value })}
                            className="input text-xs"
                            maxLength={120}
                            placeholder="خالی = همان عنوان سئو"
                          />
                        </div>
                        <div>
                          <label className="label" htmlFor={`seo_${page.key}_ogDescription`}>
                            توضیح OG (اختیاری)
                          </label>
                          <input
                            id={`seo_${page.key}_ogDescription`}
                            value={draft.ogDescription}
                            onChange={(event) => update(page.key, { ogDescription: event.target.value })}
                            className="input text-xs"
                            maxLength={320}
                            placeholder="خالی = همان توضیح متا"
                          />
                        </div>
                      </div>

                      <div className="grid gap-2 @2xl:grid-cols-2">
                        <Toggle
                          checked={draft.noindex}
                          onChange={(checked) => update(page.key, { noindex: checked })}
                          title="noindex"
                          detail="صفحه از نتایج گوگل خارج شود (بهتر است follow روشن بماند)."
                          id={`seo_${page.key}_noindex`}
                        />
                        <Toggle
                          checked={draft.nofollow}
                          onChange={(checked) => update(page.key, { nofollow: checked })}
                          title="nofollow"
                          detail="لینک‌های این صفحه دنبال نشوند."
                          id={`seo_${page.key}_nofollow`}
                        />
                      </div>
                    </div>

                    {/* ── پیش‌نمایش‌ها ── */}
                    <div className="space-y-3">
                      <div>
                        <p className="text-[11px] font-bold text-[var(--text-tertiary)]">
                          پیش‌نمایش نتیجه‌ی گوگل
                        </p>
                        <div className="mt-1 rounded-xl border border-[var(--border-subtle)] bg-white p-4 dark:bg-[var(--bg-raised)]">
                          <p className="truncate text-[11px] text-[#3c4043] dark:text-[var(--text-tertiary)]" dir="ltr">
                            {host}
                            {page.path === "/" ? "" : page.path}
                          </p>
                          <p className="mt-1 line-clamp-2 text-[16px] leading-6 text-[#1a0dab] dark:text-[#8ab4f8]">
                            {effectiveTitle}
                            <span className="text-[#3c4043] dark:text-[var(--text-tertiary)]">
                              {" "}
                              | {siteName}
                            </span>
                          </p>
                          <p className="mt-1 line-clamp-3 text-[12px] leading-5 text-[#4d5156] dark:text-[var(--text-secondary)]">
                            {effectiveDescription}
                          </p>
                        </div>
                      </div>

                      <div>
                        <p className="text-[11px] font-bold text-[var(--text-tertiary)]">
                          کارت شبکه‌های اجتماعی
                        </p>
                        <div className="mt-1 overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-raised)]">
                          <div
                            className="h-28 w-full bg-[var(--surface-2)] bg-cover bg-center"
                            style={{ backgroundImage: `url(${socialImage})` }}
                            role="img"
                            aria-label="پیش‌نمایش تصویر اشتراک‌گذاری"
                          />
                          <div className="space-y-1 p-3">
                            <p className="text-[10px] uppercase text-[var(--text-tertiary)]" dir="ltr">
                              {host}
                            </p>
                            <p className="line-clamp-2 text-xs font-bold text-[var(--text-primary)]">
                              {socialTitle}
                            </p>
                            <p className="line-clamp-2 text-[11px] leading-5 text-[var(--text-tertiary)]">
                              {socialDescription}
                            </p>
                          </div>
                        </div>
                      </div>

                      {page.hint && (
                        <p className="rounded-lg bg-[var(--glass-soft-bg)] px-3 py-2 text-[11px] leading-5 text-[var(--text-tertiary)]">
                          {page.hint}
                        </p>
                      )}

                      {mapped.length > 0 && (
                        <div className="rounded-lg border border-[var(--border-subtle)] p-3">
                          <p className="text-[10px] font-bold text-[var(--text-tertiary)]">
                            از نقشه‌ی جستجو (خودکار به متا اضافه می‌شوند)
                          </p>
                          <div className="mt-2 flex flex-wrap gap-1">
                            {mapped.map((query) => (
                              <span
                                key={query}
                                className="rounded-full bg-[var(--brand-soft)] px-2 py-0.5 text-[10px] font-bold text-[var(--brand)]"
                              >
                                {query}
                              </span>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                </details>
              );
            })}
          </section>
        );
      })}

      <input type="hidden" name="seoPagesJson" value={payload} readOnly />
    </div>
  );
}

/**
 * ویرایشگر چیپ‌محور کلیدواژه‌ها — همان الگوی نقشه‌ی کلمات.
 * ورودی خالی هیچ چیپی نمی‌سازد؛ تکراری هم اضافه نمی‌شود.
 */
function KeywordChips({
  id,
  value,
  onChange,
  placeholder,
}: {
  id: string;
  value: string[];
  onChange: (next: string[]) => void;
  placeholder?: string;
}) {
  const [draft, setDraft] = useState("");

  function add() {
    const keyword = draft.replace(/\s+/g, " ").trim();
    if (!keyword) return;
    if (!value.some((item) => item.trim().toLowerCase() === keyword.toLowerCase())) {
      onChange([...value, keyword].slice(0, 40));
    }
    setDraft("");
  }

  return (
    <div className="rounded-lg border border-[var(--border-subtle)] p-2">
      {value.length > 0 && (
        <div className="mb-2 flex flex-wrap gap-1.5">
          {value.map((keyword) => (
            <span
              key={keyword}
              className="inline-flex items-center gap-1 rounded-full bg-[var(--brand-soft)] px-2 py-0.5 text-[10px] font-bold text-[var(--brand)]"
            >
              {keyword}
              <button
                type="button"
                onClick={() => onChange(value.filter((item) => item !== keyword))}
                className="rounded-full px-1 text-[11px] leading-none text-[var(--brand)] hover:bg-[var(--brand)] hover:text-[var(--text-invert)]"
                aria-label={`حذف کلیدواژه ${keyword}`}
              >
                ×
              </button>
            </span>
          ))}
        </div>
      )}
      <div className="flex gap-1.5">
        <input
          id={id}
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              add();
            }
          }}
          maxLength={80}
          className="input text-xs"
          placeholder={placeholder ?? "کلیدواژه‌ی تازه…"}
        />
        <button
          type="button"
          onClick={add}
          disabled={!draft.trim()}
          className="btn btn-ghost shrink-0 px-3 py-1.5 text-[11px] disabled:opacity-40"
        >
          افزودن
        </button>
      </div>
    </div>
  );
}

function Toggle({
  id,
  checked,
  onChange,
  title,
  detail,
}: {
  id: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  title: string;
  detail: string;
}) {
  return (
    <label
      htmlFor={id}
      className="flex cursor-pointer items-start gap-2 rounded-lg border border-[var(--border-subtle)] p-3 text-xs"
    >
      <input
        id={id}
        type="checkbox"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
        className="mt-0.5"
      />
      <span>
        <span className="font-bold text-[var(--text-primary)]">{title}</span>
        <span className="block text-[11px] leading-5 text-[var(--text-tertiary)]">{detail}</span>
      </span>
    </label>
  );
}

function Badge({ children, ok, warn }: { children: React.ReactNode; ok?: boolean; warn?: boolean }) {
  const cls = warn
    ? "bg-rose-100 text-rose-700 dark:bg-rose-500/10 dark:text-rose-300"
    : ok
      ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300"
      : "bg-[var(--surface-2)] text-[var(--text-tertiary)]";
  return <span className={`rounded-full px-2 py-0.5 ${cls}`}>{children}</span>;
}

function LengthHint({
  value,
  good,
  max,
  label,
  min,
}: {
  value: number;
  good: number;
  max: number;
  label: string;
  min?: number;
}) {
  const tone =
    value === 0
      ? "text-[var(--text-tertiary)]"
      : min && value < min
        ? "text-amber-600 dark:text-amber-300"
        : value <= good
          ? "text-emerald-600 dark:text-emerald-400"
          : value <= max
            ? "text-amber-600 dark:text-amber-300"
            : "text-rose-600 dark:text-rose-400";
  return (
    <p className={`mt-1 text-[10px] leading-5 ${tone}`}>
      {toFa(value)} کاراکتر — {label}
      {min && value > 0 && value < min ? " (کوتاه‌تر از حد پیشنهادی)" : ""}
      {value > good ? " (کمی بلند؛ ممکن است کوتاه شود)" : ""}
    </p>
  );
}
