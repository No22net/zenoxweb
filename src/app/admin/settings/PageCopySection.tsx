import FeedbackForm from "@/components/admin/FeedbackForm";
import { savePageCopyAction } from "@/app/actions/admin";
import type { Settings } from "@/lib/settings";
import { PAGE_COPY_DEFAULTS, PAGE_COPY_KEYS, resolvePageCopy } from "@/lib/site-copy";

/**
 * نسخه ۲.۱۰ — تب «متن‌های صفحات».
 *
 * هر متن قابل‌مشاهده‌ی سربرگ صفحات اصلی سایت (لیبل ابرو، تیتر، توضیح، لینک
 * کمکی) از همین‌جا ویرایش می‌شود؛ به‌علاوه معرفی کوتاه فوتر. فیلد خالی = همان
 * متن پیش‌فرض طراحی (که در placeholder هر فیلد نشان داده شده) — یعنی ادمین
 * می‌تواند هر بخشی را به حالت اول برگرداند بدون اینکه متن دقیقش را به‌خاطر
 * داشته باشد.
 *
 * هر گروه با <details> جمع می‌شود (بدون JS) تا صفحه با ۷ صفحه‌ی عمومی
 * تبدیل به یک دیوار متن نشود.
 */
export default function PageCopySection({ settings }: { settings: Settings }) {
  const footerPlaceholder =
    "طراحی و ساخت سایت‌های آماده و اختصاصی با Next.js؛ از رزومه شخصی تا فروشگاه‌های بزرگ.";

  return (
    <FeedbackForm action={savePageCopyAction} label="ذخیره متن‌های صفحات" className="space-y-4">
      <div className="glass card p-6">
        <h2 className="text-sm font-bold text-[var(--text-primary)]">متن‌های صفحات سایت</h2>
        <p className="mt-1 text-[11px] leading-6 text-[var(--text-tertiary)]">
          هر چیزی که بازدیدکننده در سربرگ صفحات می‌بیند از این‌جا کنترل می‌شود. فیلد خالی یعنی
          «همان متن پیش‌فرض طراح»؛ متن پیش‌فرض داخل هر فیلد خاکستری نشان داده شده است. تغییرات
          بلافاصله روی سایت اعمال می‌شود.
        </p>
      </div>

      {/* ------------------------------- فوتر ------------------------------- */}
      <div className="glass card space-y-3 p-6">
        <h3 className="text-sm font-bold text-[var(--text-primary)]">متن فوتر</h3>
        <div>
          <label className="label">معرفی کوتاه سایت (زیر لوگو در فوتر)</label>
          <textarea
            name="footerNote"
            className="input min-h-20 text-xs leading-6"
            defaultValue={settings.footerNote}
            placeholder={footerPlaceholder}
          />
        </div>
      </div>

      {/* --------------------------- صفحات عمومی --------------------------- */}
      {PAGE_COPY_KEYS.map(({ key, label, path }) => {
        const saved = resolvePageCopy(settings.pageCopy, key);
        const defaults = PAGE_COPY_DEFAULTS[key];
        return (
          <details key={key} className="glass card p-6" open={false}>
            <summary className="cursor-pointer list-none">
              <span className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-sm font-bold text-[var(--text-primary)]">{label}</span>
                <span className="flex items-center gap-2">
                  <code dir="ltr" className="text-[11px] text-[var(--text-tertiary)]">
                    {path}
                  </code>
                  <span className="material-symbols text-base text-[var(--text-tertiary)]" aria-hidden>
                    expand_more
                  </span>
                </span>
              </span>
              <span className="mt-1 block text-[11px] text-[var(--text-tertiary)]">
                {saved.title}
              </span>
            </summary>

            <div className="mt-4 grid gap-4 @4xl:grid-cols-2">
              <div>
                <label className="label">لیبل بالای تیتر</label>
                <input
                  name={`copy_${key}_eyebrow`}
                  className="input text-xs"
                  defaultValue={settings.pageCopy?.[key]?.eyebrow ?? ""}
                  placeholder={defaults.eyebrow}
                />
              </div>
              <div>
                <label className="label">تیتر صفحه</label>
                <input
                  name={`copy_${key}_title`}
                  className="input text-xs"
                  defaultValue={settings.pageCopy?.[key]?.title ?? ""}
                  placeholder={defaults.title}
                />
              </div>
              <div className="@4xl:col-span-2">
                <label className="label">توضیح زیر تیتر</label>
                <textarea
                  name={`copy_${key}_description`}
                  className="input min-h-24 text-xs leading-6"
                  defaultValue={settings.pageCopy?.[key]?.description ?? ""}
                  placeholder={defaults.description}
                />
              </div>
              <div>
                <label className="label">برچسب لینک کمکی (اختیاری)</label>
                <input
                  name={`copy_${key}_linkLabel`}
                  className="input text-xs"
                  defaultValue={settings.pageCopy?.[key]?.linkLabel ?? ""}
                  placeholder={defaults.linkLabel || "مثلاً: سوالات متداول"}
                />
              </div>
              <div>
                <label className="label">آدرس لینک کمکی</label>
                <input
                  name={`copy_${key}_linkHref`}
                  dir="ltr"
                  className="input text-xs"
                  defaultValue={settings.pageCopy?.[key]?.linkHref ?? ""}
                  placeholder={defaults.linkHref || "/faq"}
                />
                <p className="mt-1 text-[11px] text-[var(--text-tertiary)]">
                  فقط مسیر داخلی (‎/faq) یا آدرس کامل (https://…) پذیرفته می‌شود.
                </p>
              </div>
              {/* نسخه ۳.۶ — بدنه‌ی متن صفحات حقوقی (حریم خصوصی/قوانین).
                  «## » ابتدای خط = تیتر بخش؛ هر بلوک متنی یک پاراگراف. */}
              {key === "privacy" || key === "terms" ? (
                <div className="@4xl:col-span-2">
                  <label className="label">متن کامل صفحه</label>
                  <textarea
                    name={`copy_${key}_body`}
                    className="input min-h-72 text-xs leading-6"
                    defaultValue={settings.pageCopy?.[key]?.body ?? ""}
                    placeholder={defaults.body}
                  />
                  <p className="mt-1 text-[11px] leading-6 text-[var(--text-tertiary)]">
                    خطی که با «## » شروع شود تیتر بخش می‌شود. اگر خالی بماند، متن پیش‌فرض معتبر
                    سایت نمایش داده می‌شود (هیچ‌وقت صفحه‌ی خالی نمی‌بینید).
                  </p>
                </div>
              ) : null}
            </div>
          </details>
        );
      })}

      <div className="glass card flex flex-wrap items-center justify-between gap-3 p-6">
        <p className="text-[11px] leading-6 text-[var(--text-tertiary)]">
          برای خالی‌کردن یک فیلد و برگشت به متن پیش‌فرض، محتوای آن را پاک کنید و همین دکمه را بزنید.
        </p>
        <button type="submit" className="btn btn-primary">
          ذخیره متن‌های صفحات
        </button>
      </div>
    </FeedbackForm>
  );
}
