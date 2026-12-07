import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";

/**
 * انتقال کامل مدیریت تیکت‌ها به پنل پشتیبانی (نسخه ۲.۰.۲ — طبق تصمیم مالک):
 * /admin/support حذف شده و همه‌چیز به /support/tickets منتقل شده است. این
 * صفحه فقط ریدایرکت است تا لینک‌ها/بوکمارک‌های قدیمی نشکنند.
 * توجه: ریدایرکت با نگه‌داشتن وضعیت فیلتر status انجام نمی‌شود چون صفح جدید
 * فیلتر وضعیت جداگانه دارد؛ مسیر ساده همیشه کافی است.
 */
export default function AdminSupportRedirect() {
  redirect("/support/tickets");
}
