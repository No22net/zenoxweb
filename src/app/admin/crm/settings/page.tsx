import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";

/**
 * انتقال تنظیمات CRM به پنل پشتیبانی (نسخه ۲.۰.۲ — طبق تصمیم مالک):
 * /admin/crm/settings حذف شده؛ همه‌چیز به /support/settings منتقل شده است.
 * این صفحه فقط ریدایرکت است تا لینک‌های قدیمی نشکنند.
 */
export default function AdminCrmSettingsRedirect() {
  redirect("/support/settings");
}
