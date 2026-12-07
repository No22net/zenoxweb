import { portfolioItems } from "@/db/schema";
import { savePortfolioAction } from "@/app/actions/portfolio";
import { PORTFOLIO_KINDS, PORTFOLIO_KIND_LABELS } from "@/lib/portfolio-kinds";
import type { PortfolioCategory } from "@/lib/portfolio-taxonomy";
import ImageUploader from "@/components/ImageUploader";
import MultiImageUploader from "@/components/MultiImageUploader";
import PortfolioBlocksEditor from "@/components/admin/PortfolioBlocksEditor";
import AiMetaButton from "@/components/AiMetaButton";
import FeedbackForm from "@/components/admin/FeedbackForm";
import SeoPreflight from "@/components/admin/SeoPreflight";

type PortfolioItem = typeof portfolioItems.$inferSelect;

function toIsoDate(value: Date | string): string {
  const d = typeof value === "string" ? new Date(value) : value;
  if (Number.isNaN(d.getTime())) return "";
  return d.toISOString().slice(0, 10);
}

type Props = {
  editing: PortfolioItem | null;
  categories: PortfolioCategory[];
  autoTags: string[];
  editingCategory: PortfolioCategory | null;
};

/**
 * فرم مشترک ساخت/ویرایش نمونه‌کار — از صفحه‌ی لیست استخراج شد تا مسیر
 * اختصاصی /admin/templates/[id]/edit همان فیلدها و همان action را داشته باشد.
 * هیچ فیلدی حذف نشده است؛ هدف، کم‌کردن ریسک خراب‌کاری در فرم ویرایش است.
 */
export default function PortfolioForm({ editing, categories, autoTags, editingCategory }: Props) {
  return (
        <FeedbackForm action={savePortfolioAction} label="ذخیره نمونه‌کار" className="grid gap-4 @3xl:grid-cols-2">
          <input type="hidden" name="id" value={editing?.id ?? ""} />
          <div>
            <label className="label">عنوان</label>
            <input name="title" className="input" defaultValue={editing?.title ?? ""} required />
          </div>
          <div>
            <label className="label">اسلاگ (انگلیسی)</label>
            <input name="slug" className="input" defaultValue={editing?.slug ?? ""} placeholder="cafe-brand" />
          </div>
          <div>
            <label className="label">نوع خدمت</label>
            <select name="kind" className="input" defaultValue={editing?.kind ?? "WEBSITE"}>
              {PORTFOLIO_KINDS.map((k) => (
                <option key={k} value={k}>
                  {PORTFOLIO_KIND_LABELS[k]}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="label">دسته‌بندی</label>
            <select name="categoryId" className="input" defaultValue={editing?.categoryId ?? ""}>
              <option value="">بدون دسته</option>
              {categories.map((category) => (
                <option key={category.id} value={category.id}>
                  {category.name}
                </option>
              ))}
            </select>
            <p className="mt-1 text-[10px] leading-5 text-[var(--text-tertiary)]">
              {categories.length === 0
                ? "هنوز دسته‌ای تعریف نشده — از پنل سئو ← دسته‌بندی نمونه‌کارها اضافه کن."
                : "هر دسته یک آرشیو ایندکس‌پذیر در /ideas/category/… دارد."}
            </p>
          </div>
          <div>
            <label className="label">نام مشتری (اختیاری)</label>
            <input name="clientName" className="input" defaultValue={editing?.clientName ?? ""} />
          </div>
          <div className="@3xl:col-span-2">
            <label className="label">توضیح کوتاه (در کارت و هیرو نمایش داده می‌شود)</label>
            <textarea name="summary" className="input min-h-16" defaultValue={editing?.summary ?? ""} />
            {/* نسخه ۲.۱ — متاساز هوشمند: خلاصه، توضیح متا و تگ‌های نمونه‌کار را با GLM پیشنهاد می‌دهد */}
            <div className="mt-2">
              <AiMetaButton target="portfolio" />
            </div>
          </div>
          <div className="@3xl:col-span-2">
            {/* توضیحات ماژولار (تیتر/متن/لیست/نقل‌قول) — متن ساده‌ای که برای
                سئو لازم است در اکشن از همین بلوک‌ها مشتق می‌شود. */}
            <PortfolioBlocksEditor
              name="blocksJson"
              initial={editing?.blocks ?? []}
              description={editing?.description ?? ""}
            />
          </div>
          <div>
            <ImageUploader name="coverImage" defaultValue={editing?.coverImage ?? ""} label="تصویر کاور" />
          </div>
          <div className="@3xl:col-span-2">
            <MultiImageUploader
              name="images"
              captionName="galleryJson"
              defaultValue={editing?.images ?? []}
              defaultCaptions={editing?.gallery?.map((g) => g.caption) ?? []}
              label="گالری تصاویر (با توضیح برای هر عکس — سئو بهتر)"
            />
          </div>
          <div>
            <label className="label">لینک نمونه زنده (اختیاری)</label>
            <input name="liveUrl" className="input" dir="ltr" defaultValue={editing?.liveUrl ?? ""} />
          </div>
          <div>
            <label className="label">دامنه سایت (اختیاری)</label>
            <input
              name="domain"
              className="input"
              dir="ltr"
              defaultValue={editing?.domain ?? ""}
              placeholder="example.ir"
            />
            <p className="mt-1 text-[10px] leading-5 text-[var(--text-tertiary)]">
              در صفحه‌ی نمونه‌کار به‌صورت لینک نمایش داده می‌شود.
            </p>
          </div>
          <div>
            <label className="label">شروع همکاری با مشتری (برای «از فلان ماه با ماست»)</label>
            <input
              type="date"
              name="serviceStartDate"
              className="input"
              dir="ltr"
              defaultValue={editing?.serviceStartDate ? toIsoDate(editing.serviceStartDate) : ""}
            />
          </div>
          <div>
            <label className="label">تاریخ اتمام گارانتی (پشتیبانی)</label>
            <input
              type="date"
              name="supportEndDate"
              className="input"
              dir="ltr"
              defaultValue={editing?.supportEndDate ? toIsoDate(editing.supportEndDate) : ""}
            />
            {/* نسخه ۲.۵ — منطق صریح: خالی = «ثبت نشده» است، نه «گارانتی فعال».
                وضعیت گارانتی هر نمونه‌کار در جدول پایین و صفحه‌ی نمونه‌کار صریح
                نمایش داده می‌شود تا هیچ‌وقت «خالی = فعال» فرض نشود. */}
            <p className="mt-1 text-[10px] leading-5 text-[var(--text-tertiary)]">
              خالی = گارانتی ثبت نشده (در سایت صریحاً «ثبت نشده» نمایش داده می‌شود).
              سایت‌های دارای شروع همکاری و گارانتی فعال تا تاریخ ثبت‌شده در بخش
              «کارهای انجام‌شده» صفحه اصلی نمایش داده می‌شوند.
            </p>
          </div>
          <div>
            <label className="label">ترتیب نمایش (کوچک‌تر = بالاتر)</label>
            <input name="sortOrder" className="input" inputMode="numeric" defaultValue={editing?.sortOrder ?? 0} />
          </div>
          <div>
            <label className="label">تگ‌ها (هر خط یک مورد)</label>
            <textarea name="tags" className="input min-h-20" defaultValue={(editing?.tags ?? []).join("\n")} />
            <p className="mt-1 text-[10px] leading-5 text-[var(--text-tertiary)]">
              {autoTags.length > 0
                ? `تگ‌های خودکار دسته «${editingCategory?.name}»: ${autoTags.join("، ")}`
                : "تگ خودکار وقتی اضافه می‌شود که دسته انتخاب شده و قاعده‌ی تگ فعال باشد."}
            </p>
          </div>
          <div>
            <label className="label">نکته‌ی ایده / چرا این طرح؟</label>
            <textarea
              name="inspirationNote"
              className="input min-h-20"
              defaultValue={editing?.inspirationNote ?? ""}
              placeholder="مثلاً: پالت رنگی از دکوراسیون کافه الهام گرفته شده است..."
            />
          </div>
          <div className="@3xl:col-span-2">
            <label className="label">لینک مقاله وبلاگ مرتبط (اختیاری)</label>
            <input name="blogLink" className="input" dir="ltr" defaultValue={editing?.blogLink ?? ""} />
          </div>
          <div className="flex flex-wrap gap-4">
            <label className="flex items-center gap-2 text-xs">
              <input type="checkbox" name="isPublished" defaultChecked={editing ? editing.isPublished : true} /> منتشر شده
            </label>
            <label className="flex items-center gap-2 text-xs">
              <input type="checkbox" name="isFeatured" defaultChecked={editing?.isFeatured ?? false} /> منتخب صفحه اصلی
            </label>
            {/* نسخه ۲.۶ — زنوکس پلتفرم: آیتم‌های پلتفرم فقط در /platform نمایش
                داده می‌شوند و از همه‌ی ویترین‌های عمومی (هیرو، /ideas، کارهای
                انجام‌شده) حذف می‌شوند. */}
            <label className="flex items-center gap-2 text-xs font-bold text-[var(--brand)]">
              <input type="checkbox" name="platform" defaultChecked={editing?.platform ?? false} /> مربوط به زنوکس اکوسیستم — ابزارهای داخلی تیم (فقط در صفحه /platform)
            </label>
            {/* نسخه ۲.۷ — زنوکس اکوسیستم: سایت‌های عضو اکوسیستم جامع زنوکس فقط
                در سکشن «زنوکس اکوسیستم» صفحه اصلی نمایش داده می‌شوند (بعد از
                «کارهای انجام‌شده») و از هیرو، /ideas و کارهای انجام‌شده حذف می‌شوند. */}
            <label className="flex items-center gap-2 text-xs font-bold text-[var(--brand)]">
              <input type="checkbox" name="ecosystem" defaultChecked={editing?.ecosystem ?? false} /> عضو زنوکس اکوسیستم (فقط در سکشن اکوسیستم صفحه اصلی نمایش داده شود)
            </label>
          </div>
          <div className="@3xl:col-span-2">
            <SeoPreflight kind="portfolio" />
          </div>
          <div className="@3xl:col-span-2">
            <button type="submit" className="btn btn-primary">
              {editing ? "ذخیره تغییرات" : "افزودن نمونه‌کار"}
            </button>
          </div>
        </FeedbackForm>  );
}
