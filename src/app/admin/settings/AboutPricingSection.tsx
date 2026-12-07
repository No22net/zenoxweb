import { saveAboutContentAction, savePricingContentAction } from "@/app/actions/admin";
import FeedbackForm from "@/components/admin/FeedbackForm";
import {
  parseAboutContent,
  parsePricingContent,
  stepsToLines,
  type AboutContent,
  type PricingContent,
} from "@/lib/page-content";

/**
 * ادیتور متن بدنه‌ی «درباره» و «تعرفه» — این دور
 *
 * چرا این‌جا؟ این متن‌ها قبلاً در JSX هاردکد بودند و طبق قاعده‌ی پروژه باید از
 * دیتابیس بیایند. فرم عمداً ساده است: فیلدهای تک‌خطی برای تیترها، و textarea
 * برای فهرست‌ها (هر خط یک آیتم). مراحل به شکل «عنوان | متن» نوشته می‌شوند تا
 * بدون ادیتور پیچیده هم قابل ویرایش باشند.
 */

const inputClass = "input";
const areaClass = "input min-h-28 text-xs leading-6";

function Field({
  label,
  name,
  value,
  hint,
}: {
  label: string;
  name: string;
  value: string;
  hint?: string;
}) {
  return (
    <div>
      <label className="label" htmlFor={name}>
        {label}
      </label>
      <input id={name} name={name} className={inputClass} defaultValue={value} />
      {hint && <p className="mt-1 text-[11px] text-[var(--text-tertiary)]">{hint}</p>}
    </div>
  );
}

function Area({
  label,
  name,
  value,
  hint,
  rows = 4,
}: {
  label: string;
  name: string;
  value: string;
  hint?: string;
  rows?: number;
}) {
  return (
    <div className="@4xl:col-span-2">
      <label className="label" htmlFor={name}>
        {label}
      </label>
      <textarea id={name} name={name} className={areaClass} rows={rows} defaultValue={value} />
      {hint && <p className="mt-1 text-[11px] leading-5 text-[var(--text-tertiary)]">{hint}</p>}
    </div>
  );
}

function AboutForm({ content }: { content: AboutContent }) {
  return (
    <FeedbackForm
      action={saveAboutContentAction}
      label="ذخیره صفحه درباره"
      className="glass card grid gap-4 p-6 @4xl:grid-cols-2"
    >
      <div className="@4xl:col-span-2">
        <h2 className="text-sm font-bold text-[var(--text-primary)]">صفحه‌ی «درباره»</h2>
        <p className="mt-1 text-[11px] leading-6 text-[var(--text-tertiary)]">
          متن بدنه از همین‌جا خوانده می‌شود. فیلد خالی = همان پیش‌فرض طراحی (متن فعلی سایت)؛
          هیچ ادعای اثبات‌نشده‌ای در پیش‌فرض نیست.
        </p>
      </div>

      <Field label="لیبل ابرو" name="about_eyebrow" value={content.eyebrow} />
      <Field label="تیتر اصلی (H1)" name="about_title" value={content.title} />
      <Area label="لید صفحه" name="about_lead" value={content.lead} rows={3} hint="همان پاراگراف زیر تیتر." />

      <Field label="لیبل بخش اول" name="about_whyTitle" value={content.whyTitle} />
      <Field label="تیتر بخش اول" name="about_whyHeading" value={content.whyHeading} />
      <Area
        label="پاراگراف‌های بخش اول"
        name="about_whyParagraphs"
        value={content.whyParagraphs.join("\n")}
        hint="هر خط یک پاراگراف."
      />

      <Field label="تیتر بخش روش کار" name="about_methodTitle" value={content.methodTitle} />
      <Field label="زیرتیتر روش کار" name="about_methodSubtitle" value={content.methodSubtitle} />
      <Area
        label="مراحل روش کار"
        name="about_method"
        value={stepsToLines(content.method)}
        rows={6}
        hint="هر خط: عنوان | متن — مثلاً «کشف نیاز | قبل از پیشنهاد راه‌حل…»"
      />

      <Field
        label="تیتر بخش اصول"
        name="about_principlesTitle"
        value={content.principlesTitle}
      />
      <Area
        label="اصول (هر خط یک آیتم)"
        name="about_principles"
        value={content.principles.join("\n")}
        rows={5}
      />

      <Field label="متن دکمه‌ی پایانی" name="about_ctaText" value={content.ctaText} />
      <Field
        label="لینک دکمه‌ی پایانی"
        name="about_ctaLink"
        value={content.ctaLink}
        hint="مسیر داخلی مثل /consultation"
      />

      <div className="@4xl:col-span-2">
        <button type="submit" className="btn btn-primary">
          ذخیره صفحه درباره
        </button>
      </div>
    </FeedbackForm>
  );
}

function PricingForm({ content }: { content: PricingContent }) {
  return (
    <FeedbackForm
      action={savePricingContentAction}
      label="ذخیره صفحه تعرفه"
      className="glass card grid gap-4 p-6 @4xl:grid-cols-2"
    >
      <div className="@4xl:col-span-2">
        <h2 className="text-sm font-bold text-[var(--text-primary)]">صفحه‌ی «تعرفه و عوامل قیمت»</h2>
        <p className="mt-1 text-[11px] leading-6 text-[var(--text-tertiary)]">
          عوامل قیمت هر خدمت از تب «صفحات خدمات» می‌آید؛ این فرم فقط متن‌های ثابت همین صفحه را
          ویرایش می‌کند. عدد یا بازه‌ای این‌جا وارد نمی‌شود.
        </p>
      </div>

      <Field label="لیبل ابرو" name="pricing_eyebrow" value={content.eyebrow} />
      <Field label="تیتر اصلی (H1)" name="pricing_title" value={content.title} />
      <Area label="لید صفحه" name="pricing_lead" value={content.lead} rows={3} />

      <Field label="لیبل بخش اول" name="pricing_whyTitle" value={content.whyTitle} />
      <Field label="تیتر بخش اول" name="pricing_whyHeading" value={content.whyHeading} />
      <Area
        label="پاراگراف‌های بخش اول"
        name="pricing_whyParagraphs"
        value={content.whyParagraphs.join("\n")}
      />

      <Field label="تیتر بخش عوامل" name="pricing_factorsTitle" value={content.factorsTitle} />
      <Field
        label="زیرتیتر بخش عوامل"
        name="pricing_factorsSubtitle"
        value={content.factorsSubtitle}
      />

      <Field label="تیتر بخش «هزینه پنهان»" name="pricing_includedTitle" value={content.includedTitle} />
      <Field
        label="زیرتیتر بخش «هزینه پنهان»"
        name="pricing_includedSubtitle"
        value={content.includedSubtitle}
      />
      <Area
        label="فهرست «چه چیزی قیمت را بالا نمی‌برد»"
        name="pricing_included"
        value={content.included.join("\n")}
        rows={5}
        hint="هر خط یک آیتم."
      />

      <Field label="متن دکمه‌ی پایانی" name="pricing_ctaText" value={content.ctaText} />
      <Field label="لینک دکمه‌ی پایانی" name="pricing_ctaLink" value={content.ctaLink} />

      <div className="@4xl:col-span-2">
        <button type="submit" className="btn btn-primary">
          ذخیره صفحه تعرفه
        </button>
      </div>
    </FeedbackForm>
  );
}

export default function AboutPricingSection({
  about,
  pricing,
}: {
  about: AboutContent;
  pricing: PricingContent;
}) {
  return (
    <div className="@container space-y-4">
      <AboutForm content={about} />
      <PricingForm content={pricing} />
    </div>
  );
}

export function resolveAboutPricing(settings: {
  aboutContent: unknown;
  pricingContent: unknown;
}): { about: AboutContent; pricing: PricingContent } {
  return {
    about: parseAboutContent(settings.aboutContent),
    pricing: parsePricingContent(settings.pricingContent),
  };
}
