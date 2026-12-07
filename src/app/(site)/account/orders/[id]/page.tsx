import Link from "next/link";
import { and, asc, eq } from "drizzle-orm";
import { notFound, redirect } from "next/navigation";
import { db } from "@/db";
import { orderEvents, orders, telegramBots, templates } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { approveQuoteAction } from "@/app/actions/orders";
import { ORDER_STATUS_FLOW, ORDER_STATUS_LABELS, faDate, statusColor, toman } from "@/lib/format";
import { getSettings } from "@/lib/settings";
import CustomerProjectUploader from "@/components/CustomerProjectUploader";
import OrderTimeline from "@/components/OrderTimeline";
import LivePoller from "@/components/LivePoller";
import ContractGate from "@/components/ContractGate";
import ApplyDiscountCodeForm from "@/components/ApplyDiscountCodeForm";

export const dynamic = "force-dynamic";

type Params = Promise<{ id: string }>;
type SearchParams = Promise<{ paymentError?: string }>;

export default async function OrderDetailPage({
  params,
  searchParams,
}: {
  params: Params;
  searchParams: SearchParams;
}) {
  const { id } = await params;
  const { paymentError } = await searchParams;
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const [rows, events, settings] = await Promise.all([
    db
      .select({ order: orders, template: templates, bot: telegramBots })
      .from(orders)
      .leftJoin(templates, eq(orders.templateId, templates.id))
      .leftJoin(telegramBots, eq(orders.telegramBotId, telegramBots.id))
      .where(and(eq(orders.id, id), eq(orders.customerId, user.id)))
      .limit(1),
    db.select().from(orderEvents).where(eq(orderEvents.orderId, id)).orderBy(asc(orderEvents.createdAt)),
    getSettings(),
  ]);

  const row = rows[0];
  if (!row) notFound();
  const { order, template, bot } = row;
  const isDeploymentOnly = order.productType === "DEPLOYMENT_ONLY";
  // از این پس سفارش‌های TEMPLATE/TELEGRAM_BOT هم بدون تایید ادمین و به‌صورت
  // خودکار قیمت‌گذاری می‌شوند (مثل DEPLOYMENT_ONLY که از قبل چنین بود)؛
  // بخش «در صف بررسی کارشناس» فقط برای سفارش‌های خیلی قدیمی که هنوز در
  // مرحله‌ی AWAITING_QUOTE مانده‌اند نمایش داده می‌شود.
  const isAutoPriced = order.status !== "AWAITING_QUOTE";
  const productTitle = isDeploymentOnly
    ? "سرویس دیپلوی"
    : order.productType === "TELEGRAM_BOT"
      ? bot?.title
      : template?.title;
  const stepIndex = ORDER_STATUS_FLOW.indexOf(order.status);
  const canDownload = order.deliverableStoredName && ["DELIVERED", "PAID", "IN_PROGRESS", "DEPLOYED"].includes(order.status);
  // مشتری تا وقتی ادمین شروع به دیپلوی نکرده (یعنی تا پیش از IN_PROGRESS)
  // می‌تواند فایل پروژه را جایگزین کند؛ بعد از آن اجازه‌ی تغییر فایل داده
  // نمی‌شود تا فایلی که ادمین دارد رویش کار می‌کند، وسط کار عوض نشود.
  const canUploadProject = isDeploymentOnly && ["AWAITING_QUOTE", "QUOTED", "APPROVED_BY_CUSTOMER", "PAID"].includes(order.status);

  return (
    <div className="space-y-6">
      {/* هر ۱۰ ثانیه این صفحه را به‌روز می‌کند — مهم‌ترین صفحه برای آپدیت
          خودکار، چون مشتری معمولاً همین صفحه را باز نگه می‌دارد تا ببیند
          پیش‌فاکتور صادر شده یا پرداخت تایید شده است. */}
      <LivePoller intervalMs={10_000} />
      <header className="glass card space-y-3 p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-black text-[var(--text-primary)]">سفارش {productTitle ?? "—"}</h1>
            <p className="mt-1 text-xs text-[var(--text-tertiary)]">
              کد سفارش: {order.id.slice(0, 8)} — ثبت: {faDate(order.createdAt)}
            </p>
          </div>
          <span className={`rounded-full border px-3 py-1 text-xs ${statusColor(order.status)}`}>
            {ORDER_STATUS_LABELS[order.status]}
          </span>
        </div>

        <div className="flex flex-wrap gap-2">
          {ORDER_STATUS_FLOW.map((s, i) => (
            <span
              key={s}
              className={`rounded-full px-3 py-1 text-[11px] ${
                i <= stepIndex ? "brand-gradient text-[var(--text-invert)]" : "bg-[var(--glass-soft-bg)] text-[var(--text-tertiary)]"
              }`}
            >
              {ORDER_STATUS_LABELS[s]}
            </span>
          ))}
        </div>
      </header>

      <div className="grid gap-6 @4xl:grid-cols-[1.4fr_1fr]">
        <section className="glass card space-y-4 p-6">
          <h2 className="text-sm font-bold text-[var(--text-primary)]">جزئیات درخواست</h2>
          <div className="space-y-2 text-xs text-[var(--text-secondary)]">
            {isDeploymentOnly ? (
              <>
                <p>
                  <b>نوع سفارش:</b> دیپلوی پروژه‌ی آماده (بدون طراحی)
                </p>
                <p>
                  <b>میزبانی:</b>{" "}
                  {order.serverChoice === "OURS"
                    ? `میزبانی ما${order.serverName ? ` — ${order.serverName}` : ""}`
                    : "سرور/هاست خود مشتری"}
                </p>
                {order.serverChoice === "CUSTOMER_OWN" && order.customerServerNotes && (
                  <p className="leading-7">
                    <b>اطلاعات سرور شما:</b> {order.customerServerNotes}
                  </p>
                )}
              </>
            ) : (
              <p>
                <b>{order.productType === "TELEGRAM_BOT" ? "ربات تلگرامی:" : "قالب:"}</b> {productTitle ?? "—"}
              </p>
            )}
            {order.hostingPlanName && (
              <p>
                <b>میزبانی:</b> {order.hostingPlanName}
              </p>
            )}
            <p className="leading-7">
              <b>{isDeploymentOnly ? "توضیحات پروژه:" : "سفارشی‌سازی درخواستی:"}</b> {order.customizationNotes || "—"}
            </p>
            {order.domain && (
              <p>
                <b>دامنه:</b> {order.domain}
              </p>
            )}
            {order.serverInfo && (
              <p>
                <b>اطلاعات سرور:</b> {order.serverInfo}
              </p>
            )}
            {order.paymentRefId && (
              <p>
                <b>کد رهگیری پرداخت:</b> {order.paymentRefId}
              </p>
            )}
          </div>

          {canUploadProject && (
            <div className="rounded-xl border border-[var(--border-subtle)] p-4">
              <p className="mb-2 text-xs font-bold text-[var(--text-primary)]">فایل پروژه‌ی شما برای دیپلوی</p>
              {order.customerProjectFileName && (
                <p className="mb-2 text-[11px] text-emerald-700 dark:text-emerald-300">
                  فایل فعلی: {order.customerProjectFileName} — با آپلود فایل جدید جایگزین می‌شود.
                </p>
              )}
              <CustomerProjectUploader orderId={order.id} />
            </div>
          )}

          {canDownload && (
            <div className="rounded-xl border border-emerald-200 dark:border-emerald-500/30 bg-emerald-50 dark:bg-emerald-500/10 p-4">
              <p className="text-xs font-bold text-emerald-800">فایل نهایی آماده دانلود است</p>
              <p className="mt-1 text-[11px] leading-6 text-emerald-700 dark:text-emerald-300">
                {order.deliverableFileName}
              </p>
              <a
                href={`/account/orders/${order.id}/download`}
                className="btn btn-primary mt-3 inline-flex w-full items-center justify-center"
              >
                دانلود فایل نهایی سایت
              </a>
            </div>
          )}

          <div className="border-t border-[var(--border-subtle-soft)] pt-4">
            <h3 className="mb-3 text-xs font-bold text-[var(--text-primary)]">تاریخچه فعالیت سفارش</h3>
            <OrderTimeline events={events} />
          </div>
        </section>

        <aside className="glass card h-fit space-y-4 p-6">
          <h2 className="text-sm font-bold text-[var(--text-primary)]">{isAutoPriced ? "هزینه سفارش" : "پیش‌فاکتور"}</h2>

          {isAutoPriced ? (
            <div className="space-y-2 text-xs text-[var(--text-primary)]">
              {!isDeploymentOnly && (
                <div className="flex justify-between rounded-xl bg-[var(--glass-soft-bg)] px-3 py-2">
                  <span>هزینه طراحی / قیمت پایه محصول</span>
                  <span className="font-bold">{toman(order.quotedDesignPrice ?? 0)}</span>
                </div>
              )}
              {(order.deploymentFee ?? 0) > 0 && (
                <div className="flex justify-between rounded-xl bg-[var(--glass-soft-bg)] px-3 py-2">
                  <span>هزینه پایه دیپلوی</span>
                  <span className="font-bold">{toman(order.deploymentFee ?? 0)}</span>
                </div>
              )}
              {order.hostingPrice > 0 && (
                <div className="flex justify-between rounded-xl bg-[var(--glass-soft-bg)] px-3 py-2">
                  <span>
                    {isDeploymentOnly
                      ? `هزینه سرور سالیانه${order.serverName ? ` (${order.serverName})` : ""}`
                      : order.hostingPlanName
                        ? `هزینه سرور (${order.hostingPlanName})`
                        : "هزینه سرور"}
                  </span>
                  <span className="font-bold">{toman(order.hostingPrice)}</span>
                </div>
              )}
              {order.addonServicesTotal > 0 && (
                <div className="flex justify-between rounded-xl bg-[var(--glass-soft-bg)] px-3 py-2">
                  <span>خدمات اضافه</span>
                  <span className="font-bold">{toman(order.addonServicesTotal)}</span>
                </div>
              )}
              {!isDeploymentOnly && !order.hostingPlanName && (
                <p className="rounded-xl bg-[var(--bg-sunken)] bg-[var(--surface-2)]/60 px-3 py-2 leading-6 text-[var(--text-secondary)]">
                  شما گزینه‌ی «سرور و دیپلوی نمی‌خواهم» را انتخاب کرده‌اید — فقط فایل سایت پس از
                  آماده‌سازی به شما تحویل داده می‌شود.
                </p>
              )}
              <div className="flex justify-between rounded-xl brand-gradient px-3 py-2 text-[var(--text-invert)]">
                <span>مبلغ قابل پرداخت</span>
                <span className="font-bold">{toman(order.totalPrice)}</span>
              </div>
              <p className="rounded-xl bg-sky-50 dark:bg-sky-500/10 px-3 py-2 text-[11px] leading-6 text-sky-800 dark:text-sky-300">
                این سفارش نیازی به بررسی کارشناس ندارد؛ می‌توانید مستقیم پرداخت را انجام دهید.
              </p>
            </div>
          ) : order.status === "AWAITING_QUOTE" ? (
            <p className="rounded-xl bg-amber-50 dark:bg-amber-500/10 px-3 py-2 text-xs leading-6 text-amber-800">
              درخواست شما در صف بررسی است. پس از قیمت‌گذاری توسط کارشناس، پیش‌فاکتور در همین صفحه
              نمایش داده می‌شود.
            </p>
          ) : (
            <div className="space-y-2 text-xs text-[var(--text-primary)]">
              <div className="flex justify-between rounded-xl bg-[var(--glass-soft-bg)] px-3 py-2">
                <span>هزینه طراحی (تعیین‌شده توسط کارشناس)</span>
                <span className="font-bold">{toman(order.quotedDesignPrice)}</span>
              </div>
              {order.hostingPlanName && (
                <div className="flex justify-between rounded-xl bg-[var(--glass-soft-bg)] px-3 py-2">
                  <span>هزینه سرور ({order.hostingPlanName})</span>
                  <span className="font-bold">{toman(order.hostingPrice)}</span>
                </div>
              )}
              {order.hostingPlanName && !!order.deploymentFee && (
                <div className="flex justify-between rounded-xl bg-[var(--glass-soft-bg)] px-3 py-2">
                  <span>هزینه دیپلوی</span>
                  <span className="font-bold">{toman(order.deploymentFee)}</span>
                </div>
              )}
              {!order.hostingPlanName && (
                <p className="rounded-xl bg-[var(--bg-sunken)] bg-[var(--surface-2)]/60 px-3 py-2 leading-6 text-[var(--text-secondary)]">
                  شما گزینه‌ی «سرور و دیپلوی نمی‌خواهم» را انتخاب کرده‌اید — فقط فایل سایت پس از
                  آماده‌سازی به شما تحویل داده می‌شود.
                </p>
              )}
              <div className="flex justify-between rounded-xl brand-gradient px-3 py-2 text-[var(--text-invert)]">
                <span>مبلغ قابل پرداخت</span>
                <span className="font-bold">{toman(order.totalPrice)}</span>
              </div>
              {order.discountAmount > 0 && (
                <p className="text-[11px] text-emerald-600 dark:text-emerald-400">
                  {toman(order.discountAmount)} تخفیف روی این سفارش اعمال شده است.
                </p>
              )}
              {["QUOTED", "APPROVED_BY_CUSTOMER"].includes(order.status) && (
                <ApplyDiscountCodeForm orderId={order.id} alreadyApplied={!!order.appliedDiscountCodeId} />
              )}
              {order.adminNote && (
                <p className="rounded-xl bg-[var(--bg-sunken)] bg-[var(--surface-2)]/60 px-3 py-2 leading-6 text-[var(--text-secondary)]">
                  یادداشت کارشناس: {order.adminNote}
                </p>
              )}
            </div>
          )}

          {order.status === "QUOTED" && (
            <form action={approveQuoteAction}>
              <input type="hidden" name="orderId" value={order.id} />
              <button type="submit" className="btn btn-primary w-full">
                تایید پیش‌فاکتور
              </button>
            </form>
          )}

          {order.status === "APPROVED_BY_CUSTOMER" && (
            <ContractGate
              orderId={order.id}
              totalPrice={order.totalPrice ?? 0}
              contractText={settings.contractText}
              accepted={!!order.contractAcceptedAt}
              paymentError={paymentError}
            />
          )}

          {["PAID", "IN_PROGRESS", "DEPLOYED", "DELIVERED"].includes(order.status) && !canDownload && (
            <p className="rounded-xl bg-emerald-50 dark:bg-emerald-500/10 px-3 py-2 text-xs leading-6 text-emerald-700 dark:text-emerald-300">
              پرداخت با موفقیت انجام شده است. تیم اجرا در حال آماده‌سازی سایت شماست.
            </p>
          )}

          <Link href="/account" className="btn btn-ghost w-full">
            بازگشت به پنل
          </Link>
        </aside>
      </div>
    </div>
  );
}
