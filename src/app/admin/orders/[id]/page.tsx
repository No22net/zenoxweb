import { asc, eq } from "drizzle-orm";
import { notFound, redirect } from "next/navigation";
import Link from "next/link";
import { db } from "@/db";
import {
  addonServices,
  orderAddonServices,
  orderEvents,
  orders,
  seoMilestones,
  seoProjects,
  seoReports,
  telegramBots,
  templates,
  transactions,
  users,
} from "@/db/schema";
import { quoteOrderAction, updateOrderStatusAction } from "@/app/actions/admin";
import { getCurrentUser } from "@/lib/auth";
import { hasAdminPermission } from "@/lib/permissions";
import { ORDER_STATUS_LABELS, faDateTime, statusColor, toman } from "@/lib/format";
import { getSettings, resolveCheckIcon, resolveCrossIcon } from "@/lib/settings";
import Icon from "@/components/Icon";
import DeliverableUploader from "@/components/DeliverableUploader";
import OrderStatusStepper from "@/components/OrderStatusStepper";
import OrderTimeline from "@/components/OrderTimeline";
import SeoProjectPanel from "@/components/SeoProjectPanel";
import FeedbackForm from "@/components/admin/FeedbackForm";

export const dynamic = "force-dynamic";

type Params = Promise<{ id: string }>;

export default async function AdminOrderDetail({ params }: { params: Params }) {
  const me = await getCurrentUser();
  if (!me || !hasAdminPermission(me, "orders")) redirect("/admin");
  const { id } = await params;
  const [rows, txs, events, settings, selectedAddonRows] = await Promise.all([
    db
      .select({ order: orders, template: templates, bot: telegramBots, customer: users })
      .from(orders)
      .leftJoin(templates, eq(orders.templateId, templates.id))
      .leftJoin(telegramBots, eq(orders.telegramBotId, telegramBots.id))
      .innerJoin(users, eq(orders.customerId, users.id))
      .where(eq(orders.id, id))
      .limit(1),
    db.select().from(transactions).where(eq(transactions.orderId, id)),
    db.select().from(orderEvents).where(eq(orderEvents.orderId, id)).orderBy(asc(orderEvents.createdAt)),
    getSettings(),
    db
      .select({ addon: orderAddonServices, isSeoService: addonServices.isSeoService })
      .from(orderAddonServices)
      .leftJoin(addonServices, eq(orderAddonServices.addonServiceId, addonServices.id))
      .where(eq(orderAddonServices.orderId, id)),
  ]);

  const row = rows[0];
  if (!row) notFound();
  const { order, template, bot, customer } = row;
  const selectedAddons = selectedAddonRows.map((r) => r.addon);
  // ردیف خدمت سئوی این سفارش (اگر وجود داشته باشد) — یک سفارش نباید بیش
  // از یک خدمت سئو داشته باشد، ولی حتی اگر داشت فقط اولی در نظر گرفته می‌شود
  const seoAddonRow = selectedAddonRows.find((r) => r.isSeoService);

  const [seoProjectRows, seoMilestoneRows, seoReportRows] = seoAddonRow
    ? await Promise.all([
        db.select().from(seoProjects).where(eq(seoProjects.orderAddonServiceId, seoAddonRow.addon.id)).limit(1),
        db
          .select({ milestone: seoMilestones })
          .from(seoMilestones)
          .innerJoin(seoProjects, eq(seoMilestones.seoProjectId, seoProjects.id))
          .where(eq(seoProjects.orderAddonServiceId, seoAddonRow.addon.id))
          .orderBy(asc(seoMilestones.sortOrder)),
        db
          .select({ report: seoReports })
          .from(seoReports)
          .innerJoin(seoProjects, eq(seoReports.seoProjectId, seoProjects.id))
          .where(eq(seoProjects.orderAddonServiceId, seoAddonRow.addon.id))
          .orderBy(asc(seoReports.createdAt)),
      ])
    : [[], [], []];
  const seoProject = seoProjectRows[0] ?? null;
  const seoMilestoneList = seoMilestoneRows.map((r) => r.milestone);
  const seoReportList = seoReportRows.map((r) => r.report);

  const isDeploymentOnly = order.productType === "DEPLOYMENT_ONLY";
  // از این پس سفارش‌های TEMPLATE/TELEGRAM_BOT هم بدون تایید ادمین و
  // به‌صورت خودکار قیمت‌گذاری می‌شوند (مثل DEPLOYMENT_ONLY که از قبل چنین
  // بود)؛ فرم «صدور پیش‌فاکتور» فقط برای سفارش‌های خیلی قدیمی که هنوز در
  // مرحله‌ی AWAITING_QUOTE مانده‌اند (پیش از این تغییر ثبت شده‌اند) نمایش
  // داده می‌شود.
  const isAutoPriced = order.status !== "AWAITING_QUOTE";
  const productTitle = isDeploymentOnly ? "سرویس دیپلوی" : order.productType === "TELEGRAM_BOT" ? bot?.title : template?.title;
  const checkIcon = resolveCheckIcon(settings);
  const crossIcon = resolveCrossIcon(settings);

  return (
    <div className="space-y-4">
      <div className="glass card flex flex-wrap items-center justify-between gap-3 p-6">
        <div>
          <h1 className="text-xl font-black text-[var(--text-primary)]">سفارش {productTitle ?? "—"}</h1>
          <p className="mt-1 text-xs text-[var(--text-tertiary)]">
            کد: {order.id.slice(0, 8)} — ثبت: {faDateTime(order.createdAt)}
          </p>
        </div>
        <span className={`rounded-full border px-3 py-1 text-xs ${statusColor(order.status)}`}>
          {ORDER_STATUS_LABELS[order.status]}
        </span>
      </div>

      <div className="grid gap-4 @4xl:grid-cols-2">
        <section className="glass card space-y-3 p-6 text-xs text-[var(--text-secondary)]">
          <h2 className="text-sm font-bold text-[var(--text-primary)]">اطلاعات مشتری و درخواست</h2>
          <p><b>مشتری:</b> {customer.name}</p>
          <p className="flex items-center gap-1.5">
            <b>موبایل:</b> {customer.phone}
            <Icon src={customer.phoneVerified ? checkIcon : crossIcon} size={13} />
          </p>
          <p className="flex items-center gap-1.5">
            <b>ایمیل:</b> {customer.email}
            <Icon src={customer.emailVerified ? checkIcon : crossIcon} size={13} />
          </p>
          {isDeploymentOnly ? (
            <>
              <p>
                <b>میزبانی:</b>{" "}
                {order.serverChoice === "OURS"
                  ? `میزبانی ما${order.serverName ? ` — ${order.serverName}` : ""}`
                  : "سرور/هاست خود مشتری"}
              </p>
              {order.serverChoice === "CUSTOMER_OWN" && order.customerServerNotes && (
                <p className="leading-7"><b>اطلاعات سرور مشتری:</b> {order.customerServerNotes}</p>
              )}
              {order.customerProjectFileName ? (
                <div className="rounded-xl bg-sky-50 dark:bg-sky-500/10 px-3 py-2 leading-6 text-sky-800 dark:text-sky-300">
                  <p>فایل پروژه‌ی مشتری آپلود شده: {order.customerProjectFileName}</p>
                  <a
                    href={`/admin/orders/${order.id}/download-project`}
                    className="btn btn-primary mt-2 inline-flex !py-1.5 !px-4 text-xs"
                  >
                    دانلود فایل پروژه برای دیپلوی
                  </a>
                </div>
              ) : (
                <p className="rounded-xl bg-amber-50 dark:bg-amber-500/10 px-3 py-2 leading-6 text-amber-800">
                  مشتری هنوز فایل پروژه را آپلود نکرده است.
                </p>
              )}
            </>
          ) : (
            order.hostingPlanName ? (
              <p><b>میزبانی:</b> {order.hostingPlanName} — {toman(order.hostingPrice)}</p>
            ) : (
              <p className="rounded-xl bg-[var(--bg-sunken)] bg-[var(--surface-2)]/60 px-3 py-2 leading-6 text-[var(--text-secondary)]">
                مشتری سرور و دیپلوی نمی‌خواهد — فقط فایل سایت تحویل داده می‌شود.
              </p>
            )
          )}
          <p className="leading-7"><b>{isDeploymentOnly ? "توضیحات:" : "سفارشی‌سازی:"}</b> {order.customizationNotes || "—"}</p>
          {selectedAddons.length > 0 && (
            <div>
              <b>خدمات اضافه‌ی انتخاب‌شده:</b>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {selectedAddons.map((a) => (
                  <span key={a.id} className="rounded-full bg-[var(--brand-soft)] px-2.5 py-1 text-[11px] font-bold text-[var(--brand)]">
                    {a.title} — {toman(a.price)}
                  </span>
                ))}
              </div>
            </div>
          )}
          {order.paymentRefId && <p><b>کد رهگیری:</b> {order.paymentRefId}</p>}
          {order.status === "APPROVED_BY_CUSTOMER" && (
            <p>
              <b>وضعیت قرارداد:</b>{" "}
              {order.contractAcceptedAt ? (
                <span className="text-emerald-700 dark:text-emerald-300">تایید شده — {faDateTime(order.contractAcceptedAt)}</span>
              ) : (
                <span className="text-amber-700 dark:text-amber-300">هنوز تایید نشده (منتظر مشتری)</span>
              )}
            </p>
          )}
          {order.productType === "TEMPLATE" && template && (
            <Link href={`/templates/${template.slug}`} className="text-[var(--brand)]">
              مشاهده قالب در سایت
            </Link>
          )}
          {order.productType === "TELEGRAM_BOT" && bot && (
            <Link href={`/telegram-bots/${bot.slug}`} className="text-[var(--brand)]">
              مشاهده ربات در سایت
            </Link>
          )}
        </section>

        {seoAddonRow && (
          <SeoProjectPanel
            orderId={order.id}
            orderAddonServiceId={seoAddonRow.addon.id}
            customerId={order.customerId}
            project={seoProject}
            milestones={seoMilestoneList}
            reports={seoReportList}
          />
        )}

        {isAutoPriced ? (
          <section className="glass card space-y-3 p-6">
            <h2 className="text-sm font-bold text-[var(--text-primary)]">هزینه سفارش</h2>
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
              {order.hostingPrice > 0 && (order.serverChoice === "OURS" || !isDeploymentOnly) && (
                <div className="flex justify-between rounded-xl bg-[var(--glass-soft-bg)] px-3 py-2">
                  <span>{isDeploymentOnly ? `هزینه سرور سالیانه${order.serverName ? ` (${order.serverName})` : ""}` : "هزینه سرور"}</span>
                  <span className="font-bold">{toman(order.hostingPrice)}</span>
                </div>
              )}
              {order.addonServicesTotal > 0 && (
                <div className="flex justify-between rounded-xl bg-[var(--glass-soft-bg)] px-3 py-2">
                  <span>خدمات اضافه</span>
                  <span className="font-bold">{toman(order.addonServicesTotal)}</span>
                </div>
              )}
              <div className="flex justify-between rounded-xl brand-gradient px-3 py-2 text-[var(--text-invert)]">
                <span>مبلغ کل</span>
                <span className="font-bold">{toman(order.totalPrice)}</span>
              </div>
            </div>
            <p className="text-[11px] leading-6 text-[var(--text-tertiary)]">
              این سفارش بدون نیاز به بررسی کارشناس ثبت شده و قیمت آن مطابق تنظیمات سایت به‌صورت خودکار محاسبه شده است.
            </p>
          </section>
        ) : (
          <section className="glass card space-y-3 p-6">
            <h2 className="text-sm font-bold text-[var(--text-primary)]">صدور / ویرایش پیش‌فاکتور</h2>
            <FeedbackForm action={quoteOrderAction} label="ثبت پیش‌فاکتور" className="space-y-3">
              <input type="hidden" name="id" value={order.id} />
              <div>
                <label className="label">هزینه طراحی (تومان)</label>
                <input
                  name="quotedDesignPrice"
                  className="input"
                  defaultValue={order.quotedDesignPrice ?? template?.basePrice ?? bot?.basePrice ?? 0}
                  inputMode="numeric"
                />
              </div>
              {order.hostingPrice > 0 ? (
                <div>
                  <label className="label">هزینه دیپلوی روی سرور (تومان)</label>
                  <input
                    name="deploymentFee"
                    className="input"
                    defaultValue={order.deploymentFee ?? 0}
                    inputMode="numeric"
                    placeholder="مثلا: ۳۰۰,۰۰۰"
                  />
                  <p className="mt-1 text-[11px] text-[var(--text-tertiary)]">
                    هزینه‌ی راه‌اندازی و دیپلوی سایت روی سرور — جدا از هزینه‌ی ماهانه‌ی خود سرور
                    ({toman(order.hostingPrice)})، برای هر سفارش می‌توانید مبلغ متفاوتی تعیین کنید.
                  </p>
                </div>
              ) : (
                <p className="rounded-xl bg-[var(--bg-sunken)] bg-[var(--surface-2)]/60 px-3 py-2 text-[11px] leading-6 text-[var(--text-secondary)]">
                  مشتری از سبد خرید گزینه‌ی «سرور و دیپلوی نمی‌خواهم» را انتخاب کرده؛ هزینه‌ی سرور و
                  دیپلوی از او دریافت نمی‌شود و فقط هزینه‌ی طراحی محاسبه می‌شود.
                </p>
              )}
              <div>
                <label className="label">یادداشت برای مشتری</label>
                <textarea
                  name="adminNote"
                  className="input min-h-24"
                  defaultValue={order.adminNote ?? ""}
                  placeholder="مثلا: بابت افزودن پنل مدیریت محصول ۵۰۰,۰۰۰ تومان اضافه شده است."
                />
              </div>                <p className="rounded-xl bg-[var(--bg-sunken)] bg-[var(--surface-2)]/60 px-3 py-2 text-[11px] text-[var(--text-secondary)]">
                  {order.hostingPrice > 0
                    ? `مبلغ نهایی = هزینه طراحی + هزینه سرور (${toman(order.hostingPrice)}) + هزینه دیپلوی${order.addonServicesTotal > 0 ? ` + خدمات اضافه (${toman(order.addonServicesTotal)})` : ""}`
                    : `مبلغ نهایی = فقط هزینه طراحی (بدون سرور/دیپلوی)${order.addonServicesTotal > 0 ? ` + خدمات اضافه (${toman(order.addonServicesTotal)})` : ""}`}
                </p>
              <button type="submit" className="btn btn-primary w-full">
                ثبت و ارسال پیش‌فاکتور
              </button>
            </FeedbackForm>
          </section>
        )}

        <section className="glass card space-y-4 p-6">
          <h2 className="text-sm font-bold text-[var(--text-primary)]">مرحله کنونی سفارش</h2>
          <OrderStatusStepper orderId={order.id} status={order.status} />
          <FeedbackForm action={updateOrderStatusAction} label="ثبت وضعیت سفارش" className="space-y-3 border-t border-[var(--border-subtle-soft)] pt-4">
            <input type="hidden" name="id" value={order.id} />
            <input type="hidden" name="status" value={order.status} />
            <div>
              <label className="label">دامنه</label>
              <input name="domain" className="input" defaultValue={order.domain ?? ""} placeholder="example.ir" />
            </div>
            <div>
              <label className="label">اطلاعات سرور / پورت</label>
              <input name="serverInfo" className="input" defaultValue={order.serverInfo ?? ""} placeholder="srv-01 :3002" />
            </div>
            <button type="submit" className="btn btn-ghost w-full">
              ذخیره دامنه و اطلاعات سرور
            </button>
          </FeedbackForm>
        </section>

        <section className="glass card space-y-3 p-6">
          <h2 className="text-sm font-bold text-[var(--text-primary)]">فایل نهایی تحویل به مشتری</h2>
          {order.deliverableFileName && (
            <p className="rounded-xl bg-emerald-50 dark:bg-emerald-500/10 px-3 py-2 text-[11px] text-emerald-700 dark:text-emerald-300">
              فایل فعلی: {order.deliverableFileName}
              {order.deliverableUploadedAt && ` — آپلود در ${faDateTime(order.deliverableUploadedAt)}`}
            </p>
          )}
          <DeliverableUploader orderId={order.id} />
          <p className="text-[11px] leading-6 text-[var(--text-tertiary)]">
            پس از آپلود، مشتری می‌تواند این فایل را از پنل کاربری خود دانلود کند. فایل فقط برای
            مشتری همین سفارش قابل‌دسترسی است.
          </p>
        </section>

        <section className="glass card p-6 @4xl:col-span-2">
          <h2 className="mb-3 text-sm font-bold text-[var(--text-primary)]">تراکنش‌ها</h2>
          <div className="space-y-2">
            {txs.map((t) => (
              <div key={t.id} className="flex items-center justify-between rounded-xl bg-[var(--glass-soft-bg)] px-3 py-2 text-xs">
                <span>{t.gateway}</span>
                <span>{toman(t.amount)}</span>
                <span className={t.status === "SUCCESS" ? "text-emerald-600" : "text-[var(--text-tertiary)]"}>
                  {t.status}
                </span>
                <span className="text-[11px] text-[var(--text-tertiary)] dark:text-[var(--text-tertiary)]">{t.refId ?? "—"}</span>
              </div>
            ))}
            {txs.length === 0 && <p className="text-xs text-[var(--text-tertiary)]">تراکنشی ثبت نشده است.</p>}
          </div>
        </section>

        <section className="glass card p-6 @4xl:col-span-2">
          <h2 className="mb-3 text-sm font-bold text-[var(--text-primary)]">تاریخچه فعالیت سفارش</h2>
          <OrderTimeline events={events} />
        </section>
      </div>
    </div>
  );
}
