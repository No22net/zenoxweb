import Link from "next/link";
import { redirect } from "next/navigation";
import { and, count, desc, eq, isNotNull, isNull } from "drizzle-orm";
import { db } from "@/db";
import { orders, telegramBots, templates, users } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { hasAdminPermission } from "@/lib/permissions";
import { CONTROL_URL } from "@/lib/ecosystem-urls";
import { ORDER_STATUS_LABELS, faDateTime, statusColor, toman, toFa, num } from "@/lib/format";
import LivePoller from "@/components/LivePoller";
import FeedbackForm from "@/components/admin/FeedbackForm";
import {
  archiveOrderAction,
  finalizeOrderAction,
  reopenOrderAction,
  restoreOrderAction,
} from "@/app/actions/admin";

export const dynamic = "force-dynamic";

const PAGE_SIZE = 20;

type SearchParams = Promise<{ status?: string; page?: string; archived?: string }>;

export default async function AdminOrdersPage({ searchParams }: { searchParams: SearchParams }) {
  const me = await getCurrentUser();
  if (!me || !hasAdminPermission(me, "orders")) redirect("/admin");
  const { status, page: rawPage, archived } = await searchParams;
  const page = Math.max(1, Number(rawPage) || 1);
  const showArchived = archived === "1";

  // ٰفیلتر پایه: لیست فروش فقط سفارش‌های غیربایگانی‌شده را نشان می‌دهد. بایگانی
  // هیچ داده‌ای را حذف نمی‌کند (فقط archived_at می‌گیرد) و از تب «بایگانی»
  // دوباره برمی‌گردد.
  const conditions = [showArchived ? isNotNull(orders.archivedAt) : isNull(orders.archivedAt)];
  if (status) conditions.push(eq(orders.status, status));
  const where = and(...conditions);

  const base = db
    .select({
      order: orders,
      templateTitle: templates.title,
      botTitle: telegramBots.title,
      planName: orders.hostingPlanName,
      customerId: users.id,
      customer: users.name,
      phone: users.phone,
    })
    .from(orders)
    .leftJoin(templates, eq(orders.templateId, templates.id))
    .leftJoin(telegramBots, eq(orders.telegramBotId, telegramBots.id))
    .innerJoin(users, eq(orders.customerId, users.id));

  const [rows, totalRows, archivedCount] = await Promise.all([
    base
      .where(where)
      .orderBy(desc(orders.createdAt))
      .limit(PAGE_SIZE)
      .offset((page - 1) * PAGE_SIZE),
    db.select({ c: count() }).from(orders).where(where),
    db.select({ c: count() }).from(orders).where(isNotNull(orders.archivedAt)),
  ]);
  const total = totalRows[0]?.c ?? 0;
  const archivedTotal = archivedCount[0]?.c ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const pageHref = (p: number) =>
    `/admin/orders?page=${p}${status ? `&status=${status}` : ""}${showArchived ? "&archived=1" : ""}`;

  return (
    <div className="space-y-4">
      {/* هر ۱۵ ثانیه لیست سفارش‌ها را بدون رفرش کامل صفحه به‌روز می‌کند تا
          سفارش جدید یا تغییر وضعیت را بدون نیاز به رفرش دستی ببینید. */}
      <LivePoller intervalMs={15_000} />
      <div className="glass card p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-xl font-black text-[var(--text-primary)]">مدیریت سفارش‌ها</h1>
            <p className="mt-1 text-[11px] leading-6 text-[var(--text-tertiary)]">
              از همین لیست می‌توانید هر سفارش را با یک کلیک نهایی (تحویل داده شد) کنید، از حالت نهایی
              برگردانید یا از لیست فروش بایگانی کنید.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {/* اتصال لیست فروش به اکوسیستم: دیپلوی و پایش در زنوکس کنترل.
                آدرس از env می‌آید تا در استقرارهای دیگر قابل تغییر باشد. */}
            <a
              href={CONTROL_URL}
              target="_blank"
              rel="noreferrer"
              className="rounded-lg bg-[var(--glass-soft-bg)] px-3 py-1.5 text-xs font-bold text-[var(--text-secondary)]"
            >
              زنوکس کنترل
            </a>
            <Link
              href={showArchived ? "/admin/orders" : "/admin/orders?archived=1"}
              className={`rounded-lg px-3 py-1.5 text-xs font-bold ${
                showArchived
                  ? "brand-gradient text-[var(--text-invert)]"
                  : "bg-[var(--glass-soft-bg)] text-[var(--text-secondary)]"
              }`}
            >
              {showArchived ? "بازگشت به لیست فروش" : `بایگانی (${toFa(archivedTotal)})`}
            </Link>
          </div>
        </div>

        {!showArchived && (
          <div className="mt-4 flex flex-wrap gap-2">
            <Link
              href="/admin/orders"
              className={`rounded-lg px-3 py-1 text-xs ${!status ? "brand-gradient text-[var(--text-invert)]" : "bg-[var(--glass-soft-bg)] text-[var(--text-secondary)]"}`}
            >
              همه
            </Link>
            {Object.entries(ORDER_STATUS_LABELS).map(([key, label]) => (
              <Link
                key={key}
                href={`/admin/orders?status=${key}`}
                className={`rounded-lg px-3 py-1 text-xs ${status === key ? "brand-gradient text-[var(--text-invert)]" : "bg-[var(--glass-soft-bg)] text-[var(--text-secondary)]"}`}
              >
                {label}
              </Link>
            ))}
          </div>
        )}
      </div>

      <div className="glass card overflow-x-auto p-6">
        <table className="data w-full min-w-[860px] table-cards">
          <thead>
            <tr>
              <th>مشتری</th>
              <th>محصول</th>
              <th>میزبانی</th>
              <th>تاریخ</th>
              <th>وضعیت</th>
              <th>مبلغ کل</th>
              <th>اقدام</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.order.id}>
                <td data-label="مشتری">
                  <Link href={`/admin/users/${r.customerId}`} className="font-bold text-[var(--text-primary)] hover:text-[var(--brand)] hover:underline">
                    {r.customer}
                  </Link>
                  <div className="text-[11px] text-[var(--text-tertiary)]">{r.phone}</div>
                </td>
                <td data-label="محصول">
                  {r.order.productType === "DEPLOYMENT_ONLY"
                    ? "سرویس دیپلوی"
                    : r.order.productType === "TELEGRAM_BOT"
                      ? r.botTitle
                      : r.templateTitle}
                  <div className="text-[10px] text-[var(--text-tertiary)] dark:text-[var(--text-tertiary)]">
                    {r.order.productType === "DEPLOYMENT_ONLY"
                      ? "فقط دیپلوی"
                      : r.order.productType === "TELEGRAM_BOT"
                        ? "ربات تلگرامی"
                        : "قالب سایت"}
                  </div>
                </td>
                <td data-label="میزبانی">{r.planName || "—"}</td>
                <td data-label="تاریخ">{faDateTime(r.order.createdAt)}</td>
                <td data-label="وضعیت">
                  <span className={`rounded-full border px-2 py-1 text-[11px] ${statusColor(r.order.status)}`}>
                    {ORDER_STATUS_LABELS[r.order.status]}
                  </span>
                  {r.order.archivedAt && (
                    <span className="mt-1 block text-[10px] font-bold text-[var(--text-tertiary)]">بایگانی‌شده</span>
                  )}
                </td>
                <td data-label="مبلغ کل">{r.order.totalPrice ? toman(r.order.totalPrice) : "—"}</td>
                <td data-label="اقدام">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Link href={`/admin/orders/${r.order.id}`} className="btn btn-ghost !py-1 !px-2.5 text-[11px]">
                      مدیریت
                    </Link>

                    {!r.order.archivedAt && r.order.status !== "DELIVERED" && r.order.status !== "CANCELLED" && (
                      <FeedbackForm
                        action={finalizeOrderAction}
                        label="نهایی‌کردن سفارش"
                        quiet
                        successMessage="سفارش نهایی شد."
                      >
                        <input type="hidden" name="id" value={r.order.id} />
                        <button
                          type="submit"
                          className="rounded border border-emerald-300 bg-emerald-50 px-2.5 py-1 text-[11px] font-bold text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300"
                        >
                          نهایی‌کردن
                        </button>
                      </FeedbackForm>
                    )}

                    {!r.order.archivedAt && r.order.status === "DELIVERED" && (
                      <FeedbackForm
                        action={reopenOrderAction}
                        label="برگرداندن از نهایی"
                        quiet
                        successMessage="سفارش برگشت."
                      >
                        <input type="hidden" name="id" value={r.order.id} />
                        <button
                          type="submit"
                          className="rounded border border-amber-300 bg-amber-50 px-2.5 py-1 text-[11px] font-bold text-amber-700 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300"
                        >
                          برگشت از نهایی
                        </button>
                      </FeedbackForm>
                    )}

                    {r.order.archivedAt ? (
                      <FeedbackForm action={restoreOrderAction} label="بازگرداندن سفارش" quiet>
                        <input type="hidden" name="id" value={r.order.id} />
                        <button
                          type="submit"
                          className="rounded border border-[var(--border)] px-2.5 py-1 text-[11px] font-bold text-[var(--text-primary)]"
                        >
                          بازگرداندن
                        </button>
                      </FeedbackForm>
                    ) : (
                      <FeedbackForm action={archiveOrderAction} label="بایگانی سفارش" quiet>
                        <input type="hidden" name="id" value={r.order.id} />
                        <button
                          type="submit"
                          className="rounded border border-[var(--border)] px-2.5 py-1 text-[11px] font-bold text-[var(--text-tertiary)] hover:text-rose-600"
                        >
                          بایگانی
                        </button>
                      </FeedbackForm>
                    )}
                  </div>
                </td>
              </tr>
            ))}
            {rows.length === 0 && (
              <tr>
                <td colSpan={7} className="py-10 text-center">
                  <p className="text-3xl">🗂</p>
                  <p className="mt-2 text-sm font-bold text-[var(--text-primary)]">
                    {showArchived ? "بایگانی خالی است" : "سفارشی یافت نشد"}
                  </p>
                  <p className="mt-1 text-xs text-[var(--text-tertiary)]">
                    {showArchived
                      ? "هر سفارشی که از لیست فروش بایگانی کنید، همین‌جا نگه داشته می‌شود."
                      : status
                        ? "با این فیلتر وضعیت سفارشی ثبت نشده است."
                        : "هنوز سفارشی ثبت نشده — اولین سفارش این‌جا ظاهر می‌شود."}
                  </p>
                </td>
              </tr>
            )}
          </tbody>
        </table>
        {totalPages > 1 && (
          <div className="mt-4 flex items-center justify-center gap-1.5">
            {page > 1 && (
              <Link href={pageHref(page - 1)} className="rounded-lg bg-[var(--bg-raised)] px-3 py-1.5 text-xs font-bold text-[var(--text-primary)] bg-[var(--glass-soft-bg)] ">
                قبلی
              </Link>
            )}
            <span className="px-2 text-xs text-[var(--text-tertiary)]">
              صفحه {toFa(page)} از {toFa(totalPages)} — {num(total)} سفارش
            </span>
            {page < totalPages && (
              <Link href={pageHref(page + 1)} className="rounded-lg bg-[var(--bg-raised)] px-3 py-1.5 text-xs font-bold text-[var(--text-primary)] bg-[var(--glass-soft-bg)] ">
                بعدی
              </Link>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
