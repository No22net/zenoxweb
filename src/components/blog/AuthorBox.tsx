import { resolveLogoSrc } from "@/lib/media";
import type { PublicStaffProfile } from "@/lib/staff-profile";

/**
 * باکس «درباره‌ی نویسنده» — نسخه ۳.۷
 *
 * فقط فیلدهای عمومی پروفایل را نشان می‌دهد (نه ایمیل/موبایل/نقش دسترسی).
 * اگر کاربر فقط نام دارد، باکس خالی رندر نمی‌شود؛ همان امضای بالای مقاله کافی
 * است. تصویر آپلودی از روت امن لوگو سرو می‌شود تا Content-Type همیشه درست
 * باشد (همان باگ PNG با پسوند jpg که قبلاً توضیح داده شد).
 */
export default function AuthorBox({ author }: { author: PublicStaffProfile | null }) {
  if (!author) return null;
  const hasDetails = Boolean(author.avatar || author.jobTitle || author.bio);
  if (!hasDetails) return null;

  const initial = author.name.trim().charAt(0) || "Z";

  return (
    <section className="glass card mt-2 flex flex-col gap-4 p-5 sm:flex-row sm:items-start">
      {author.avatar ? (
        // eslint-disable-next-line @next/next/no-img-element -- تصویر آپلودی واقعی با MIME درست
        <img
          src={resolveLogoSrc(author.avatar)}
          alt={author.name}
          width={64}
          height={64}
          className="h-16 w-16 shrink-0 rounded-2xl border border-[var(--border-subtle)] object-cover"
        />
      ) : (
        <span className="grid h-16 w-16 shrink-0 place-items-center rounded-2xl bg-[var(--brand)]/10 text-xl font-black text-[var(--brand)]">
          {initial}
        </span>
      )}

      <div className="min-w-0 space-y-1">
        <p className="eyebrow">درباره‌ی نویسنده</p>
        <p className="text-sm font-black text-[var(--text-primary)]">{author.name}</p>
        {author.jobTitle && (
          <p className="text-[11px] font-bold text-[var(--brand)]">{author.jobTitle}</p>
        )}
        {author.bio && (
          <p className="whitespace-pre-line text-[12px] leading-7 text-[var(--text-secondary)]">
            {author.bio}
          </p>
        )}
      </div>
    </section>
  );
}
