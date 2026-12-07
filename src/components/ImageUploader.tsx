"use client";

import { useCallback, useEffect, useRef, useState } from "react";

type Props = {
  /** نام input مخفی که مقدار نهایی (URL آپلودشده) در آن قرار می‌گیرد — همان چیزی که server action می‌خواند */
  name: string;
  /** مقدار اولیه (هنگام ویرایش یک رکورد موجود) */
  defaultValue?: string;
  label?: string;
  /** حداکثر حجم مجاز فایل (پیش‌فرض ۱۰ مگابایت — هماهنگ با /api/upload نسخه ۲.۱) */
  maxBytes?: number;
  /**
   * بعد از هر آپلود *موفق* صدا زده می‌شود با URL نهایی سرور. اگر داده شود،
   * آپلودر دیگر صرفاً input مخفی را پر نمی‌کند؛ مقدار server-side از ابتدای
   * آپلودِ بعدی همان آخرین URL موفق می‌ماند (فرم هرگز مقدار نامعتبر نمی‌بیند).
   */
  onUploaded?: (url: string) => void;
  /** هدف آپلود: card = حداکثر ۹۶۰px، service = ۱۶۰۰px + نسخه‌های ۴۸۰/۹۶۰ */
  purpose?: "card" | "service";
  /** اگر داده شود، متادیتای تصویر (srcSet/ابعاد) به‌صورت JSON در این input می‌رود */
  metaName?: string;
  defaultMeta?: { srcSet?: string; width?: number; height?: number };
};

/**
 * آپلودر تصویر با قابلیت Drag & Drop و انتخاب فایل از سیستم.
 * فایل واقعا به /api/upload ارسال و روی فایل‌سیستم سرور ذخیره می‌شود؛ URL نتیجه
 * در یک input مخفی با نام `name` قرار می‌گیرد تا فرم‌های server action موجود
 * بدون تغییر بتوانند آن را بخوانند (همان الگوی فعلی coverImage/images).
 *
 * **باگ نسخه‌ی قبلی (رفع‌شده):** پیش‌نمایشِ لحظه‌ای (blob:) مستقیماً در همان
 * state‌ای قرار می‌گرفت که مقدار input مخفی را می‌ساخت — اگر آپلود شکست
 * می‌خورد (نشست منقضی، ۵۰۰، قطع شبکه) و کاربر فرم را ذخیره می‌کرد، رشته‌ی
 * نامعتبر `blob:...` در دیتابیس نوشته می‌شد و لوگوی سایت می‌شکست. اکنون:
 *  - `serverUrl` (مقدار input مخفی) فقط با URL واقعی سرور آپدیت می‌شود؛
 *  - `preview` (نمایش بصری) جدا است و روی خطا به آخرین مقدار معتبر برمی‌گردد؛
 *  - فایل قبل از ارسال سمت کلاینت هم اعتبارسنجی می‌شود (نوع + حجم).
 */
export default function ImageUploader({
  name,
  defaultValue,
  label,
  maxBytes = 10 * 1024 * 1024,
  onUploaded,
  purpose,
  metaName,
  defaultMeta,
}: Props) {
  const [meta, setMeta] = useState<{ srcSet?: string; width?: number; height?: number }>(defaultMeta ?? {});
  // مقدار معتبر سمت سرور — همان چیزی که فرم ذخیره می‌کند
  const [serverUrl, setServerUrl] = useState<string>(defaultValue ?? "");
  // فقط برای نمایش — می‌تواند موقتاً blob: باشد
  const [preview, setPreview] = useState<string>(defaultValue ?? "");
  // نسخه ۲.۵.۲ — حذف صریح تصویر: تصویر فقط وقتی از دیتابیس پاک می‌شود که
  // کاربر دکمه‌ی «حذف تصویر» را زده باشد. مقدار خالیِ تصادفی فرم (مثلاً بعد از
  // ری‌مونت آپلودر یا خطای آپلود) دیگر عکس موجود را نمی‌تراشد — اکشن سمت سرور
  // با فلگ `<name>Removed` بین «حذف عمدی» و «خالیِ تصادفی» تفاوت می‌گذارد.
  const [removed, setRemoved] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  // آخرین مقدار معتبر برای برگشت روی خطا
  const lastGoodRef = useRef<string>(defaultValue ?? "");
  // blob: URL قبلی — برای جلوگیری از نشت حافظه revoke می‌شود
  const blobRef = useRef<string | null>(null);

  useEffect(() => {
    return () => {
      if (blobRef.current) URL.revokeObjectURL(blobRef.current);
    };
  }, []);

  const uploadFile = useCallback(
    async (file: File) => {
      setError(null);
      setInfo(null);
      setIsUploading(true);

      setRemoved(false); // آپلود جدید یعنی حذف قبلی منتفی است
      // اعتبارسنجی سمت کلاینت — همان قواعد /api/upload (بازخورد فوری،
      // بدون سفر رفت‌وبرگشت به سرور برای فایل غلط)
      if (!file.type.startsWith("image/") || !["image/jpeg", "image/png", "image/webp", "image/gif"].includes(file.type)) {
        setError("فقط فایل تصویری JPG، PNG، WEBP یا GIF مجاز است.");
        setIsUploading(false);
        return;
      }
      if (file.size > maxBytes) {
        setError(`حجم فایل نباید بیشتر از ${Math.round(maxBytes / 1024 / 1024)} مگابایت باشد.`);
        setIsUploading(false);
        return;
      }

      // پیش‌نمایش فوری از خود فایل، قبل از تمام‌شدن آپلود — بدون دست‌زدن
      // به serverUrl (فرم تا موفقیت آپلود مقدار قبلی معتبر را نگه می‌دارد)
      if (blobRef.current) URL.revokeObjectURL(blobRef.current);
      const localPreview = URL.createObjectURL(file);
      blobRef.current = localPreview;
      setPreview(localPreview);

      try {
        const formData = new FormData();
        formData.append("file", file);
        if (purpose) formData.append("purpose", purpose);
        const res = await fetch("/api/upload", { method: "POST", body: formData });
        const data = (await res.json()) as {
          url?: string;
          error?: string;
          savedPercent?: number;
          srcSet?: string;
          width?: number;
          height?: number;
        };
        if (!res.ok || !data.url) {
          setError(data.error ?? "آپلود ناموفق بود.");
          // برگشت پیش‌نمایش به آخرین مقدار معتبر — پیش‌نمایش گمراه‌کننده نمی‌ماند
          setPreview(lastGoodRef.current);
          return;
        }
        // موفقیت — اکنون و فقط اکنون مقدار سرور به‌روز می‌شود
        lastGoodRef.current = data.url;
        setServerUrl(data.url);
        setPreview(data.url);
        setRemoved(false);
        setMeta({ srcSet: data.srcSet || "", width: data.width, height: data.height });
        // نسخه ۲.۱ — بازخورد بهینه‌سازی WebP به کاربر
        if (data.savedPercent && data.savedPercent > 0) {
          const size = data.width && data.height ? ` — ${data.width}×${data.height}` : "";
          setInfo(`تصویر به WebP تبدیل شد${size} — ${data.savedPercent}% حجم کمتر ✓`);
        }
        onUploaded?.(data.url);
      } catch {
        setError("خطا در ارتباط با سرور هنگام آپلود.");
        setPreview(lastGoodRef.current);
      } finally {
        setIsUploading(false);
      }
    },
    [maxBytes, onUploaded, purpose],
  );

  const handleFiles = useCallback(
    (files: FileList | null) => {
      const file = files?.[0];
      if (!file) return;
      void uploadFile(file);
    },
    [uploadFile],
  );

  return (
    <div>
      {label && <label className="label">{label}</label>}
      {/* مقدار فرم همیشه آخرین URL معتبر سرور است — هرگز blob: نمی‌شود.
          هنگام حذف صریح، مقدار خالی + فلگ `<name>Removed` با هم می‌روند تا
          اکشن سرور بداند حذف عمدی است، نه خالی‌ماندن تصادفی. */}
      <input type="hidden" name={name} value={removed ? "" : serverUrl} />
      {metaName && <input type="hidden" name={metaName} value={JSON.stringify(meta)} />}
      {removed && <input type="hidden" name={`${name}Removed`} value="on" />}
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
        className={`flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed p-4 text-center transition ${
          isDragging ? "border-[var(--brand)] bg-[var(--brand-soft)]" : "border-[var(--input-border)] bg-[var(--bg-raised)]/60"
        }`}
      >
        {preview && !removed ? (
          // نسخه ۳.۶ — پیش‌نمایش با object-contain: قبلاً h-32 + object-cover
          // کناره‌های هر کاور را می‌برید و نویسنده فکر می‌کرد عکس شاخصش
          // «بریده» آپلود شده؛ حالا کل تصویر در همان ارتفاع دیده می‌شود.
          // eslint-disable-next-line @next/next/no-img-element -- پیش‌نمایش لحظه‌ای شامل blob: URL هم می‌شود که next/image پشتیبانی نمی‌کند
          <img
            src={preview}
            alt="پیش‌نمایش"
            className="h-32 w-full rounded-lg bg-[var(--surface-2)] object-contain"
          />
        ) : (
          <div className="py-6 text-xs text-[var(--text-tertiary)]">
            تصویر را اینجا رها کنید یا کلیک کنید تا از سیستم انتخاب کنید
          </div>
        )}
        <input
          ref={inputRef}
          type="file"
          accept="image/png,image/jpeg,image/webp,image/gif"
          className="hidden"
          onChange={(e) => handleFiles(e.target.files)}
        />
        <span className="text-[11px] font-bold text-[var(--brand)]">
          {isUploading ? "در حال آپلود..." : preview && !removed ? "تغییر تصویر" : "انتخاب فایل"}
        </span>
        {/* نسخه ۲.۵.۲ — حذف صریح: فقط وقتی تصویری هست نمایش داده می‌شود.
            stopPropagation تا کلیک، پنجره‌ی انتخاب فایل را باز نکند. */}
        {preview && !removed && !isUploading && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              if (blobRef.current) {
                URL.revokeObjectURL(blobRef.current);
                blobRef.current = null;
              }
              setRemoved(true);
              setPreview("");
              setServerUrl("");
              setMeta({});
            }}
            className="text-[11px] font-bold text-rose-600 hover:underline"
          >
            حذف تصویر
          </button>
        )}
        {removed && (
          <span className="text-[11px] text-[var(--text-tertiary)]">
            تصویر حذف شد — با ذخیره‌ی فرم اعمال می‌شود.
          </span>
        )}
      </div>
      {error && <p className="mt-1 text-[11px] text-rose-600">{error}</p>}
      {info && !error && <p className="mt-1 text-[11px] text-emerald-600 dark:text-emerald-400">{info}</p>}
    </div>
  );
}
