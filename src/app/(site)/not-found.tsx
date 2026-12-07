import Link from "next/link";
import Icon from "@/components/Icon";

/**
 * صفحه ۴۰۴ — نسخه ۲.۵.۲
 * داخل گروه (site) است تا با Navbar/Footer و تم سایت رندر شود (قبلاً در روت
 * بود و بدون پوسته‌ی سایت نمایش داده می‌شد). کلاس‌های قدیمی گرادیانی/سفیدِ
 * ناسازگار با تم تاریک هم به سیستم طراحی فعلی (برند تخت + متغیرهای تم)
 * مهاجرت کردند.
 */
export default function NotFound() {
  return (
    <div className="mx-auto flex min-h-[60vh] max-w-lg flex-col items-center justify-center px-4 text-center">
      <div className="glass flex w-full flex-col items-center rounded-3xl p-8 shadow-lg">
        <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-[var(--brand)] text-[var(--text-invert)]">
          <Icon src="search_off" size={28} />
        </div>
        <p className="stat-number mb-1 text-4xl text-[var(--text-tertiary)]" dir="ltr">
          404
        </p>
        <h1 className="mb-2 text-lg font-extrabold text-[var(--text-primary)]">صفحه پیدا نشد</h1>
        <p className="mb-6 text-sm leading-8 text-[var(--text-secondary)]">
          صفحه‌ای که دنبالش بودید وجود ندارد یا جابه‌جا شده است.
        </p>
        <Link href="/" className="btn btn-primary">
          بازگشت به صفحه اصلی
        </Link>
      </div>
    </div>
  );
}
