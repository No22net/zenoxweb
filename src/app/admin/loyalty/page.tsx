import { asc, desc, eq } from "drizzle-orm";
import { redirect } from "next/navigation";
import { db } from "@/db";
import { loyaltyRedemptions, loyaltyRewards, referrals, siteSettings, users } from "@/db/schema";
import { adjustCustomerLoyaltyAction, fulfillLoyaltyRedemptionAction, saveLoyaltyRewardAction, saveLoyaltySettingsAction } from "@/app/actions/admin";
import { getCurrentUser } from "@/lib/auth";
import { hasAdminPermission } from "@/lib/permissions";
import { SETTINGS_ID } from "@/lib/settings";
import { faDateTime } from "@/lib/format";
import FeedbackForm from "@/components/admin/FeedbackForm";

export const dynamic = "force-dynamic";

const REWARD_TYPE_LABELS: Record<string, string> = {
  PERCENT_DISCOUNT: "درصد تخفیف",
  FIXED_DISCOUNT: "مبلغ ثابت تخفیف",
  FREE_SERVICE: "خدمت رایگان",
};

export default async function AdminLoyaltyPage() {
  const me = await getCurrentUser();
  if (!me || !hasAdminPermission(me, "loyalty")) redirect("/admin");

  const [rewards, pendingRedemptions, settingsRow, referralCount] = await Promise.all([
    db.select().from(loyaltyRewards).orderBy(asc(loyaltyRewards.sortOrder)),
    db
      .select({ redemption: loyaltyRedemptions, customerName: users.name, customerPhone: users.phone })
      .from(loyaltyRedemptions)
      .innerJoin(users, eq(loyaltyRedemptions.userId, users.id))
      .where(eq(loyaltyRedemptions.status, "PENDING"))
      .orderBy(desc(loyaltyRedemptions.createdAt)),
    db.select().from(siteSettings).where(eq(siteSettings.id, SETTINGS_ID)).limit(1),
    db.select({ id: referrals.id }).from(referrals).then((r) => r.length),
  ]);
  const settings = settingsRow[0];

  return (
    <div className="space-y-4">
      <div className="glass card p-6">
        <h1 className="text-xl font-black text-[var(--text-primary)]">امتیاز و باشگاه مشتریان</h1>
        <p className="mt-1 text-xs text-[var(--text-secondary)]">
          {referralCount} نفر تاکنون از طریق لینک معرفی ثبت‌نام کرده‌اند.
        </p>
      </div>

      {/* تنظیمات نرخ تبدیل */}
      <section className="glass card space-y-4 p-6">
        <h2 className="text-sm font-bold text-[var(--text-primary)]">تنظیمات امتیازدهی</h2>
        <FeedbackForm action={saveLoyaltySettingsAction} label="ذخیره تنظیمات امتیاز" className="grid gap-4 @2xl:grid-cols-2">
          <div>
            <label className="label">هر چند تومان خرید = ۱ امتیاز</label>
            <input
              type="number"
              name="loyaltyPointsPerToman"
              className="input"
              defaultValue={settings?.loyaltyPointsPerToman ?? 10000}
              min={1}
            />
          </div>
          <div>
            <label className="label">امتیاز پاداش معرفی (برای معرف، پس از اولین خرید موفق زیرمجموعه)</label>
            <input
              type="number"
              name="loyaltyReferralBonusPoints"
              className="input"
              defaultValue={settings?.loyaltyReferralBonusPoints ?? 50}
              min={0}
            />
          </div>
          <div className="@2xl:col-span-2">
            <button type="submit" className="btn btn-primary">
              ذخیره تنظیمات
            </button>
          </div>
        </FeedbackForm>
      </section>

      {/* بازخریدهای در انتظار (فقط FREE_SERVICE) */}
      {pendingRedemptions.length > 0 && (
        <section className="glass card space-y-3 p-6">
          <h2 className="text-sm font-bold text-[var(--text-primary)]">درخواست‌های در انتظار فعال‌سازی</h2>
          {pendingRedemptions.map((r) => (
            <div
              key={r.redemption.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-amber-50 dark:bg-amber-500/10 px-4 py-3"
            >
              <div>
                <p className="text-xs font-bold text-[var(--text-primary)]">{r.redemption.rewardTitleSnapshot}</p>
                <p className="mt-0.5 text-[11px] text-[var(--text-secondary)]">
                  {r.customerName} — {r.customerPhone} — {faDateTime(r.redemption.createdAt)}
                </p>
              </div>
              <FeedbackForm action={fulfillLoyaltyRedemptionAction} label="تکمیل بازخرید" quiet>
                <input type="hidden" name="id" value={r.redemption.id} />
                <button type="submit" className="btn btn-primary text-xs">
                  علامت‌گذاری به‌عنوان انجام‌شده
                </button>
              </FeedbackForm>
            </div>
          ))}
        </section>
      )}

      {/* کاتالوگ جوایز */}
      <section className="glass card space-y-4 p-6">
        <h2 className="text-sm font-bold text-[var(--text-primary)]">کاتالوگ جوایز</h2>

        <div className="space-y-3">
          {rewards.map((reward) => (
            <form
              key={reward.id}
              action={saveLoyaltyRewardAction}
              className={`grid gap-3 rounded-xl p-4 @2xl:grid-cols-2 @4xl:grid-cols-4 ${
                reward.isActive ? "bg-[var(--bg-raised)]/60" : "bg-[var(--surface-2)]/60 opacity-70"
              }`}
            >
              <input type="hidden" name="id" value={reward.id} />
              <div className="@2xl:col-span-2">
                <label className="label">عنوان</label>
                <input name="title" className="input" defaultValue={reward.title} required />
              </div>
              <div className="@2xl:col-span-2">
                <label className="label">توضیح</label>
                <input name="description" className="input" defaultValue={reward.description} />
              </div>
              <div>
                <label className="label">هزینه (امتیاز)</label>
                <input type="number" name="pointsCost" className="input" defaultValue={reward.pointsCost} min={1} required />
              </div>
              <div>
                <label className="label">نوع پاداش</label>
                <select name="rewardType" className="input" defaultValue={reward.rewardType}>
                  {Object.entries(REWARD_TYPE_LABELS).map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="label">درصد (فقط نوع درصدی)</label>
                <input type="number" name="percentValue" className="input" defaultValue={reward.percentValue ?? ""} min={1} max={100} />
              </div>
              <div>
                <label className="label">مبلغ تومان (فقط نوع مبلغ ثابت)</label>
                <input type="number" name="amountValue" className="input" defaultValue={reward.amountValue ?? ""} min={0} />
              </div>
              <div className="@2xl:col-span-2">
                <label className="label">توضیح خدمت رایگان (فقط نوع خدمت رایگان)</label>
                <input name="freeServiceLabel" className="input" defaultValue={reward.freeServiceLabel ?? ""} />
              </div>
              <div className="flex items-end gap-2 @2xl:col-span-2">
                <label className="flex items-center gap-2 pb-2 text-xs">
                  <input type="checkbox" name="isActive" defaultChecked={reward.isActive} /> فعال
                </label>
                <button type="submit" className="btn btn-ghost flex-1">
                  ذخیره
                </button>
              </div>
            </form>
          ))}
        </div>

        <details className="rounded-xl bg-[var(--bg-raised)]/60 p-4">
          <summary className="cursor-pointer text-xs font-bold text-[var(--brand)]">افزودن جایزه‌ی جدید</summary>
          <FeedbackForm action={saveLoyaltyRewardAction} label="ذخیره جایزه" className="mt-3 grid gap-3 @2xl:grid-cols-2 @4xl:grid-cols-4">
            <div className="@2xl:col-span-2">
              <label className="label">عنوان</label>
              <input name="title" className="input" required />
            </div>
            <div className="@2xl:col-span-2">
              <label className="label">توضیح</label>
              <input name="description" className="input" />
            </div>
            <div>
              <label className="label">هزینه (امتیاز)</label>
              <input type="number" name="pointsCost" className="input" min={1} required />
            </div>
            <div>
              <label className="label">نوع پاداش</label>
              <select name="rewardType" className="input" defaultValue="PERCENT_DISCOUNT">
                {Object.entries(REWARD_TYPE_LABELS).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="label">درصد</label>
              <input type="number" name="percentValue" className="input" min={1} max={100} />
            </div>
            <div>
              <label className="label">مبلغ تومان</label>
              <input type="number" name="amountValue" className="input" min={0} />
            </div>
            <div className="@2xl:col-span-2">
              <label className="label">توضیح خدمت رایگان</label>
              <input name="freeServiceLabel" className="input" />
            </div>
            <div className="flex items-end gap-2 @2xl:col-span-2">
              <label className="flex items-center gap-2 pb-2 text-xs">
                <input type="checkbox" name="isActive" defaultChecked /> فعال
              </label>
              <button type="submit" className="btn btn-primary flex-1">
                افزودن
              </button>
            </div>
          </FeedbackForm>
        </details>
      </section>

      {/* تعدیل دستی امتیاز مشتری */}
      <section className="glass card space-y-3 p-6">
        <h2 className="text-sm font-bold text-[var(--text-primary)]">تعدیل دستی امتیاز مشتری</h2>
        <p className="text-[11px] text-[var(--text-tertiary)]">
          برای پیدا کردن شناسه‌ی کاربر، از صفحه‌ی «کاربران» استفاده کنید — آدرس صفحه‌ی هر کاربر شامل شناسه‌ی اوست.
        </p>
        <FeedbackForm action={adjustCustomerLoyaltyAction} label="ثبت تعدیل امتیاز" className="grid gap-3 @2xl:grid-cols-2 @4xl:grid-cols-4">
          <input name="userId" className="input @2xl:col-span-2" placeholder="شناسه‌ی کاربر" required />
          <input type="number" name="points" className="input" placeholder="مقدار (منفی هم مجاز است)" required />
          <button type="submit" className="btn btn-ghost">
            اعمال تعدیل
          </button>
        </FeedbackForm>
      </section>
    </div>
  );
}
