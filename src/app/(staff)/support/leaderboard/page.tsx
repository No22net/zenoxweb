import { desc, inArray } from "drizzle-orm";
import { db } from "@/db";
import { teamPointEntries, users } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { redirect } from "next/navigation";
import { ensureSchema } from "@/lib/migrate";
import { num, toFa, faDateTime } from "@/lib/format";
import {
  getCurrentPeriodScores,
  getAllTimeScores,
  listMonthlyWinners,
  getLastMonthWinner,
  jalaliPeriod,
  jalaliPeriodLabel,
  getMonthlyTrend,
  ensureDefaultPointRules,
} from "@/lib/team-points";
import { grantManualPointsAction, settleWinnersNowAction } from "@/app/actions/team-points";
import { updatePointRuleAction } from "@/app/actions/team-points";
import { StaffPointsBar, MonthlyTrendLine } from "./LeaderboardCharts";

export const dynamic = "force-dynamic";

export const metadata = { title: "قهرمانان تیم | پنل پشتیبانی" };

/**
 * لیدربورد تیم (نسخه ۲.۱ — تصمیم مالک):
 *  - همه اعضای تیم (OWNER/ADMIN/SUPPORT) صفحه را می‌بینند.
 *  - امتیاز هر اقدام از لاگ حسابرسی و وزن‌های قابل‌تنظیم مالک محاسبه می‌شود.
 *  - بالای صفحه: برنده ماه قبل. جدول: امتیاز ماه جاری (زنده) و امتیاز کل.
 *  - نمودار میله‌ای + روند ۶ ماهه. فقط مالک: تنظیم وزن‌ها و امتیاز دستی.
 */

const ROLE_LABELS: Record<string, string> = {
  OWNER: "مالک",
  ADMIN: "مدیر",
  SUPPORT: "کارشناس پشتیبانی",
};

/** آیکون مدال سه رتبه اول — Material Symbols به‌جای ایموجی (تصمیم مالک). */
const MEDAL_ICONS: Record<number, string> = { 0: "workspace_premium", 1: "military_tech", 2: "star" };

export default async function LeaderboardPage() {
  await ensureSchema();
  const me = await getCurrentUser();
  if (!me) redirect("/login");
  if (me.role !== "OWNER" && me.role !== "ADMIN" && me.role !== "SUPPORT") redirect("/account");

  const isOwner = me.role === "OWNER";

  // تسویه دوره‌های تمام‌شده (idempotent) + اطمینان از قواعد پیش‌فرض
  const { settlePastPeriods } = await import("@/lib/team-points");
  await ensureDefaultPointRules();
  await settlePastPeriods();

  const [current, allTime, winners, lastWinner, trend, staff, recentManual] = await Promise.all([
    getCurrentPeriodScores(),
    getAllTimeScores(),
    listMonthlyWinners(24),
    getLastMonthWinner(),
    getMonthlyTrend(6),
    db
      .select({ id: users.id, name: users.name, nickname: users.nickname, role: users.role })
      .from(users)
      .where(inArray(users.role, ["OWNER", "ADMIN", "SUPPORT"])),
    db.select().from(teamPointEntries).orderBy(desc(teamPointEntries.createdAt)).limit(12),
  ]);

  const periodLabel = jalaliPeriodLabel(jalaliPeriod(new Date()));
  const barData = current.map((s) => ({ name: s.name, points: s.totalPoints }));
  // اسم مستعار در همه‌ی نمایش‌های این صفحه (جدول، نمودار، انتخاب امتیاز دستی)
  const staffDisplay = staff.map((s) => ({ ...s, name: s.nickname.trim() || s.name }));
  const trendMembers = staffDisplay.slice(0, 6);

  return (
    <div className="space-y-4">
      <div className="glass card p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-xl font-black text-[var(--text-primary)]">
            <span className="material-symbols text-2xl text-amber-500" aria-hidden>trophy</span>
            قهرمانان تیم
          </h1>
            <p className="mt-1 text-xs leading-6 text-[var(--text-secondary)]">
              امتیاز فعالیت همه‌ی اعضا — به‌صورت خودکار از روی کارهای واقعی (پاسخ تیکت، بستن چت، اتمام تسک، پیگیری CRM، انتشار مقاله و...) محاسبه می‌شود.
              در پایان هر ماه شمسی، نفر اول «قهرمان ماه» اعلام و برای همیشه ثبت می‌شود.
            </p>
          </div>
          {isOwner && (
            <form action={settleWinnersNowAction}>
              <button type="submit" className="btn btn-ghost text-xs">تسویه دوره‌ها</button>
            </form>
          )}
        </div>
      </div>

      {/* برنده ماه قبل */}
      <div className="glass card border-r-4 border-amber-400 p-5">
        {lastWinner && lastWinner.userNameSnapshot ? (
          <div className="flex flex-wrap items-center gap-3">
            <span className="material-symbols text-3xl text-amber-500" aria-hidden>military_tech</span>
            <div>
              <p className="text-xs text-[var(--text-tertiary)]">قهرمان {jalaliPeriodLabel(lastWinner.period)}</p>
              <p className="text-lg font-black text-[var(--text-primary)]">
                {lastWinner.userNameSnapshot}
                <span className="mr-2 text-xs font-bold text-amber-600 dark:text-amber-400">
                  با {num(lastWinner.totalPoints)} امتیاز و {num(lastWinner.activityCount)} فعالیت
                </span>
              </p>
            </div>
          </div>
        ) : (
          <p className="text-xs text-[var(--text-tertiary)]">هنوز برنده‌ای برای ماه گذشته ثبت نشده — اولین تسویه در ابتدای ماه بعد انجام می‌شود.</p>
        )}
      </div>

      {/* جدول امتیاز */}
      <div className="glass card overflow-x-auto p-6">
        <h2 className="mb-4 text-sm font-black text-[var(--text-primary)]">امتیاز {periodLabel} (زنده)</h2>
        <table className="data w-full min-w-[640px] table-cards">
          <thead>
            <tr>
              <th>رتبه</th>
              <th>عضو</th>
              <th>نقش</th>
              <th>فعالیت‌ها</th>
              <th>امتیاز فعالیت</th>
              <th>امتیاز دستی</th>
              <th>مجموع این ماه</th>
              <th>امتیاز کل</th>
            </tr>
          </thead>
          <tbody>
            {current.map((s, i) => {
              const total = allTime.find((a) => a.userId === s.userId)?.totalPoints ?? 0;
              return (
                <tr key={s.userId} className={i === 0 && s.totalPoints > 0 ? "bg-amber-50/60 dark:bg-amber-500/5" : ""}>
                  <td className="text-sm" data-label="رتبه">
                    {s.totalPoints > 0 && MEDAL_ICONS[i] ? (
                      <span className="material-symbols text-lg text-amber-500" aria-hidden>{MEDAL_ICONS[i]}</span>
                    ) : (
                      toFa(i + 1)
                    )}
                  </td>
                  <td className="font-bold text-[var(--text-primary)]" data-label="عضو">{s.name}</td>
                  <td className="text-xs text-[var(--text-tertiary)]" data-label="نقش">{ROLE_LABELS[s.role] ?? s.role}</td>
                  <td data-label="فعالیت‌ها">{num(s.activityCount)}</td>
                  <td data-label="امتیاز فعالیت">{num(s.activityPoints)}</td>
                  <td className={s.manualPoints < 0 ? "text-rose-600" : ""} data-label="امتیاز دستی">{num(s.manualPoints)}</td>
                  <td className="text-sm font-black text-[var(--brand)]" data-label="مجموع این ماه">{num(s.totalPoints)}</td>
                  <td className="text-xs text-[var(--text-secondary)]" data-label="امتیاز کل">{num(total)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* نمودارها */}
      <div className="grid gap-4 @4xl:grid-cols-2">
        <div className="glass card p-6">
          <h2 className="mb-4 text-sm font-bold text-[var(--text-primary)]">امتیاز این ماه — نمودار</h2>
          <StaffPointsBar data={barData} />
        </div>
        <div className="glass card p-6">
          <h2 className="mb-4 text-sm font-bold text-[var(--text-primary)]">روند ۶ ماه اخیر</h2>
          <MonthlyTrendLine data={trend} members={trendMembers} />
        </div>
      </div>

      {/* برنده‌های ماه‌های قبل */}
      <div className="glass card p-6">
        <h2 className="mb-4 text-sm font-bold text-[var(--text-primary)]">برنده‌های ماه‌های قبل</h2>
        {winners.filter((w) => w.userNameSnapshot).length === 0 ? (
          <p className="text-xs text-[var(--text-tertiary)]">هنوز دوره‌ای تکمیل نشده است. اولین برنده در ابتدای ماه شمسی بعد مشخص می‌شود.</p>
        ) : (
          <div className="grid gap-2 @2xl:grid-cols-2 @4xl:grid-cols-3">
            {winners
              .filter((w) => w.userNameSnapshot)
              .map((w, i) => (
                <div key={w.id} className={`rounded-xl border px-4 py-3 ${i === 0 ? "border-amber-300 bg-amber-50/60 dark:border-amber-500/30 dark:bg-amber-500/5" : "border-[var(--border-subtle)] bg-[var(--glass-soft-bg)]"}`}>
                  <p className="text-[11px] text-[var(--text-tertiary)]">{jalaliPeriodLabel(w.period)}</p>
                  <p className="flex items-center gap-1 text-sm font-black text-[var(--text-primary)]">
                    <span className="material-symbols text-base text-amber-500" aria-hidden>workspace_premium</span>
                    {w.userNameSnapshot}
                  </p>
                  <p className="text-[11px] text-[var(--text-secondary)]">
                    {num(w.totalPoints)} امتیاز
                    {w.runnerUpName ? ` — نفر دوم: ${w.runnerUpName} (${num(w.runnerUpPoints)})` : ""}
                  </p>
                </div>
              ))}
          </div>
        )}
      </div>

      {/* امتیاز دستی مالک */}
      {isOwner && (
        <div className="glass card p-6">
          <h2 className="mb-1 text-sm font-black text-[var(--text-primary)]">امتیاز دستی (فقط مالک)</h2>
          <p className="mb-4 text-xs text-[var(--text-tertiary)]">پاداش یا جریمه‌ی دستی — جدا از امتیاز خودکار فعالیت‌ها ثبت می‌شود.</p>
          <form action={grantManualPointsAction} className="grid gap-2 @2xl:grid-cols-4">
            <select name="userId" className="input" required>
              {staffDisplay.map((s) => (
                <option key={s.id} value={s.id}>{s.name} ({ROLE_LABELS[s.role] ?? s.role})</option>
              ))}
            </select>
            <input name="points" type="number" step="1" placeholder="مثلا ۵۰ یا -۲۰" className="input" required />
            <input name="note" placeholder="دلیل (اختیاری)" className="input" />
            <button type="submit" className="btn btn-primary">ثبت امتیاز</button>
          </form>

          {recentManual.length > 0 && (
            <div className="mt-4 space-y-1">
              {recentManual.map((m) => {
                const target = staffDisplay.find((s) => s.id === m.userId);
                return (
                  <div key={m.id} className="flex items-center justify-between rounded-lg bg-[var(--glass-soft-bg)] px-3 py-1.5 text-[11px]">
                    <span className="font-bold text-[var(--text-primary)]">{target?.name ?? m.userId}</span>
                    <span className={m.points > 0 ? "font-bold text-emerald-600" : "font-bold text-rose-600"}>
                      {m.points > 0 ? "+" : ""}{toFa(m.points)}
                    </span>
                    <span className="text-[var(--text-tertiary)]">{m.note || (m.reason === "MANUAL_AWARD" ? "پاداش" : "جریمه")}</span>
                    <span className="text-[var(--text-tertiary)]">{faDateTime(m.createdAt)}</span>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* تنظیم وزن اقدام‌ها — فقط مالک */}
      {isOwner && <RulesEditor />}
    </div>
  );
}

/** ویرایشگر وزن‌ها — سروری: خواندن قواعد و رندر فرم. */
async function RulesEditor() {
  const { listPointRules } = await import("@/lib/team-points");
  const rules = await listPointRules();
  return (
    <div className="glass card p-6">
      <h2 className="mb-1 text-sm font-black text-[var(--text-primary)]">وزن امتیاز هر اقدام (فقط مالک)</h2>
      <p className="mb-4 text-xs text-[var(--text-tertiary)]">
        هر اقدام تیمی چند امتیاز بگیرد؟ تغییرات فوری در محاسبه‌ها اعمال می‌شود. اقدام غیرفعال، دیگر امتیازی نمی‌دهد.
      </p>
      <div className="space-y-2">
        {rules.map((r) => (
          <form key={r.action} action={updatePointRuleAction} className="grid grid-cols-[1fr_auto_auto_auto] items-center gap-2 rounded-xl bg-[var(--glass-soft-bg)] px-3 py-2">
            <input type="hidden" name="action" value={r.action} />
            <input name="label" defaultValue={r.label || r.action} className="input !py-1.5 text-xs" />
            <input name="points" type="number" defaultValue={r.points} className="input !w-20 !py-1.5 text-center text-xs" />
            <label className="flex items-center gap-1 text-[11px] text-[var(--text-secondary)]">
              <input type="checkbox" name="isActive" defaultChecked={r.isActive} /> فعال
            </label>
            <button type="submit" className="btn btn-ghost px-3 py-1 text-[11px]">ذخیره</button>
          </form>
        ))}
      </div>
    </div>
  );
}
