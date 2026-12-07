import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { listActiveSessions } from "@/lib/session-control";
import { currentSessionId } from "@/lib/session-cookie";
import { faDateTime } from "@/lib/format";
import { listOAuthLinks, userHasPassword } from "@/lib/oauth-users";
import ChangePasswordForm from "./ChangePasswordForm";
import GoogleAccountSection from "./GoogleAccountSection";
import RevokeDeviceButton from "./RevokeDeviceButton";

export const dynamic = "force-dynamic";

/**
 * امنیت حساب — نسخه ۲.۴: علاوه بر تغییر رمز، لیست «دستگاه‌های من» با دکمه‌ی
 * خروج از هر دستگاه. سقف سشن فعال هم‌زمان: ۲ دستگاه (لاگین سوم قدیمی‌ترین را
 * اخراج می‌کند).
 */
type SecuritySearchParams = Promise<{ google?: string }>;

export default async function AccountSecurityPage({ searchParams }: { searchParams: SecuritySearchParams }) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const [sessions, currentSid, links, hasPassword, params] = await Promise.all([
    listActiveSessions(user.id),
    currentSessionId(),
    listOAuthLinks(user.id),
    userHasPassword(user.id),
    searchParams,
  ]);
  const googleLinks = links.map((l) => ({
    provider: l.provider,
    email: l.email,
    lastLoginLabel: l.lastLoginAt ? faDateTime(l.lastLoginAt) : "این حساب تازه وصل شده",
  }));

  return (
    <div className="mx-auto max-w-md space-y-6">
      <GoogleAccountSection
        links={googleLinks}
        hasPassword={hasPassword}
        phoneVerified={user.phoneVerified}
        justLinked={params.google === "linked"}
      />

      {/* حساب‌های بدون رمز فرم «تغییر رمز» ندارند؛ همان بخش گوگل فرم تعیین رمز را نشان می‌دهد. */}
      {hasPassword && <ChangePasswordForm />}

      <section className="glass card p-6">
        <h2 className="text-sm font-bold text-[var(--text-primary)]">دستگاه‌های من</h2>
        <p className="mt-1 text-xs leading-6 text-[var(--text-secondary)]">
          دستگاه‌هایی که الان با حساب شما وارد شده‌اند (سقف ۲ دستگاه همزمان). اگر دستگاهی را نمی‌شناسید، فوراً از
          همین‌جا خارجش کنید و رمز عبور را عوض کنید.
        </p>
        <div className="mt-4 space-y-2">
          {sessions.map((s) => (
            <div
              key={s.id}
              className="flex items-center justify-between gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-raised)] p-3"
            >
              <div className="min-w-0">
                <p className="text-xs font-bold text-[var(--text-primary)]">
                  {s.deviceLabel || "دستگاه ناشناس"}
                  {s.id === currentSid && <span className="ms-2 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">دستگاه فعلی</span>}
                </p>
                <p className="mt-0.5 text-[10px] text-[var(--text-tertiary)]">
                  <span dir="ltr">{s.ip}</span> — ورود: {faDateTime(s.createdAt)} — آخرین فعالیت: {faDateTime(s.lastSeenAt)}
                </p>
              </div>
              {s.id !== currentSid && <RevokeDeviceButton sessionId={s.id} />}
            </div>
          ))}
          {sessions.length === 0 && (
            <p className="text-xs text-[var(--text-tertiary)]">سشن فعلی هنوز ثبت نشده — بعد از ورود مجدد نمایش داده می‌شود.</p>
          )}
        </div>
      </section>
    </div>
  );
}
