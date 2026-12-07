"use client";

import { useActionState, useEffect, useRef } from "react";
import { createCustomerAction, type CustomerActionState } from "@/app/actions/customer";

const initial: CustomerActionState = { ok: false, message: "" };

/**
 * نسخه ۲.۳ — فرم ساخت اکانت مشتری از پنل (هم‌الگوی AddStaffForm).
 * پس از ثبت موفق، پیام خوش‌آمد خودکار با اطلاعات ورود برای مشتری ارسال می‌شود
 * (نتیجه‌اش در پنل اطلاع‌رسانی قابل مشاهده است) و فیلدهای فرم پاک می‌شوند.
 */
export default function AddCustomerForm() {
  const [state, action, pending] = useActionState(createCustomerAction, initial);
  const formRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (state.ok) formRef.current?.reset();
  }, [state.ok, state.message]);

  return (
    <form ref={formRef} action={action} className="space-y-4">
      <div className="grid gap-3 @2xl:grid-cols-2 @4xl:grid-cols-4">
        <div>
          <label className="label">نام و نام خانوادگی</label>
          <input name="name" className="input" required />
        </div>
        <div>
          <label className="label">ایمیل</label>
          <input name="email" type="email" className="input" dir="ltr" required />
        </div>
        <div>
          <label className="label">موبایل</label>
          <input name="phone" className="input" dir="ltr" placeholder="09xxxxxxxxx" required />
        </div>
        <div>
          <label className="label">رمز عبور اولیه (۸+)</label>
          <input name="password" className="input" dir="ltr" required />
        </div>
      </div>

      <p className="text-[11px] leading-6 text-[var(--text-tertiary)]">
        پس از ساخت حساب، پیام خوش‌آمد حاوی آدرس ورود و اطلاعات حساب به‌صورت خودکار برای مشتری ارسال می‌شود.
        اگر SMTP/سرویس پیامکی هنوز پیکربندی نشده باشد، ارسال انجام نمی‌شود ولی حساب ساخته می‌شود
        (وضعیت ارسال در بخش «اطلاع‌رسانی و لاگ پیام‌ها» قابل مشاهده است).
      </p>

      {state.message && (
        <p
          className={`rounded-xl px-3 py-2 text-xs leading-6 ${
            state.ok ? "bg-emerald-50 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-300" : "bg-rose-50 dark:bg-rose-500/10 text-rose-700 dark:text-rose-300"
          }`}
        >
          {state.message}
        </p>
      )}

      <button type="submit" disabled={pending} className="btn btn-primary">
        {pending ? "در حال ساخت حساب..." : "ساخت حساب مشتری"}
      </button>
    </form>
  );
}
