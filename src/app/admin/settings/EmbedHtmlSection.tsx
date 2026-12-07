"use client";

import { saveEmbedHtmlAction } from "@/app/actions/admin";
import FeedbackForm from "@/components/admin/FeedbackForm";

/**
 * بخش کد HTML سفارشی (فقط مالک) — تنظیمات سایت.
 *
 * این‌جا مالک می‌تواند:
 * 1) تگ رسمی اینماد را مستقیم paste کند — همان کد <script src="https://trustseal.enamad.ir/...">
 *    که enamad.ir می‌دهد. رندر در Footer با dangerouslySetInnerHTML انجام می‌شود
 *    تا اسکریپت واقعا اجرا شود و نماد تایید شود.
 * 2) کد HTML دلخواه لوگو (مثلا SVG inline یا بلوک کامل HTML) را بگذارد؛ اگر
 *    پر شود جای لوگوی آپلودی در نوار بالا/فوتر می‌نشیند.
 *
 * امنیت: ذخیره فقط توسط OWNER (چک در saveEmbedHtmlAction) — ادمین‌های عادی
 * نمی‌توانند اسکریپت به سایت تزریق کنند.
 *
 * نسخه ۳.۴ — CSP سایت دیگر 'unsafe-inline' برای اسکریپت ندارد: هر اسکریپت
 * اینلاین با هش sha256 مجاز می‌شود و محتوای چسبانده‌شده در این‌جا قابل هش نیست.
 * نتیجه: بلوک `<script>…</script>` اینلاین اجرا نمی‌شود، ولی تگ
 * `<script src="...">` از دامنه‌های مجاز (اینماد/گوگل‌تگ‌منیجر) همچنان کار
 * می‌کند — همان کدی که enamad.ir می‌دهد. (متن راهنما زیر هم همین را می‌گوید.)
 */
export default function EmbedHtmlSection({
  settings,
}: {
  settings: { logoHtml: string; enamadHtml: string };
}) {
  return (
    <FeedbackForm action={saveEmbedHtmlAction} label="ذخیره کدهای HTML" className="glass card grid gap-4 p-6">
      <div className="@4xl:col-span-2">
        <h2 className="text-sm font-bold text-[var(--text-primary)]">کد HTML سفارشی (اینماد / لوگو)</h2>
        <p className="mt-1 text-[11px] leading-5 text-[var(--text-tertiary)]">
          کد را عیناً از enamad.ir کپی کنید و این‌جا paste کنید — نیازی به آپلود تصویر نیست و هر دو روش
          (تصویر + لینک، یا کد HTML) می‌توانند هم‌زمان فعال باشند. این بخش فقط برای مالک سایت قابل ویرایش است.
        </p>
        <p className="mt-1 text-[11px] leading-5 text-amber-700 dark:text-amber-300">
          توجه امنیتی: سایت با CSP سخت‌گیرانه اجرا می‌شود، بنابراین فقط تگ‌های
          <code dir="ltr" className="mx-1">{"<script src=\"…\">"}</code>
           از دامنه‌های مجاز (اینماد/گوگل) اجرا می‌شوند؛ کد اینلاین داخل تگ اسکریپت اجرا نمی‌شود.
        </p>
      </div>

      <div className="@4xl:col-span-2">
        <label className="label">کد HTML نماد اعتماد الکترونیکی (اینماد)</label>
        <textarea
          name="enamadHtml"
          dir="ltr"
          className="input min-h-28 font-mono text-xs"
          defaultValue={settings.enamadHtml}
          placeholder={`<script type="text/javascript" src="https://trustseal.enamad.ir/?id=...&Code=..."></script>`}
        />
        <p className="mt-1 text-[11px] text-[var(--text-tertiary)]">
          اگر پر شود، در فوتر سایت (کنار لوگو) رندر می‌شود.
        </p>
      </div>

      <div className="@4xl:col-span-2">
        <label className="label">کد HTML سفارشی لوگو (اختیاری)</label>
        <textarea
          name="logoHtml"
          dir="ltr"
          className="input min-h-20 font-mono text-xs"
          defaultValue={settings.logoHtml}
          placeholder={`<svg ...>...</svg> یا هر بلوک HTML دلخواه`}
        />
        <p className="mt-1 text-[11px] text-[var(--text-tertiary)]">
          اگر پر شود، به‌جای لوگوی آپلودی در نوار بالای سایت و پنل ادمین نمایش داده می‌شود (ترتیب اولویت: کد HTML ← تصویر آپلودی ← حرف اول برند).
        </p>
      </div>

      <div className="@4xl:col-span-2">
        <button type="submit" className="btn btn-primary">
          ذخیره کدهای HTML
        </button>
      </div>
    </FeedbackForm>
  );
}
