import Link from "next/link";
import { desc, eq } from "drizzle-orm";
import { redirect } from "next/navigation";
import { db } from "@/db";
import { orders, templates } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { faDate, ORDER_STATUS_LABELS, statusColor } from "@/lib/format";
import Icon from "@/components/Icon";

export const dynamic = "force-dynamic";

/**
 * «قالب‌های من» — نمای متمرکز از تمام قالب‌های خریداری‌شده‌ی مشتری، به‌جای
 * اینکه فقط از داخل صفحه‌ی جزئیات هر سفارش قابل دسترس باشد.
 *
 * توجه برای فاز ۳ (لایسنس): این صفحه از قبل به‌گونه‌ای طراحی شده که هر
 * ردیف بتواند بعداً یک نشان «آپدیت موجود است» (VersionBadge) و کد پیگیری
 * لایسنس را هم نشان دهد — بدون نیاز به تغییر ساختار کلی صفحه، فقط افزودن
 * دو ستون. فعلاً چون جدول licenses ساخته نشده، این دو ستون وجود ندارند.
 */
export default async function AccountTemplatesPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const rows = await db
    .select({ order: orders, template: templates })
    .from(orders)
    .innerJoin(templates, eq(orders.templateId, templates.id))
    .where(eq(orders.customerId, user.id))
    .orderBy(desc(orders.createdAt));

  const purchases = rows.filter((r) => r.order.productType === "TEMPLATE");
  const canDownload = (status: string) => ["DELIVERED", "PAID", "IN_PROGRESS", "DEPLOYED"].includes(status);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-lg font-black text-[var(--text-primary)]">قالب‌های من</h1>
        <Link href="/ideas" className="btn btn-ghost">
          مشاهده‌ی قالب‌های بیشتر
        </Link>
      </div>

      {purchases.length === 0 ? (
        <div className="glass card p-8 text-center">
          <p className="text-sm text-[var(--text-secondary)]">هنوز هیچ قالبی خریداری نکرده‌اید.</p>
          <Link href="/ideas" className="btn btn-primary mt-4 inline-flex">
            مشاهده‌ی قالب‌ها
          </Link>
        </div>
      ) : (
        <div className="grid gap-4 @2xl:grid-cols-2 @4xl:grid-cols-3">
          {purchases.map(({ order, template }) => (
            <div key={order.id} className="glass card flex flex-col gap-3 p-5">
              <div className="flex items-start justify-between gap-2">
                <h2 className="text-sm font-black text-[var(--text-primary)]">{template.title}</h2>
                <span className={`shrink-0 rounded-full border px-2 py-1 text-[10px] ${statusColor(order.status)}`}>
                  {ORDER_STATUS_LABELS[order.status]}
                </span>
              </div>
              <p className="text-[11px] text-[var(--text-tertiary)]">خرید در تاریخ {faDate(order.createdAt)}</p>

              <div className="mt-auto flex flex-wrap gap-2 pt-2">
                {canDownload(order.status) && order.deliverableStoredName ? (
                  <a
                    href={`/account/orders/${order.id}/download`}
                    className="btn btn-primary flex-1 inline-flex items-center justify-center gap-1.5 text-xs"
                  >
                    <Icon src="download" size={16} />
                    دانلود فایل
                  </a>
                ) : (
                  <span className="flex-1 rounded-xl bg-[var(--surface-2)] px-3 py-2 text-center text-[11px] text-[var(--text-tertiary)]">
                    هنوز آماده‌ی دانلود نیست
                  </span>
                )}
                <Link
                  href={`/account/orders/${order.id}`}
                  className="btn btn-ghost inline-flex items-center justify-center text-xs"
                >
                  جزئیات سفارش
                </Link>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
