"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { createTicketAction, sendTicketOtpAction, type SupportActionState } from "@/app/actions/support";
import Icon from "@/components/Icon";
import { UI_ICONS } from "@/lib/icons";

const initial: SupportActionState = { ok: false, message: "" };

export default function NewTicketPage() {
  const [state, action, pending] = useActionState(createTicketAction, initial);
  const [otpState, otpAction, sendingOtp] = useActionState(sendTicketOtpAction, initial);
  // تا وقتی کد تایید درخواست نشده، فیلد کد و دکمه‌ی ثبت نهایی غیرفعال است —
  // این‌جا فقط تجربه‌ی کاربری را روشن می‌کند؛ اجبار واقعی (که نمی‌شود بدون
  // کد معتبر تیکت ثبت کرد) در createTicketAction/consumeOtp روی سرور است.
  const [otpRequested, setOtpRequested] = useState(false);

  if (state.ok) {
    return (
      <div className="mx-auto max-w-2xl space-y-6">
        <div className="glass card space-y-4 p-10 text-center">
          <p className="inline-flex items-center justify-center gap-2 text-lg font-bold text-emerald-700 dark:text-emerald-300">
            <Icon src={UI_ICONS.checkDefault} size={20} />
            تیکت شما با موفقیت ثبت شد
          </p>
          <p className="text-sm text-[var(--text-secondary)]">
            تیکت <strong>#{state.ticketId?.slice(0, 8)}</strong> ثبت شده است. تیم پشتیبانی در اسرع وقت
            به شما پاسخ خواهد داد.
          </p>
          <div className="flex gap-2 justify-center">
            <Link href={`/account/tickets/${state.ticketId}`} className="btn btn-primary">
              مشاهده تیکت
            </Link>
            <Link href="/account/tickets" className="btn btn-ghost">
              بازگشت به تیکت‌ها
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <header className="glass card p-6">
        <h1 className="text-xl font-black text-[var(--text-primary)]">ثبت تیکت جدید</h1>
        <p className="mt-1 text-xs text-[var(--text-secondary)]">
          برای پاسخ سریع‌تر، موضوع و پیام خود را به‌طور شفاف و کامل بنویسید.
        </p>
      </header>

      <form action={action} className="glass card space-y-4 p-6">
        <div>
          <label className="label">موضوع</label>
          <input
            name="subject"
            className="input"
            placeholder="مثلا: سوال درباره افزودن قابلیت..."
            required
          />
        </div>

        <div>
          <label className="label">اولویت</label>
          <select name="priority" defaultValue="NORMAL" className="input">
            <option value="LOW">کم</option>
            <option value="NORMAL">عادی</option>
            <option value="HIGH">بالا</option>
            <option value="URGENT">فوری</option>
          </select>
        </div>

        <div>
          <label className="label">پیام</label>
          <textarea
            name="message"
            className="input min-h-32"
            placeholder="جزئیات مسئله یا سوال خود را بنویسید..."
            required
          />
        </div>

        <div className="space-y-2 rounded-xl bg-indigo-50/60 p-3">
          <label className="label">کد تایید پیامکی</label>
          <p className="text-[11px] leading-6 text-[var(--text-secondary)]">
            برای جلوگیری از ثبت پی‌درپی تیکت، پیش از ارسال باید یک کد تایید که به موبایل شما پیامک
            می‌شود وارد کنید.
          </p>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => {
                setOtpRequested(true);
                // فراخوانی مستقیم dispatch بازگشتی از useActionState با یک
                // FormData خالی؛ خودِ action فقط به کاربر لاگین‌شده (session)
                // نیاز دارد، نه به فیلدهای فرم.
                otpAction(new FormData());
              }}
              disabled={sendingOtp}
              className="btn btn-ghost !px-4 text-xs"
            >
              {sendingOtp ? "در حال ارسال..." : otpRequested ? "ارسال مجدد کد" : "دریافت کد تایید"}
            </button>
            <input
              name="otpCode"
              className="input flex-1"
              placeholder="کد ۶ رقمی"
              inputMode="numeric"
              disabled={!otpRequested}
            />
          </div>
          {otpState.message && (
            <p className={`rounded-lg px-3 py-2 text-[11px] ${otpState.ok ? "bg-emerald-50 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-300" : "bg-rose-50 dark:bg-rose-500/10 text-rose-700 dark:text-rose-300"}`}>
              {otpState.message}
            </p>
          )}
        </div>

        {state.message && (
          <p className={`rounded-xl px-3 py-2 text-xs ${state.ok ? "bg-emerald-50 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-300" : "bg-rose-50 dark:bg-rose-500/10 text-rose-700 dark:text-rose-300"}`}>
            {state.message}
          </p>
        )}

        <div className="flex gap-2">
          <button type="submit" disabled={pending || !otpRequested} className="btn btn-primary flex-1">
            {pending ? "در حال ثبت..." : "ثبت تیکت"}
          </button>
          <Link href="/account/tickets" className="btn btn-ghost">
            بازگشت
          </Link>
        </div>
      </form>
    </div>
  );
}
