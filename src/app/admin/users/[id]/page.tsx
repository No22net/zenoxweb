import Link from "next/link";
import { redirect, notFound } from "next/navigation";
import { and, desc, eq, inArray, isNull } from "drizzle-orm";
import { db } from "@/db";
import {
  adminAuditLogs,
  orderEvents,
  orders,
  supportTickets,
  taskActivityLogs,
  tasks,
  telegramBots,
  templates,
  ticketReplies,
  transactions,
  userSessions,
  users,
} from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { ORDER_STATUS_LABELS, faDate, faDateTime, statusColor, toman } from "@/lib/format";
import { TICKET_STATUS_LABELS } from "@/lib/support";
import { getSettings, resolveCheckIcon, resolveCrossIcon } from "@/lib/settings";
import { listOAuthLinks, userHasPassword } from "@/lib/oauth-users";
import Icon from "@/components/Icon";

export const dynamic = "force-dynamic";

/**
 * فقط مالک این صفحه را می‌بیند — همان محدودیتی که روی کل src/app/admin/users
 * وجود دارد، چون این‌جا اطلاعات مالی و تماسی کامل یک کاربر نمایش داده می‌شود.
 */
export default async function AdminUserProfilePage({ params }: { params: Promise<{ id: string }> }) {
  const me = await getCurrentUser();
  if (!me || me.role !== "OWNER") redirect("/admin");
  const { id } = await params;

  const [user] = await db.select().from(users).where(eq(users.id, id)).limit(1);
  if (!user) notFound();

  const isStaff = user.role !== "CUSTOMER";

  // ── فعالیت کارکنان (نسخه ۳.۲.۲) ────────────────────────────────────────
  // مالک از لیست «کاربران و ادمین‌ها» روی نام هر ادمین کلیک می‌کند و همان‌جا
  // می‌بیند چه کرده: تغییرات حسابرسی‌شده، تسک‌ها و لاگ تسک، پاسخ‌های پشتیبانی،
  // اقدامات روی سفارش‌ها و دستگاه‌های فعال. برای مشتری این کوئری‌ها اجرا
  // نمی‌شوند تا صفحه‌ی پروفایل مشتری سبک بماند.
  const [staffAudit, staffTasks, staffTaskLogs, staffReplies, staffSessions, staffOrderEvents] = isStaff
    ? await Promise.all([
        db.select().from(adminAuditLogs).where(eq(adminAuditLogs.actorId, id)).orderBy(desc(adminAuditLogs.createdAt)).limit(30),
        db.select().from(tasks).where(eq(tasks.assignedTo, id)).orderBy(desc(tasks.createdAt)).limit(12),
        db
          .select({ log: taskActivityLogs, taskTitle: tasks.title })
          .from(taskActivityLogs)
          .leftJoin(tasks, eq(taskActivityLogs.taskId, tasks.id))
          .where(eq(taskActivityLogs.actorId, id))
          .orderBy(desc(taskActivityLogs.createdAt))
          .limit(20),
        db
          .select({ reply: ticketReplies, subject: supportTickets.subject })
          .from(ticketReplies)
          .leftJoin(supportTickets, eq(ticketReplies.ticketId, supportTickets.id))
          .where(eq(ticketReplies.senderId, id))
          .orderBy(desc(ticketReplies.createdAt))
          .limit(12),
        db
          .select()
          .from(userSessions)
          .where(and(eq(userSessions.userId, id), isNull(userSessions.revokedAt)))
          .orderBy(desc(userSessions.lastSeenAt))
          .limit(10),
        db
          .select({ event: orderEvents, orderStatus: orders.status })
          .from(orderEvents)
          .leftJoin(orders, eq(orderEvents.orderId, orders.id))
          .where(eq(orderEvents.actorId, id))
          .orderBy(desc(orderEvents.createdAt))
          .limit(15),
      ])
    : [[], [], [], [], [], []];

  const [userOrders, tickets, settings, oauthLinks, hasPassword] = await Promise.all([
    db
      .select({ order: orders, template: templates.title, bot: telegramBots.title })
      .from(orders)
      .leftJoin(templates, eq(orders.templateId, templates.id))
      .leftJoin(telegramBots, eq(orders.telegramBotId, telegramBots.id))
      .where(eq(orders.customerId, id))
      .orderBy(desc(orders.createdAt)),
    db
      .select()
      .from(supportTickets)
      .where(eq(supportTickets.customerId, id))
      .orderBy(desc(supportTickets.createdAt)),
    getSettings(),
    // نسخه ۳.۲.۲ — وضعیت ورود یکپارچه/گوگل برای مالک: کدام حساب با چه
    // روشی وارد می‌شود (رمز دارد؟ گوگل وصل است؟) تا پشتیبانی بداند برای
    // بازیابی دسترسی چه گزینه‌ای واقعاً وجود دارد.
    listOAuthLinks(id),
    userHasPassword(id),
  ]);

  const orderIds = userOrders.map((o) => o.order.id);
  // transactions فقط با orderId مرتبط است، نه مستقیم با customerId؛ برای
  // گرفتن همه‌ی تراکنش‌های این کاربر، روی مجموعه‌ی سفارش‌هایش کوئری می‌زنیم.
  const allTransactions = orderIds.length
    ? await db.select().from(transactions).where(inArray(transactions.orderId, orderIds)).orderBy(desc(transactions.createdAt))
    : [];

  const checkIcon = resolveCheckIcon(settings);
  const crossIcon = resolveCrossIcon(settings);

  const totalSpent = allTransactions
    .filter((t) => t.status === "SUCCESS")
    .reduce((sum, t) => sum + t.amount, 0);
  const orderTitle = (o: (typeof userOrders)[number]) =>
    o.order.productType === "DEPLOYMENT_ONLY" ? "فقط دیپلوی" : o.order.productType === "TELEGRAM_BOT" ? o.bot : o.template;

  return (
    <div className="space-y-4">
      <div className="glass card flex flex-wrap items-center justify-between gap-3 p-6">
        <div>
          <div className="flex items-center gap-2">
            <Link href="/admin/users" className="text-xs font-bold text-[var(--text-tertiary)] hover:text-[var(--text-primary)]">
              کاربران
            </Link>
            <span className="text-xs text-[var(--text-tertiary)] dark:text-[var(--text-tertiary)]">/</span>
            <h1 className="text-xl font-black text-[var(--text-primary)]">{user.name}</h1>
          </div>
          <p className="mt-1 text-xs text-[var(--text-secondary)]">
            عضویت از {faDate(user.createdAt)} — {user.role === "CUSTOMER" ? "مشتری" : user.role === "OWNER" ? "مالک" : user.role === "SUPPORT" ? "ادمین پشتیبانی" : "ادمین"}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3 text-xs">
          <span className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--glass-soft-bg)] px-3 py-1.5">
            {user.email || "بدون ایمیل"}
            <Icon src={user.emailVerified ? checkIcon : crossIcon} size={14} />
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--glass-soft-bg)] px-3 py-1.5">
            {user.phone || "بدون موبایل"}
            <Icon src={user.phoneVerified ? checkIcon : crossIcon} size={14} />
          </span>
        </div>
      </div>

      <div className="grid gap-3 @2xl:grid-cols-3">
        <div className="glass card p-5">
          <span className="text-xs text-[var(--text-tertiary)]">تعداد سفارش‌ها</span>
          <div className="mt-2 text-lg font-black text-[var(--text-primary)]">{userOrders.length}</div>
        </div>
        <div className="glass card p-5">
          <span className="text-xs text-[var(--text-tertiary)]">مجموع پرداختی موفق</span>
          <div className="mt-2 text-lg font-black text-[var(--text-primary)]">{toman(totalSpent)}</div>
        </div>
        <div className="glass card p-5">
          <span className="text-xs text-[var(--text-tertiary)]">تعداد تیکت‌ها</span>
          <div className="mt-2 text-lg font-black text-[var(--text-primary)]">{tickets.length}</div>
        </div>
        <div className="glass card p-5 @2xl:col-span-3">
          <span className="text-xs text-[var(--text-tertiary)]">راه‌های ورود</span>
          <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px]">
            <span className="rounded-full bg-[var(--glass-soft-bg)] px-2.5 py-1 font-bold text-[var(--text-secondary)]">
              {hasPassword ? "رمز عبور: تنظیم شده" : "رمز عبور: ندارد"}
            </span>
            {oauthLinks.length === 0 ? (
              <span className="rounded-full bg-[var(--glass-soft-bg)] px-2.5 py-1 text-[var(--text-tertiary)]">
                گوگل: متصل نیست
              </span>
            ) : (
              oauthLinks.map((link) => (
                <span
                  key={link.id}
                  className="rounded-full bg-emerald-100 px-2.5 py-1 font-bold text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300"
                  dir="ltr"
                >
                  Google: {link.email}
                </span>
              ))
            )}
            {!hasPassword && oauthLinks.length === 0 && (
              <span className="text-[11px] text-[var(--text-tertiary)]">
                این حساب هیچ روش ورودی ندارد؛ از «تنظیم رمز» در پنل یا فراموشی رمز استفاده کنید.
              </span>
            )}
          </div>
        </div>
      </div>

      {isStaff && (
        <div className="space-y-4">
          <div className="grid gap-3 @2xl:grid-cols-4">
            <div className="glass card p-5">
              <span className="text-xs text-[var(--text-tertiary)]">اقدامات حسابرسی‌شده</span>
              <div className="mt-2 text-lg font-black text-[var(--text-primary)]">{staffAudit.length}</div>
            </div>
            <div className="glass card p-5">
              <span className="text-xs text-[var(--text-tertiary)]">تسک‌های محول‌شده</span>
              <div className="mt-2 text-lg font-black text-[var(--text-primary)]">{staffTasks.length}</div>
            </div>
            <div className="glass card p-5">
              <span className="text-xs text-[var(--text-tertiary)]">پاسخ‌های پشتیبانی</span>
              <div className="mt-2 text-lg font-black text-[var(--text-primary)]">{staffReplies.length}</div>
            </div>
            <div className="glass card p-5">
              <span className="text-xs text-[var(--text-tertiary)]">دستگاه‌های فعال</span>
              <div className="mt-2 text-lg font-black text-[var(--text-primary)]">{staffSessions.length}</div>
            </div>
          </div>

          <section className="glass card overflow-x-auto p-6">
            <h2 className="mb-1 text-sm font-bold text-[var(--text-primary)]">فعالیت حسابرسی‌شده</h2>
            <p className="mb-4 text-[11px] text-[var(--text-tertiary)]">
              تغییرات مهمی که این کاربر در پنل انجام داده (تغییر وضعیت، قیمت، حذف، دسترسی و …).
            </p>
            <table className="data w-full min-w-[620px] table-cards">
              <thead>
                <tr>
                  <th>زمان</th>
                  <th>اقدام</th>
                  <th>موجودیت</th>
                  <th>جزئیات</th>
                </tr>
              </thead>
              <tbody>
                {staffAudit.map((row) => (
                  <tr key={row.id}>
                    <td className="whitespace-nowrap text-xs" data-label="زمان">{faDateTime(row.createdAt)}</td>
                    <td data-label="اقدام">
                      <span className="rounded-full border border-indigo-200 bg-indigo-50 px-2 py-1 text-[11px] font-bold text-indigo-700 dark:border-indigo-500/40 dark:bg-indigo-500/10 dark:text-indigo-300">
                        {row.action}
                      </span>
                    </td>
                    <td className="text-xs" data-label="موجودیت">
                      {row.entityType || "—"}
                      {row.entityId ? <div className="text-[10px] text-[var(--text-tertiary)]">…{row.entityId.slice(-8)}</div> : null}
                    </td>
                    <td className="max-w-[320px] truncate text-[11px] text-[var(--text-tertiary)]" title={row.details ? JSON.stringify(row.details) : ""} data-label="جزئیات">
                      {row.details ? JSON.stringify(row.details) : "—"}
                    </td>
                  </tr>
                ))}
                {staffAudit.length === 0 && (
                  <tr>
                    <td colSpan={4} className="text-xs text-[var(--text-tertiary)]">اقدام حسابرسی‌شده‌ای ثبت نشده است.</td>
                  </tr>
                )}
              </tbody>
            </table>
          </section>

          <div className="grid gap-4 @4xl:grid-cols-2">
            <section className="glass card overflow-x-auto p-6">
              <h2 className="mb-3 text-sm font-bold text-[var(--text-primary)]">تسک‌ها و فعالیت تسک</h2>
              <div className="space-y-2">
                {staffTasks.map((task) => (
                  <div key={task.id} className="rounded-xl border border-[var(--border-subtle)] p-3">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs font-bold text-[var(--text-primary)]">{task.title}</p>
                      <span className="shrink-0 rounded-full bg-[var(--glass-soft-bg)] px-2 py-0.5 text-[10px] text-[var(--text-secondary)]">{task.status}</span>
                    </div>
                    <p className="mt-1 text-[10px] text-[var(--text-tertiary)]">ایجاد: {faDateTime(task.createdAt)}</p>
                  </div>
                ))}
                {staffTasks.length === 0 && <p className="text-xs text-[var(--text-tertiary)]">تسکی به این کاربر محول نشده است.</p>}
              </div>
              {staffTaskLogs.length > 0 && (
                <div className="mt-4 space-y-1.5 border-t border-[var(--border-subtle)] pt-3">
                  {staffTaskLogs.map((row) => (
                    <p key={row.log.id} className="text-[11px] leading-6 text-[var(--text-secondary)]">
                      <span className="text-[var(--text-tertiary)]">{faDateTime(row.log.createdAt)}</span> — {row.log.action}
                      {row.taskTitle ? ` روی «${row.taskTitle}»` : ""}
                    </p>
                  ))}
                </div>
              )}
            </section>

            <section className="glass card overflow-x-auto p-6">
              <h2 className="mb-3 text-sm font-bold text-[var(--text-primary)]">پاسخ‌های پشتیبانی</h2>
              <div className="space-y-2">
                {staffReplies.map((row) => (
                  <div key={row.reply.id} className="rounded-xl border border-[var(--border-subtle)] p-3">
                    <p className="text-xs font-bold text-[var(--text-primary)]">{row.subject ?? "تیکت حذف‌شده"}</p>
                    <p className="mt-1 line-clamp-2 text-[11px] leading-5 text-[var(--text-secondary)]">{row.reply.message}</p>
                    <p className="mt-1 text-[10px] text-[var(--text-tertiary)]">{faDateTime(row.reply.createdAt)}</p>
                  </div>
                ))}
                {staffReplies.length === 0 && <p className="text-xs text-[var(--text-tertiary)]">پاسخی در تیکت‌ها ثبت نشده است.</p>}
              </div>
            </section>
          </div>

          <div className="grid gap-4 @4xl:grid-cols-2">
            <section className="glass card overflow-x-auto p-6">
              <h2 className="mb-3 text-sm font-bold text-[var(--text-primary)]">اقدامات روی سفارش‌ها</h2>
              <div className="space-y-2">
                {staffOrderEvents.map((row) => (
                  <div key={row.event.id} className="rounded-xl border border-[var(--border-subtle)] p-3">
                    <p className="text-xs leading-6 text-[var(--text-primary)]">{row.event.description}</p>
                    <p className="mt-1 text-[10px] text-[var(--text-tertiary)]">
                      {faDateTime(row.event.createdAt)}
                      {row.orderStatus ? ` — وضعیت فعلی سفارش: ${ORDER_STATUS_LABELS[row.orderStatus] ?? row.orderStatus}` : ""}
                    </p>
                  </div>
                ))}
                {staffOrderEvents.length === 0 && <p className="text-xs text-[var(--text-tertiary)]">اقدامی روی سفارش‌ها ثبت نشده است.</p>}
              </div>
            </section>

            <section className="glass card overflow-x-auto p-6">
              <h2 className="mb-3 text-sm font-bold text-[var(--text-primary)]">دستگاه‌های فعال</h2>
              <div className="space-y-2">
                {staffSessions.map((session) => (
                  <div key={session.id} className="rounded-xl border border-[var(--border-subtle)] p-3">
                    <p className="text-xs font-bold text-[var(--text-primary)]">{session.deviceLabel || "دستگاه ناشناس"}</p>
                    <p className="mt-1 text-[10px] text-[var(--text-tertiary)]">
                      <span dir="ltr">{session.ip}</span> — آخرین فعالیت: {faDateTime(session.lastSeenAt)}
                    </p>
                  </div>
                ))}
                {staffSessions.length === 0 && <p className="text-xs text-[var(--text-tertiary)]">دستگاه فعالی ثبت نشده است.</p>}
              </div>
              <Link href="/admin/sessions" className="mt-3 inline-block text-[11px] font-bold text-[var(--brand)]">
                مدیریت همه‌ی دستگاه‌ها
              </Link>
            </section>
          </div>
        </div>
      )}

      <section className="glass card overflow-x-auto p-6">
        <h2 className="mb-4 text-sm font-bold text-[var(--text-primary)]">سفارش‌ها</h2>
        <table className="data w-full min-w-[620px] table-cards">
          <thead>
            <tr>
              <th>محصول</th>
              <th>تاریخ</th>
              <th>وضعیت</th>
              <th>مبلغ</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {userOrders.map((o) => (
              <tr key={o.order.id}>
                <td className="font-bold text-[var(--text-primary)]" data-label="محصول">{orderTitle(o)}</td>
                <td data-label="تاریخ">{faDateTime(o.order.createdAt)}</td>
                <td data-label="وضعیت">
                  <span className={`rounded-full border px-2 py-1 text-[11px] ${statusColor(o.order.status)}`}>
                    {ORDER_STATUS_LABELS[o.order.status]}
                  </span>
                </td>
                <td data-label="مبلغ">{o.order.totalPrice ? toman(o.order.totalPrice) : "—"}</td>
                <td>
                  <Link href={`/admin/orders/${o.order.id}`} className="text-xs font-bold text-[var(--brand)]">
                    مدیریت
                  </Link>
                </td>
              </tr>
            ))}
            {userOrders.length === 0 && (
              <tr>
                <td colSpan={5} className="text-xs text-[var(--text-tertiary)]">
                  این کاربر هنوز سفارشی ثبت نکرده.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </section>

      <section className="glass card overflow-x-auto p-6">
        <h2 className="mb-4 text-sm font-bold text-[var(--text-primary)]">تراکنش‌ها</h2>
        <table className="data w-full min-w-[560px] table-cards">
          <thead>
            <tr>
              <th>تاریخ</th>
              <th>درگاه</th>
              <th>مبلغ</th>
              <th>وضعیت</th>
              <th>کد پیگیری</th>
            </tr>
          </thead>
          <tbody>
            {allTransactions.map((t) => (
              <tr key={t.id}>
                <td data-label="تاریخ">{faDateTime(t.createdAt)}</td>
                <td data-label="درگاه">{t.gateway}</td>
                <td data-label="مبلغ">{toman(t.amount)}</td>
                <td data-label="وضعیت">
                  <span
                    className={`rounded-full border px-2 py-1 text-[11px] ${
                      t.status === "SUCCESS"
                        ? "border-emerald-200 dark:border-emerald-500/30 bg-emerald-50 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                        : t.status === "FAILED"
                          ? "border-rose-200 dark:border-rose-500/30 bg-rose-50 dark:bg-rose-500/10 text-rose-700 dark:text-rose-300"
                          : "border-amber-200 dark:border-amber-500/30 bg-amber-50 dark:bg-amber-500/10 text-amber-700 dark:text-amber-300"
                    }`}
                  >
                    {t.status === "SUCCESS" ? "موفق" : t.status === "FAILED" ? "ناموفق" : "در انتظار"}
                  </span>
                </td>
                <td className="text-[11px] text-[var(--text-tertiary)]" data-label="کد پیگیری">{t.refId ?? "—"}</td>
              </tr>
            ))}
            {allTransactions.length === 0 && (
              <tr>
                <td colSpan={5} className="text-xs text-[var(--text-tertiary)]">
                  تراکنشی ثبت نشده.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </section>

      <section className="glass card overflow-x-auto p-6">
        <h2 className="mb-4 text-sm font-bold text-[var(--text-primary)]">تیکت‌های پشتیبانی</h2>
        <table className="data w-full min-w-[560px] table-cards">
          <thead>
            <tr>
              <th>موضوع</th>
              <th>تاریخ</th>
              <th>وضعیت</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {tickets.map((t) => (
              <tr key={t.id}>
                <td className="font-bold text-[var(--text-primary)]" data-label="موضوع">{t.subject}</td>
                <td data-label="تاریخ">{faDateTime(t.createdAt)}</td>
                <td data-label="وضعیت">
                  <span className="rounded-full border border-[var(--border-subtle)] bg-[var(--bg-sunken)] bg-[var(--surface-2)]/60 px-2 py-1 text-[11px] text-[var(--text-primary)]">
                    {TICKET_STATUS_LABELS[t.status as "OPEN" | "ANSWERED" | "CLOSED"]}
                  </span>
                </td>
                <td>
                  <Link href={`/account/tickets/${t.id}`} className="text-xs font-bold text-[var(--brand)]">
                    مشاهده
                  </Link>
                </td>
              </tr>
            ))}
            {tickets.length === 0 && (
              <tr>
                <td colSpan={4} className="text-xs text-[var(--text-tertiary)]">
                  این کاربر هنوز تیکتی ثبت نکرده.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </section>
    </div>
  );
}
