import type { Metadata } from "next";
import Link from "next/link";
import { getSettings } from "@/lib/settings";
import { buildPageMetadata } from "@/lib/seo";
import { resolvePageCopy } from "@/lib/site-copy";
import LegalBody from "@/components/LegalBody";

/**
 * صفحه‌ی قوانین و شرایط — نسخه ۳.۶
 * متن از پنل تنظیمات (pageCopy) می‌آید؛ صفحه ایندکس‌پذیر و در سایت‌مپ است.
 */
/**
 * نسخه ۳.۳ — متای این صفحه از بخش مستقل سئو (/admin/seo) مدیریت می‌شود؛
 * فیلد خالی همان متن پیش‌فرض قبلی است، پس رفتار صفحه تغییری نمی‌کند.
 */
export async function generateMetadata(): Promise<Metadata> {
  return buildPageMetadata("terms", await getSettings());
}

export default async function TermsPage() {
  const settings = await getSettings().catch(() => null);
  const copy = resolvePageCopy(settings?.pageCopy, "terms");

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
        برای آگاهی از نحوه‌ی نگهداری داده‌ها، صفحه‌ی{" "}
        <Link href="/privacy" className="u-link font-bold text-[var(--brand)]">
          حریم خصوصی
        </Link>{" "}
        را ببینید. برای هر پرسش دیگری از{" "}
        <Link href="/contact" className="u-link font-bold text-[var(--brand)]">
          تماس با ما
        </Link>{" "}
        استفاده کنید.
      </footer>
    </article>
  );
}
