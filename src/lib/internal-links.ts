/**
 * فهرست لینک‌های داخلی سایت — منبع واحد «پیشنهاد لینک» در ویرایشگر مقاله.
 *
 * چرا این‌جا و نه در دیتابیس؟ مسیرهای ثابت سایت با طراحی تغییر می‌کنند؛
 * فهرست ثابت این‌جا نگه داشته می‌شود و مقاله‌های منتشرشده در زمان رندر
 * (صفحه‌ی ادمین) به همین فهرست اضافه می‌شوند تا نویسنده بدون حفظ‌کردن آدرس،
 * از فهرست انتخاب کند.
 */
export type InternalLinkSuggestion = { label: string; href: string };

export const STATIC_INTERNAL_LINKS: InternalLinkSuggestion[] = [
  { label: "صفحه اصلی", href: "/" },
  { label: "خدمات زنوکس", href: "/services" },
  { label: "نمونه‌کارها و ایده‌ها", href: "/ideas" },
  { label: "زنوکس اکوسیستم", href: "/platform" },
  { label: "قالب‌های آماده", href: "/templates" },
  { label: "فروشگاه", href: "/shop" },
  { label: "ربات‌های تلگرام", href: "/telegram-bots" },
  { label: "سوالات متداول", href: "/faq" },
  { label: "مشاوره رایگان", href: "/consultation" },
  { label: "تماس با ما", href: "/contact" },
  { label: "وبلاگ", href: "/blog" },
  { label: "پنل کاربری", href: "/account" },
];
