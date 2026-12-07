import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";

/**
 * نسخه ۲.۲.۰ — بخش «دسته‌بندی‌ها» حذف شد: متعلق به فروشگاه قالب قدیمی بود و
 * بعد از pivot ۲.۰ هیچ صفحه‌ی عمومی از آن استفاده نمی‌کرد. ریدایرکت به داشبورد.
 */
export default function AdminCategoriesRedirect() {
  redirect("/admin");
}
