import FeedbackForm from "@/components/admin/FeedbackForm";
import Icon from "@/components/Icon";
import ImageUploader from "@/components/ImageUploader";
import { saveServicePageAction } from "@/app/actions/admin";
import { servicePriceLabel, type ServicePage } from "@/lib/service-pages";

/**
 * ویرایشگر کامل صفحات تخصصی خدمات — نسخه ۴.۰.۱
 *
 * هر صفحه یک فرم مستقل دارد تا ذخیره‌ی یکی، بقیه را دست نزند. متن خالی به
 * پیش‌فرض `lib/service-pages.ts` برمی‌گردد؛ پس پاک‌کردن یک فیلد صفحه را خراب
 * نمی‌کند. قالب‌های ورودی:
 *  - فهرست‌ها: هر خط یک مورد
 *  - مراحل: هر خط «عنوان | توضیح»
 *  - پرسش‌ها: هر خط «سوال | پاسخ»
 * بازه‌ی قیمت کاملاً اختیاری است؛ تا وقتی خالی باشد هیچ عددی روی سایت
 * منتشر نمی‌شود و همان «برآورد اختصاصی» می‌ماند.
 */

const FAQ_PLACEHOLDER = "سوال اول | پاسخ کوتاه و روشن\nسوال دوم | پاسخ دوم";
const STEPS_PLACEHOLDER = "کشف و تعریف | مخاطب و هدف صفحه‌ها مشخص می‌شود.\nاجرا | پیاده‌سازی و تست انجام می‌شود.";

function priceBadge(page: ServicePage): string {
  return servicePriceLabel(page) ?? "بدون قیمت ثبت‌شده";
}

export default function ServicePagesSection({ pages }: { pages: ServicePage[] }) {
  return (
    <div className="space-y-4">
      <div className="glass card p-6">
        <h2 className="text-sm font-bold text-[var(--text-primary)]">صفحات تخصصی خدمات</h2>
        <p className="mt-1 text-[11px] leading-5 text-[var(--text-tertiary)]">
          همه‌ی متن صفحه‌های <span dir="ltr">/services/*</span> از همین‌جا ویرایش می‌شود: معرفی،
          مخاطب، محدوده، مراحل، تحویل‌دادنی‌ها، پرسش‌ها، سئو و بازه‌ی قیمت. فیلد خالی به متن
          پیش‌فرض برمی‌گردد. هیچ عددی وارد نکنید مگر بازه‌ی واقعی و تأییدشده باشد.
        </p>
        <p className="mt-1 text-[11px] leading-5 text-[var(--text-tertiary)]">
          اگر برای همین صفحه در تب «سئو» عنوان یا توضیح ذخیره شده باشد، آن مقدار بر این فرم
          اولویت دارد.
        </p>
      </div>

      {pages.map((page, index) => {
        const hasPrice = Boolean(page.priceFrom || page.priceTo);
        return (
          <details key={page.id} open={index === 0} className="glass card overflow-hidden">
            <summary className="flex cursor-pointer flex-wrap items-center justify-between gap-2 p-5">
              <div className="min-w-0">
                <p className="text-sm font-black text-[var(--text-primary)]">{page.title}</p>
                <p className="mt-0.5 break-all text-[10px] text-[var(--text-tertiary)]" dir="ltr">
                  {page.path}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <a
                  href={page.path}
                  target="_blank"
                  rel="noreferrer"
                  className="rounded-full bg-[var(--glass-soft-bg)] px-2 py-1 text-[10px] font-bold text-[var(--text-secondary)] hover:bg-[var(--surface-hover)]"
                >
                  مشاهده صفحه
                </a>
                <a
                  href="/admin/seo?tab=pages"
                  className="rounded-full bg-[var(--glass-soft-bg)] px-2 py-1 text-[10px] font-bold text-[var(--text-secondary)] hover:bg-[var(--surface-hover)]"
                >
                  سئو
                </a>
                <span
                  className={`rounded-full px-2 py-1 text-[10px] font-bold ${
                    hasPrice
                      ? "bg-[var(--brand-soft)] text-[var(--brand)]"
                      : "bg-[var(--glass-soft-bg)] text-[var(--text-tertiary)]"
                  }`}
                >
                  {priceBadge(page)}
                </span>
                <span className="rounded-full bg-[var(--glass-soft-bg)] px-2 py-1 text-[10px] font-bold text-[var(--text-secondary)]">
                  {page.faq.length} پرسش
                </span>
              </div>
            </summary>

            <FeedbackForm
              action={saveServicePageAction}
              label="ذخیره این صفحه"
              className="space-y-5 border-t border-[var(--border-subtle)] p-5"
            >
              <input type="hidden" name="servicePageId" value={page.id} />
              <input type="hidden" name="relatedPresent" value="1" />

              <details open className="rounded-lg border border-[var(--border-subtle)] p-4">
                <summary className="cursor-pointer text-xs font-bold text-[var(--text-primary)]">
                  متن اصلی و هیرو
                </summary>
                <div className="mt-4 grid gap-4 @3xl:grid-cols-2">
                  <div>
                    <label className="label">عنوان (H1)</label>
                    <input name="title" className="input" defaultValue={page.title} maxLength={120} />
                  </div>
                  <div>
                    <label className="label">متن دکمه‌ی اقدام</label>
                    <input name="ctaLabel" className="input" defaultValue={page.ctaLabel} maxLength={80} />
                  </div>
                  <div>
                    <label className="label">آیکون Material Symbols</label>
                    <div className="flex items-center gap-2">
                      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-[var(--glass-soft-bg)] text-[var(--brand)]">
                        <Icon src={page.icon} size={20} />
                      </span>
                      <input
                        name="icon"
                        className="input"
                        dir="ltr"
                        defaultValue={page.icon}
                        maxLength={64}
                        placeholder="language"
                      />
                    </div>
                    <p className="mt-1 text-[10px] leading-5 text-[var(--text-tertiary)]">
                      نام آیکون از fonts.google.com/icons. پیش‌نمایش بعد از ذخیره به‌روز می‌شود.
                    </p>
                  </div>
                  <div className="@3xl:col-span-2">
                    <label className="label">زیرعنوان</label>
                    <textarea name="subtitle" className="input min-h-16" defaultValue={page.subtitle} maxLength={300} />
                  </div>
                  <div className="@3xl:col-span-2">
                    <label className="label">خلاصه (کارت صفحه‌ی خدمات و تعرفه)</label>
                    <textarea name="summary" className="input min-h-16" defaultValue={page.summary} maxLength={400} />
                  </div>
                  <div className="@3xl:col-span-2">
                    <label className="label">معرفی — هر پاراگراف با یک خط خالی</label>
                    <textarea
                      name="intro"
                      className="input min-h-40 text-xs leading-6"
                      defaultValue={page.intro}
                      maxLength={6000}
                    />
                  </div>
                </div>
              </details>

              <details className="rounded-lg border border-[var(--border-subtle)] p-4">
                <summary className="cursor-pointer text-xs font-bold text-[var(--text-primary)]">
                  مخاطب و مسئله
                </summary>
                <div className="mt-4 grid gap-4 @3xl:grid-cols-2">
                  <div className="@3xl:col-span-2">
                    <label className="label">مخاطب این خدمت</label>
                    <textarea
                      name="audienceText"
                      className="input min-h-20 text-xs leading-6"
                      defaultValue={page.audience.text}
                      maxLength={600}
                    />
                  </div>
                  <div>
                    <label className="label">نشانه‌های مخاطب — هر خط یک مورد</label>
                    <textarea
                      name="audiencePoints"
                      className="input min-h-28 text-xs leading-6"
                      defaultValue={page.audience.points.join("\n")}
                    />
                  </div>
                  <div>
                    <label className="label">مسئله‌هایی که حل می‌شود — هر خط یک مورد</label>
                    <textarea
                      name="problems"
                      className="input min-h-28 text-xs leading-6"
                      defaultValue={page.problems.join("\n")}
                    />
                  </div>
                </div>
              </details>

              <details className="rounded-lg border border-[var(--border-subtle)] p-4">
                <summary className="cursor-pointer text-xs font-bold text-[var(--text-primary)]">
                  محدوده، تحویل و فناوری
                </summary>
                <div className="mt-4 grid gap-4 @3xl:grid-cols-2">
                  <div>
                    <label className="label">داخل محدوده — هر خط یک مورد</label>
                    <textarea
                      name="included"
                      className="input min-h-32 text-xs leading-6"
                      defaultValue={page.included.join("\n")}
                    />
                  </div>
                  <div>
                    <label className="label">خارج از محدوده — هر خط یک مورد</label>
                    <textarea
                      name="excluded"
                      className="input min-h-32 text-xs leading-6"
                      defaultValue={page.excluded.join("\n")}
                    />
                  </div>
                  <div>
                    <label className="label">تحویل‌دادنی‌ها — هر خط یک مورد</label>
                    <textarea
                      name="deliverables"
                      className="input min-h-28 text-xs leading-6"
                      defaultValue={page.deliverables.join("\n")}
                    />
                  </div>
                  <div>
                    <label className="label">فناوری‌های واقعی — هر خط یک مورد</label>
                    <textarea
                      name="tech"
                      className="input min-h-28 text-xs leading-6"
                      defaultValue={page.tech.join("\n")}
                    />
                  </div>
                </div>
              </details>

              <details className="rounded-lg border border-[var(--border-subtle)] p-4">
                <summary className="cursor-pointer text-xs font-bold text-[var(--text-primary)]">
                  مراحل اجرا
                </summary>
                <div className="mt-4">
                  <label className="label">هر خط: عنوان | توضیح</label>
                  <textarea
                    name="steps"
                    className="input min-h-32 text-xs leading-6"
                    defaultValue={page.steps.map((step) => `${step.title} | ${step.text}`).join("\n")}
                    placeholder={STEPS_PLACEHOLDER}
                  />
                </div>
              </details>

              <details className="rounded-lg border border-[var(--border-subtle)] p-4">
                <summary className="cursor-pointer text-xs font-bold text-[var(--text-primary)]">
                  قیمت و عوامل مؤثر
                </summary>
                <div className="mt-4 grid gap-4 @3xl:grid-cols-2">
                  <div>
                    <label className="label">از (تومان) — خالی = اعلام‌نشده</label>
                    <input
                      name="priceFrom"
                      className="input"
                      dir="ltr"
                      inputMode="numeric"
                      defaultValue={page.priceFrom ?? ""}
                      placeholder="مثلاً 25000000"
                    />
                  </div>
                  <div>
                    <label className="label">تا (تومان) — اختیاری</label>
                    <input
                      name="priceTo"
                      className="input"
                      dir="ltr"
                      inputMode="numeric"
                      defaultValue={page.priceTo ?? ""}
                      placeholder="مثلاً 60000000"
                    />
                  </div>
                  <div className="@3xl:col-span-2">
                    <label className="label">توضیح کوتاه بازه (اختیاری)</label>
                    <input
                      name="priceNote"
                      className="input"
                      defaultValue={page.priceNote ?? ""}
                      maxLength={160}
                      placeholder="مثلاً بسته به تعداد صفحات و امکانات"
                    />
                  </div>
                  <div className="@3xl:col-span-2">
                    <label className="label">عوامل مؤثر بر قیمت — هر خط یک مورد</label>
                    <textarea
                      name="pricingFactors"
                      className="input min-h-28 text-xs leading-6"
                      defaultValue={page.pricingFactors.join("\n")}
                    />
                  </div>
                </div>
              </details>

              <details className="rounded-lg border border-[var(--border-subtle)] p-4">
                <summary className="cursor-pointer text-xs font-bold text-[var(--text-primary)]">
                  پرسش‌های متداول
                </summary>
                <div className="mt-4">
                  <label className="label">هر خط: سوال | پاسخ</label>
                  <textarea
                    name="faq"
                    className="input min-h-32 text-xs leading-6"
                    defaultValue={page.faq.map((item) => `${item.q} | ${item.a}`).join("\n")}
                    placeholder={FAQ_PLACEHOLDER}
                  />
                </div>
              </details>

              <details className="rounded-lg border border-[var(--border-subtle)] p-4">
                <summary className="cursor-pointer text-xs font-bold text-[var(--text-primary)]">
                  سئوی همین صفحه
                </summary>
                <div className="mt-4 grid gap-4 @3xl:grid-cols-2">
                  <div>
                    <label className="label">عنوان سئو (حدود ۶۰ کاراکتر)</label>
                    <input
                      name="seoTitle"
                      className="input"
                      defaultValue={page.seoTitle}
                      maxLength={70}
                    />
                  </div>
                  <div>
                    <label className="label">توضیح سئو (حدود ۱۵۰ کاراکتر)</label>
                    <input
                      name="seoDescription"
                      className="input"
                      defaultValue={page.seoDescription}
                      maxLength={180}
                    />
                  </div>
                </div>
              </details>

              <details className="rounded-lg border border-[var(--border-subtle)] p-4">
                <summary className="cursor-pointer text-xs font-bold text-[var(--text-primary)]">
                  تصویر خدمت
                </summary>
                <div className="mt-4 grid gap-4 @3xl:grid-cols-2">
                  <ImageUploader
                    name="image"
                    metaName="imageMeta"
                    purpose="service"
                    defaultValue={page.image}
                    defaultMeta={{
                      srcSet: page.imageSrcSet,
                      width: page.imageWidth,
                      height: page.imageHeight,
                    }}
                    label="تصویر اصلی این خدمت (اختیاری)"
                  />
                  <div>
                    <label className="label">متن جایگزین تصویر (alt)</label>
                    <input
                      name="imageAlt"
                      className="input"
                      defaultValue={page.imageAlt}
                      maxLength={160}
                      placeholder={page.title}
                    />
                    <p className="mt-1 text-[10px] leading-5 text-[var(--text-tertiary)]">
                      برای دسترسی‌پذیری و سئو. خالی = عنوان خدمت به‌عنوان alt استفاده می‌شود.
                      بدون تصویر، همین بخش در صفحه رندر نمی‌شود.
                    </p>
                  </div>
                </div>
              </details>

              <details className="rounded-lg border border-[var(--border-subtle)] p-4">
                <summary className="cursor-pointer text-xs font-bold text-[var(--text-primary)]">
                  خدمات مرتبط (حداکثر ۴ مورد)
                </summary>
                <div className="mt-4 grid gap-2 sm:grid-cols-2">
                  {pages
                    .filter((candidate) => candidate.id !== page.id)
                    .map((candidate) => (
                      <label
                        key={candidate.id}
                        className="flex items-center gap-2 rounded-md border border-[var(--border-subtle)] px-3 py-2 text-[11px] text-[var(--text-secondary)]"
                      >
                        <input
                          type="checkbox"
                          name="related"
                          value={candidate.id}
                          defaultChecked={page.related.includes(candidate.id)}
                        />
                        <span>{candidate.title}</span>
                      </label>
                    ))}
                </div>
                <p className="mt-2 text-[10px] leading-5 text-[var(--text-tertiary)]">
                  اگر هیچ موردی انتخاب نشود، فهرست پیش‌فرض همان خدمت نمایش داده می‌شود.
                </p>
              </details>

              <button type="submit" className="btn btn-primary">
                ذخیره این صفحه
              </button>
            </FeedbackForm>
          </details>
        );
      })}
    </div>
  );
}
