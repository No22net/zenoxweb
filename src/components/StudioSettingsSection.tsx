"use client";

import { useState } from "react";
import { saveStudioSettingsAction } from "@/app/actions/admin";
import FeedbackForm from "@/components/admin/FeedbackForm";

/**
 * بخش «استودیو» تنظیمات ادمین — تنظیمات مخصوص مفهوم جدید نسخه ۲:
 * - ورود با کد پیامکی (پیش‌فرض خاموش)
 * - نوار متحرک زیر هیرو (هر خط یک آیتم)
 * - معرفی کوتاه صفحه خدمات
 */
export default function StudioSettingsSection({
  smsLoginEnabled,
  marqueeItems,
  servicesIntro,
}: {
  smsLoginEnabled: boolean;
  marqueeItems: string[];
  servicesIntro: string;
}) {
  const [saved, setSaved] = useState(false);

  return (
    <div className="glass card p-6">
      <h2 className="text-sm font-bold text-[var(--text-primary)]">تنظیمات استودیو (نسخه ۲)</h2>
      <p className="mt-1 mb-4 text-[11px] leading-5 text-[var(--text-tertiary)]">
        ورود پیامکی، تیکر زیر هیروی صفحه اصلی (خدمات + تکنولوژی‌ها، حرکت چپ به راست مثل
        زیرنویس تلویزیون) و متن معرفی صفحه خدمات — همه بلافاصله بعد از ذخیره اعمال می‌شوند.
      </p>

      <FeedbackForm
        action={async (fd: FormData) => {
          await saveStudioSettingsAction(fd);
          setSaved(true);
        }}
        label="ذخیره تنظیمات استودیو"
        className="grid gap-4"
      >
        <label className="flex cursor-pointer items-center gap-3 rounded-lg border border-[var(--border-subtle)] p-3">
          <input
            type="checkbox"
            name="smsLoginEnabled"
            defaultChecked={smsLoginEnabled}
            className="h-4 w-4 accent-[var(--brand)]"
          />
          <span className="text-sm">
            <span className="font-bold">ورود با کد یک‌بارمصرف پیامکی</span>
            <span className="block text-[11px] text-[var(--text-tertiary)]">
              وقتی فعال باشد، در صفحه ورود تب «ورود با کد پیامکی» ظاهر می‌شود. پیش‌فرض خاموش.
            </span>
          </span>
        </label>

        <div>
          <label className="label">تیکر زیر هیرو — خدمات و تکنولوژی‌ها (هر خط یک آیتم)</label>
          <textarea
            name="marqueeItems"
            className="input min-h-28"
            dir="rtl"
            defaultValue={marqueeItems.join("\n")}
            placeholder={"\طراحی سایت اختصاصی\nطراحی لوگو و هویت بصری\nاتوماسیون کسب‌وکار\nNext.js\nReact\nTypeScript\nTailwind CSS\nPostgreSQL"}
          />
          <p className="mt-1 text-[11px] text-[var(--text-tertiary)]">
            این آیتم‌ها مثل زیرنویس تلویزیون از چپ به راست، بی‌پایان زیر هیرو حرکت می‌کنند
            (خدمات + تکنولوژی‌ها). خالی بگذارید تا تیکر مخفی شود.
          </p>
        </div>

        <div>
          <label className="label">متن معرفی صفحه خدمات</label>
          <textarea
            name="servicesIntro"
            className="input min-h-24"
            defaultValue={servicesIntro}
            placeholder="خدمات زنوکس: طراحی سایت، لوگو، بنر و اتوماسیون کسب‌وکار..."
          />
          <p className="mt-1 text-[11px] text-[var(--text-tertiary)]">
            در بالای صفحه «خدمات زنوکس» نمایش داده می‌شود. خالی بماند از متن پیش‌فرض استفاده می‌شود.
          </p>
        </div>

        <div>
          <button type="submit" className="btn btn-primary">
            ذخیره تنظیمات استودیو
          </button>
          {saved && <span className="mr-3 text-xs text-emerald-600">✓ ذخیره شد</span>}
        </div>
      </FeedbackForm>
    </div>
  );
}
