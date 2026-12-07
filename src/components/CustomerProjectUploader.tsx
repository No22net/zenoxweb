"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";

export default function CustomerProjectUploader({ orderId }: { orderId: string }) {
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const router = useRouter();

  const upload = (file: File) => {
    setError(null);
    setSuccess(null);
    if (!file.name.toLowerCase().endsWith(".zip")) {
      setError("فقط فایل ZIP مجاز است.");
      return;
    }
    setProgress(0);

    const formData = new FormData();
    formData.append("orderId", orderId);
    formData.append("file", file);

    const xhr = new XMLHttpRequest();
    xhr.open("POST", "/api/customer-project-upload");
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) setProgress(Math.round((e.loaded / e.total) * 100));
    };
    xhr.onload = () => {
      setProgress(null);
      try {
        const data = JSON.parse(xhr.responseText) as { ok?: boolean; error?: string; fileName?: string };
        if (xhr.status === 200 && data.ok) {
          setSuccess(`فایل «${data.fileName}» با موفقیت آپلود شد.`);
          router.refresh();
        } else {
          setError(data.error ?? "آپلود ناموفق بود.");
        }
      } catch {
        setError("خطا در پردازش پاسخ سرور.");
      }
    };
    xhr.onerror = () => {
      setProgress(null);
      setError("خطا در ارتباط با سرور هنگام آپلود.");
    };
    xhr.send(formData);
  };

  return (
    <div className="space-y-2">
      <input
        ref={inputRef}
        type="file"
        accept=".zip"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) upload(file);
        }}
      />
      <button type="button" onClick={() => inputRef.current?.click()} className="btn btn-ghost w-full">
        {progress !== null ? `در حال آپلود... ${progress}%` : "آپلود فایل پروژه (زیپ، حداکثر ۵۰۰ مگابایت)"}
      </button>
      {progress !== null && (
        <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--surface-2)]">
          <div className="h-full bg-[var(--brand)] transition-all" style={{ width: `${progress}%` }} />
        </div>
      )}
      {error && <p className="text-[11px] text-rose-600">{error}</p>}
      {success && <p className="text-[11px] text-emerald-600">{success}</p>}
    </div>
  );
}
