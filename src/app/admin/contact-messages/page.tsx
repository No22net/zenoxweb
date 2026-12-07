import { desc } from "drizzle-orm";
import { redirect } from "next/navigation";
import { db } from "@/db";
import { contactMessages } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { hasAdminPermission } from "@/lib/permissions";
import { deleteContactMessageAction, markContactMessageReadAction } from "@/app/actions/contact";
import { faDateTime } from "@/lib/format";
import FeedbackForm from "@/components/admin/FeedbackForm";

export const dynamic = "force-dynamic";

type SearchParams = Promise<{ filter?: string }>;

export default async function AdminContactMessagesPage({ searchParams }: { searchParams: SearchParams }) {
  const me = await getCurrentUser();
  if (!me || !hasAdminPermission(me, "contact_messages")) redirect("/admin");

  const { filter } = await searchParams;

  let rows = await db.select().from(contactMessages).orderBy(desc(contactMessages.createdAt)).limit(300);
  if (filter === "unread") rows = rows.filter((r) => !r.isRead);

  const unreadCount = rows.filter((r) => !r.isRead).length;

  return (
    <div className="space-y-4">
      <div className="glass card p-6">
        <h1 className="text-xl font-black text-[var(--text-primary)]">پیام‌های تماس (فرم اینماد)</h1>
        <p className="mt-1 text-xs text-[var(--text-secondary)]">
          پیام‌هایی که مشتریان از فرم عمومی «تماس با ما» در سایت ارسال کرده‌اند — از جمله درخواست
          اطلاعات برای دریافت نماد اعتماد الکترونیکی (اینماد). هر پیام صرف‌نظر از اینکه ایمیل اطلاع‌رسانی
          به info@zenoxweb.ir موفق بوده یا نه، اینجا ثبت می‌ماند.
        </p>
        {unreadCount > 0 && (
          <span className="mt-3 inline-block rounded-full bg-amber-100 dark:bg-amber-500/15 px-3 py-1 text-xs font-bold text-amber-800 dark:text-amber-300">
            {unreadCount} پیام خوانده‌نشده
          </span>
        )}
      </div>

      <div className="glass card flex flex-wrap gap-2 p-4 text-xs">
        <a href="/admin/contact-messages" className={`btn ${!filter ? "btn-primary" : "btn-ghost"}`}>
          همه
        </a>
        <a href="/admin/contact-messages?filter=unread" className={`btn ${filter === "unread" ? "btn-primary" : "btn-ghost"}`}>
          فقط خوانده‌نشده‌ها
        </a>
      </div>

      <div className="space-y-3">
        {rows.map((m) => (
          <div
            key={m.id}
            className={`glass card space-y-2 p-5 ${!m.isRead ? "border-2 border-indigo-300 dark:border-indigo-500/50" : ""}`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="text-sm font-bold text-[var(--text-primary)]">{m.name}</span>
                {!m.isRead && (
                  <span className="rounded-full bg-indigo-100 dark:bg-indigo-500/15 px-2 py-0.5 text-[11px] font-bold text-[var(--brand)]">
                    جدید
                  </span>
                )}
              </div>
              <span className="text-[11px] text-[var(--text-tertiary)]">{faDateTime(m.createdAt)}</span>
            </div>

            <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-[var(--text-secondary)]">
              <a href={`mailto:${m.email}`} className="font-mono hover:text-[var(--brand)] dark:hover:text-indigo-300" dir="ltr">
                {m.email}
              </a>
              {m.phone && (
                <a href={`tel:${m.phone}`} className="font-mono hover:text-[var(--brand)] dark:hover:text-indigo-300" dir="ltr">
                  {m.phone}
                </a>
              )}
            </div>

            <p className="whitespace-pre-line rounded-xl bg-[var(--glass-soft-bg)] p-3 text-sm leading-7 text-[var(--text-primary)]">
              {m.message}
            </p>

            <div className="flex flex-wrap gap-2 pt-1">
              {!m.isRead && (
                <FeedbackForm action={markContactMessageReadAction} label="علامت‌گذاری پیام" quiet>
                  <input type="hidden" name="id" value={m.id} />
                  <button type="submit" className="btn btn-ghost text-xs">
                    علامت‌گذاری به‌عنوان خوانده‌شده
                  </button>
                </FeedbackForm>
              )}
              <FeedbackForm action={deleteContactMessageAction} label="حذف پیام" quiet>
                <input type="hidden" name="id" value={m.id} />
                <button type="submit" className="text-xs font-bold text-rose-600 hover:underline">
                  حذف
                </button>
              </FeedbackForm>
            </div>
          </div>
        ))}

        {rows.length === 0 && (
          <div className="glass card p-8 text-center text-xs text-[var(--text-tertiary)]">
            هنوز پیامی از فرم تماس دریافت نشده است.
          </div>
        )}
      </div>
    </div>
  );
}
