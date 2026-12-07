import Link from "next/link";

import { toFa } from "@/lib/format";
import Icon from "@/components/Icon";
import type { SeoPageGroup } from "@/lib/seo-pages";

/**
 * نمای کلی سئو — نسخه ۳.۳
 *
 * یک «داشبورد سلامت» که از همان داده‌ی ذخیره‌شده محاسبه می‌شود (بدون درخواست
 * خارجی و بدون کندکردن پنل): طول عنوان/توضیح، صفحات بدون هدف، ناسازگاری
 * noindex، وضعیت تأیید مالکیت، IndexNow و سایتمپ.
 *
 * چرا اینجا و نه در Search Console؟ Search Console وضعیت ایندکس را نشان
 * می‌دهد ولی تا زمانی که خزنده دوباره سر نزند، خطای متای خودمان را نمی‌گوید.
 * این پنل «قبل از انتشار» مشکل را می‌گیرد.
 */

export type AuditPage = {
  key: string;
  label: string;
  path: string;
  // نسخه ۴.۰.۰ — صفحات تخصصی خدمات گروه تازه‌ی "service" دارند.
  group: SeoPageGroup;
  title: string;
  description: string;
  noindex: boolean;
  nofollow: boolean;
  hasTitle: boolean;
  hasDescription: boolean;
  targets: number;
};

type Props = {
  pages: AuditPage[];
  targetCount: number;
  duplicateQueries: string[];
  filesCount: number;
  metaGoogle: boolean;
  metaBing: boolean;
  indexNowCustom: boolean;
  indexNowAutoSubmit: boolean;
  redirectCount: number;
  robotsBlockAll: boolean;
  sitemapCount: number;
  blogTotal: number;
  blogMissingMeta: number;
};

export default function SeoOverview({
  pages,
  targetCount,
  duplicateQueries,
  filesCount,
  metaGoogle,
  metaBing,
  indexNowCustom,
  indexNowAutoSubmit,
  redirectCount,
  robotsBlockAll,
  sitemapCount,
  blogTotal,
  blogMissingMeta,
}: Props) {
  const longTitles = pages.filter((page) => page.title.length > 60);
  const shortDescriptions = pages.filter((page) => page.description.length < 100);
  const longDescriptions = pages.filter((page) => page.description.length > 160);
  // صفحات حقوقی عمداً هدف کلیدواژه ندارند؛ بقیه (core + service) باید هدف داشته باشند.
  const coreWithoutTargets = pages.filter((page) => page.group !== "legal" && page.targets === 0);
  const noindexPages = pages.filter((page) => page.noindex);
  const customTitles = pages.filter((page) => page.hasTitle).length;
  const customDescriptions = pages.filter((page) => page.hasDescription).length;

  return (
    <div className="@container space-y-4">
      <div className="glass card p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold text-[var(--text-primary)]">وضعیت کلی سئو</h2>
            <p className="mt-1 max-w-3xl text-[11px] leading-6 text-[var(--text-tertiary)]">
              همه‌ی مقادیر از تنظیمات ذخیره‌شده‌ی همین پنل محاسبه می‌شوند. فیلد خالی یعنی «متن
              پیش‌فرض طراحی» و هرگز باعث خرابی متا نمی‌شود؛ این گزارش فقط جاهایی را نشان می‌دهد که
              می‌توان بهتری نوشت.
            </p>
          </div>
          <Link href="/admin/seo?tab=pages" className="btn btn-primary px-3 py-2 text-xs">
            ویرایش متای صفحات
          </Link>
        </div>

        <dl className="mt-4 grid gap-2 @2xl:grid-cols-2 @4xl:grid-cols-4">
          <Stat label="صفحه‌ی تحت مدیریت" value={`${toFa(pages.length)} صفحه`} />
          <Stat label="عنوان اختصاصی" value={`${toFa(customTitles)} از ${toFa(pages.length)}`} />
          <Stat label="توضیح اختصاصی" value={`${toFa(customDescriptions)} از ${toFa(pages.length)}`} />
          <Stat label="هدف جستجو" value={toFa(targetCount)} />
          <Stat label="آدرس در سایتمپ" value={toFa(sitemapCount)} />
          <Stat label="فایل تأیید ریشه" value={toFa(filesCount)} />
          <Stat label="ریدایرکت فعال" value={toFa(redirectCount)} />
          <Stat
            label="IndexNow"
            value={indexNowCustom ? "کلید اختصاصی" : "کلید پیش‌فرض"}
            tone={indexNowCustom ? "ok" : "warn"}
          />
          <Stat
            label="ارسال خودکار IndexNow"
            value={indexNowAutoSubmit ? "روشن" : "خاموش"}
            tone={indexNowAutoSubmit ? "ok" : "warn"}
          />
        </dl>
      </div>

      {/* ── هشدارهای بحرانی ─────────────────────────────────────────── */}
      {robotsBlockAll && (
        <div className="rounded-xl border border-rose-300 bg-rose-50 p-4 text-xs leading-6 text-rose-800 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-200">
          <p className="flex items-center gap-1.5 font-black">
            <Icon src="block" size={16} /> robots.txt کل سایت را بسته است
          </p>
          <p className="mt-1">
            تا وقتی این گزینه روشن باشد، گوگل و بینگ هیچ صفحه‌ای را نمی‌بینند. اگر این یک بستن
            موقت است، بعد از انتشار کامل از تب «robots و سایتمپ» خاموشش کنید.
          </p>
          <Link href="/admin/seo?tab=robots" className="mt-2 inline-block font-bold underline">
            رفتن به تنظیمات robots
          </Link>
        </div>
      )}

      {/* ── چک‌لیست ─────────────────────────────────────────────────── */}
      <div className="glass card p-6">
        <h2 className="text-sm font-bold text-[var(--text-primary)]">چک‌لیست قبل از انتشار</h2>
        <ul className="mt-4 space-y-2">
          <Health
            ok={metaGoogle}
            title="تأیید مالکیت گوگل"
            detail={metaGoogle ? "کد متای گوگل ثبت شده است." : "کد متای گوگل ثبت نشده؛ Search Console مالکیت را تأیید نمی‌کند."}
            href="/admin/seo?tab=verification"
          />
          <Health
            ok={metaBing}
            title="تأیید مالکیت بینگ"
            detail={metaBing ? "کد msvalidate.01 ثبت شده است." : "کد متای بینگ ثبت نشده؛ می‌توانید به‌جایش فایل BingSiteAuth.xml بگذارید."}
            href="/admin/seo?tab=verification"
          />
          <Health
            ok={filesCount > 0 || metaGoogle || metaBing}
            title="فایل‌های تأیید در ریشه"
            detail={
              filesCount > 0
                ? `${toFa(filesCount)} فایل ریشه فعال است.`
                : "فایل تأیید ریشه ندارید؛ برای گوگل/بینگ می‌توانید از متا استفاده کنید یا فایل اضافه کنید."
            }
            href="/admin/seo?tab=verification"
          />
          <Health
            ok={sitemapCount > 0}
            title="سایتمپ"
            detail={sitemapCount > 0 ? `${toFa(sitemapCount)} آدرس در sitemap.xml.` : "سایتمپ خالی است یا هنوز ساخته نشده."}
            href="/admin/seo?tab=robots"
          />
          <Health
            ok={longTitles.length === 0}
            title="طول عنوان‌ها"
            detail={
              longTitles.length === 0
                ? "همه‌ی عنوان‌ها در بودجه‌ی ۶۰ کاراکتری (با پسوند برند) هستند."
                : `${toFa(longTitles.length)} عنوان بلندتر از ۶۰ کاراکتر است: ${longTitles.map((p) => p.label).join("، ")}`
            }
            href="/admin/seo?tab=pages"
          />
          <Health
            ok={shortDescriptions.length === 0}
            title="حداقل طول توضیح"
            detail={
              shortDescriptions.length === 0
                ? "هیچ توضیحی کوتاه‌تر از ۱۰۰ کاراکتر نیست."
                : `${toFa(shortDescriptions.length)} توضیح کوتاه‌تر از ۱۰۰ کاراکتر است: ${shortDescriptions.map((p) => p.label).join("، ")}`
            }
            href="/admin/seo?tab=pages"
          />
          <Health
            ok={longDescriptions.length === 0}
            title="حداکثر طول توضیح"
            detail={
              longDescriptions.length === 0
                ? "هیچ توضیحی بلندتر از ۱۶۰ کاراکتر نیست."
                : `${toFa(longDescriptions.length)} توضیح بلندتر از ۱۶۰ کاراکتر است و در گوگل کوتاه می‌شود: ${longDescriptions.map((p) => p.label).join("، ")}`
            }
            href="/admin/seo?tab=pages"
          />
          <Health
            ok={duplicateQueries.length === 0}
            title="رقابت داخلی کلمات"
            detail={
              duplicateQueries.length === 0
                ? "هیچ عبارتی به بیش از یک صفحه وصل نشده است."
                : `این عبارت‌ها به چند صفحه وصل‌اند: ${duplicateQueries.join("، ")}`
            }
            href="/admin/seo?tab=keywords"
          />
          <Health
            ok={coreWithoutTargets.length === 0}
            title="هدف جستجو برای صفحات اصلی"
            detail={
              coreWithoutTargets.length === 0
                ? "همه‌ی صفحات اصلی حداقل یک هدف جستجو دارند."
                : `${toFa(coreWithoutTargets.length)} صفحه بدون هدف: ${coreWithoutTargets.map((p) => p.label).join("، ")}`
            }
            href="/admin/seo?tab=keywords"
          />
          <Health
            ok={noindexPages.length === 0}
            title="صفحات noindex"
            detail={
              noindexPages.length === 0
                ? "هیچ صفحه‌ی عمومی noindex نیست."
                : `${toFa(noindexPages.length)} صفحه از نتایج خارج شده: ${noindexPages.map((p) => p.label).join("، ")}`
            }
            href="/admin/seo?tab=pages"
          />
          <Health
            ok={blogMissingMeta === 0}
            title="متای مقالات"
            detail={
              blogTotal === 0
                ? "مقاله‌ی منتشرشده‌ای وجود ندارد."
                : blogMissingMeta === 0
                  ? `هر ${toFa(blogTotal)} مقاله‌ی منتشرشده عنوان و توضیح سئو دارد.`
                  : `${toFa(blogMissingMeta)} از ${toFa(blogTotal)} مقاله‌ی منتشرشده متای اختصاصی ندارد.`
            }
            href="/admin/blog"
          />
        </ul>
      </div>

      <div className="glass card space-y-2 p-6">
        <h2 className="text-sm font-bold text-[var(--text-primary)]">IndexNow و گوگل — تفاوت مهم</h2>
        <p className="text-[11px] leading-6 text-[var(--text-tertiary)]">
          IndexNow آدرس‌های تازه/ویرایش‌شده را فوری به <b>بینگ، یاندکس، ناور و سزنم</b> اعلام
          می‌کند. <b>گوگل از IndexNow پشتیبانی نمی‌کند</b>؛ مسیر گوگل همان سایتمپ، متای تأیید و
          ابزار URL Inspection در Search Console است. بنابراین این پنل هر دو مسیر را جدا نشان
          می‌دهد و ارسال IndexNow هرگز جای سایتمپ را نمی‌گیرد.
        </p>
      </div>
    </div>
  );
}

function Stat({
  label,
  value,
  tone,
}: {
  label: string;
  value: string;
  tone?: "ok" | "warn";
}) {
  return (
    <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-raised)]/60 px-3 py-2">
      <dt className="text-[10px] text-[var(--text-tertiary)]">{label}</dt>
      <dd
        className={`mt-1 text-sm font-black ${
          tone === "warn"
            ? "text-amber-600 dark:text-amber-300"
            : tone === "ok"
              ? "text-emerald-600 dark:text-emerald-400"
              : "text-[var(--text-primary)]"
        }`}
      >
        {value}
      </dd>
    </div>
  );
}

function Health({
  ok,
  title,
  detail,
  href,
}: {
  ok: boolean;
  title: string;
  detail: string;
  href: string;
}) {
  return (
    <li className="flex items-start gap-2.5 rounded-lg border border-[var(--border-subtle)] p-3">
      <span
        className={`mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full text-[11px] font-black ${
          ok
            ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300"
            : "bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300"
        }`}
        aria-hidden
      >
        {ok ? "✓" : "!"}
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-xs font-bold text-[var(--text-primary)]">{title}</p>
        <p className="mt-0.5 text-[11px] leading-5 text-[var(--text-tertiary)]">{detail}</p>
      </div>
      <Link
        href={href}
        className="shrink-0 rounded-lg px-2 py-1 text-[10px] font-bold text-[var(--brand)] hover:bg-[var(--brand-soft)]"
      >
        اصلاح
      </Link>
    </li>
  );
}
