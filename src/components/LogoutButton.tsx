"use client";

import { logoutAction } from "@/app/actions/auth";

/**
 * دکمه‌ی خروج — فاز ۲.۰.۱: logoutAction دیگر redirect سرور نمی‌زند (الگوی
 * ok+redirectTo برای تضمین اعمال Set-Cookie پاک‌سازی کوکی)؛ این‌جا بعد از
 * اجرای اکشن، هارد ناوبری به «/» انجام می‌شود تا مطمئن شویم هیچ درخواستی
 * با کوکیِ هنوز پاک‌نشده ارسال نمی‌شود و صفحه‌ی اصلی به‌صورت مهمان رندر می‌شود.
 */
export default function LogoutButton({
  className = "btn btn-ghost",
  label = "خروج",
}: {
  className?: string;
  label?: string;
}) {
  return (
    <form
      action={async () => {
        await logoutAction();
        window.location.assign("/");
      }}
    >
      <button type="submit" className={className}>
        {label}
      </button>
    </form>
  );
}
