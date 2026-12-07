import FeedbackForm from "@/components/admin/FeedbackForm";
import ImageUploader from "@/components/ImageUploader";
import MultiImageUploader from "@/components/MultiImageUploader";
import { savePartnerLogosAction, saveServicesAction } from "@/app/actions/admin";
import type { PartnerLogo, ServiceContent } from "@/lib/services-content";

type Props = { services: ServiceContent[]; mode?: "full" | "seo" };

/**
 * ویرایشگر خدمات — همان فرم در دو جا استفاده می‌شود:
 *  • settings (mode=full): متن، تصویر، نکته‌ها و متای سئو
 *  • seo (mode=seo): فقط عنوان و توضیح متا
 *
 * هر خدمت id ثابت دارد و action فقط فیلدهای موجود را merge می‌کند؛ بنابراین
 * فرم سئو هرگز متن/تصویر را پاک نمی‌کند و ذخیره‌ی یک خدمت بقیه را دست نمی‌زند.
 */
export default function ServicesSection({ services, mode = "full" }: Props) {
  if (mode === "seo") {
    return (
      <FeedbackForm action={saveServicesAction} label="ذخیره سئوی خدمات" className="glass card space-y-6 p-6">
        <input type="hidden" name="mode" value="seo" />
        <div>
          <h2 className="text-sm font-bold text-[var(--text-primary)]">سئوی پنج خدمت</h2>
          <p className="mt-1 text-[11px] leading-5 text-[var(--text-tertiary)]">
            این عنوان و توضیح در متای صفحه و داده‌ی ساختاریافته‌ی خدمات استفاده می‌شود. متن، تصویر و نکته‌ها از تب «تنظیمات → خدمات و همکاران» ویرایش می‌شوند.
          </p>
        </div>
        <div className="grid gap-5 @3xl:grid-cols-2">
          {services.map((service) => (
            <div key={service.id} className="rounded-xl border border-[var(--border-subtle)] p-4">
              <p className="mb-3 text-xs font-black text-[var(--brand)]">{service.title}</p>
              <label className="label">عنوان متا (حداکثر ۷۰ نویسه)</label>
              <input
                name={`service_${service.id}_seoTitle`}
                className="input"
                maxLength={70}
                defaultValue={service.seoTitle}
              />
              <label className="label mt-3">توضیح متا (حداکثر ۱۸۰ نویسه)</label>
              <textarea
                name={`service_${service.id}_seoDescription`}
                className="input min-h-20 text-xs leading-6"
                maxLength={180}
                defaultValue={service.seoDescription}
              />
            </div>
          ))}
        </div>
        <button type="submit" className="btn btn-primary">ذخیره سئوی خدمات</button>
      </FeedbackForm>
    );
  }

  return (
    <div className="space-y-4">
      <div className="glass card p-6">
        <h2 className="text-sm font-bold text-[var(--text-primary)]">محتوای صفحه‌ی خدمات</h2>
        <p className="mt-1 text-[11px] leading-5 text-[var(--text-tertiary)]">
          هر خدمت یک کارت مستقل دارد؛ با کلیک روی هر ردیف در سایت، توضیح کامل و تصویر همان خدمت باز می‌شود. عنوان‌ها و نکته‌های خالی به متن پیش‌فرض برمی‌گردند.
        </p>
      </div>

      {services.map((service) => (
        <FeedbackForm
          key={service.id}
          action={saveServicesAction}
          label="ذخیره این خدمت"
          className="glass card space-y-4 p-5"
        >
          <input type="hidden" name="mode" value="full" />
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-3">
            <div>
              <p className="text-sm font-black text-[var(--text-primary)]">{service.title}</p>
              <p className="mt-0.5 text-[10px] text-[var(--text-tertiary)]" dir="ltr">id: {service.id}</p>
            </div>
            <span className="rounded-full bg-[var(--glass-soft-bg)] px-2 py-1 text-[10px] font-bold text-[var(--text-secondary)]">
              {service.image ? "تصویر دارد" : "بدون تصویر"}
            </span>
          </div>

          <div className="grid gap-4 @3xl:grid-cols-2">
            <div>
              <label className="label">عنوان</label>
              <input name={`service_${service.id}_title`} className="input" defaultValue={service.title} maxLength={120} />
            </div>
            <div>
              <label className="label">آیکون Material Symbols</label>
              <input
                name={`service_${service.id}_icon`}
                className="input"
                dir="ltr"
                defaultValue={service.icon}
                placeholder="language"
              />
              <p className="mt-1 text-[10px] text-[var(--text-tertiary)]">برای کارت لوگو مقدار <code dir="ltr">LOGO_BRAND</code> را نگه دارید.</p>
            </div>
            <div className="@3xl:col-span-2">
              <label className="label">خلاصه (در ردیف بسته دیده می‌شود)</label>
              <textarea name={`service_${service.id}_summary`} className="input min-h-16" defaultValue={service.summary} maxLength={500} />
            </div>
            <div className="@3xl:col-span-2">
              <label className="label">توضیح کامل (هر پاراگراف با یک خط خالی)</label>
              <textarea name={`service_${service.id}_details`} className="input min-h-36 text-xs leading-6" defaultValue={service.details} maxLength={4000} />
            </div>
            <div>
              <label className="label">نکته‌های کلیدی (هر خط یک مورد)</label>
              <textarea name={`service_${service.id}_highlights`} className="input min-h-24 text-xs leading-6" defaultValue={service.highlights.join("\n")} />
            </div>
            <ImageUploader
              name={`service_${service.id}_image`}
              label="تصویر خدمت (اختیاری)"
              defaultValue={service.image}
              purpose="service"
              metaName={`service_${service.id}_meta`}
              defaultMeta={{ srcSet: service.imageSrcSet, width: service.imageWidth, height: service.imageHeight }}
            />
            <div>
              <label className="label">متن جایگزین تصویر (alt)</label>
              <input name={`service_${service.id}_imageAlt`} className="input" defaultValue={service.imageAlt} maxLength={180} />
            </div>
            <div>
              <label className="label">عنوان متا</label>
              <input name={`service_${service.id}_seoTitle`} className="input" defaultValue={service.seoTitle} maxLength={70} />
            </div>
            <div className="@3xl:col-span-2">
              <label className="label">توضیح متا</label>
              <textarea name={`service_${service.id}_seoDescription`} className="input min-h-20 text-xs leading-6" defaultValue={service.seoDescription} maxLength={180} />
            </div>
          </div>
          <button type="submit" className="btn btn-primary">ذخیره این خدمت</button>
        </FeedbackForm>
      ))}
    </div>
  );
}

export function PartnerLogosSection({ logos }: { logos: PartnerLogo[] }) {
  return (
    <FeedbackForm action={savePartnerLogosAction} label="ذخیره لوگوی همکاران" className="glass card space-y-4 p-6">
      <div>
        <h2 className="text-sm font-bold text-[var(--text-primary)]">لوگوی برندهای همکار</h2>
        <p className="mt-1 text-[11px] leading-5 text-[var(--text-tertiary)]">
          لوگوها در نوار متحرک بین خدمات و سوالات متداول صفحه‌ی /services نمایش داده می‌شوند. بهتر است PNG/WEBP با پس‌زمینه‌ی شفاف و نسبت افقی آپلود کنید. اگر هیچ لوگویی نباشد، کل بخش پنهان می‌شود.
        </p>
      </div>
      <MultiImageUploader
        name="partnerLogos"
        captionName="partnerLogosCaptions"
        defaultValue={logos.map((logo) => logo.url)}
        defaultCaptions={logos.map((logo) => logo.alt)}
        label="لوگوها (حداکثر ۲۴ برند)"
        purpose="card"
      />
      <p className="text-[10px] leading-5 text-[var(--text-tertiary)]">
        متن هر تصویر به‌عنوان alt استفاده می‌شود؛ نام برند را بنویسید تا برای گوگل و screen reader معنا داشته باشد.
      </p>
      <button type="submit" className="btn btn-primary">ذخیره لوگوی همکاران</button>
    </FeedbackForm>
  );
}
