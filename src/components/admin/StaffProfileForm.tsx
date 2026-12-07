"use client";

import Link from "next/link";
import FeedbackForm from "@/components/admin/FeedbackForm";
import ImageUploader from "@/components/ImageUploader";

/**
 * فرم پروفایل عمومی اعضای تیم — نسخه ۳.۷
 *
 * همان الگوی فرم‌های پنل: `FeedbackForm` برای اعلان موفق/ناموفق و
 * `ImageUploader` برای آپلود واقعی و WebP. اسم مستعار تنها منبع نام
 * نمایشی وبلاگ است؛ خالی‌گذاشتن آن یعنی نام کامل حساب.
 */
export default function StaffProfileForm({
  action,
  name,
  email,
  nickname,
  jobTitle,
  bio,
  avatar,
  roleLabel,
}: {
  action: (formData: FormData) => Promise<unknown>;
  name: string;
  email: string;
  nickname: string;
  jobTitle: string;
  bio: string;
  avatar: string;
  roleLabel: string;
}) {
  return (
    <FeedbackForm action={action} label="ذخیره پروفایل" className="space-y-4" successMessage="پروفایل عمومی به‌روز شد.">
      <div className="glass card flex flex-wrap items-center justify-between gap-3 p-6">
        <div>
          <h1 className="text-xl font-black text-[var(--text-primary)]">پروفایل عمومی من</h1>
          <p className="mt-1 max-w-2xl text-xs leading-6 text-[var(--text-secondary)]">
            این پروفایل در وبلاگ کنار مقاله‌های شما نمایش داده می‌شود. اسم مستعار روی همه‌ی مقاله‌هایی
            که با این حساب منتشر کرده‌اید اعمال می‌شود.
          </p>
        </div>
        <Link href="/blog" className="btn btn-ghost text-xs">
          دیدن وبلاگ
        </Link>
      </div>

      <div className="grid gap-4 @4xl:grid-cols-[minmax(0,1fr)_320px]">
        <section className="glass card grid gap-4 p-5 @3xl:grid-cols-2">
          <div className="@3xl:col-span-2 flex flex-wrap items-center gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--glass-soft-bg)] p-4">
            <span className="grid h-11 w-11 place-items-center rounded-full bg-[var(--brand)]/10 text-base font-black text-[var(--brand)]">
              {(nickname || name).trim().charAt(0) || "Z"}
            </span>
            <div className="min-w-0">
              <p className="truncate text-sm font-bold text-[var(--text-primary)]">
                {nickname.trim() || name}
                <span className="ms-2 text-[10px] font-medium text-[var(--text-tertiary)]">({roleLabel})</span>
              </p>
              <p className="truncate text-[11px] text-[var(--text-tertiary)]" dir="ltr">
                {email}
              </p>
            </div>
          </div>

          <div>
            <label className="label" htmlFor="profile-nickname">اسم مستعار (نام نمایشی در وبلاگ)</label>
            <input
              id="profile-nickname"
              name="nickname"
              className="input"
              defaultValue={nickname}
              maxLength={40}
              placeholder="مثلاً: سارا از تیم زنوکس"
            />
            <p className="mt-1 text-[10px] leading-5 text-[var(--text-tertiary)]">
              خالی = نام کامل حساب («{name}») نمایش داده می‌شود.
            </p>
          </div>

          <div>
            <label className="label" htmlFor="profile-job-title">عنوان شغلی</label>
            <input
              id="profile-job-title"
              name="jobTitle"
              className="input"
              defaultValue={jobTitle}
              maxLength={60}
              placeholder="مثلاً: نویسنده و استراتژیست محتوا"
            />
          </div>

          <div className="@3xl:col-span-2">
            <label className="label" htmlFor="profile-bio">معرفی کوتاه</label>
            <textarea
              id="profile-bio"
              name="bio"
              className="input min-h-28"
              defaultValue={bio}
              maxLength={400}
              placeholder="دو یا سه جمله درباره‌ی تخصص و تجربه‌تان — زیر مقاله نمایش داده می‌شود."
            />
            <p className="mt-1 text-[10px] leading-5 text-[var(--text-tertiary)]">
              حداکثر ۴۰۰ کاراکتر. ایمیل و شماره تماس هرگز در وبلاگ نمایش داده نمی‌شود.
            </p>
          </div>

          <div className="@3xl:col-span-2 flex flex-wrap items-center justify-end gap-2 border-t border-[var(--border-subtle)] pt-4">
            <button type="submit" className="btn btn-primary text-xs">
              ذخیره پروفایل
            </button>
          </div>
        </section>

        <aside className="space-y-3">
          <section className="glass card p-5">
            <ImageUploader
              name="avatar"
              defaultValue={avatar}
              label="عکس پروفایل"
              maxBytes={5 * 1024 * 1024}
            />
            <p className="mt-2 text-[10px] leading-5 text-[var(--text-tertiary)]">
              تصویر مربعی بهترین نتیجه را دارد. فایل به‌صورت خودکار به WebP تبدیل می‌شود.
            </p>
          </section>

          <section className="glass card p-5 text-[11px] leading-6 text-[var(--text-secondary)]">
            <h2 className="mb-2 text-xs font-black text-[var(--text-primary)]">در مقاله چطور دیده می‌شود؟</h2>
            <p>
              اسم مستعار و عنوان شغلی در امضای مقاله می‌آید و عکس/بیو در باکس «درباره‌ی نویسنده» انتهای
              همان مقاله. با تغییر اسم مستعار، مقاله‌های قبلی همین حساب هم به‌روز می‌شوند.
            </p>
          </section>
        </aside>
      </div>
    </FeedbackForm>
  );
}
