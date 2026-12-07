import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";

/**
 * نسخه ۲.۲.۰ — بخش «مدیریت سرورها» از پنل ادمین حذف شد؛ این صفحه فقط
 * ریدایرکت است تا لینک‌ها/بوکمارک‌های قدیمی نشکنند.
 */
export default function AdminServersRedirect() {
  redirect("/admin");
}
