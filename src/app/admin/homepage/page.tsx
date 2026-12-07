import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";

/**
 * v1.3.3: صفحه‌ساز صفحه اصلی به داخل «تنظیمات سایت» ادغام شد
 * (src/app/admin/settings/page.tsx — بخش «صفحه‌ساز صفحه اصلی»).
 *
 * این مسیر قبلاً ویرایشگر مستقل بود؛ به‌خاطر باگ گزارش‌شده («تغییرات صفحه
 * اصلی اعمال نمی‌شود») و پراکندگی UI، به تنظیمات منتقل و این‌جا فقط
 * ریدایرکت می‌شود تا لینک‌های قدیمی نشکنند.
 */
export default function AdminHomepagePage() {
  redirect("/admin/settings#homepage-section");
}
