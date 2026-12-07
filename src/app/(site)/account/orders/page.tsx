import Link from "next/link";
import { desc, eq } from "drizzle-orm";
import { redirect } from "next/navigation";
import { db } from "@/db";
import { orders, telegramBots, templates } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { ORDER_STATUS_LABELS, faDateTime, statusColor, toman } from "@/lib/format";
import LivePoller from "@/components/LivePoller";

export const dynamic = "force-dynamic";

/**
 * فهرست کامل سفارش‌های مشتری — قبلاً این جدول مستقیم داخل صفحه‌ی نمای کلی
 * (/account) بود؛ با اضافه‌شدن ناوبری تب‌بندی‌شده، نمای کلی فقط ۵ سفارش
 * آخر را نشان می‌دهد و این صفحه فهرست کامل + بدون محدودیت است.
 */
export default async function AccountOrdersPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const rows = await db
    .select({
      order: orders,
      templateTitle: templates.title,
      botTitle: telegramBots.title,
    })
    .from(orders)
    .leftJoin(templates, eq(orders.templateId, templates.id))
    .leftJoin(telegramBots, eq(orders.telegramBotId, telegramBots.id))
    .where(eq(orders.customerId, user.id))
    .orderBy(desc(orders.createdAt));

  const productLabel = (order: (typeof rows)[number]) => {
    if (order.order.productType === "DEPLOYMENT_ONLY") return "سرویس دیپلوی";
    if (order.order.productType === "TELEGRAM_BOT") return order.botTitle ?? "—";
    return order.templateTitle ?? "—";
  };

  return (
    <div className="space-y-4">
      <LivePoller intervalMs={15_000} />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-lg font-black text-[var(--text-primary)]">سفارش‌های من</h1>
        <div className="flex gap-2">
          <Link href="/consultation" className="btn btn-ghost">
            سفارش دیپلوی
          </Link>
          <Link href="/ideas" className="btn btn-primary">
            سفارش جدید
          </Link>
        </div>
      </div>

      <section className="glass card overflow-x-auto p-6">
        {rows.length === 0 ? (
          <p className="text-xs text-[var(--text-secondary)]">هنوز سفارشی ثبت نکرده‌اید.</p>
        ) : (
          <table className="data w-full min-w-[640px] table-cards">
            <thead>
              <tr>
                <th>محصول</th>
                <th>میزبانی</th>
                <th>تاریخ</th>
                <th>وضعیت</th>
                <th>مبلغ کل</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.order.id}>
                  <td className="font-bold text-[var(--text-primary)]" data-label="محصول">{productLabel(r)}</td>
                  <td data-label="میزبانی">{r.order.hostingPlanName || "—"}</td>
                  <td data-label="تاریخ">{faDateTime(r.order.createdAt)}</td>
                  <td data-label="وضعیت">
                    <span className={`rounded-full border px-2 py-1 text-[11px] ${statusColor(r.order.status)}`}>
                      {ORDER_STATUS_LABELS[r.order.status]}
                    </span>
                  </td>
                  <td data-label="مبلغ کل">{r.order.totalPrice ? toman(r.order.totalPrice) : "—"}</td>
                  <td>
                    <Link href={`/account/orders/${r.order.id}`} className="text-xs font-bold text-[var(--brand)]">
                      جزئیات
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </div>
  );
}
