import Link from "next/link";
import { redirect } from "next/navigation";

import { getCurrentUser } from "@/lib/auth";
import { createPortalHandoffUrl } from "@/lib/control-bridge";
import { CONTROL_URL, isSsoClientConfigured } from "@/lib/zenox-id";

export const dynamic = "force-dynamic";

/**
 * ورود مشتری به «پنل پایش».
 *
 * مسیر اصلی Zenox ID است: مرورگر به endpoint شروع SSO در کنترل می‌رود و کنترل
 * کاربر را به `/id/authorize` سایت اصلی برمی‌گرداند. اگر راز کلاینت تنظیم نشده
 * باشد، همان handoff یک‌بارمصرف قبلی به‌عنوان fallback استفاده می‌شود.
 */
export default async function AccountControlPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=/account/control");

  if (isSsoClientConfigured("control")) {
    redirect(`${CONTROL_URL}/api/auth/zenox/start`);
  }

  const url = await createPortalHandoffUrl(user.id);
  if (url) redirect(url);

  return (
    <main className="mx-auto max-w-xl py-16">
      <div className="glass card p-8 text-center">
        <h1 className="text-lg font-black text-[var(--text-primary)]">پنل پایش در دسترس نیست</h1>
        <p className="mt-3 text-xs leading-6 text-[var(--text-secondary)]">
          اتصال پنل کنترل هنوز توسط مدیر سایت تنظیم نشده است، یا حساب شما هنوز در پنل
          پایش ساخته نشده است. بعد از تحویل سفارش و همگام‌سازی، همین دکمه شما را مستقیم
          به پنل می‌برد.
        </p>
        <Link
          href="/account"
          className="mt-5 inline-flex rounded-lg border border-[var(--border)] px-4 py-2 text-xs font-bold text-[var(--text-primary)]"
        >
          بازگشت به حساب
        </Link>
      </div>
    </main>
  );
}
