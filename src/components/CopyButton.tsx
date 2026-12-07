"use client";

import { useState } from "react";
import { emitError, emitSuccess } from "@/lib/ui-feedback";

/**
 * دکمه‌ی کپی لینک (نسخه ۲.۹) — برای لینک‌های تایید قرارداد و لینک پرداخت
 * اقساط که ادمین باید بتواند سریع کپی و در پیامک/واتساپ بفرستد.
 */
export default function CopyButton({
  value,
  label = "کپی لینک",
  className = "btn btn-ghost !px-3 !py-1.5 text-[11px]",
}: {
  value: string;
  label?: string;
  className?: string;
}) {
  const [done, setDone] = useState(false);

  const copy = async () => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(value);
      } else {
        const el = document.createElement("textarea");
        el.value = value;
        document.body.appendChild(el);
        el.select();
        document.execCommand("copy");
        document.body.removeChild(el);
      }
      setDone(true);
      emitSuccess("لینک کپی شد.");
      setTimeout(() => setDone(false), 2000);
    } catch {
      emitError("کپی انجام نشد؛ لینک را دستی انتخاب کنید.");
    }
  };

  return (
    <button type="button" onClick={copy} className={className}>
      {done ? "✓ کپی شد" : label}
    </button>
  );
}
