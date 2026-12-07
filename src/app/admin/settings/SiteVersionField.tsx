"use client";

import { useState } from "react";

/**
 * نسخه ۲.۱۰ — فیلد «نسخه‌ی سایت» در تب عمومی تنظیمات.
 *
 * تصمیم مالک: نسخه به‌جای خواندن از نام پوشه، دستی در پنل نوشته شود و همان در
 * فوتر نمایش داده شود. این کامپوننت عیناً همان چیزی را پیش‌نمایش می‌دهد که فوتر
 * رندر می‌کند (وردمارک + خط جداکننده + قرص نسخه) تا فاصله و ظاهر همان‌جا دیده شود.
 *
 * خالی گذاشتن فیلد = برگشت به نسخه‌ی خودکار (`NEXT_PUBLIC_SITE_VERSION` که
 * `deploy.sh` از نام پوشه می‌سازد) — پس فوتر هرگز بی‌نسخه نمی‌ماند. مقدار
 * «خودکار» از سرور به‌عنوان prop می‌آید، نه از env کلاینت، تا پیش‌نمایش و
 * خروجی واقعی همیشه یکی باشند.
 */
export default function SiteVersionField({ value, fallback }: { value: string; fallback: string }) {
  const [version, setVersion] = useState(value);
  const trimmed = version.trim();
  const shown = trimmed || fallback;

  return (
    <div className="rounded-xl border border-[var(--border-subtle)] p-4 @4xl:col-span-2">
      <label className="label" htmlFor="siteVersion">
        نسخه‌ی سایت (نمایش در فوتر)
      </label>
      <div className="flex flex-wrap items-center gap-3">
        <input
          id="siteVersion"
          name="siteVersion"
          dir="ltr"
          maxLength={32}
          className="input max-w-56 font-mono text-xs"
          placeholder={fallback}
          value={version}
          onChange={(e) => setVersion(e.target.value)}
        />
        <button
          type="button"
          className="btn btn-ghost text-[11px]"
          onClick={() => setVersion("")}
          disabled={!trimmed}
          title="برگشت به نسخه‌ی خودکار (نام پوشه در زمان استقرار)"
        >
          نسخه‌ی خودکار
        </button>
      </div>
      <p className="mt-2 text-[11px] leading-5 text-[var(--text-tertiary)]">
        همین متن پایین فوتر، کنار «ZeNOxWeb.ir» با فاصله نمایش داده می‌شود. خالی بگذارید تا نسخه‌ی
        خودکار ({fallback}) نشان داده شود. برای دیدن نتیجه روی سایت، «ذخیره تنظیمات» را بزنید.
      </p>

      {/* پیش‌نمایش دقیقاً با همان چیدمان فوتر */}
      <div className="mt-3 flex items-center gap-3 rounded-lg bg-[var(--bg-raised)] px-3 py-2.5">
        <span className="font-mono text-[11px] tracking-widest text-[var(--text-tertiary)]">
          ZeNOxWeb.ir
        </span>
        <span aria-hidden className="h-3.5 w-px shrink-0 bg-[var(--border-subtle)]" />
        <span className="rounded-full border border-[var(--border-subtle)] bg-[var(--glass-soft-bg)] px-2.5 py-1 text-[10px] font-bold text-[var(--text-secondary)]">
          {shown}
        </span>
        {!trimmed && <span className="text-[10px] text-[var(--text-tertiary)]">(خودکار)</span>}
      </div>
    </div>
  );
}
