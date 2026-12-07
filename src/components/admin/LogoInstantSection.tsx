"use client";

import { useState, useTransition } from "react";
import ImageUploader from "@/components/ImageUploader";
import { saveLogoInstantAction } from "@/app/actions/admin";
import { emitSuccess } from "@/lib/ui-feedback";

/**
 * بخش لوگوی تنظیمات — آپلود و اعمال **در لحظه** (فاز ۲.۰.۲).
 *
 * نسخه‌ی قبلی دو مشکل داشت که هر دو رفع شده‌اند:
 *  ۱) پیش‌نمایش blob: مستقیماً در مقدار فرم می‌رفت؛ آپلودِ شکست‌خورده +
 *     ذخیره‌ی فرم = رشته‌ی نامعتبر در دیتابیس و لوگوی شکسته. الان ImageUploader
 *     مقدار فرم را فقط با URL موفق به‌روز می‌کند و روی خطا برمی‌گردد.
 *  ۲) لوگو فقط بعد از زدن دستی «ذخیره تنظیمات» اعمال می‌شد. الان بلافاصله بعد
 *     از هر آپلود موفق، همان مقدار به saveLogoInstantAction می‌رود، دیتابیس
 *     به‌روز و کل درخت layout رفرش می‌شود — Navbar/Footer/فاوآیکون همه‌ی
 *     صفحات در همان لحظه لوگوی جدید را نشان می‌دهند (فرم پایین صفحه هم
 *     از مقدار جدید استفاده می‌کند؛ دو مسیر با هم تداخل ندارند).
 */
export default function LogoInstantSection({
  logoUrl,
  logoDarkUrl,
}: {
  logoUrl: string;
  logoDarkUrl: string;
}) {
  const [saved, setSaved] = useState<null | { field: string; url: string }>(null);
  const [pending, startTransition] = useTransition();

  const handleUploaded = (field: "logoUrl" | "logoDarkUrl") => (url: string) => {
    const fd = new FormData();
    fd.set("field", field);
    fd.set("url", url);
    startTransition(async () => {
      await saveLogoInstantAction(fd);
      setSaved({ field, url });
      emitSuccess(field === "logoUrl" ? "لوگوی تم روشن ذخیره و اعمال شد." : "لوگوی تم تاریک ذخیره و اعمال شد.");
    });
  };

  return (
    <div className="glass card p-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-bold text-[var(--text-primary)]">لوگوی سایت</h2>
          <p className="mt-1 text-[11px] leading-5 text-[var(--text-tertiary)]">
            بعد از هر آپلود موفق، لوگو <span className="font-bold text-[var(--brand)]">بلافاصله</span> روی کل سایت
            (نوار بالا، فوتر، فاوآیکون) اعمال می‌شود — نیازی به «ذخیره تنظیمات» نیست.
          </p>
        </div>
        {pending && <span className="text-[11px] font-bold text-[var(--brand)]">در حال اعمال...</span>}
        {saved && !pending && (
          <span className="text-[11px] font-bold text-emerald-600">✓ لوگوی جدید اعمال شد</span>
        )}
      </div>

      <div className="mt-4 grid gap-4 @4xl:grid-cols-2">
        <div>
          <ImageUploader
            key={`light-${logoUrl}`}
            name="logoUrl"
            label="لوگوی تم روشن"
            defaultValue={logoUrl}
            onUploaded={handleUploaded("logoUrl")}
          />
          <p className="mt-1.5 text-[11px] leading-5 text-[var(--text-tertiary)]">
            اگر لوگوی دارک آپلود نشده باشد، در تم تاریک هم همین استفاده می‌شود.
          </p>
        </div>
        <div>
          <ImageUploader
            key={`dark-${logoDarkUrl}`}
            name="logoDarkUrl"
            label="لوگوی تم تاریک — اختیاری"
            defaultValue={logoDarkUrl}
            onUploaded={handleUploaded("logoDarkUrl")}
          />
          <p className="mt-1.5 text-[11px] leading-5 text-[var(--text-tertiary)]">
            نسخه‌ای که روی زمینه‌ی تیره خواناست. خالی بگذارید تا از لوگوی روشن استفاده شود.
          </p>
        </div>
      </div>
    </div>
  );
}
