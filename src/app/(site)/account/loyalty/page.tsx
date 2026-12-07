import { desc, eq } from "drizzle-orm";
import { redirect } from "next/navigation";
import { db } from "@/db";
import { discountCodes, loyaltyPoints, loyaltyRedemptions, loyaltyRewards, referrals } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { faDateTime, toman } from "@/lib/format";
import RedeemRewardButton from "@/components/RedeemRewardButton";

export const dynamic = "force-dynamic";

const REWARD_TYPE_LABELS: Record<string, string> = {
  PERCENT_DISCOUNT: "درصد تخفیف",
  FIXED_DISCOUNT: "تخفیف نقدی",
  FREE_SERVICE: "خدمت رایگان",
};

function rewardValueLabel(reward: typeof loyaltyRewards.$inferSelect): string {
  if (reward.rewardType === "PERCENT_DISCOUNT") return `${reward.percentValue}٪ تخفیف`;
  if (reward.rewardType === "FIXED_DISCOUNT") return `${toman(reward.amountValue ?? 0)} تخفیف`;
  return reward.freeServiceLabel || "خدمت رایگان";
}

export default async function AccountLoyaltyPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const [pointRows, rewards, redemptions, myReferralRow, referredUsersCount, unusedCodes] = await Promise.all([
    db.select({ points: loyaltyPoints.points }).from(loyaltyPoints).where(eq(loyaltyPoints.userId, user.id)),
    db.select().from(loyaltyRewards).where(eq(loyaltyRewards.isActive, true)),
    db
      .select()
      .from(loyaltyRedemptions)
      .where(eq(loyaltyRedemptions.userId, user.id))
      .orderBy(desc(loyaltyRedemptions.createdAt)),
    db.select().from(referrals).where(eq(referrals.referredUserId, user.id)).limit(1),
    db.select({ id: referrals.id }).from(referrals).where(eq(referrals.referrerId, user.id)).then((r) => r.length),
    db
      .select()
      .from(discountCodes)
      .where(eq(discountCodes.userId, user.id))
      .orderBy(desc(discountCodes.createdAt)),
  ]);

  const balance = pointRows.reduce((sum, r) => sum + r.points, 0);
  const referralLink = `${process.env.NEXT_PUBLIC_SITE_URL || "https://zenoxweb.ir"}/register?ref=${user.id}`;
  const wasReferred = myReferralRow.length > 0;

  return (
    <div className="space-y-4">
      {/* موجودی امتیاز */}
      <div className="glass card flex flex-wrap items-center justify-between gap-4 p-6">
        <div>
          <h1 className="text-lg font-black text-[var(--text-primary)]">امتیاز و باشگاه مشتریان</h1>
          <p className="mt-1 text-xs text-[var(--text-secondary)]">
            با هر خرید امتیاز می‌گیرید و می‌توانید آن را با جوایز زیر تعویض کنید.
          </p>
        </div>
        <div className="rounded-2xl bg-[var(--brand)] px-6 py-4 text-center text-[var(--text-invert)]">
          <p className="text-2xl font-black">{balance.toLocaleString("fa-IR")}</p>
          <p className="text-[11px] opacity-80">امتیاز موجود</p>
        </div>
      </div>

      {/* لینک معرفی */}
      <section className="glass card space-y-2 p-6">
        <h2 className="text-sm font-bold text-[var(--text-primary)]">دعوت از دوستان</h2>
        <p className="text-xs leading-6 text-[var(--text-secondary)]">
          دوستان خود را با لینک زیر دعوت کنید — با اولین خرید موفق آن‌ها، امتیاز هدیه دریافت می‌کنید.
          {wasReferred && " شما هم با لینک دعوت یک دوست ثبت‌نام کرده‌اید."}
        </p>
        <div className="rounded-xl bg-[var(--bg-raised)]/60 px-3 py-2.5 text-xs text-[var(--text-primary)]" dir="ltr">
          {referralLink}
        </div>
        <p className="text-[11px] text-[var(--text-tertiary)]">
          تعداد دعوت‌های موفق شما: {referredUsersCount.toLocaleString("fa-IR")} نفر
        </p>
      </section>

      {/* کاتالوگ جوایز */}
      <section className="glass card space-y-4 p-6">
        <h2 className="text-sm font-bold text-[var(--text-primary)]">جوایز قابل بازخرید</h2>
        {rewards.length === 0 ? (
          <p className="text-xs text-[var(--text-tertiary)]">در حال حاضر جایزه‌ای برای بازخرید تعریف نشده.</p>
        ) : (
          <div className="grid gap-4 @2xl:grid-cols-2 @4xl:grid-cols-3">
            {rewards.map((reward) => (
              <div key={reward.id} className="flex flex-col gap-2 rounded-2xl bg-[var(--bg-raised)]/60 p-4">
                <span className="w-fit rounded-full bg-indigo-100 dark:bg-indigo-500/15 px-2.5 py-1 text-[10px] font-bold text-[var(--brand)]">
                  {REWARD_TYPE_LABELS[reward.rewardType]}
                </span>
                <h3 className="text-sm font-bold text-[var(--text-primary)]">{reward.title}</h3>
                {reward.description && <p className="text-[11px] text-[var(--text-tertiary)]">{reward.description}</p>}
                <p className="text-xs font-bold text-[var(--text-primary)]">{rewardValueLabel(reward)}</p>
                <p className="text-[11px] text-[var(--text-tertiary)]">{reward.pointsCost.toLocaleString("fa-IR")} امتیاز</p>
                <div className="mt-auto pt-2">
                  <RedeemRewardButton rewardId={reward.id} canAfford={balance >= reward.pointsCost} />
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* کدهای تخفیف من */}
      {unusedCodes.length > 0 && (
        <section className="glass card space-y-3 p-6">
          <h2 className="text-sm font-bold text-[var(--text-primary)]">کدهای تخفیف من</h2>
          {unusedCodes.map((code) => (
            <div
              key={code.id}
              className={`flex flex-wrap items-center justify-between gap-2 rounded-xl px-3 py-2.5 ${
                code.isUsed ? "bg-[var(--surface-2)]/60 opacity-60" : "bg-emerald-50 dark:bg-emerald-500/10"
              }`}
            >
              <span dir="ltr" className="font-mono text-xs font-bold text-[var(--text-primary)]">
                {code.code}
              </span>
              <span className="text-[11px] text-[var(--text-secondary)]">
                {code.discountType === "PERCENT" ? `${code.percentValue}٪` : toman(code.amountValue ?? 0)} تخفیف
                {code.isUsed ? " — استفاده‌شده" : " — قابل استفاده"}
              </span>
            </div>
          ))}
        </section>
      )}

      {/* تاریخچه‌ی بازخرید */}
      {redemptions.length > 0 && (
        <section className="glass card space-y-2 p-6">
          <h2 className="text-sm font-bold text-[var(--text-primary)]">تاریخچه‌ی بازخرید</h2>
          {redemptions.map((r) => (
            <div key={r.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[var(--bg-raised)]/60 px-3 py-2">
              <span className="text-xs text-[var(--text-primary)]">{r.rewardTitleSnapshot}</span>
              <span className="text-[11px] text-[var(--text-tertiary)]">
                {r.pointsCostSnapshot.toLocaleString("fa-IR")} امتیاز — {faDateTime(r.createdAt)}
              </span>
            </div>
          ))}
        </section>
      )}
    </div>
  );
}
