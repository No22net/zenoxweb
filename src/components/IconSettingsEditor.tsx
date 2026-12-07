"use client";

import { useState } from "react";
import Icon from "@/components/Icon";
import { ALL_DEFAULT_ICONS, ICON_LABELS } from "@/lib/icons";
import { saveIconsAction } from "@/app/actions/admin";
import FeedbackForm from "@/components/admin/FeedbackForm";

/**
 * فهرست همه‌ی آیکون‌های ثابت سایت با پیش‌نمایش زنده. برای هرکدام یک نام
 * آیکون Material Symbols می‌توان نوشت (لیست کامل: fonts.google.com/icons —
 * روی هر آیکون در آن سایت کلیک کنید، نامش زیر پیش‌نمایش نشان داده می‌شود،
 * همان را اینجا کپی کنید). خالی‌گذاشتن یعنی پیش‌فرض سایت استفاده شود.
 */
export default function IconSettingsEditor({ overrides }: { overrides: Record<string, string> }) {
  const [values, setValues] = useState<Record<string, string>>(() => ({ ...overrides }));

  const groups: { title: string; keys: string[] }[] = [
    {
      title: "منوی پنل مدیریت",
      keys: Object.keys(ALL_DEFAULT_ICONS).filter((k) => k.startsWith("nav_")),
    },
    {
      title: "آیکون‌های عمومی سایت",
      keys: Object.keys(ALL_DEFAULT_ICONS).filter((k) => k.startsWith("ui_")),
    },
  ];

  return (
    <FeedbackForm action={saveIconsAction} label="ذخیره آیکون‌ها" className="glass card space-y-6 p-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-bold text-[var(--text-primary)]">آیکون‌های سایت</h2>
          <p className="mt-1 text-[11px] leading-6 text-[var(--text-tertiary)]">
            هر آیکونی که دوست نداشتید را با نام یک آیکون دیگر جایگزین کنید. لیست کامل و قابل جستجوی
            آیکون‌ها را در{" "}
            <a
              href="https://fonts.google.com/icons"
              target="_blank"
              rel="noreferrer"
              className="font-bold text-[var(--brand)] underline"
            >
              fonts.google.com/icons
            </a>{" "}
            ببینید؛ روی آیکون دلخواه کلیک کنید و نامش (مثلاً <code dir="ltr">rocket_launch</code>) را
            اینجا کپی کنید. فیلد خالی یعنی همان پیش‌فرض سایت.
          </p>
        </div>
        <button type="submit" className="btn btn-primary shrink-0">
          ذخیره آیکون‌ها
        </button>
      </div>

      {groups.map((group) => (
        <div key={group.title} className="space-y-2">
          <h3 className="text-xs font-bold text-[var(--text-secondary)]">{group.title}</h3>
          <div className="grid gap-2 @2xl:grid-cols-2 @4xl:grid-cols-3">
            {group.keys.map((key) => {
              const current = values[key] ?? "";
              const effective = current.trim() || ALL_DEFAULT_ICONS[key];
              return (
                <div key={key} className="glass-soft flex items-center gap-2 rounded-xl p-2.5">
                  <div className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-[var(--bg-raised)]/80 text-[var(--brand)]">
                    <Icon src={effective} size={20} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[11px] font-bold text-[var(--text-secondary)]">{ICON_LABELS[key] ?? key}</p>
                    <input
                      name={`icon_${key}`}
                      value={current}
                      onChange={(e) => setValues((prev) => ({ ...prev, [key]: e.target.value }))}
                      placeholder={ALL_DEFAULT_ICONS[key]}
                      dir="ltr"
                      className="input !h-8 !py-1 text-left text-xs"
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ))}
    </FeedbackForm>
  );
}
