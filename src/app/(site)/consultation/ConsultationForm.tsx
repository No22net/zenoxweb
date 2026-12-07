"use client";

import { useActionState, useEffect, useState } from "react";
import {
  requestConsultationOtpAction,
  submitConsultationAction,
  type ConsultationOtpState,
} from "@/app/actions/public-v2";
import { SERVICE_KIND_OPTIONS, resolveServiceKind, type ServiceKind } from "@/lib/service-kinds";

const otpInitial: ConsultationOtpState = { ok: false, message: "" };

// نسخه ۴.۰.۰ — فهرست گزینه‌ها به `lib/service-kinds.ts` منتقل شد تا صف مشاوره‌ی
// پشتیبانی و صفحه‌های خدمت هم از همان برچسب‌ها بخوانند. این re-export برای
// سازگاری با هر مصرف‌کننده‌ی قبلی نگه داشته شده است.
export { SERVICE_KIND_OPTIONS };

/**
 * فرم درخواست مشاوره — دومرحله‌ای (فاز ۲.۰.۱، ضد اسپم):
 * مرحله ۱) مشخصات و توضیح پروژه → ارسال کد تایید به شماره
 * مرحله ۲) کد ۶ رقمی پیامکی → ثبت نهایی (سمت سرور بدون consumeOtp موفق
 * هیچ رکوردی درج نمی‌شود؛ یعنی اسپمر بدون دسترسی به شماره واقعی نمی‌تواند
 * درخواست ثبت کند.)
 * مقادیر مرحله ۱ در draft (state اکشن) و فیلدهای hidden فرم مرحله ۲ حمل
 * می‌شوند و سرور در ثبت نهایی همه را دوباره اعتبارسنجی می‌کند.
 */
export default function ConsultationForm() {
  const [reqState, reqAction, reqPending] = useActionState(requestConsultationOtpAction, otpInitial);
  const [submitState, submitAction, submitPending] = useActionState(submitConsultationAction, otpInitial);
  // خدمت انتخاب‌شده در فرم. مقدار اولیه‌ی ثابت است تا رندر سرور و کلاینت یکی
  // باشد (بدون hydration mismatch).
  const [serviceKind, setServiceKind] = useState<ServiceKind>("WEBSITE");
  // نسخه ۴.۰.۱ — اسلاگ صفحه‌ی مبدأ (`/consultation?service=seo`) برای انتساب
  // سرنخ؛ همان پارامتر انتخاب خدمت، بدون خواندن searchParams در سرور.
  const [sourcePage, setSourcePage] = useState("");

  // نسخه ۴.۰.۰ — رویداد GA4 فقط یک‌بار و فقط پس از ثبت موفق ارسال می‌شود؛
  // هیچ داده‌ی شخصی (نام/شماره/ایمیل) به لایه‌ی آنالیتیکس نمی‌رود.
  useEffect(() => {
    if (!submitState.ok) return;
    const holder = window as unknown as { dataLayer?: Record<string, unknown>[] };
    holder.dataLayer = holder.dataLayer || [];
    holder.dataLayer.push({ event: "consultation_submitted", service_kind: serviceKind });
  }, [submitState.ok, serviceKind]);

  // نسخه ۴.۰.۰ — پیش‌انتخاب خدمت از لینک صفحه‌ی خدمت
  // (`/consultation?service=seo`). عمداً سمت کلاینت و بعد از hydration خوانده
  // می‌شود، نه با `searchParams` در سرور: خواندن searchParams این صفحه را
  // dynamic می‌کرد و کش ISR آن (که AGENTS.md الزام کرده) از بین می‌رفت. تا
  // لحظه‌ی اجرای این افکت، فرم با همان HTML ایستا و کامل در دسترس است.
  useEffect(() => {
    const requested = new URLSearchParams(window.location.search).get("service");
    if (!requested) return;
    setServiceKind(resolveServiceKind(requested));
    // سرور مقدار را با فهرست مجاز تطبیق می‌دهد؛ این‌جا فقط منتقل می‌شود.
    setSourcePage(requested.slice(0, 40));
  }, []);
  // «برگشت به مرحله ۱» — کاربر دکمه‌ی اصلاح را زده؛ تا وقتی true است فرم
  // مرحله ۱ نمایش داده می‌شود حتی اگر state مرحله ۱ موفق باشد.
  const [editing, setEditing] = useState(false);

  const step2Draft = !editing && reqState.ok && reqState.step === "VERIFY" && reqState.draft ? reqState.draft : null;

  if (submitState.ok) {
    return (
      <div className="card space-y-3 rounded-lg border border-emerald-300 bg-emerald-50 p-8 text-center">
        <p className="text-lg font-bold text-emerald-700">{submitState.message}</p>
      </div>
    );
  }

  if (step2Draft) {
    return (
      <form action={submitAction} className="card space-y-4 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-raised)] p-6">
        {/* مقادیر مرحله ۱ به‌صورت hidden — سرور دوباره همه را اعتبارسنجی می‌کند */}
        <input type="hidden" name="name" value={step2Draft.name ?? ""} />
        <input type="hidden" name="phone" value={step2Draft.phone ?? ""} />
        <input type="hidden" name="email" value={step2Draft.email ?? ""} />
        <input type="hidden" name="serviceKind" value={step2Draft.serviceKind ?? "WEBSITE"} />
        <input type="hidden" name="message" value={step2Draft.message ?? ""} />
        <input type="hidden" name="preferredTime" value={step2Draft.preferredTime ?? ""} />
        <input type="hidden" name="sourcePage" value={step2Draft.sourcePage ?? ""} />
        {/* honeypot — مخفی از دید کاربر واقعی */}
        <input
          type="text"
          name="website"
          tabIndex={-1}
          autoComplete="off"
          className="absolute -left-[9999px] h-0 w-0 opacity-0"
          aria-hidden="true"
        />

        <div className="space-y-2">
          <p className="eyebrow">مشاوره — مرحله ۲ از ۲</p>
          <h2 className="display text-xl text-[var(--text-primary)]">تایید شماره موبایل</h2>
          <p className="text-xs leading-6 text-[var(--text-secondary)]">
            برای جلوگیری از درخواست‌های جعلی، کد تایید به شماره{" "}
            <span dir="ltr" className="font-bold text-[var(--text-primary)]">{step2Draft.phone ?? ""}</span> پیامک شد.
            آن را وارد کنید تا درخواست‌تان ثبت شود.
          </p>
        </div>

        <div>
          <label className="label">کد تایید ۶ رقمی</label>
          <input
            name="code"
            className="input text-center text-lg tracking-[0.35em]"
            placeholder="------"
            inputMode="numeric"
            maxLength={6}
            autoFocus
            required
          />
        </div>

        {submitState.message && !submitState.ok && (
          <p className="rounded border border-rose-300 bg-rose-50 px-3 py-2 text-xs text-rose-700">{submitState.message}</p>
        )}
        {!submitState.message && reqState.ok && reqState.message && (
          <p className="rounded border border-emerald-300 bg-emerald-50 px-3 py-2 text-xs text-emerald-700">{reqState.message}</p>
        )}

        <button type="submit" disabled={submitPending} className="btn btn-primary w-full">
          {submitPending ? "در حال ثبت..." : "تایید و ثبت درخواست"}
        </button>
        <button type="button" onClick={() => setEditing(true)} className="btn btn-ghost w-full text-xs">
          اصلاح اطلاعات / تغییر شماره
        </button>
        <p className="text-center text-[11px] text-[var(--text-tertiary)]">
          مشاوره اولیه رایگان است — پس از بررسی، برای جلسه با شما هماهنگ می‌شود.
        </p>
      </form>
    );
  }

  return (
    <form action={reqAction} className="card space-y-4 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-raised)] p-6">
      {/* honeypot — مخفی از دید کاربر واقعی */}
      <input
        type="text"
        name="website"
        tabIndex={-1}
        autoComplete="off"
        className="absolute -left-[9999px] h-0 w-0 opacity-0"
        aria-hidden="true"
      />

      <input type="hidden" name="sourcePage" value={sourcePage} />

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label className="label">نام و نام خانوادگی</label>
          <input name="name" className="input" required minLength={3} />
        </div>
        <div>
          <label className="label">شماره موبایل</label>
          <input name="phone" className="input" dir="ltr" placeholder="09121234567" inputMode="numeric" required />
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label className="label">ایمیل (اختیاری)</label>
          <input name="email" type="email" className="input" dir="ltr" placeholder="you@example.com" />
        </div>
        <div>
          <label className="label">خدمت مورد نیاز</label>
          <select
            name="serviceKind"
            className="input"
            value={serviceKind}
            onChange={(event) => setServiceKind(event.target.value as ServiceKind)}
          >
            {SERVICE_KIND_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div>
        <label className="label">در چه بازه‌ای برای تماس مناسب است؟ (اختیاری)</label>
        <input name="preferredTime" className="input" placeholder="مثلاً: روزهای زوج، ساعت ۱۰ تا ۱۴" />
      </div>

      <div>
        <label className="label">توضیح پروژه یا سوال شما</label>
        <textarea
          name="message"
          className="input min-h-32"
          placeholder="مثلاً: یک فروشگاه اینترنتی برای پوشاک می‌خواهم با درگاه پرداخت..."
          required
          minLength={10}
        />
      </div>

      {reqState.message && !reqState.ok && (
        <p className="rounded border border-rose-300 bg-rose-50 px-3 py-2 text-xs text-rose-700">{reqState.message}</p>
      )}

      <button type="submit" disabled={reqPending} className="btn btn-primary w-full">
        {reqPending ? "در حال ارسال کد..." : "ادامه و دریافت کد تایید"}
      </button>
      <p className="text-center text-[11px] text-[var(--text-tertiary)]">
        برای جلوگیری از درخواست‌های جعلی، شماره موبایل با کد پیامکی تایید می‌شود.
      </p>
    </form>
  );
}
