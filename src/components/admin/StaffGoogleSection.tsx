import { getCurrentUser } from "@/lib/auth";
import { faDateTime } from "@/lib/format";
import { listOAuthLinks, userHasPassword } from "@/lib/oauth-users";
import GoogleAccountSection from "@/app/(site)/account/security/GoogleAccountSection";

/**
 * بخش «ورود با گوگل» برای پروفایل کارکنان — نسخه ۳.۲.۲
 *
 * همان کامپوننت و همان قواعد امنیتی حساب مشتری استفاده می‌شود (ایمیل گوگل
 * باید با ایمیل حساب یکی باشد، تا وقتی رمز وجود دارد اتصال خودکار انجام
 * نمی‌شود و …)؛ فقط مقصد برگشت، پروفایل خودِ پنل است نه پنل مشتری.
 */
export default async function StaffGoogleSection({
  returnTo,
  justLinked = false,
}: {
  returnTo: string;
  justLinked?: boolean;
}) {
  const user = await getCurrentUser();
  if (!user) return null;

  const [links, hasPassword] = await Promise.all([listOAuthLinks(user.id), userHasPassword(user.id)]);
  const googleLinks = links.map((link) => ({
    provider: link.provider,
    email: link.email,
    lastLoginLabel: link.lastLoginAt ? faDateTime(link.lastLoginAt) : "این حساب تازه وصل شده",
  }));

  return (
    <div className="@container mx-auto max-w-2xl">
      <GoogleAccountSection
        links={googleLinks}
        hasPassword={hasPassword}
        phoneVerified={user.phoneVerified}
        returnTo={returnTo}
        justLinked={justLinked}
      />
    </div>
  );
}
