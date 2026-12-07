"use client";

import { useActionState } from "react";
import { sendContactAction, type ContactActionState } from "@/app/actions/contact";

const initial: ContactActionState = { ok: false, message: "" };

const SUBJECT_OPTIONS = [
  "مشاوره پروژه",
  "سفارش طراحی سایت",
  "سفارش لوگو / بنر",
  "ربات تلگرامی / اتوماسیون",
  "پشتیبانی",
  "همکاری و دیگر موارد",
];

/**
 * فرم تماس نوین (نسخه ۲.۲.۰):
 *  - فیلد «موضوع» با گزینه‌های پیشنهادی (datalist — هم انتخاب سریع، هم متن آزاد)
 *  - بدون هیچ اشاره‌ای به اینماد (قبلاً کل فرم حول «درخواست اینماد» بود)
 *  - همان محافظت‌های قبلی: honeypot + محدودیت نرخ + ذخیره در دیتابیس قبل از ایمیل
 */
export default function ContactForm() {
  const [state, action, pending] = useActionState(sendContactAction, initial);

  if (state.ok) {
    return (
      <div className="glass card space-y-3 p-8 text-center">
        <p className="text-lg font-bold text-emerald-700 dark:text-emerald-300">پیام شما ارسال شد ✅</p>
        <p className="text-sm text-[var(--text-secondary)]">{state.message}</p>
      </div>
    );
  }

  return (
    <form action={action} className="glass card space-y-4 p-6">
      {/* honeypot: از دید کاربر واقعی مخفی است (نه display:none که برخی
          ربات‌ها تشخیص می‌دهند، بلکه خارج از صفحه‌ی قابل‌دید) */}
      <input
        type="text"
        name="website"
        tabIndex={-1}
        autoComplete="off"
        className="absolute -left-[9999px] h-0 w-0 opacity-0"
        aria-hidden="true"
      />

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label className="label">نام</label>
          <input name="name" className="input" placeholder="نام شما" required minLength={2} />
        </div>
        <div>
          <label className="label">موبایل (اختیاری)</label>
          <input name="phone" className="input" dir="ltr" placeholder="09xxxxxxxxx" />
        </div>
      </div>

      <div>
        <label className="label">ایمیل</label>
        <input name="email" type="email" className="input" dir="ltr" placeholder="you@example.com" required />
      </div>

      <div>
        <label className="label">موضوع</label>
        <input
          name="subject"
          className="input"
          list="contact-subjects"
          placeholder="مثلاً: مشاوره پروژه"
          maxLength={200}
        />
        <datalist id="contact-subjects">
          {SUBJECT_OPTIONS.map((s) => (
            <option key={s} value={s} />
          ))}
        </datalist>
      </div>

      <div>
        <label className="label">پیام</label>
        <textarea
          name="message"
          className="input min-h-32"
          placeholder="پروژه‌ی خود را کوتاه توضیح دهید — چه چیزی می‌خواهید و چرا؟"
          required
          minLength={5}
        />
      </div>

      {state.message && !state.ok && (
        <p className="rounded-xl bg-rose-50 dark:bg-rose-500/10 px-3 py-2 text-xs text-rose-700 dark:text-rose-300">
          {state.message}
        </p>
      )}

      <button type="submit" disabled={pending} className="btn btn-primary w-full">
        {pending ? "در حال ارسال..." : "ارسال پیام"}
      </button>
    </form>
  );
}
