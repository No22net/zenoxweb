import Link from "next/link";
import { PageHeader } from "@/components/editorial";
import type { Settings } from "@/lib/settings";
import { resolvePageCopy, safeCopyHref, type PageCopyKey } from "@/lib/site-copy";

/**
 * نسخه ۲.۱۰ — سربرگ صفحه‌ی عمومی که متن‌هایش از پنل تنظیمات می‌آید.
 *
 * همه‌ی صفحات اصلی سایت (خدمات، نمونه‌کارها، وبلاگ، سوالات متداول، اکوسیستم،
 * مشاوره، تماس) از همین یک کامپوننت استفاده می‌کنند تا:
 *  - متن‌ها از یک جای واحد (تب «متن‌های صفحات») قابل ویرایش باشند،
 *  - اگر ادمین فیلدی را خالی بگذارد، همان متن پیش‌فرض طراحی نمایش داده شود،
 *  - لینک کمکی وسط توضیح (مثل «سوالات متداول» در صفحه‌ی وبلاگ) فقط با آدرس
 *    امن (مسیر داخلی یا http/https) رندر شود.
 */
export default function CopyPageHeader({
  settings,
  page,
  fallbackDescription,
}: {
  settings: Settings;
  page: PageCopyKey;
  /** متن جایگزین وقتی ادمین توضیح دلخواهی ننوشته (مثلاً servicesIntro) */
  fallbackDescription?: string;
}) {
  const copy = resolvePageCopy(settings.pageCopy, page, { fallbackDescription });
  const href = safeCopyHref(copy.linkHref);

  return (
    <PageHeader
      eyebrow={copy.eyebrow}
      title={copy.title}
      description={
        <>
          {copy.description}
          {copy.linkLabel && href && (
            <>
              {" "}
              <Link href={href} className="u-link font-bold text-[var(--brand)]">
                {copy.linkLabel}
              </Link>
            </>
          )}
        </>
      }
    />
  );
}
