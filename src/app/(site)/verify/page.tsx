import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { privatePageMetadata } from "@/lib/seo";
import { getCurrentUser } from "@/lib/auth";
import { getSettings, resolveCheckIcon } from "@/lib/settings";
import Icon from "@/components/Icon";
import { VerifyCard } from "./VerifyForms";

export const dynamic = "force-dynamic";

// نسخه ۳.۵ — صفحه‌ی تأیید حساب خصوصی است: noindex و بدون canonical.
export const metadata: Metadata = privatePageMetadata("تأیید شماره موبایل و ایمیل");

export default async function VerifyPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  // نسخه ۳.۶ — کاربری که با گوگل آمده و هنوز شماره‌ای ندارد، باید اول شماره
  // را ثبت کند؛ بدون شماره، «ارسال کد تایید» هدفی ندارد.
  if (!user.phone) redirect("/complete-phone");
  // برای ثبت سفارش فقط تایید موبایل لازم است؛ ایمیل اختیاری و صرفاً برای
  // دریافت اطلاع‌رسانی‌های تکمیلی است.
  const canOrder = user.phoneVerified;
  const settings = await getSettings();
  const checkIcon = resolveCheckIcon(settings);

  return (
    <div className="mx-auto max-w-xl space-y-8 pt-4">
      <div className="space-y-3">
        <p className="eyebrow">احراز هویت</p>
        <h1 className="display text-3xl text-[var(--text-primary)]">تایید حساب</h1>
        <p className="text-sm leading-7 text-[var(--text-secondary)]">
          برای ثبت سفارش کافی است شماره موبایل شما تایید شده باشد. تایید ایمیل
          اختیاری است و فقط برای دریافت اطلاع‌رسانی‌های تکمیلی سفارش استفاده می‌شود.
        </p>
        <hr className="hairline" />
      </div>

      <VerifyCard channel="PHONE" title="تایید شماره موبایل" target={user.phone} verified={user.phoneVerified} />
      <VerifyCard channel="EMAIL" title="تایید ایمیل (اختیاری)" target={user.email} verified={user.emailVerified} />

      {canOrder && (
        <div className="card space-y-3 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-raised)] p-6 text-center">
          <p className="inline-flex items-center justify-center gap-2 text-sm font-bold text-emerald-600">
            <Icon src={checkIcon} size={16} />
            می‌توانید سفارش خود را ثبت کنید
          </p>
          <div className="flex justify-center gap-2">
            <Link href="/consultation" className="btn btn-primary">
              انتخاب قالب
            </Link>
            <Link href="/account" className="btn btn-ghost">
              پنل کاربری
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}
