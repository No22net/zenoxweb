"use client";

import { useCallback, useRef, useState } from "react";


type Props = {
  /**
   * نام input مخفی که لیست URLها به‌صورت خط‌به‌خط (مثل textarea قبلی) در آن قرار می‌گیرد.
   * اگر captionName هم داده شود، کپشن‌ها به‌صورت JSON در فیلد جداگانه‌ای با آن نام قرار می‌گیرد.
   */
  name: string;
  defaultValue?: string[];
  /** نام فیلد کپشن‌ها (اختیاری — فاز ۲.۰.۱ گالری سئوشده نمونه‌کارها) */
  captionName?: string;
  /** کپشن‌های اولیه (هم‌تراز با defaultValue) */
  defaultCaptions?: string[];
  label?: string;
  /** هدف آپلود؛ برای لوگوها card تا نسخه‌ی سبک ذخیره شود */
  purpose?: "card" | "service";
};

/**
 * نسخه‌ی چندتصویری آپلودر — برای گالری تصاویر قالب‌ها و نمونه‌کارها.
 * خروجی را به همان فرمت قبلی (هر خط یک URL) در یک input مخفی می‌نویسد تا با
 * server actionهای فعلی (که با list() این فیلد را پارس می‌کنند) سازگار بماند.
 *
 * فاز ۲.۰.۱: برای هر تصویر یک فیلد «توضیح تصویر» دارد (وقتی captionName پاس
 * داده شود) — کپشن‌ها به‌صورت JSON آرایه‌ای هم‌تراز URLها ذخیره می‌شوند و در
 * صفحه‌ی عمومی زیر هر عکس و در alt آن نمایش داده می‌شوند (سئوی تصاویر).
 */
export default function MultiImageUploader({
  name,
  defaultValue = [],
  captionName,
  defaultCaptions = [],
  label,
  purpose,
}: Props) {
  const [urls, setUrls] = useState<string[]>(defaultValue);
  const [captions, setCaptions] = useState<string[]>(() =>
    defaultValue.map((_, i) => defaultCaptions[i] ?? ""),
  );
  const [isDragging, setIsDragging] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const uploadFiles = useCallback(async (files: File[]) => {
    setError(null);
    setIsUploading(true);
    try {
      const uploaded: string[] = [];
      let totalSaved = 0;
      let savedCount = 0;
      for (const file of files) {
        if (!file.type.startsWith("image/")) continue;
        const formData = new FormData();
        formData.append("file", file);
        if (purpose) formData.append("purpose", purpose);
        const res = await fetch("/api/upload", { method: "POST", body: formData });
        const data = (await res.json()) as { url?: string; error?: string; savedPercent?: number };
        if (res.ok && data.url) {
          uploaded.push(data.url);
          if (data.savedPercent && data.savedPercent > 0) {
            totalSaved += data.savedPercent;
            savedCount += 1;
          }
        } else {
          setError(data.error ?? "آپلود یکی از فایل‌ها ناموفق بود.");
        }
      }
      // نسخه ۲.۱ — بازخورد بهینه‌سازی WebP
      if (savedCount > 0) {
        setError(null);
        setNotice(`بهینه‌سازی WebP انجام شد — به‌طور میانگین ${Math.round(totalSaved / savedCount)}% حجم کمتر ✓`);
      }
      setUrls((prev) => [...prev, ...uploaded]);
      setCaptions((prev) => [...prev, ...uploaded.map(() => "")]);
    } finally {
      setIsUploading(false);
    }
  }, [purpose]);

  const handleFiles = useCallback(
    (fileList: FileList | null) => {
      const files = Array.from(fileList ?? []);
      if (files.length === 0) return;
      void uploadFiles(files);
    },
    [uploadFiles],
  );

  const removeAt = (index: number) => {
    // نسخه ۲.۶ — حذف تک‌عکس: state قبلی خوانده می‌شود تا وقتی آخرین عکس حذف
    // شد، فلگ galleryCleared همین سطر ست شود (قبلاً رندر بعدی منتظر می‌ماند؛
    // در عمل هم کار می‌کرد اما این‌جا صریح و بی‌ابهام است).
    setUrls((prev) => prev.filter((_, i) => i !== index));
    setCaptions((prev) => prev.filter((_, i) => i !== index));
  };

  const setCaptionAt = (index: number, value: string) => {
    setCaptions((prev) => prev.map((c, i) => (i === index ? value : c)));
  };

  return (
    <div>
      {label && <label className="label">{label}</label>}
      {/* نسخه ۲.۵.۲ (+اصلاح ۲.۶) — فلگ‌های صریح حذف/تخلیه‌ی گالری:
          • galleryCleared: همه‌ی عکس‌ها حذف شده‌اند (عمدی — دکمه‌ی × یا مقدار اولیه
            داشته و خالی شده) — اکشن سرور گالری را خالی می‌کند. قبلاً فقط وقتی
            defaultValue هم داشته ست می‌شد که یعنی حذف تک‌تکِ همه‌ی عکس‌های یک
            گالری از قبلِ خالی، به سرور نمی‌رسید و عکس‌های حذف‌شده برمی‌گشتند!
          • galleryRemoved: آپلودر اصلاً مونت نشده (input مخفی خالی رسیده) —
            اکشن سرور گالری قبلی دیتابیس را حفظ می‌کند تا با هر ذخیره‌ی ساده نابود نشود. */}
      <input type="hidden" name={name} value={urls.join("\n")} />
      {urls.length === 0 && <input type="hidden" name="galleryCleared" value="on" />}
      {captionName && (
        <input type="hidden" name={captionName} value={JSON.stringify(urls.map((u, i) => ({ url: u, caption: captions[i] ?? "" })))} />
      )}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setIsDragging(false);
          handleFiles(e.dataTransfer.files);
        }}
        onClick={() => inputRef.current?.click()}
        className={`cursor-pointer rounded-xl border-2 border-dashed p-4 text-center transition ${
          isDragging ? "border-[var(--brand)] bg-[var(--brand-soft)]" : "border-[var(--input-border)] bg-[var(--bg-raised)]/60"
        }`}
      >
        <input
          ref={inputRef}
          type="file"
          accept="image/png,image/jpeg,image/webp,image/gif"
          multiple
          className="hidden"
          onChange={(e) => handleFiles(e.target.files)}
        />
        {urls.length > 0 && (
          <div className="mb-3 space-y-3 text-right">
            {urls.map((url, i) => (
              <div key={url + i} className="group flex items-start gap-2">
                <div className="relative w-24 shrink-0">
                  {/* eslint-disable-next-line @next/next/no-img-element -- پیش‌نمایش گالری، لیستی متغیر از URLهای آپلودشده */}
                  <img src={url} alt="" className="h-16 w-24 rounded-lg object-cover" />
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      removeAt(i);
                    }}
                    className="absolute -top-1 -left-1 flex h-5 w-5 items-center justify-center rounded-full bg-rose-600 text-[10px] text-[var(--text-invert)]"
                    aria-label="حذف تصویر"
                  >
                    ×
                  </button>
                </div>
                {captionName && (
                  <input
                    type="text"
                    value={captions[i] ?? ""}
                    onChange={(e) => setCaptionAt(i, e.target.value)}
                    onClick={(e) => e.stopPropagation()}
                    className="input !py-1.5 flex-1 text-xs"
                    placeholder={`توضیح تصویر ${i + 1} — در سایت زیر عکس و برای گوگل نمایش داده می‌شود`}
                  />
                )}
              </div>
            ))}
          </div>
        )}
        <span className="text-[11px] font-bold text-[var(--brand)]">
          {isUploading ? "در حال آپلود..." : "افزودن تصویر (چندتایی مجاز است)"}
        </span>
      </div>
      {error && <p className="mt-1 text-[11px] text-rose-600">{error}</p>}
      {notice && !error && <p className="mt-1 text-[11px] text-emerald-600 dark:text-emerald-400">{notice}</p>}
    </div>
  );
}
