"use client";

import FeedbackForm from "@/components/admin/FeedbackForm";
import { saveSmsMarketingPreferenceAction } from "@/app/actions/marketing-preferences";

/** ترجیح شخصی پیامک تبلیغاتی — پیامک تراکنشی را تحت تأثیر قرار نمی‌دهد. */
export default function MarketingPreferenceCard({ optOut }: { optOut: boolean }) {
  return (
    <section className="glass card p-6">
      <h2 className="text-sm font-bold text-[var(--text-primary)]">پیامک‌های تبلیغاتی</h2>
      <p className="mt-1 text-xs leading-6 text-[var(--text-secondary)]">
        پیشنهادها و تخفیف‌ها را می‌توانید دریافت نکنید. کد ورود و پیامک وضعیت سفارش همیشه ارسال
        می‌شوند و به این تنظیم وابسته نیستند.
      </p>

      <FeedbackForm
        action={saveSmsMarketingPreferenceAction}
        label="ذخیره تنظیم پیامک تبلیغاتی"
        className="mt-3"
      >
        <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-[var(--border-subtle)] p-3">
          <input
            type="checkbox"
            name="smsMarketingOptOut"
            defaultChecked={optOut}
            className="mt-0.5 h-4 w-4 accent-[var(--brand)]"
          />
          <span className="text-sm">
            <span className="font-bold">نمی‌خواهم پیامک تبلیغاتی دریافت کنم</span>
            <span className="mt-0.5 block text-[11px] text-[var(--text-tertiary)]">
              این انتخاب بلافاصله در همه‌ی کمپین‌های بعدی سایت اعمال می‌شود.
            </span>
          </span>
        </label>
        <button type="submit" className="btn btn-ghost mt-3">
          ذخیره تنظیم
        </button>
      </FeedbackForm>
    </section>
  );
}
