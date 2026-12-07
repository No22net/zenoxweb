import type { Metadata } from "next";
import Link from "next/link";
import { getSettings } from "@/lib/settings";
import { buildPageMetadata } from "@/lib/seo";
import { resolvePageCopy } from "@/lib/site-copy";
import LegalBody from "@/components/LegalBody";

/**
 * صفحه‌ی حریم خصوصی — نسخه ۳.۶
 *
 * متن از پنل تنظیمات → «متن‌های صفحات» → حریم خصوصی می‌آید (ستون pageCopy
 * دیتابیس) و اگر خالی باشد همان متن پیش‌فرض معتبر سایت نمایش داده می‌شود.
 * این صفحه عمداً ایندکس‌پذیر است: هم کاربر به آن نیاز دارد، هم گوگل برای
 * ورود با OAuth یک آدرس پایدار حریم خصوصی می‌خواهد.
 */
/**
 * نسخه ۳.۳ — متای این صفحه از بخش مستقل سئو (/admin/seo) مدیریت می‌شود؛
 * فیلد خالی همان متن پیش‌فرض قبلی است، پس رفتار صفحه تغییری نمی‌کند.
 */
export async function generateMetadata(): Promise<Metadata> {
  return buildPageMetadata("privacy", await getSettings());
}

export default async function PrivacyPage() {
  const settings = await getSettings().catch(() => null);
  const copy = resolvePageCopy(settings?.pageCopy, "privacy");

  return (
    <article className="mx-auto max-w-2xl space-y-6 pt-4">
      <header className="space-y-3">
        <p className="eyebrow">{copy.eyebrow}</p>
        <h1 className="display text-3xl text-[var(--text-primary)]">{copy.title}</h1>
        <p className="text-sm leading-7 text-[var(--text-secondary)]">{copy.description}</p>
        <hr className="hairline" />
      </header>

      <LegalBody body={copy.body ?? ""} />

      <footer className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-sunken)] p-4 text-xs leading-7 text-[var(--text-secondary)]">
        سیاست‌های ما را در{" "}
        <Link href="/terms" className="u-link font-bold text-[var(--brand)]">
          قوانین و شرایط
        </Link>{" "}
        هم بخوانید. سوالی دارید؟ از{" "}
        <Link href="/contact" className="u-link font-bold text-[var(--brand)]">
          صفحه‌ی تماس
        </Link>{" "}
        با ما در ارتباط باشید.
      </footer>
    </article>
  );
}
