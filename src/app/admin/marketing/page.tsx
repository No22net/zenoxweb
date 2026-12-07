import { desc } from "drizzle-orm";
import { redirect } from "next/navigation";
import { db } from "@/db";
import { marketingCampaigns } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { hasAdminPermission } from "@/lib/permissions";
import { describeSmsRouting, getEmailProvider } from "@/lib/notifications/registry";
import { faDateTime, ORDER_STATUS_LABELS } from "@/lib/format";
import { AUDIENCE_LABELS } from "@/lib/marketing-shared";
import type { CampaignStatus } from "@/lib/marketing/types";
import CampaignControls from "./CampaignControls";
import MarketingForm from "./MarketingForm";

export const dynamic = "force-dynamic";

const STATUS_META: Record<CampaignStatus, { label: string; className: string }> = {
  READY: { label: "در صف", className: "bg-sky-100 text-sky-700 dark:bg-sky-500/15 dark:text-sky-300" },
  SENDING: { label: "در حال ارسال", className: "bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300" },
  COMPLETED: { label: "کامل", className: "bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300" },
  PARTIAL: { label: "نیمه‌موفق", className: "bg-orange-100 text-orange-700 dark:bg-orange-500/15 dark:text-orange-300" },
  FAILED: { label: "ناموفق", className: "bg-rose-100 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300" },
  CANCELLED: { label: "متوقف‌شده", className: "bg-slate-100 text-slate-600 dark:bg-slate-500/15 dark:text-slate-300" },
};

export default async function AdminMarketingPage() {
  const me = await getCurrentUser();
  if (!me || !hasAdminPermission(me, "marketing")) redirect("/admin");

  const [smsRouting, emailProvider] = await Promise.all([
    describeSmsRouting("MARKETING"),
    getEmailProvider(),
  ]);

  const campaigns = await db
    .select()
    .from(marketingCampaigns)
    .orderBy(desc(marketingCampaigns.createdAt))
    .limit(100);

  return (
    <div className="space-y-4">
      <div className="glass card p-6">
        <h1 className="text-xl font-black text-[var(--text-primary)]">پیام تبلیغاتی</h1>
        <p className="mt-1 text-xs text-[var(--text-secondary)]">
          ساخت کمپین، بازبینی تعداد و هزینه، ارسال دسته‌ای با پیشرفت واقعی و تلاش مجدد فقط برای
          ناموفق‌ها. شماره‌ها نرمال و تکراری‌ها حذف می‌شوند؛ افراد انصراف‌داده پیام نمی‌گیرند.
        </p>
        <div className="mt-3 flex flex-wrap gap-3 text-xs">
          <span className="rounded-full bg-[var(--glass-soft-bg)] px-3 py-1 font-bold text-[var(--text-primary)]">
            Provider پیامک فعال: {smsRouting.providerLabel}
          </span>
          <span className="rounded-full bg-[var(--glass-soft-bg)] px-3 py-1 font-bold text-[var(--text-primary)]">
            Provider ایمیل فعال: {emailProvider?.label ?? "هیچ‌کدام (تنظیم نشده)"}
          </span>
        </div>
        {!smsRouting.ok && (
          <p className="mt-3 rounded-xl bg-amber-50 px-3 py-2 text-xs leading-6 text-amber-700 dark:bg-amber-500/10 dark:text-amber-300">
            {smsRouting.reason}
          </p>
        )}
      </div>

      <MarketingForm
        smsReady={smsRouting.ok}
        emailReady={Boolean(emailProvider)}
        smsProviderLabel={smsRouting.providerLabel}
        emailProviderLabel={emailProvider?.label ?? "هیچ‌کدام"}
      />

      <section className="glass card overflow-x-auto p-6">
        <h2 className="mb-3 text-sm font-bold text-[var(--text-primary)]">تاریخچه‌ی کمپین‌ها</h2>
        <table className="data w-full min-w-[920px] table-cards">
          <thead>
            <tr>
              <th>کانال</th>
              <th>وضعیت</th>
              <th>مخاطب</th>
              <th>متن</th>
              <th>تعداد</th>
              <th>پیشرفت</th>
              <th>موفق</th>
              <th>ناموفق</th>
              <th>تاریخ</th>
              <th>عملیات</th>
            </tr>
          </thead>
          <tbody>
            {campaigns.map((c) => {
              const status = (c.status as CampaignStatus) ?? "COMPLETED";
              const meta = STATUS_META[status] ?? STATUS_META.COMPLETED;
              const remaining = Math.max(0, c.recipientCount - c.processedCount);
              return (
                <tr key={c.id}>
                  <td data-label="کانال">{c.channel === "SMS" ? "پیامک" : "ایمیل"}</td>
                  <td data-label="وضعیت">
                    <span className={`inline-block rounded-full px-2 py-0.5 text-[11px] font-bold ${meta.className}`}>
                      {meta.label}
                    </span>
                    {c.provider && (
                      <span className="mt-1 block text-[10px] text-[var(--text-tertiary)]">{c.provider}</span>
                    )}
                  </td>
                  <td className="text-[var(--text-primary)]" data-label="مخاطب">
                    {AUDIENCE_LABELS[c.audienceType as keyof typeof AUDIENCE_LABELS] ?? c.audienceType}
                    {c.audienceParam && (
                      <span className="text-[var(--text-tertiary)]">
                        {" "}
                        ({ORDER_STATUS_LABELS[c.audienceParam] ?? c.audienceParam})
                      </span>
                    )}
                  </td>
                  <td className="max-w-[240px] truncate text-xs text-[var(--text-secondary)]" title={c.body} data-label="متن">
                    {c.body}
                  </td>
                  <td data-label="تعداد">{c.recipientCount}</td>
                  <td data-label="پیشرفت">
                    <span className="text-xs font-bold">
                      {c.processedCount}/{c.recipientCount}
                    </span>
                    {remaining > 0 && (
                      <span className="mt-1 block text-[10px] text-[var(--text-tertiary)]">{remaining} باقی‌مانده</span>
                    )}
                  </td>
                  <td className="text-emerald-700 dark:text-emerald-300" data-label="موفق">
                    {c.sentCount}
                  </td>
                  <td className="text-rose-600" data-label="ناموفق">
                    {c.failedCount}
                    {c.errorSummary && (
                      <span className="mt-1 block max-w-[140px] truncate text-[10px] font-normal" title={c.errorSummary}>
                        {c.errorSummary}
                      </span>
                    )}
                  </td>
                  <td className="text-[var(--text-tertiary)]" data-label="تاریخ">
                    {faDateTime(c.createdAt)}
                  </td>
                  <td data-label="عملیات">
                    <CampaignControls campaignId={c.id} status={status} />
                  </td>
                </tr>
              );
            })}
            {campaigns.length === 0 && (
              <tr>
                <td colSpan={10} className="text-xs text-[var(--text-tertiary)]">
                  هنوز هیچ کمپینی ساخته نشده است.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </section>
    </div>
  );
}
