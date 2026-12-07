import type { Metadata } from "next";
import { privatePageMetadata } from "@/lib/seo";
import ForgotPasswordForm from "./ForgotPasswordForm";

// نسخه ۳.۵ — این صفحه هم بدون متا بود و عنوان خانه را ارث می‌برد؛ حالا
// عنوان اختصاصی + noindex دارد.
export const metadata: Metadata = privatePageMetadata(
  "بازیابی رمز عبور",
  "بازیابی رمز عبور حساب کاربری ZeNOxWeb با کد پیامکی یا ایمیل.",
);

// نسخه ۲.۶ — کاملاً ایستا (هیچ داده‌ی پویایی ندارد).

export default function ForgotPasswordPage() {
  return (
    <div className="mx-auto max-w-md">
      <ForgotPasswordForm />
    </div>
  );
}
