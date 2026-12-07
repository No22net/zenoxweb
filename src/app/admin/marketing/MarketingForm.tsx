"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  cancelCampaignAction,
  createMarketingCampaignAction,
  previewAudienceCountAction,
  sendCampaignBatchAction,
  sendTestSmsAction,
} from "@/app/actions/marketing";
import { AUDIENCE_LABELS, type AudienceType } from "@/lib/marketing-shared";
import { analyzeSmsText, MAX_SMS_CHARS } from "@/lib/marketing/sms-text";
import type { AudiencePreview, CampaignProgress, CreateCampaignResult } from "@/lib/marketing/types";
import { emitError, emitSuccess } from "@/lib/ui-feedback";

const PRODUCT_TYPE_OPTIONS = [
  { value: "TEMPLATE", label: "خریداران قالب" },
  { value: "TELEGRAM_BOT", label: "خریداران ربات تلگرامی" },
  { value: "DEPLOYMENT_ONLY", label: "سفارش‌دهندگان فقط-دیپلوی" },
];

const ORDER_STATUS_OPTIONS = [
  { value: "AWAITING_QUOTE", label: "در انتظار پیش‌فاکتور" },
  { value: "QUOTED", label: "پیش‌فاکتور صادر شد" },
  { value: "APPROVED_BY_CUSTOMER", label: "تایید مشتری - در انتظار پرداخت" },
  { value: "PAID", label: "پرداخت شد" },
  { value: "IN_PROGRESS", label: "در حال اجرا" },
  { value: "DEPLOYED", label: "دیپلوی شد" },
  { value: "DELIVERED", label: "تحویل داده شد" },
  { value: "CANCELLED", label: "لغو شده" },
];

const ROLE_OPTIONS = [
  { value: "CUSTOMER", label: "مشتری‌ها" },
  { value: "ADMIN", label: "ادمین‌ها" },
  { value: "OWNER", label: "مالک" },
];

const SMS_PRESETS = [
  {
    label: "تخفیف",
    text: "سلام {نام} عزیز،\nتخفیف ویژه‌ی این هفته روی خدمات طراحی و دیپلوی فعال شد. برای استفاده، همین پیام را به پشتیبانی پاسخ دهید.",
  },
  {
    label: "یادآوری سفارش",
    text: "سلام {نام} عزیز،\nسفارش شما در حال انجام است و وضعیت آن را می‌توانید در پنل کاربری ببینید. ممنون که همراه زنوکس هستید.",
  },
  {
    label: "معرفی خدمات",
    text: "سلام {نام} عزیز،\nخدمات زنوکس: طراحی سایت اختصاصی، هویت بصری و اتوماسیون کسب‌وکار. برای مشاوره‌ی رایگان پاسخ دهید.",
  },
];

type Phase = "COMPOSE" | "REVIEW" | "SENDING" | "DONE";

/**
 * ساخت کمپین در دو مرحله: نوشتن و بازبینی. ارسال واقعی بعد از تایید، به‌صورت
 * دسته‌های ۲۰ نفره انجام می‌شود تا هر درخواست کوتاه بماند و نوار پیشرفت واقعی
 * باشد. بستن مرورگر ارسال را «نصفه» رها نمی‌کند: کمپین و وضعیت تک‌تک
 * گیرندگان در دیتابیس است و از تاریخچه «ادامه» می‌شود.
 */
export default function MarketingForm({
  smsReady,
  emailReady,
  smsProviderLabel,
  emailProviderLabel,
}: {
  smsReady: boolean;
  emailReady: boolean;
  smsProviderLabel: string;
  emailProviderLabel: string;
}) {
  const router = useRouter();
  const [phase, setPhase] = useState<Phase>("COMPOSE");
  const [channel, setChannel] = useState<"SMS" | "EMAIL">("SMS");
  const [audienceType, setAudienceType] = useState<AudienceType>("ALL");
  const [audienceParam, setAudienceParam] = useState("");
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");

  const [preview, setPreview] = useState<AudiencePreview | null>(null);
  const [counting, setCounting] = useState(true);
  const [testPhone, setTestPhone] = useState("");
  const [testPending, setTestPending] = useState(false);

  const [creating, setCreating] = useState(false);
  const [result, setResult] = useState<CreateCampaignResult | null>(null);
  const [progress, setProgress] = useState<CampaignProgress | null>(null);
  const [error, setError] = useState("");
  const stopRef = useRef(false);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const analysis = useMemo(() => analyzeSmsText(body), [body]);
  const providerReady = channel === "SMS" ? smsReady : emailReady;
  const providerLabel = channel === "SMS" ? smsProviderLabel : emailProviderLabel;
  const created = result && result.ok ? result : null;

  const paramOptions =
    audienceType === "PRODUCT_BUYERS"
      ? PRODUCT_TYPE_OPTIONS
      : audienceType === "ORDER_STATUS"
        ? ORDER_STATUS_OPTIONS
        : audienceType === "ROLE"
          ? ROLE_OPTIONS
          : null;

  // پیش‌نمایش شمارش — هر تغییر فیلتر یک شمارش سبک سمت سرور می‌زند؛ پاسخ‌های
  // قدیمی با پرچم cancelled نادیده گرفته می‌شوند تا عدد اشتباه نمایش داده نشود.
  useEffect(() => {
    let cancelled = false;
    setPreview(null);
    setCounting(true);
    previewAudienceCountAction(audienceType, audienceParam, channel)
      .then((res) => {
        if (!cancelled) setPreview(res);
      })
      .catch(() => {
        if (!cancelled) setPreview(null);
      })
      .finally(() => {
        if (!cancelled) setCounting(false);
      });
    return () => {
      cancelled = true;
    };
  }, [audienceType, audienceParam, channel]);

  function validate(): string | null {
    if (!providerReady) {
      return channel === "SMS"
        ? "هیچ Provider پیامکی برای تبلیغات پیکربندی نشده است؛ اول مرکز اتصالات را کامل کنید."
        : "هیچ Provider ایمیلی پیکربندی نشده است؛ اول SMTP را در مرکز اتصالات تنظیم کنید.";
    }
    if (channel === "SMS") {
      if (!analysis.text) return "متن پیامک خالی است.";
      if (analysis.characters > MAX_SMS_CHARS) {
        return `متن پیامک بیش از ${MAX_SMS_CHARS} کاراکتر است.`;
      }
    } else {
      if (!subject.trim()) return "برای ایمیل، موضوع را وارد کنید.";
      if (!body.trim()) return "متن ایمیل خالی است.";
    }
    if (!preview || preview.count === 0) return "با این فیلتر هیچ مخاطب معتبری وجود ندارد.";
    return null;
  }

  function goReview() {
    const problem = validate();
    if (problem) {
      setError(problem);
      emitError(problem);
      return;
    }
    setError("");
    setPhase("REVIEW");
  }

  async function runBatches(campaignId: string) {
    for (;;) {
      if (stopRef.current) break;
      const res = await sendCampaignBatchAction(campaignId);
      if (!res.ok) {
        setError(res.message);
        emitError(res.message);
        break;
      }
      setProgress(res.progress);
      if (res.done || res.progress.remaining === 0) break;
      await new Promise((resolve) => setTimeout(resolve, 120));
    }
    if (mountedRef.current) setPhase("DONE");
    router.refresh();
  }

  async function startSending() {
    if (!preview) return;
    setCreating(true);
    setError("");

    const formData = new FormData();
    formData.set("channel", channel);
    formData.set("audienceType", audienceType);
    formData.set("audienceParam", audienceParam);
    formData.set("subject", subject);
    formData.set("body", body);

    const res = await createMarketingCampaignAction(formData);
    setCreating(false);

    if (!res.ok) {
      setError(res.message);
      emitError(res.message);
      return;
    }

    setResult(res);
    setProgress(null);
    setPhase("SENDING");
    emitSuccess(`کمپین ساخته شد؛ ارسال ${res.total} پیام شروع شد.`);
    stopRef.current = false;
    await runBatches(res.campaignId);
  }

  async function stopSending() {
    if (!created) return;
    stopRef.current = true;
    const res = await cancelCampaignAction(created.campaignId);
    if (res.ok) {
      setProgress(res.progress);
      setPhase("DONE");
      emitSuccess("کمپین متوقف شد؛ بقیه‌ی گیرندگان ارسال نشدند.");
    } else {
      emitError(res.message);
    }
  }

  async function handleTestSend() {
    if (!testPhone.trim()) {
      emitError("شماره‌ی تست را وارد کنید.");
      return;
    }
    setTestPending(true);
    const formData = new FormData();
    formData.set("phone", testPhone);
    formData.set("body", body);
    const res = await sendTestSmsAction(formData);
    setTestPending(false);
    if (res.ok) emitSuccess(res.message);
    else emitError(res.message);
  }

  function reset() {
    stopRef.current = false;
    setPhase("COMPOSE");
    setResult(null);
    setProgress(null);
    setError("");
    setSubject("");
    setBody("");
  }

  const percent = progress && progress.total > 0 ? Math.round((progress.processed / progress.total) * 100) : 0;
  const estimatedSms = channel === "SMS" && preview ? analysis.parts * preview.count : 0;

  return (
    <form
      className="glass card space-y-4 p-6"
      onSubmit={(event) => {
        event.preventDefault();
        if (phase === "COMPOSE") goReview();
      }}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-bold text-[var(--text-primary)]">
          {phase === "COMPOSE" && "ساخت کمپین جدید"}
          {phase === "REVIEW" && "بازبینی نهایی"}
          {phase === "SENDING" && "در حال ارسال"}
          {phase === "DONE" && "نتیجه‌ی کمپین"}
        </h2>
        <span className="text-[11px] text-[var(--text-tertiary)]">
          مرحله: {phase === "COMPOSE" ? "۱ از ۳" : phase === "REVIEW" ? "۲ از ۳" : "۳ از ۳"}
        </span>
      </div>

      {!providerReady && phase === "COMPOSE" && (
        <p className="rounded-xl bg-amber-50 px-3 py-2 text-xs leading-6 text-amber-700 dark:bg-amber-500/10 dark:text-amber-300">
          Provider فعالی برای کانال {channel === "SMS" ? "پیامک" : "ایمیل"} وجود ندارد. تا پیکربندی
          مرکز اتصالات، ساخت کمپین ممکن نیست.
        </p>
      )}

      {phase === "COMPOSE" && (
        <>
          <div className="grid gap-3 @2xl:grid-cols-2">
            <div>
              <label className="label">کانال ارسال</label>
              <div className="flex gap-2 text-xs">
                <button
                  type="button"
                  onClick={() => setChannel("SMS")}
                  className={`rounded-lg px-3 py-1.5 font-bold ${
                    channel === "SMS" ? "bg-[var(--brand)] text-[var(--text-invert)]" : "bg-[var(--surface-2)] text-[var(--text-secondary)]"
                  }`}
                >
                  پیامک
                </button>
                <button
                  type="button"
                  onClick={() => setChannel("EMAIL")}
                  className={`rounded-lg px-3 py-1.5 font-bold ${
                    channel === "EMAIL" ? "bg-[var(--brand)] text-[var(--text-invert)]" : "bg-[var(--surface-2)] text-[var(--text-secondary)]"
                  }`}
                >
                  ایمیل
                </button>
              </div>
              <p className="mt-1 text-[11px] text-[var(--text-tertiary)]">
                Provider: {providerLabel || "—"}
              </p>
            </div>

            <div>
              <label className="label">مخاطب هدف</label>
              <select
                className="input"
                value={audienceType}
                onChange={(event) => {
                  setAudienceType(event.target.value as AudienceType);
                  setAudienceParam("");
                }}
              >
                {Object.entries(AUDIENCE_LABELS).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {paramOptions && (
            <div>
              <label className="label">جزئیات فیلتر</label>
              <select
                className="input"
                value={audienceParam}
                onChange={(event) => setAudienceParam(event.target.value)}
                required
              >
                <option value="">— انتخاب کنید —</option>
                {paramOptions.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="rounded-xl bg-[var(--surface-2)] px-3 py-2 text-xs font-bold text-[var(--text-secondary)]">
            {counting ? (
              "در حال شمارش مخاطبان..."
            ) : preview ? (
              <span>
                {preview.count} مخاطب معتبر
                {preview.duplicates > 0 && <span className="font-normal"> — {preview.duplicates} تکراری حذف شد</span>}
                {preview.invalid > 0 && <span className="font-normal"> — {preview.invalid} شماره/ایمیل نامعتبر</span>}
                {preview.optOut > 0 && <span className="font-normal"> — {preview.optOut} انصراف از تبلیغات</span>}
              </span>
            ) : (
              "شمارش مخاطبان ممکن نشد."
            )}
          </div>

          {channel === "EMAIL" && (
            <div>
              <label className="label">موضوع ایمیل</label>
              <input
                className="input"
                value={subject}
                onChange={(event) => setSubject(event.target.value)}
                placeholder="مثلاً: تخفیف ویژه تابستانه"
                required
              />
            </div>
          )}

          <div>
            <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
              <label className="label mb-0">متن پیام</label>
              {channel === "SMS" && (
                <div className="flex flex-wrap gap-1">
                  {SMS_PRESETS.map((preset) => (
                    <button
                      key={preset.label}
                      type="button"
                      onClick={() => setBody(preset.text)}
                      className="rounded-full bg-[var(--surface-2)] px-2.5 py-1 text-[11px] font-bold text-[var(--text-secondary)] transition hover:text-[var(--text-primary)]"
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
              )}
            </div>
            <textarea
              className="input min-h-[130px]"
              value={body}
              onChange={(event) => setBody(event.target.value)}
              placeholder={
                channel === "SMS"
                  ? "متن پیامک... می‌توانید از {نام} استفاده کنید"
                  : "متن ایمیل..."
              }
              maxLength={channel === "SMS" ? MAX_SMS_CHARS : undefined}
              required
            />

            {channel === "SMS" && (
              <div className="mt-2 flex flex-wrap items-center gap-3 text-[11px] text-[var(--text-tertiary)]">
                <span className={analysis.characters > MAX_SMS_CHARS ? "text-rose-600" : ""}>
                  {analysis.characters} کاراکتر
                </span>
                <span className={analysis.parts > 4 ? "font-bold text-amber-600" : ""}>
                  {analysis.parts} بخش پیامک ({analysis.encoding === "GSM7" ? "لاتین" : "فارسی/UCS-2"})
                </span>
                <span>{analysis.remaining} جای خالی در بخش جاری</span>
                {preview ? <span>تخمین ارسال: {analysis.parts * preview.count} پیامک</span> : null}
                {analysis.parts > 4 && <span className="font-bold text-amber-600">— متن بلند است؛ هزینه چند برابر می‌شود.</span>}
              </div>
            )}
            <p className="mt-1 text-[11px] text-[var(--text-tertiary)]">
              متغیر <code dir="ltr">{"{نام}"}</code> فقط یک راهنمای متنی است؛ هر پیامک همان متن را
              می‌گیرد. برای شخصی‌سازی واقعی به قالب Provider نیاز است.
            </p>
          </div>

          {channel === "SMS" && (
            <div className="rounded-xl border border-[var(--border-subtle)] p-3">
              <label className="label">ارسال آزمایشی به شماره خودتان</label>
              <div className="flex flex-wrap gap-2">
                <input
                  className="input max-w-[220px]"
                  dir="ltr"
                  inputMode="numeric"
                  placeholder="09121234567"
                  value={testPhone}
                  onChange={(event) => setTestPhone(event.target.value)}
                />
                <button
                  type="button"
                  onClick={handleTestSend}
                  disabled={testPending || !body.trim()}
                  className="btn btn-ghost text-xs"
                >
                  {testPending ? "در حال ارسال..." : "ارسال تست"}
                </button>
              </div>
              <p className="mt-1 text-[11px] text-[var(--text-tertiary)]">
                تست، کمپین نمی‌سازد و در تاریخچه نمی‌آید؛ فقط یک لاگ ارسال ثبت می‌شود.
              </p>
            </div>
          )}

          {error && (
            <p className="rounded-xl bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:bg-rose-500/10 dark:text-rose-300">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={counting || !providerReady || !preview || preview.count === 0}
            className="btn btn-primary w-full"
          >
            بازبینی و ارسال
          </button>
        </>
      )}

      {phase === "REVIEW" && preview && (
        <>
          <div className="space-y-2 rounded-xl border border-[var(--border-subtle)] p-4 text-xs">
            <div className="flex justify-between gap-3">
              <span className="text-[var(--text-secondary)]">کانال</span>
              <span className="font-bold">{channel === "SMS" ? "پیامک" : "ایمیل"}</span>
            </div>
            <div className="flex justify-between gap-3">
              <span className="text-[var(--text-secondary)]">Provider</span>
              <span className="font-bold">{providerLabel}</span>
            </div>
            <div className="flex justify-between gap-3">
              <span className="text-[var(--text-secondary)]">مخاطب</span>
              <span className="font-bold">
                {AUDIENCE_LABELS[audienceType]} — {preview.count} نفر
              </span>
            </div>
            {channel === "SMS" && (
              <>
                <div className="flex justify-between gap-3">
                  <span className="text-[var(--text-secondary)]">طول متن</span>
                  <span className="font-bold">
                    {analysis.parts} بخش ({analysis.characters} کاراکتر)
                  </span>
                </div>
                <div className="flex justify-between gap-3">
                  <span className="text-[var(--text-secondary)]">تعداد پیامک</span>
                  <span className="font-bold">{estimatedSms}</span>
                </div>
              </>
            )}
            {preview.duplicates + preview.invalid + preview.optOut > 0 && (
              <p className="pt-1 text-[11px] text-[var(--text-tertiary)]">
                {preview.duplicates} تکراری، {preview.invalid} نامعتبر و {preview.optOut} انصراف‌داده
                از لیست حذف شده‌اند.
              </p>
            )}
            <div className="max-h-32 overflow-y-auto whitespace-pre-wrap rounded-lg bg-[var(--surface-2)] p-3 text-[11px] leading-6">
              {channel === "EMAIL" && subject && (
                <p className="mb-1 font-bold">موضوع: {subject}</p>
              )}
              {channel === "SMS" ? analysis.text : body.trim()}
            </div>
          </div>

          {error && (
            <p className="rounded-xl bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:bg-rose-500/10 dark:text-rose-300">
              {error}
            </p>
          )}

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setPhase("COMPOSE")}
              disabled={creating}
              className="btn btn-ghost"
            >
              برگشت و ویرایش
            </button>
            <button
              type="button"
              onClick={startSending}
              disabled={creating}
              className="btn btn-primary flex-1"
            >
              {creating ? "در حال ساخت کمپین..." : `تایید و ارسال به ${preview.count} نفر`}
            </button>
          </div>
        </>
      )}

      {phase === "SENDING" && (
        <>
          <p className="text-xs leading-6 text-[var(--text-secondary)]">
            ارسال به‌صورت دسته‌های ۲۰ نفره انجام می‌شود. این صفحه را نبندید؛ اگر بستید، از
            تاریخچه‌ی کمپین‌ها می‌توانید ارسال را ادامه دهید.
          </p>
          <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--surface-2)]">
            <div
              className="h-full rounded-full bg-[var(--brand)] transition-all"
              style={{ width: `${percent}%` }}
            />
          </div>
          <div className="flex flex-wrap justify-between gap-2 text-xs font-bold">
            <span>{percent}%</span>
            <span className="text-[var(--text-secondary)]">
              {progress ? `${progress.processed} از ${progress.total}` : "در حال آماده‌سازی..."}
            </span>
          </div>
          {progress && (
            <div className="flex flex-wrap gap-3 text-[11px] text-[var(--text-secondary)]">
              <span className="text-emerald-600">موفق: {progress.sent}</span>
              <span className="text-rose-600">ناموفق: {progress.failed}</span>
              <span>باقی‌مانده: {progress.remaining}</span>
            </div>
          )}
          {error && (
            <p className="rounded-xl bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:bg-rose-500/10 dark:text-rose-300">
              {error}
            </p>
          )}
          <button type="button" onClick={stopSending} className="btn btn-ghost w-full text-xs">
            توقف کمپین
          </button>
        </>
      )}

      {phase === "DONE" && (
        <>
          {progress ? (
            <div className="grid grid-cols-3 gap-2 text-center text-xs">
              <div className="rounded-xl bg-emerald-50 p-3 dark:bg-emerald-500/10">
                <div className="text-lg font-black text-emerald-700 dark:text-emerald-300">{progress.sent}</div>
                <div className="text-emerald-700 dark:text-emerald-300">موفق</div>
              </div>
              <div className="rounded-xl bg-rose-50 p-3 dark:bg-rose-500/10">
                <div className="text-lg font-black text-rose-700 dark:text-rose-300">{progress.failed}</div>
                <div className="text-rose-700 dark:text-rose-300">ناموفق</div>
              </div>
              <div className="rounded-xl bg-[var(--surface-2)] p-3">
                <div className="text-lg font-black">{progress.skipped}</div>
                <div className="text-[var(--text-secondary)]">ارسال‌نشده</div>
              </div>
            </div>
          ) : (
            <p className="text-xs text-[var(--text-secondary)]">هنوز شمارشی ثبت نشده است.</p>
          )}

          {error && (
            <p className="rounded-xl bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:bg-rose-500/10 dark:text-rose-300">
              {error}
            </p>
          )}

          {progress?.status === "COMPLETED" && (
            <p className="rounded-xl bg-emerald-50 px-3 py-2 text-xs text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300">
              کمپین با موفقیت کامل شد.
            </p>
          )}
          {progress?.status === "PARTIAL" && (
            <p className="rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-700 dark:bg-amber-500/10 dark:text-amber-300">
              بخشی از ارسال‌ها ناموفق بود؛ از تاریخچه می‌توانید فقط ناموفق‌ها را دوباره بفرستید.
            </p>
          )}

          <button type="button" onClick={reset} className="btn btn-primary w-full">
            ساخت کمپین جدید
          </button>
        </>
      )}
    </form>
  );
}
