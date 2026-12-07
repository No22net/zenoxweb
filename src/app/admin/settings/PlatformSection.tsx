"use client";

import { useState } from "react";
import FeedbackForm from "@/components/admin/FeedbackForm";
import ImageUploader from "@/components/ImageUploader";
import { savePlatformContentAction } from "@/app/actions/admin";
import {
  DEFAULT_PLATFORM_CONTENT,
  type PlatformAudience,
  type PlatformContent,
  type PlatformFaqItem,
  type PlatformFeature,
  type PlatformFlowStep,
  type PlatformMetric,
} from "@/lib/platform-content";

/**
 * نسخه ۳.۳ — تب «زنوکس اکوسیستم» در تنظیمات.
 *
 * چرا این تب؟ صفحه‌ی /platform از یک ویترین ساده به یک لندینگ کامل تبدیل شد
 * و طبق قانون پروژه، هیچ متن/تصویر قابل‌تغییری نباید در کد hardcode بماند.
 * این‌جا دو چیز مدیریت می‌شود:
 *  ۱) بنر هیرو در دو نسخه — دسکتاپ (افقی) و موبایل (عمودی) — با alt و لینک
 *     اختیاری. آپلود از همان /api/upload انجام می‌شود (تبدیل به WebP).
 *  ۲) متن همه‌ی سکشن‌ها: بج هیرو، نوار اعتماد، ویژگی‌ها، مراحل، دو مخاطب،
 *     عنوان سکشن‌ها، پرسش‌های متداول و CTA.
 *
 * همه‌ی فیلدها اختیاری‌اند: خالی گذاشتن هر فیلد یعنی «همان متن پیش‌فرض
 * طراحی» (پارسر در lib/platform-content.ts مقدار پیش‌فرض را برمی‌گرداند)،
 * بنابراین هیچ ذخیره‌ای نمی‌تواند صفحه را ناقص کند.
 */

type Props = {
  bannerDesktop: string;
  bannerMobile: string;
  bannerAlt: string;
  bannerHref: string;
  content: PlatformContent;
};

type RowKey = "metrics" | "features" | "flow" | "loopSteps" | "audiences" | "faq";

/** فیلد متنی ساده با برچسب و راهنما */
function Field({
  label,
  value,
  onChange,
  placeholder,
  hint,
  ltr = false,
  textarea = false,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  hint?: string;
  ltr?: boolean;
  textarea?: boolean;
}) {
  return (
    <div>
      <label className="label text-[11px]">{label}</label>
      {textarea ? (
        <textarea
          className="input min-h-16 text-xs leading-6"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
        />
      ) : (
        <input
          dir={ltr ? "ltr" : undefined}
          className="input text-xs"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
        />
      )}
      {hint && <p className="mt-1 text-[10px] leading-4 text-[var(--text-tertiary)]">{hint}</p>}
    </div>
  );
}

/** بخش تاشو — برای گروه‌بندی فرم بلند بدون اینکه ادمین گم شود */
function Panel({
  title,
  hint,
  children,
  open = false,
}: {
  title: string;
  hint?: string;
  children: React.ReactNode;
  open?: boolean;
}) {
  return (
    <details open={open} className="rounded-xl border border-[var(--border-subtle)] p-4">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-2 [&::-webkit-details-marker]:hidden">
        <span className="text-[12px] font-bold text-[var(--text-primary)]">{title}</span>
        <span className="material-symbols text-base text-[var(--text-tertiary)]" aria-hidden>
          expand_more
        </span>
      </summary>
      {hint && <p className="mt-2 text-[10px] leading-5 text-[var(--text-tertiary)]">{hint}</p>}
      <div className="mt-3 space-y-3">{children}</div>
    </details>
  );
}

export default function PlatformSection({
  bannerDesktop,
  bannerMobile,
  bannerAlt,
  bannerHref,
  content,
}: Props) {
  const [data, setData] = useState<PlatformContent>(content);

  const patch = <K extends keyof PlatformContent>(key: K, value: PlatformContent[K]) =>
    setData((prev) => ({ ...prev, [key]: value }));

  /**
   * به‌روزرسانی یک فهرست از ردیف‌ها.
   *
   * نکته‌ی تایپی: نوشتن روی یک index access جنریک (`next[key] = …`) برای
   * unionها مجاز نیست؛ پس این‌جا یک switch صریح نوشته شده. مزیت جانبی: اگر فردا
   * فهرست تازه‌ای اضافه شد، همین switch کامپایل نمی‌شود و یادآوری می‌کند.
   */
  const removeAt = (key: RowKey, index: number) =>
    setData((prev) => {
      switch (key) {
        case "metrics":
          return { ...prev, metrics: prev.metrics.filter((_, i) => i !== index) };
        case "features":
          return { ...prev, features: prev.features.filter((_, i) => i !== index) };
        case "flow":
          return { ...prev, flow: prev.flow.filter((_, i) => i !== index) };
        case "loopSteps":
          return { ...prev, loopSteps: prev.loopSteps.filter((_, i) => i !== index) };
        case "audiences":
          return { ...prev, audiences: prev.audiences.filter((_, i) => i !== index) };
        case "faq":
          return { ...prev, faq: prev.faq.filter((_, i) => i !== index) };
      }
    });

  /**
   * به‌روزرسانی یک ردیف — برای هر فهرست یک تابع کامل تایپ‌شده (بدون cast).
   * اگر روزی شکل یکی از ردیف‌ها عوض شد، همین‌جا خطای تایپ می‌دهد، نه در رندر.
   */
  const patchMetric = (i: number, changes: Partial<PlatformMetric>) =>
    setData((prev) => ({
      ...prev,
      metrics: prev.metrics.map((row, idx) => (idx === i ? { ...row, ...changes } : row)),
    }));
  const patchFeature = (i: number, changes: Partial<PlatformFeature>) =>
    setData((prev) => ({
      ...prev,
      features: prev.features.map((row, idx) => (idx === i ? { ...row, ...changes } : row)),
    }));
  const patchFlow = (i: number, changes: Partial<PlatformFlowStep>) =>
    setData((prev) => ({
      ...prev,
      flow: prev.flow.map((row, idx) => (idx === i ? { ...row, ...changes } : row)),
    }));
  const patchLoopStep = (i: number, changes: Partial<PlatformFlowStep>) =>
    setData((prev) => ({
      ...prev,
      loopSteps: prev.loopSteps.map((row, idx) => (idx === i ? { ...row, ...changes } : row)),
    }));
  const patchFaq = (i: number, changes: Partial<PlatformFaqItem>) =>
    setData((prev) => ({
      ...prev,
      faq: prev.faq.map((row, idx) => (idx === i ? { ...row, ...changes } : row)),
    }));
  const patchAudience = (i: number, changes: Partial<PlatformAudience>) =>
    setData((prev) => ({
      ...prev,
      audiences: prev.audiences.map((row, idx) => (idx === i ? { ...row, ...changes } : row)),
    }));

  return (
    <FeedbackForm
      action={savePlatformContentAction}
      label="ذخیره صفحه‌ی اکوسیستم"
      className="glass card space-y-4 p-6"
    >
      <div>
        <h2 className="text-sm font-bold text-[var(--text-primary)]">صفحه‌ی زنوکس اکوسیستم</h2>
        <p className="mt-1 text-[11px] leading-6 text-[var(--text-tertiary)]">
          تیتر و توضیح اصلی صفحه در تب «متن‌های صفحات» → «صفحه زنوکس اکوسیستم» ویرایش می‌شود؛
          این‌جا بنر هیرو و متن بقیه‌ی سکشن‌ها را کنترل می‌کنید.
        </p>
      </div>

      {/* ------------------------------ بنر هیرو ------------------------------ */}
      <Panel
        title="بنر هیرو (دسکتاپ و موبایل)"
        hint="دو تصویر جدا برای دو اندازه‌ی صفحه: بنر دسکتاپ کنار تیتر می‌نشیند و بنر موبایل زیر متن. اگر فقط یکی را آپلود کنید، همان در هر دو حالت استفاده می‌شود؛ اگر هیچ‌کدام نباشد، طرح گرافیکی خود سایت نمایش داده می‌شود."
        open
      >
        <div className="grid gap-3 @4xl:grid-cols-2">
          <div className="rounded-lg border border-[var(--border-subtle)] p-3">
            <ImageUploader
              name="platformBannerDesktop"
              defaultValue={bannerDesktop}
              label="بنر دسکتاپ — پیشنهاد ۱۶۰۰×۸۰۰"
            />
            <p className="mt-2 text-[10px] leading-5 text-[var(--text-tertiary)]">
              نسبت پیشنهادی ۲:۱ افقی. تصویر هنگام آپلود به WebP تبدیل و حداکثر تا ۱۹۲۰px کوچک
              می‌شود.
            </p>
          </div>
          <div className="rounded-lg border border-[var(--border-subtle)] p-3">
            <ImageUploader
              name="platformBannerMobile"
              defaultValue={bannerMobile}
              label="بنر موبایل — پیشنهاد ۹۰۰×۱۲۰۰"
            />
            <p className="mt-2 text-[10px] leading-5 text-[var(--text-tertiary)]">
              نسبت عمودی ۳:۴ روی گوشی بهتر می‌نشیند؛ جزئیات مهم را وسط کادر نگه دارید.
            </p>
          </div>
        </div>
        <div className="grid gap-3 @4xl:grid-cols-2">
          <div>
            <label className="label text-[11px]">متن جایگزین بنر (alt)</label>
            <input
              name="platformBannerAlt"
              className="input text-xs"
              defaultValue={bannerAlt}
              placeholder="مثلاً: نمای پنل زنوکس کنترل"
            />
            <p className="mt-1 text-[10px] leading-4 text-[var(--text-tertiary)]">
              برای سئو و صفحه‌خوان‌ها؛ خالی بماند از نام سایت استفاده می‌شود.
            </p>
          </div>
          <div>
            <label className="label text-[11px]">لینک بنر (اختیاری)</label>
            <input
              name="platformBannerHref"
              dir="ltr"
              className="input text-xs"
              defaultValue={bannerHref}
              placeholder="/contact"
            />
            <p className="mt-1 text-[10px] leading-4 text-[var(--text-tertiary)]">
              خالی بگذارید تا بنر فقط تصویر باشد.
            </p>
          </div>
        </div>
      </Panel>

      {/* ------------------------------ هیرو ------------------------------ */}
      <Panel title="هیرو" open>
        <div className="grid gap-3 @4xl:grid-cols-2">
          <Field
            label="بج بالای تیتر"
            value={data.heroBadge}
            onChange={(value) => patch("heroBadge", value)}
          />
          <Field
            label="دکمه‌ی اصلی — متن"
            value={data.heroPrimaryLabel}
            onChange={(value) => patch("heroPrimaryLabel", value)}
          />
          <Field
            label="دکمه‌ی اصلی — لینک"
            value={data.heroPrimaryHref}
            onChange={(value) => patch("heroPrimaryHref", value)}
            ltr
          />
          <Field
            label="دکمه‌ی دوم — متن"
            value={data.heroSecondaryLabel}
            onChange={(value) => patch("heroSecondaryLabel", value)}
          />
          <Field
            label="دکمه‌ی دوم — لینک"
            value={data.heroSecondaryHref}
            onChange={(value) => patch("heroSecondaryHref", value)}
            ltr
          />
        </div>
        <div className="grid gap-3 @4xl:grid-cols-2">
          <Field
            label="بج روی بنر"
            value={data.bannerBadge}
            onChange={(value) => patch("bannerBadge", value)}
          />
          <Field
            label="کپشن زیر بنر"
            value={data.bannerCaption}
            onChange={(value) => patch("bannerCaption", value)}
          />
        </div>
      </Panel>

      {/* --------------------------- حلقه‌ی اکوسیستم --------------------------- */}
      <Panel
        title="حلقه‌ی اکوسیستم (ساخت → پایش → رشد)"
        hint="نمودار سه‌مرحله‌ای بالای محصول‌ها. مرحله‌ها به‌ترتیب نمایش داده می‌شوند؛ عنوان و توضیح هر کدام قابل ویرایش است."
      >
        <div className="grid gap-3 @4xl:grid-cols-2">
          <Field label="عنوان" value={data.loopTitle} onChange={(value) => patch("loopTitle", value)} />
          <Field
            label="زیرعنوان"
            value={data.loopSubtitle}
            onChange={(value) => patch("loopSubtitle", value)}
          />
        </div>
        <div className="space-y-2">
          {data.loopSteps.map((step, i) => (
            <div key={i} className="space-y-2 rounded-lg border border-[var(--border-subtle)] p-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold text-[var(--text-secondary)]">
                  مرحله {i + 1}
                </span>
                <button
                  type="button"
                  onClick={() => removeAt("loopSteps", i)}
                  className="text-[11px] text-rose-600"
                >
                  حذف
                </button>
              </div>
              <input
                className="input text-xs"
                value={step.title}
                onChange={(e) => patchLoopStep(i, { title: e.target.value })}
                placeholder="عنوان مرحله"
              />
              <textarea
                className="input min-h-14 text-xs leading-6"
                value={step.text}
                onChange={(e) => patchLoopStep(i, { text: e.target.value })}
                placeholder="توضیح مرحله"
              />
            </div>
          ))}
        </div>
        <button
          type="button"
          className="btn btn-ghost text-[11px]"
          onClick={() =>
            setData((prev) => ({ ...prev, loopSteps: [...prev.loopSteps, { title: "", text: "" }] }))
          }
        >
          + مرحله تازه
        </button>
      </Panel>

      {/* ------------------------------ زنوکس کنترل ------------------------------ */}
      <Panel
        title="زنوکس کنترل (zenoxctl.ir)"
        hint="محصول مرکزی اکوسیستم؛ سکشن اختصاصی صفحه با همین متن‌ها ساخته می‌شود. نقطه‌های فهرست را هر خط یکی بنویسید."
      >
        <div className="grid gap-3 @4xl:grid-cols-2">
          <Field
            label="بج/نام محصول"
            value={data.controlBadge}
            onChange={(value) => patch("controlBadge", value)}
            hint="مثلاً: زنوکس کنترل — zenoxctl.ir"
          />
          <Field
            label="عنوان سکشن"
            value={data.controlTitle}
            onChange={(value) => patch("controlTitle", value)}
          />
          <Field
            label="زیرعنوان سکشن"
            value={data.controlSubtitle}
            onChange={(value) => patch("controlSubtitle", value)}
          />
        </div>
        <Field
          label="توضیح"
          value={data.controlText}
          onChange={(value) => patch("controlText", value)}
          textarea
        />
        <div>
          <label className="label text-[11px]">نقطه‌ها (هر خط یکی)</label>
          <textarea
            className="input min-h-24 text-xs leading-6"
            value={data.controlPoints.join("\n")}
            onChange={(e) =>
              patch(
                "controlPoints",
                e.target.value
                  .split("\n")
                  .map((line) => line.trim())
                  .filter(Boolean),
              )
            }
            placeholder={"پایش زنده\nدیپلوی یک‌کلیکی"}
          />
        </div>
        <div className="grid gap-3 @4xl:grid-cols-2">
          <Field
            label="دکمه‌ی اصلی — متن"
            value={data.controlCtaLabel}
            onChange={(value) => patch("controlCtaLabel", value)}
          />
          <Field
            label="دکمه‌ی اصلی — لینک"
            value={data.controlCtaHref}
            onChange={(value) => patch("controlCtaHref", value)}
            ltr
            hint="لینک خارجی (https) در تب تازه باز می‌شود."
          />
          <Field
            label="دکمه‌ی دوم — متن"
            value={data.controlSecondaryLabel}
            onChange={(value) => patch("controlSecondaryLabel", value)}
          />
          <Field
            label="دکمه‌ی دوم — لینک"
            value={data.controlSecondaryHref}
            onChange={(value) => patch("controlSecondaryHref", value)}
            ltr
          />
        </div>
      </Panel>

      {/* ------------------------------ زنوکس بکلینک ------------------------------ */}
      <Panel
        title="زنوکس بکلینک (zbacklink.ir)"
        hint="سکشن اختصاصی پروفایل، انتشار محتوا و لینک در صفحه‌ی اکوسیستم. خالی گذاشتن هر فیلد یعنی متن پیش‌فرض طراحی؛ نقطه‌های فهرست را هر خط یکی بنویسید."
      >
        <div className="grid gap-3 @4xl:grid-cols-2">
          <Field
            label="بج/نام محصول"
            value={data.backlinkBadge}
            onChange={(value) => patch("backlinkBadge", value)}
            hint="مثلاً: زنوکس بکلینک — zbacklink.ir"
          />
          <Field
            label="عنوان سکشن"
            value={data.backlinkTitle}
            onChange={(value) => patch("backlinkTitle", value)}
          />
          <Field
            label="زیرعنوان سکشن"
            value={data.backlinkSubtitle}
            onChange={(value) => patch("backlinkSubtitle", value)}
          />
        </div>
        <Field
          label="توضیح"
          value={data.backlinkText}
          onChange={(value) => patch("backlinkText", value)}
          textarea
        />
        <div>
          <label className="label text-[11px]">نقطه‌ها (هر خط یکی)</label>
          <textarea
            className="input min-h-24 text-xs leading-6"
            value={data.backlinkPoints.join("\n")}
            onChange={(e) =>
              patch(
                "backlinkPoints",
                e.target.value
                  .split("\n")
                  .map((line) => line.trim())
                  .filter(Boolean),
              )
            }
            placeholder={"صفحه‌ی عمومی حرفه‌ای\nانتشار مقاله در وبلاگ تیم\nلینک dofollow بعد از تأیید مالکیت"}
          />
        </div>
        <div className="grid gap-3 @4xl:grid-cols-2">
          <Field
            label="دکمه‌ی اصلی — متن"
            value={data.backlinkCtaLabel}
            onChange={(value) => patch("backlinkCtaLabel", value)}
          />
          <Field
            label="دکمه‌ی اصلی — لینک"
            value={data.backlinkCtaHref}
            onChange={(value) => patch("backlinkCtaHref", value)}
            ltr
            hint="لینک خارجی (https) در تب تازه باز می‌شود."
          />
          <Field
            label="دکمه‌ی دوم — متن"
            value={data.backlinkSecondaryLabel}
            onChange={(value) => patch("backlinkSecondaryLabel", value)}
          />
          <Field
            label="دکمه‌ی دوم — لینک"
            value={data.backlinkSecondaryHref}
            onChange={(value) => patch("backlinkSecondaryHref", value)}
            ltr
          />
        </div>
      </Panel>

      {/* --------------------------- ورود یکپارچه --------------------------- */}
      <Panel
        title="ورود یکپارچه‌ی زنوکس (Zenox ID)"
        hint="سکشن «یک حساب برای سایت و کنترل». متن باید با رفتار واقعی سیستم بخواند: کد یک‌بارمصرف + PKCE، بدون جابه‌جایی رمز بین دامنه‌ها؛ بکلینک ورود پیامکی مستقل دارد."
      >
        <div className="grid gap-3 @4xl:grid-cols-2">
          <Field
            label="بج سکشن"
            value={data.loginBadge}
            onChange={(value) => patch("loginBadge", value)}
          />
          <Field
            label="عنوان سکشن"
            value={data.loginTitle}
            onChange={(value) => patch("loginTitle", value)}
          />
          <Field
            label="زیرعنوان سکشن"
            value={data.loginSubtitle}
            onChange={(value) => patch("loginSubtitle", value)}
          />
        </div>
        <Field
          label="توضیح"
          value={data.loginText}
          onChange={(value) => patch("loginText", value)}
          textarea
        />
        <div>
          <label className="label text-[11px]">نقطه‌ها (هر خط یکی)</label>
          <textarea
            className="input min-h-20 text-xs leading-6"
            value={data.loginPoints.join("\n")}
            onChange={(e) =>
              patch(
                "loginPoints",
                e.target.value
                  .split("\n")
                  .map((line) => line.trim())
                  .filter(Boolean),
              )
            }
          />
        </div>
        <div className="grid gap-3 @4xl:grid-cols-2">
          <Field
            label="دکمه — متن"
            value={data.loginCtaLabel}
            onChange={(value) => patch("loginCtaLabel", value)}
          />
          <Field
            label="دکمه — لینک"
            value={data.loginCtaHref}
            onChange={(value) => patch("loginCtaHref", value)}
            ltr
          />
        </div>
      </Panel>

      {/* ------------------------------ نوار اعتماد ------------------------------ */}
      <Panel
        title="نوار اعتماد (اعداد)"
        hint="برای اعداد واقعی از توکن استفاده کنید: {{portfolio_count}}، {{delivered_orders}}، {{customers}}، {{supported_sites}} — مقدار واقعی از دیتابیس همان سرور جایگزین می‌شود."
      >
        <div className="space-y-2">
          {data.metrics.map((metric, i) => (
            <div key={i} className="grid gap-2 @4xl:grid-cols-[1fr_1.4fr_auto]">
              <input
                className="input text-xs"
                value={metric.value}
                onChange={(e) => patchMetric(i, { value: e.target.value })}
                placeholder="مقدار (یا توکن)"
              />
              <input
                className="input text-xs"
                value={metric.label}
                onChange={(e) => patchMetric(i, { label: e.target.value })}
                placeholder="برچسب"
              />
              <button
                type="button"
                onClick={() => removeAt("metrics", i)}
                className="text-[11px] text-rose-600"
              >
                حذف
              </button>
            </div>
          ))}
        </div>
        <button
          type="button"
          className="btn btn-ghost text-[11px]"
          onClick={() =>
            setData((prev) => ({
              ...prev,
              metrics: [...prev.metrics, { value: "", label: "", icon: "check" }],
            }))
          }
        >
          + متریک تازه
        </button>
      </Panel>

      {/* ------------------------------ ویژگی‌ها ------------------------------ */}
      <Panel title="ویژگی‌ها و ابزارها">
        <div className="grid gap-3 @4xl:grid-cols-2">
          <Field
            label="عنوان سکشن"
            value={data.featuresTitle}
            onChange={(value) => patch("featuresTitle", value)}
          />
          <Field
            label="زیرعنوان سکشن"
            value={data.featuresSubtitle}
            onChange={(value) => patch("featuresSubtitle", value)}
          />
        </div>
        <div className="space-y-2">
          {data.features.map((feature, i) => (
            <div key={i} className="space-y-2 rounded-lg border border-[var(--border-subtle)] p-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold text-[var(--text-secondary)]">
                  ویژگی {i + 1}
                </span>
                <button
                  type="button"
                  onClick={() => removeAt("features", i)}
                  className="text-[11px] text-rose-600"
                >
                  حذف
                </button>
              </div>
              <div className="grid gap-2 @3xl:grid-cols-[8rem_1fr]">
                <input
                  dir="ltr"
                  className="input text-xs"
                  value={feature.icon}
                  onChange={(e) => patchFeature(i, { icon: e.target.value })}
                  placeholder="monitor_heart"
                  title="نام آیکون Material Symbols"
                />
                <input
                  className="input text-xs"
                  value={feature.title}
                  onChange={(e) => patchFeature(i, { title: e.target.value })}
                  placeholder="عنوان"
                />
              </div>
              <textarea
                className="input min-h-16 text-xs leading-6"
                value={feature.text}
                onChange={(e) => patchFeature(i, { text: e.target.value })}
                placeholder="توضیح کوتاه"
              />
            </div>
          ))}
        </div>
        <button
          type="button"
          className="btn btn-ghost text-[11px]"
          onClick={() =>
            setData((prev) => ({
              ...prev,
              features: [...prev.features, { icon: "hub", title: "", text: "" }],
            }))
          }
        >
          + ویژگی تازه
        </button>
      </Panel>

      {/* ------------------------------ مراحل ------------------------------ */}
      <Panel title="مسیر اکوسیستم (مراحل)">
        <div className="grid gap-3 @4xl:grid-cols-2">
          <Field label="عنوان" value={data.flowTitle} onChange={(value) => patch("flowTitle", value)} />
          <Field
            label="زیرعنوان"
            value={data.flowSubtitle}
            onChange={(value) => patch("flowSubtitle", value)}
          />
        </div>
        <div className="space-y-2">
          {data.flow.map((step, i) => (
            <div key={i} className="space-y-2 rounded-lg border border-[var(--border-subtle)] p-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold text-[var(--text-secondary)]">
                  مرحله {i + 1}
                </span>
                <button
                  type="button"
                  onClick={() => removeAt("flow", i)}
                  className="text-[11px] text-rose-600"
                >
                  حذف
                </button>
              </div>
              <input
                className="input text-xs"
                value={step.title}
                onChange={(e) => patchFlow(i, { title: e.target.value })}
                placeholder="عنوان مرحله"
              />
              <textarea
                className="input min-h-14 text-xs leading-6"
                value={step.text}
                onChange={(e) => patchFlow(i, { text: e.target.value })}
                placeholder="توضیح مرحله"
              />
            </div>
          ))}
        </div>
        <button
          type="button"
          className="btn btn-ghost text-[11px]"
          onClick={() =>
            setData((prev) => ({ ...prev, flow: [...prev.flow, { title: "", text: "" }] }))
          }
        >
          + مرحله تازه
        </button>
      </Panel>

      {/* ------------------------------ مخاطبان ------------------------------ */}
      <Panel
        title="دو مخاطب: سازمان‌ها و کسب‌وکارهای شخصی"
        hint="هر پنل یک CTA مستقل دارد؛ نقطه‌های هر پنل را هر خط یکی بنویسید."
      >
        <div className="grid gap-3 @4xl:grid-cols-2">
          <Field
            label="عنوان سکشن"
            value={data.audiencesTitle}
            onChange={(value) => patch("audiencesTitle", value)}
          />
          <Field
            label="زیرعنوان سکشن"
            value={data.audiencesSubtitle}
            onChange={(value) => patch("audiencesSubtitle", value)}
          />
        </div>
        <div className="space-y-3">
          {data.audiences.map((audience, i) => (
            <div key={i} className="space-y-2 rounded-lg border border-[var(--border-subtle)] p-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold text-[var(--text-secondary)]">
                  مخاطب {i + 1}
                </span>
                <button
                  type="button"
                  onClick={() => removeAt("audiences", i)}
                  className="text-[11px] text-rose-600"
                >
                  حذف
                </button>
              </div>
              <div className="grid gap-2 @4xl:grid-cols-[8rem_1fr_1fr]">
                <input
                  dir="ltr"
                  className="input text-xs"
                  value={audience.icon}
                  onChange={(e) => patchAudience(i, { icon: e.target.value })}
                  placeholder="apartment"
                  title="نام آیکون Material Symbols"
                />
                <input
                  className="input text-xs"
                  value={audience.kicker}
                  onChange={(e) => patchAudience(i, { kicker: e.target.value })}
                  placeholder="برچسب بالای عنوان"
                />
                <input
                  className="input text-xs"
                  value={audience.title}
                  onChange={(e) => patchAudience(i, { title: e.target.value })}
                  placeholder="عنوان"
                />
              </div>
              <textarea
                className="input min-h-14 text-xs leading-6"
                value={audience.text}
                onChange={(e) => patchAudience(i, { text: e.target.value })}
                placeholder="توضیح"
              />
              <textarea
                className="input min-h-20 text-xs leading-6"
                value={audience.points.join("\n")}
                onChange={(e) =>
                  patchAudience(i, {
                    points: e.target.value
                      .split("\n")
                      .map((line) => line.trim())
                      .filter(Boolean),
                  })
                }
                placeholder={"نقطه‌ها — هر خط یکی\nپایش مستمر\nدسترسی چندنقشی"}
              />
              <div className="grid gap-2 @3xl:grid-cols-2">
                <input
                  className="input text-xs"
                  value={audience.ctaLabel}
                  onChange={(e) => patchAudience(i, { ctaLabel: e.target.value })}
                  placeholder="متن دکمه"
                />
                <input
                  dir="ltr"
                  className="input text-xs"
                  value={audience.ctaHref}
                  onChange={(e) => patchAudience(i, { ctaHref: e.target.value })}
                  placeholder="/consultation"
                />
              </div>
            </div>
          ))}
        </div>
        <button
          type="button"
          className="btn btn-ghost text-[11px]"
          onClick={() =>
            setData((prev) => ({
              ...prev,
              audiences: [
                ...prev.audiences,
                {
                  icon: "groups",
                  kicker: "",
                  title: "",
                  text: "",
                  points: [],
                  ctaLabel: "مشاوره رایگان",
                  ctaHref: "/consultation",
                },
              ],
            }))
          }
        >
          + مخاطب تازه
        </button>
      </Panel>

      {/* ------------------------------ عنوان سکشن‌ها ------------------------------ */}
      <Panel title="عنوان بقیه‌ی سکشن‌ها">
        <div className="grid gap-3 @4xl:grid-cols-2">
          <Field
            label="ویترین ابزارها — عنوان"
            value={data.toolsTitle}
            onChange={(value) => patch("toolsTitle", value)}
          />
          <Field
            label="ویترین ابزارها — زیرعنوان"
            value={data.toolsSubtitle}
            onChange={(value) => patch("toolsSubtitle", value)}
          />
          <Field
            label="پرسش‌های متداول — عنوان"
            value={data.faqTitle}
            onChange={(value) => patch("faqTitle", value)}
          />
          <Field
            label="پرسش‌های متداول — زیرعنوان"
            value={data.faqSubtitle}
            onChange={(value) => patch("faqSubtitle", value)}
          />
        </div>
      </Panel>

      {/* ------------------------------ FAQ ------------------------------ */}
      <Panel title="پرسش‌های متداول">
        <div className="space-y-2">
          {data.faq.map((item, i) => (
            <div key={i} className="space-y-2 rounded-lg border border-[var(--border-subtle)] p-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold text-[var(--text-secondary)]">
                  پرسش {i + 1}
                </span>
                <button
                  type="button"
                  onClick={() => removeAt("faq", i)}
                  className="text-[11px] text-rose-600"
                >
                  حذف
                </button>
              </div>
              <input
                className="input text-xs font-bold"
                value={item.q}
                onChange={(e) => patchFaq(i, { q: e.target.value })}
                placeholder="پرسش"
              />
              <textarea
                className="input min-h-16 text-xs leading-6"
                value={item.a}
                onChange={(e) => patchFaq(i, { a: e.target.value })}
                placeholder="پاسخ"
              />
            </div>
          ))}
        </div>
        <button
          type="button"
          className="btn btn-ghost text-[11px]"
          onClick={() => setData((prev) => ({ ...prev, faq: [...prev.faq, { q: "", a: "" }] }))}
        >
          + پرسش تازه
        </button>
      </Panel>

      {/* ------------------------------ CTA ------------------------------ */}
      <Panel title="دعوت پایانی (CTA)">
        <div className="grid gap-3 @4xl:grid-cols-2">
          <Field label="عنوان" value={data.ctaTitle} onChange={(value) => patch("ctaTitle", value)} />
          <Field
            label="متن"
            value={data.ctaText}
            onChange={(value) => patch("ctaText", value)}
            textarea
          />
          <Field label="متن دکمه" value={data.ctaLabel} onChange={(value) => patch("ctaLabel", value)} />
          <Field
            label="لینک دکمه"
            value={data.ctaHref}
            onChange={(value) => patch("ctaHref", value)}
            ltr
          />
        </div>
      </Panel>

      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" className="btn btn-primary">
          ذخیره صفحه‌ی اکوسیستم
        </button>
        <button
          type="button"
          className="btn btn-ghost text-xs"
          onClick={() => setData(DEFAULT_PLATFORM_CONTENT)}
        >
          برگشت به متن‌های پیش‌فرض
        </button>
        <span className="text-[10px] text-[var(--text-tertiary)]">
          ذخیره بلافاصله روی صفحه‌ی /platform اعمال می‌شود.
        </span>
      </div>

      {/* مقدار ارسالی به سرور — همه‌ی متن‌ها یک JSON، پارسر مقاوم سمت سرور */}
      <input type="hidden" name="platformContent" value={JSON.stringify(data)} />
    </FeedbackForm>
  );
}
