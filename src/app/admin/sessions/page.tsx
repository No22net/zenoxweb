import { desc, eq, isNull } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { db } from "@/db";
import { userSessions, users } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { roleLabelFa } from "@/lib/device";
import { listLoginAttempts } from "@/lib/login-security";

/**
 * نسخه ۲.۴ — صفحه‌ی «کنترل دستگاه‌ها» در پنل مالک (`/admin/sessions`).
 *
 * مالک اینجا می‌بیند هر کاربر (مخصوصاً ادمین‌ها و خودش) کِی، از کجا، با چه
 * IP و چه دستگاهی وارد شده؛ می‌تواند هر سشن مشکوک را فوراً اخراج کند و
 * تاریخچه‌ی تلاش‌های ورود هر حساب را بررسی کند (تشخیص هک).
 */

export const dynamic = "force-dynamic";

export default async function AdminSessionsPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; userId?: string }>;
}) {
  const me = await getCurrentUser();
  if (!me || me.role !== "OWNER") notFound();

  const { q = "", userId = "" } = await searchParams;
  const wantsFocus = userId.trim();

  // --- سشن‌های فعال همه‌ی کاربران + اطلاعات صاحبشان (ایندکس‌دار، آخرین لاگین اول) ---
  const sessions = await db
    .select({
      id: userSessions.id,
      userId: userSessions.userId,
      userName: users.name,
      userEmail: users.email,
      role: users.role,
      ip: userSessions.ip,
      userAgent: userSessions.userAgent,
      deviceLabel: userSessions.deviceLabel,
      createdAt: userSessions.createdAt,
      lastSeenAt: userSessions.lastSeenAt,
    })
    .from(userSessions)
    .innerJoin(users, eq(users.id, userSessions.userId))
    .where(isNull(userSessions.revokedAt))
    .orderBy(desc(userSessions.lastSeenAt))
    .limit(200);

  const filtered = wantsFocus
    ? sessions.filter((s) => s.userId === wantsFocus)
    : q.trim()
      ? sessions.filter(
          (s) =>
            s.userName?.toLowerCase().includes(q.toLowerCase()) ||
            s.userEmail?.toLowerCase().includes(q.toLowerCase()) ||
            s.ip.includes(q.trim()),
        )
      : sessions;

  // --- تاریخچه‌ی تلاش‌های ورود (برای تشخیص تلاش ناموفق/بروت‌فورس) ---
  const attempts = await listLoginAttempts({ limit: 60 });

  // گروه‌بندی بر اساس کاربر برای نمایش خوانا
  const byUser = new Map<string, typeof filtered>();
  for (const s of filtered) {
    const arr = byUser.get(s.userId) ?? [];
    arr.push(s);
    byUser.set(s.userId, arr);
  }

  const fa = (d: Date | string | null) =>
    d
      ? new Intl.DateTimeFormat("fa-IR", {
          dateStyle: "short",
          timeStyle: "short",
        }).format(new Date(d))
      : "—";

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-2xl font-black">کنترل دستگاه‌ها و سشن‌ها</h1>
        <p className="mt-1 text-sm text-white/60">
          هر کاربر حداکثر ۲ دستگاه همزمان؛ لاگین سوم، قدیمی‌ترین دستگاه را
          خودکار اخراج می‌کند. هر دستگاهی که مشکوک بود فوراً اخراج کنید.
        </p>
      </header>

      <form className="flex flex-wrap gap-2" action="/admin/sessions">
        <input
          name="q"
          defaultValue={q}
          placeholder="جستجو: نام، ایمیل یا IP…"
          className="min-w-56 flex-1 rounded-lg bg-white/5 px-3 py-2 text-sm outline-none ring-1 ring-white/10 focus:ring-white/30"
        />
        <button
          type="submit"
          className="rounded-lg bg-white/10 px-4 py-2 text-sm font-bold hover:bg-white/20"
        >
          جستجو
        </button>
      </form>

      {filtered.length === 0 ? (
        <p className="rounded-xl bg-white/5 p-6 text-center text-sm text-white/60">
          فعلاً هیچ سشن فعالی ثبت نشده است.
        </p>
      ) : (
        <div className="space-y-4">
          {[...byUser.entries()].map(([uid, list]) => {
            const first = list[0];
            return (
              <section
                key={uid}
                className="rounded-xl bg-white/5 p-4 ring-1 ring-white/10"
              >
                <div className="mb-3 flex flex-wrap items-center gap-2">
                  <span className="font-bold">{first.userName || first.userEmail}</span>
                  <span className="rounded bg-white/10 px-2 py-0.5 text-xs" title={first.userEmail}>
                    {roleLabelFa(first.role)}
                  </span>
                  {uid === me.id && (
                    <span className="rounded bg-emerald-500/15 px-2 py-0.5 text-xs text-emerald-300">
                      شما
                    </span>
                  )}
                  <span className="text-xs text-white/40">
                    {list.length} دستگاه فعال
                  </span>
                </div>
                <div className="space-y-2">
                  {list.map((s) => (
                    <div
                      key={s.id}
                      className="flex flex-wrap items-center gap-3 rounded-lg bg-black/20 p-3 text-sm"
                    >
                      <div className="min-w-40 flex-1">
                        <div className="font-bold">{s.deviceLabel || "دستگاه ناشناس"}</div>
                        <div className="text-xs text-white/50" dir="ltr">
                          {s.ip} • UA: {(s.userAgent || "—").slice(0, 60)}
                        </div>
                      </div>
                      <div className="text-xs text-white/60">
                        ورود: {fa(s.createdAt)}
                        <br />
                        آخرین فعالیت: {fa(s.lastSeenAt)}
                      </div>
                      {uid !== me.id || list.length > 1 ? (
                        <RevokeSessionButton sessionId={s.id} />
                      ) : null}
                    </div>
                  ))}
                </div>
              </section>
            );
          })}
        </div>
      )}

      <section className="rounded-xl bg-white/5 p-4 ring-1 ring-white/10">
        <h2 className="mb-2 text-lg font-bold">آخرین تلاش‌های ورود</h2>
        {attempts.length === 0 ? (
          <p className="text-sm text-white/50">فعلاً تلاشی ثبت نشده.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm table-cards">
              <thead>
                <tr className="text-right text-xs text-white/50">
                  <th className="p-2">شناسه</th>
                  <th className="p-2">نتیجه</th>
                  <th className="p-2">زمان</th>
                </tr>
              </thead>
              <tbody>
                {attempts.map((a, i) => (
                  <tr key={i} className="border-t border-white/5">
                    <td className="p-2" dir="ltr" data-label="شناسه">
                      {a.identifier}
                    </td>
                    <td className="p-2" data-label="نتیجه">
                      {a.success ? (
                        <span className="text-emerald-400">موفق</span>
                      ) : (
                        <span className="text-rose-400">ناموفق</span>
                      )}
                    </td>
                    <td className="p-2" data-label="زمان">{fa(a.attemptedAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}

function RevokeSessionButton({ sessionId }: { sessionId: string }) {
  return (
    <form action={revokeSessionAction} className="shrink-0">
      <input type="hidden" name="sessionId" value={sessionId} />
      <button
        type="submit"
        className="rounded-lg bg-rose-500/15 px-3 py-1.5 text-xs font-bold text-rose-300 hover:bg-rose-500/25"
      >
        اخراج دستگاه
      </button>
    </form>
  );
}

async function revokeSessionAction(formData: FormData): Promise<void> {
  "use server";
  const me = await getCurrentUser();
  if (!me || me.role !== "OWNER") return;
  const sessionId = String(formData.get("sessionId") ?? "");
  if (!sessionId) return;

  // نسخه ۲.۴ — اطلاعات صاحب سشن برای اعلان تلگرامی
  const rows = await db
    .select({
      userId: userSessions.userId,
      userName: users.name,
      deviceLabel: userSessions.deviceLabel,
      ip: userSessions.ip,
    })
    .from(userSessions)
    .innerJoin(users, eq(users.id, userSessions.userId))
    .where(eq(userSessions.id, sessionId))
    .limit(1);

  const { revokeSession } = await import("@/lib/session-control");
  await revokeSession(sessionId, "OWNER_REVOKED");

  if (rows[0]) {
    const { alertSessionRevoked } = await import("@/lib/security-alerts");
    after(() =>
      alertSessionRevoked({
        by: `مالک (${me.name})`,
        userName: rows[0].userName,
        deviceLabel: rows[0].deviceLabel,
        ip: rows[0].ip,
        reason: "OWNER_REVOKED",
      }),
    );
  }
  revalidatePath("/admin/sessions");
}

function notFound(): never {
  throw new Error("FORBIDDEN");
}
