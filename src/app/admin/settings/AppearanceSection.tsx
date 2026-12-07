"use client";

import { useState } from "react";
import FeedbackForm from "@/components/admin/FeedbackForm";
import { saveAppearanceAction } from "@/app/actions/admin";
import { normalizeHexColor } from "@/lib/theme";

/**
 * نسخه ۲.۱۰ — تب «ظاهر و برندینگ».
 *
 * کل سایت روی متغیر `--brand` ساخته شده؛ مالک سایت از این‌جا رنگ برند را برای
 * تم روشن و تم تاریک انتخاب می‌کند و بلافاصله در پیش‌نمایش زیر همین فرم
 * می‌بیند که دکمه/لینک/چیپ‌های سایت چه رنگی می‌شوند.
 *
 * نسخه‌ی تیره‌تر (`--brand-ink`) و نسخه‌ی کم‌شفاف (`--brand-soft`) خودکار از
 * همان رنگ ساخته می‌شوند (src/lib/theme.ts) تا ادمین فقط یک رنگ انتخاب کند.
 */

const DEFAULT_LIGHT = "#4f46e5";
const DEFAULT_DARK = "#8b85f4";

/** مخلوط با سیاه/سفید — همان فرمول buildBrandStyleOverride برای پیش‌نمایش */
function previewShade(hex: string, amount: number): string {
  const m = normalizeHexColor(hex) ?? DEFAULT_LIGHT;
  const r = parseInt(m.slice(1, 3), 16);
  const g = parseInt(m.slice(3, 5), 16);
  const b = parseInt(m.slice(5, 7), 16);
  const target = amount >= 0 ? 255 : 0;
  const t = Math.abs(amount);
  const mix = (c: number) => Math.max(0, Math.min(255, Math.round(c + (target - c) * t)));
  return `#${[mix(r), mix(g), mix(b)].map((c) => c.toString(16).padStart(2, "0")).join("")}`;
}

function rgba(hex: string, alpha: number): string {
  const m = normalizeHexColor(hex) ?? DEFAULT_LIGHT;
  return `rgba(${parseInt(m.slice(1, 3), 16)}, ${parseInt(m.slice(3, 5), 16)}, ${parseInt(m.slice(5, 7), 16)}, ${alpha})`;
}

function ColorRow({
  label,
  hint,
  value,
  onChange,
  fallback,
  name,
}: {
  label: string;
  hint: string;
  value: string;
  onChange: (v: string) => void;
  fallback: string;
  /** نام فیلد فرم — بدون این، مقدار رنگ هرگز به اکشن سرور نمی‌رسد */
  name: string;
}) {
  const invalid = Boolean(value) && !normalizeHexColor(value);
  return (
    <div className="rounded-xl border border-[var(--border-subtle)] p-4">
      <label className="label">{label}</label>
      <div className="flex flex-wrap items-center gap-3">
        <input
          type="color"
          aria-label={label}
          value={normalizeHexColor(value) ?? fallback}
          onChange={(e) => onChange(e.target.value)}
          className="h-11 w-14 shrink-0 cursor-pointer rounded-lg border border-[var(--border-subtle)] bg-transparent p-1"
        />
        <input
          name={name}
          dir="ltr"
          className="input flex-1 font-mono text-xs"
          placeholder={fallback}
          value={value}
          onChange={(e) => onChange(e.target.value)}
        />
        <button
          type="button"
          onClick={() => onChange(fallback)}
          className="btn btn-ghost text-[11px]"
          title="برگشت به رنگ پیش‌فرض طراحی"
        >
          پیش‌فرض
        </button>
      </div>
      <p className="mt-2 text-[11px] leading-5 text-[var(--text-tertiary)]">{hint}</p>
      {invalid && <p className="mt-1 text-[11px] text-rose-600">کد رنگ نامعتبر است — مثل ‎#4f46e5 بنویسید.</p>}
    </div>
  );
}

export default function AppearanceSection({
  brandColor,
  brandColorDark,
}: {
  brandColor: string;
  brandColorDark: string;
}) {
  const [light, setLight] = useState(brandColor || DEFAULT_LIGHT);
  const [dark, setDark] = useState(brandColorDark || DEFAULT_DARK);
  const [previewDark, setPreviewDark] = useState(false);

  const active = previewDark ? dark : light;
  const ink = previewShade(active, previewDark ? 0.16 : -0.14);
  const soft = rgba(active, previewDark ? 0.1 : 0.08);
  const surface = previewDark ? "#17171b" : "#ffffff";
  const text = previewDark ? "#f2f1ee" : "#141416";
  const border = previewDark ? "rgba(242,241,238,0.1)" : "rgba(20,20,22,0.1)";

  return (
    <div className="space-y-4">
      <FeedbackForm
        action={saveAppearanceAction}
        label="ذخیره رنگ‌های برند"
        className="glass card space-y-4 p-6"
      >
        <div>
          <h2 className="text-sm font-bold text-[var(--text-primary)]">رنگ برند سایت</h2>
          <p className="mt-1 text-[11px] leading-6 text-[var(--text-tertiary)]">
            این رنگ روی همه‌ی دکمه‌ها، لینک‌ها، آیکون‌های تأکیدی و حالت‌های hover سایت اعمال
            می‌شود. رنگ تیره‌تر (برای hover) و پس‌زمینه‌ی ملایم، خودکار از همین رنگ ساخته
            می‌شوند.
          </p>
        </div>

        <div className="grid gap-3 @4xl:grid-cols-2">
          <ColorRow
            name="brandColor"
            label="رنگ برند — تم روشن"
            hint="رنگی که بازدیدکننده در حالت پیش‌فرض سایت (تم کاغذی) می‌بیند."
            value={light}
            onChange={setLight}
            fallback={DEFAULT_LIGHT}
          />
          <ColorRow
            name="brandColorDark"
            label="رنگ برند — تم تاریک"
            hint="اگر خالی/پیش‌فرض بماند، همان رنگ تم روشن در تم تاریک هم استفاده می‌شود."
            value={dark}
            onChange={setDark}
            fallback={DEFAULT_DARK}
          />
        </div>

        <div className="grid gap-3 @4xl:grid-cols-3">
          <div className="rounded-xl border border-[var(--border-subtle)] p-3">
            <p className="text-[11px] font-bold text-[var(--text-secondary)]">رنگ اصلی</p>
            <div className="mt-2 flex items-center gap-2">
              <span className="h-7 w-7 rounded-md border border-[var(--border-subtle)]" style={{ background: normalizeHexColor(active) ?? active }} />
              <code dir="ltr" className="text-[11px]">{normalizeHexColor(active) ?? "—"}</code>
            </div>
          </div>
          <div className="rounded-xl border border-[var(--border-subtle)] p-3">
            <p className="text-[11px] font-bold text-[var(--text-secondary)]">تیره/روشن‌تر (hover)</p>
            <div className="mt-2 flex items-center gap-2">
              <span className="h-7 w-7 rounded-md border border-[var(--border-subtle)]" style={{ background: ink }} />
              <code dir="ltr" className="text-[11px]">{ink}</code>
            </div>
          </div>
          <div className="rounded-xl border border-[var(--border-subtle)] p-3">
            <p className="text-[11px] font-bold text-[var(--text-secondary)]">پس‌زمینه‌ی ملایم</p>
            <div className="mt-2 flex items-center gap-2">
              <span className="h-7 w-7 rounded-md border border-[var(--border-subtle)]" style={{ background: soft }} />
              <code dir="ltr" className="text-[11px]">برند کم‌رنگ</code>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button type="submit" className="btn btn-primary">
            ذخیره رنگ‌ها
          </button>
          <button
            type="button"
            onClick={() => setPreviewDark((v) => !v)}
            className="btn btn-ghost text-xs"
          >
            <span className="material-symbols text-base" aria-hidden>
              {previewDark ? "light_mode" : "dark_mode"}
            </span>
            پیش‌نمایش تم {previewDark ? "روشن" : "تاریک"}
          </button>
        </div>
      </FeedbackForm>

      {/* پیش‌نمایش زنده — همان اجزای واقعی سایت با رنگ انتخاب‌شده */}
      <div className="glass card space-y-4 p-6">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold text-[var(--text-primary)]">پیش‌نمایش زنده</h3>
          <span className="text-[11px] text-[var(--text-tertiary)]">
            تم {previewDark ? "تاریک" : "روشن"} — همان چیزی که کاربر می‌بیند
          </span>
        </div>
        <div
          className="space-y-4 rounded-xl border p-5"
          style={{ background: surface, borderColor: border, color: text }}
        >
          <div className="flex flex-wrap items-center gap-3">
            <span
              className="rounded-lg px-4 py-2 text-xs font-bold"
              style={{ background: normalizeHexColor(active) ?? active, color: "#fff" }}
            >
              مشاوره رایگان
            </span>
            <span
              className="rounded-lg border px-4 py-2 text-xs font-bold"
              style={{ borderColor: normalizeHexColor(active) ?? active, color: normalizeHexColor(active) ?? active }}
            >
              پنل مدیریت
            </span>
            <a href="#" className="text-xs font-bold underline" style={{ color: normalizeHexColor(active) ?? active }}>
              مطالعه مقاله
            </a>
          </div>
          <div className="flex flex-wrap gap-2">
            {["طراحی سایت", "سئو", "پشتیبانی"].map((chip) => (
              <span
                key={chip}
                className="rounded-sm px-2.5 py-1 text-[11px] font-medium"
                style={{ background: soft, color: ink }}
              >
                #{chip}
              </span>
            ))}
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full" style={{ background: soft }}>
            <div className="h-full w-2/3 rounded-full" style={{ background: normalizeHexColor(active) ?? active }} />
          </div>
        </div>
      </div>

      {/* حذف رنگ سفارشی — فرم جدا (فرم تودرتو در HTML مجاز نیست) */}
      <FeedbackForm action={saveAppearanceAction} label="حذف رنگ سفارشی" className="glass card flex flex-wrap items-center justify-between gap-3 p-5">
        <input type="hidden" name="brandColorReset" value="on" />
        <p className="text-[11px] leading-5 text-[var(--text-tertiary)]">
          با این دکمه، رنگ برند به طرح پیش‌فرض خود سایت (نیلی) برمی‌گردد.
        </p>
        <button type="submit" className="btn btn-ghost text-xs">
          بازگشت به رنگ پیش‌فرض
        </button>
      </FeedbackForm>
    </div>
  );
}
