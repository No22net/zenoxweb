"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { saveChatSettingsAction } from "@/app/actions/admin";
import { emitError, emitSuccess } from "@/lib/ui-feedback";

/**
 * کلید فعال/غیرفعال‌سازی پشتیبانی آنلاین + پیام وضعیت ویجت — نسخه ۲.۰.۲.
 * غیرفعال‌کردن، ویجت چت را از کل سایت حذف می‌کند (بدون نیاز به rebuild).
 * پیام وضعیت، متن دلخواه شماست که در سربرگ ویجت نمایش داده می‌شود؛ خالی =
 * متن پیش‌فرض «معمولاً در ساعات کاری جواب می‌دهیم».
 */
export default function ChatSettingsForm({
  chatEnabled,
  chatStatusMessage,
}: {
  chatEnabled: boolean;
  chatStatusMessage: string;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  return (
    <form
      action={(formData) => {
        setError(null);
        setSaved(false);
        startTransition(async () => {
          try {
            await saveChatSettingsAction(formData);
            emitSuccess("تنظیمات پشتیبانی آنلاین ذخیره شد.");
            setSaved(true);
            router.refresh();
          } catch (raw) {
            const text = raw instanceof Error ? raw.message : String(raw);
            setError(text || "ذخیره انجام نشد.");
            emitError("ذخیره تنظیمات پشتیبانی آنلاین انجام نشد.");
          }
        });
      }}
      className="space-y-4"
    >
      <label className="flex cursor-pointer items-center gap-3 rounded-lg border border-[var(--border-subtle)] p-3">
        <input
          type="checkbox"
          name="chatEnabled"
          defaultChecked={chatEnabled}
          className="h-4 w-4 accent-[var(--brand)]"
        />
        <span className="text-sm">
          <span className="font-bold text-[var(--text-primary)]">پشتیبانی آنلاین (ویجت چت) فعال باشد</span>
          <span className="block text-[11px] text-[var(--text-tertiary)]">
            وقتی خاموش باشد، ویجت چت در همه‌ی صفحات سایت مخفی می‌شود — بلافاصله بعد از ذخیره.
          </span>
        </span>
      </label>

      <div>
        <label className="label">پیام وضعیت در سربرگ ویجت</label>
        <input
          name="chatStatusMessage"
          className="input"
          defaultValue={chatStatusMessage}
          placeholder="مثلا: شنبه تا پنجشنبه ۹ تا ۱۸ آنلاین هستیم"
          maxLength={300}
        />
        <p className="mt-1 text-[11px] text-[var(--text-tertiary)]">
          خالی بگذارید تا متن پیش‌فرض «معمولاً در ساعات کاری جواب می‌دهیم» نمایش داده شود.
        </p>
      </div>

      <div className="flex items-center gap-3">
        <button type="submit" disabled={pending} className="btn btn-primary">
          {pending ? "در حال ذخیره..." : "ذخیره تنظیمات چت"}
        </button>
        {saved && <span className="text-xs text-emerald-600">✓ ذخیره شد</span>}
        {error && <span className="text-xs text-rose-600">{error}</span>}
      </div>
    </form>
  );
}
