import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";

/**
 * نسخه ۲.۲.۰ — بخش «پلن‌های سرور» از پنل ادمین حذف شد (مفهوم استودیوی خدمات
 * نیازی به پلن هاستینگ ندارد). این صفحه فقط ریدایرکت است تا لینک‌های قدیمی نشکنند.
 */
export default function AdminPlansRedirect() {
  redirect("/admin");
}
