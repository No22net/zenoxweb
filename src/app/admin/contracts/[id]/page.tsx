import type { Metadata } from "next";
import Link from "next/link";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { asc, eq, or } from "drizzle-orm";
import { db } from "@/db";
import { contractInstallments, contracts, crmCustomers, invoices, orders, users } from "@/db/schema";
import { getCurrentUser, canAccessContractWorkspace } from "@/lib/auth";
import { faDate, faDateTime, toman, helperNow } from "@/lib/format";
import {
  addInstallmentAction,
  cancelContractAction,
  deleteInstallmentAction,
  markFullyPaidAction,
  recordManualPaymentAction,
  sendContractLinksAction,
  setContractStatusAction,
  updateContractAction,
  updateInstallmentAction,
} from "@/app/actions/contracts";
import FeedbackForm from "@/components/admin/FeedbackForm";
import CopyButton from "@/components/CopyButton";

export const dynamic = "force-dynamic";

type Params = Promise<{ id: string }>;
type SearchParams = Promise<{ created?: string }>;

export const metadata: Metadata = { title: "مدیریت قرارداد | پنل ادمین" };

const STATUS: Record<string, { label: string; cls: string }> = {
  DRAFT: { label: "پیش‌نویس", cls: "bg-slate-100 text-slate-700 dark:bg-slate-500/15 dark:text-slate-300" },
  PENDING: { label: "در انتظار تایید مشتری", cls: "bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300" },
  APPROVED: { label: "تایید شده — در انتظار پرداخت", cls: "bg-sky-100 text-sky-700 dark:bg-sky-500/15 dark:text-sky-300" },
  PARTIALLY_PAID: { label: "در حال پرداخت اقساط", cls: "bg-indigo-100 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300" },
  PAID: { label: "تسویه شده", cls: "bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300" },
  IN_PROGRESS: { label: "در حال اجرا", cls: "bg-violet-100 text-violet-700 dark:bg-violet-500/15 dark:text-violet-300" },
  DELIVERED: { label: "تحویل شده", cls: "bg-green-100 text-green-700 dark:bg-green-500/15 dark:text-green-300" },
  CANCELED: { label: "لغو شده", cls: "bg-rose-100 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300" },
};

async function baseUrl(): Promise<string> {
  const env = process.env.NEXT_PUBLIC_SITE_URL;
  if (env) return env.replace(/\/$/, "");
  const h = await headers();
  return `${h.get("x-forwarded-proto") ?? "http"}://${h.get("host") ?? "localhost:3000"}`;
}

export default async function ContractDetailPage({
  params,
  searchParams,
  workspace,
}: {
  params: Params;
  searchParams: SearchParams;
  workspace?: "admin" | "support";
}) {
  const { id } = await params;
  const { created } = await searchParams;

  const me = await getCurrentUser();
  if (!me || !canAccessContractWorkspace(me)) redirect("/admin");
  const isSupport = workspace === "support" || me.role === "SUPPORT";
  const listHref = isSupport ? "/support/contracts" : "/admin/contracts";

  const rows = await db
    .select({ contract: contracts, customer: users })
    .from(contracts)
    .leftJoin(users, eq(contracts.userId, users.id))
    .where(eq(contracts.id, id))
    .limit(1);
  const row = rows[0];
  if (!row) notFound();
  const contract = row.contract;
  const isOwner = me.role === "OWNER";

  const [instRows, invRows, orderRows] = await Promise.all([
    db.select().from(contractInstallments).where(eq(contractInstallments.contractId, id)).orderBy(asc(contractInstallments.seq)),
    db
      .select({
        id: invoices.id,
        token: invoices.token,
        status: invoices.status,
        amount: invoices.amount,
        installmentId: invoices.installmentId,
        paidAt: invoices.paidAt,
      })
      .from(invoices)
      .where(eq(invoices.contractId, id)),
    contract.orderId
      ? db.select().from(orders).where(eq(orders.id, contract.orderId)).limit(1)
      : Promise.resolve([]),
  ]);
  const order = orderRows[0];

  // پیوند با CRM — پروفایل ۳۶۰ درجه مشتری در فضای کاری پشتیبانی
  const crmConditions = contract.customerPhone
    ? [eq(crmCustomers.phone, contract.customerPhone)]
    : [];
  if (contract.userId) crmConditions.push(eq(crmCustomers.linkedUserId, contract.userId));
  const crmRows = crmConditions.length
    ? await db
        .select({ id: crmCustomers.id })
        .from(crmCustomers)
        .where(crmConditions.length === 1 ? crmConditions[0] : or(...crmConditions))
        .limit(1)
    : [];
  const crmProfileId = crmRows[0]?.id;

  const origin = await baseUrl();
  const contractLink = `${origin}/contract/${contract.token}`;
  const st = STATUS[contract.status] ?? STATUS.DRAFT;
  const remaining = Math.max(0, contract.amount - contract.paidAmount);
  const pct = contract.amount > 0 ? Math.min(100, Math.round((contract.paidAmount / contract.amount) * 100)) : 0;
  const now = helperNow();
  const overdueCount = instRows.filter(
    (i) => i.status === "PENDING" && i.dueDate && new Date(i.dueDate).getTime() < now,
  ).length;

  return (
    <div className="space-y-4">
      {created === "nopdf" && (
        <div className="rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-xs font-bold text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
          قرارداد ثبت شد، اما فایل PDF آپلود نشد. از بخش «اطلاعات قرارداد» آن را اضافه کنید.
        </div>
      )}

      {/* ------------------------------ هدر ------------------------------ */}
      <div className="glass card space-y-4 p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <Link href={listHref} className="text-[11px] font-bold text-[var(--text-tertiary)] hover:text-[var(--brand)]">
              ← بازگشت به همه‌ی قراردادها
            </Link>
            <p className="mt-1 text-[11px] text-[var(--text-tertiary)]" dir="ltr">
              {contract.contractNo || contract.id}
            </p>
            <h1 className="mt-1 text-xl font-black text-[var(--text-primary)]">{contract.title}</h1>
            <p className="mt-1 text-xs text-[var(--text-secondary)]">
              {contract.customerName}
              {contract.customerPhone ? ` — ${contract.customerPhone}` : ""}
              {row.customer ? ` · حساب کاربری: ${row.customer.email}` : ""}
            </p>
            <p className="mt-0.5 text-[11px] text-[var(--text-tertiary)]">
              ثبت: {faDateTime(contract.createdAt)}
              {contract.approvedAt ? ` · تایید مشتری: ${faDateTime(contract.approvedAt)}` : ""}
            </p>
          </div>
          <span className={`rounded-full px-3 py-1 text-[11px] font-bold ${st.cls}`}>{st.label}</span>
        </div>

        {/* مبلغ و پیشرفت */}
        <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-sunken)] p-4">
          <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
            <span className="text-[var(--text-secondary)]">
              پرداخت‌شده <b className="text-[var(--text-primary)]">{toman(contract.paidAmount)}</b> از{" "}
              <b className="text-[var(--text-primary)]">{toman(contract.amount)}</b>
            </span>
            <span className={remaining > 0 ? "font-black text-amber-600" : "font-black text-emerald-600"}>
              {remaining > 0 ? `باقی‌مانده: ${toman(remaining)}` : "تسویه کامل ✅"}
            </span>
          </div>
          <div className="mt-2 h-2.5 overflow-hidden rounded-full bg-[var(--border-subtle)]">
            <div className={`h-full rounded-full ${pct >= 100 ? "bg-emerald-500" : "bg-[var(--brand)]"}`} style={{ width: `${pct}%` }} />
          </div>
          {overdueCount > 0 && (
            <p className="mt-2 text-[11px] font-bold text-rose-600">{overdueCount} قسط عقب‌افتاده دارد</p>
          )}
        </div>

        {/* لینک‌ها */}
        <div className="flex flex-wrap items-center gap-2">
          <CopyButton value={contractLink} label="کپی لینک قرارداد" />
          {crmProfileId && (
            <Link
              href={`/support/crm/customers/${crmProfileId}`}
              className="btn btn-ghost !px-3 !py-1.5 text-[11px]"
            >
              پروفایل CRM مشتری
            </Link>
          )}
          <a href={contractLink} target="_blank" rel="noreferrer" className="btn btn-ghost !px-3 !py-1.5 text-[11px]">
            باز کردن لینک تایید
          </a>
          {contract.pdfPath && (
            <a href={contract.pdfPath} target="_blank" rel="noreferrer" className="btn btn-ghost !px-3 !py-1.5 text-[11px]">
              دانلود PDF
            </a>
          )}
          <FeedbackForm
            action={sendContractLinksAction}
            label="ارسال پیامکی لینک‌ها"
            quiet
            className="inline"
          >
            <input type="hidden" name="contractId" value={contract.id} />
            <button type="submit" className="btn btn-primary !px-3 !py-1.5 text-[11px]">
              ارسال پیامکی لینک‌ها
            </button>
          </FeedbackForm>
          {order && (
            <Link href={`/admin/orders/${order.id}`} className="btn btn-ghost !px-3 !py-1.5 text-[11px]">
              سفارش اجرا ({order.status})
            </Link>
          )}
        </div>
      </div>

      {/* ------------------------- مدیریت پرداخت ------------------------- */}
      <div className="grid gap-4 @4xl:grid-cols-2">
        <section className="glass card space-y-3 p-6">
          <h2 className="text-sm font-black text-[var(--text-primary)]">مدیریت پرداخت</h2>
          <p className="text-[11px] leading-6 text-[var(--text-tertiary)]">
            پرداخت آنلاین از سمت مشتری خودکار ثبت می‌شود؛ این بخش برای پرداخت‌های کارت‌به‌کارت، نقدی یا تسویه
            نهایی است. ثبت پول فقط برای مالک سایت مجاز است.
          </p>

          {isOwner ? (
            <>
              <FeedbackForm action={recordManualPaymentAction} label="ثبت پرداخت دستی" quiet className="space-y-2">
                <input type="hidden" name="contractId" value={contract.id} />
                <div className="grid gap-2 @3xl:grid-cols-2">
                  <div>
                    <label className="label">قسط</label>
                    <select name="installmentId" className="input">
                      <option value="">اولین قسط باز</option>
                      {instRows
                        .filter((i) => i.status !== "WAIVED")
                        .map((i) => (
                          <option key={i.id} value={i.id}>
                            {i.title || `قسط ${i.seq}`} — باقی‌مانده {toman(Math.max(0, i.amount - i.paidAmount))}
                          </option>
                        ))}
                    </select>
                  </div>
                  <div>
                    <label className="label">مبلغ دریافتی (تومان)</label>
                    <input name="amount" className="input" inputMode="numeric" placeholder="10000000" required />
                  </div>
                </div>
                <div>
                  <label className="label">شرح پرداخت (کد پیگیری/بانک)</label>
                  <input name="note" className="input" placeholder="مثلا: کارت ۶۰۳۷-۹۹… — پیگیری 123456" />
                </div>
                <button type="submit" className="btn btn-primary w-full">
                  ثبت پرداخت
                </button>
              </FeedbackForm>

              <div className="grid gap-2 border-t border-[var(--border-subtle)] pt-3 @2xl:grid-cols-2">
                <FeedbackForm
                  action={markFullyPaidAction}
                  label="تسویه کامل قرارداد"
                  quiet
                  successMessage="قرارداد تسویه کامل شد."
                >
                  <input type="hidden" name="contractId" value={contract.id} />
                  <input type="hidden" name="note" value="تسویه کامل از پنل ادمین" />
                  <button type="submit" className="btn btn-primary w-full" disabled={remaining <= 0}>
                    {remaining > 0 ? `دریافت کامل (${toman(remaining)})` : "تسویه شده"}
                  </button>
                </FeedbackForm>
                <FeedbackForm action={cancelContractAction} label="لغو قرارداد" quiet>
                  <input type="hidden" name="contractId" value={contract.id} />
                  <button type="submit" className="btn btn-ghost w-full text-rose-600">
                    لغو قرارداد
                  </button>
                </FeedbackForm>
              </div>
            </>
          ) : (
            <p className="rounded border border-[var(--border-subtle)] bg-[var(--bg-sunken)] px-3 py-2 text-[11px] text-[var(--text-tertiary)]">
              عملیات پولی فقط برای مالک سایت در دسترس است.
            </p>
          )}
        </section>

        {/* وضعیت‌های جریان کار */}
        <section className="glass card space-y-3 p-6">
          <h2 className="text-sm font-black text-[var(--text-primary)]">جریان کار</h2>
          <div className="flex flex-wrap gap-2">
            {(["DRAFT", "PENDING", "APPROVED", "IN_PROGRESS", "DELIVERED"] as const).map((s) => (
              <FeedbackForm key={s} action={setContractStatusAction} label={`وضعیت ${STATUS[s].label}`} quiet>
                <input type="hidden" name="contractId" value={contract.id} />
                <input type="hidden" name="status" value={s} />
                <button
                  type="submit"
                  className={`btn !px-3 !py-1.5 text-[11px] ${contract.status === s ? "btn-primary" : "btn-ghost"}`}
                >
                  {STATUS[s].label}
                </button>
              </FeedbackForm>
            ))}
          </div>
          <p className="text-[11px] leading-6 text-[var(--text-tertiary)]">
            وضعیت‌های «در حال پرداخت»، «تسویه شده» و «لغو شده» به‌صورت خودکار از روی اقساط تعیین می‌شوند و این‌جا
            قابل انتخاب نیستند.
          </p>
          {contract.summary && (
            <div className="rounded border border-[var(--border-subtle)] bg-[var(--bg-sunken)] p-3">
              <p className="mb-1 text-[11px] font-black text-[var(--text-primary)]">خلاصه قرارداد</p>
              <p className="text-[11px] leading-6 text-[var(--text-secondary)]">{contract.summary}</p>
            </div>
          )}
        </section>
      </div>

      {/* ------------------------------ اقساط ------------------------------ */}
      <section className="glass card space-y-4 p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-black text-[var(--text-primary)]">اقساط و لینک‌های پرداخت</h2>
          <span className="text-[11px] text-[var(--text-tertiary)]">
            {instRows.filter((i) => i.status === "PAID").length} از {instRows.length} پرداخت‌شده
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="data w-full min-w-[980px] table-cards">
            <thead>
              <tr>
                <th>#</th>
                <th>شرح</th>
                <th>سررسید</th>
                <th>مبلغ</th>
                <th>پرداخت‌شده</th>
                <th>وضعیت</th>
                <th>لینک پرداخت</th>
                <th>ویرایش</th>
              </tr>
            </thead>
            <tbody>
              {instRows.map((inst) => {
                const inv = invRows.find((i) => i.installmentId === inst.id);
                const due = inst.dueDate ? new Date(inst.dueDate) : null;
                const overdue = inst.status === "PENDING" && due ? due.getTime() < now : false;
                const payLink = inv && inv.status === "UNPAID" ? `${origin}/pay/${inv.token}` : "";

                return (
                  <tr key={inst.id}>
                    <td className="text-[11px] text-[var(--text-tertiary)]" data-label="#">{inst.seq}</td>
                    <td className="text-xs font-bold text-[var(--text-primary)]" data-label="شرح">{inst.title}</td>
                    <td className={`text-[11px] ${overdue ? "font-bold text-rose-600" : "text-[var(--text-tertiary)]"}`} data-label="سررسید">
                      {due ? faDate(due) : "شناور"}
                    </td>
                    <td className="text-xs text-[var(--text-secondary)]" data-label="مبلغ">{toman(inst.amount)}</td>
                    <td className="text-xs text-[var(--text-secondary)]" data-label="پرداخت‌شده">
                      {toman(inst.paidAmount)}
                      {inst.payRef && <span className="block text-[10px] text-[var(--text-tertiary)]">{inst.payRef}</span>}
                    </td>
                    <td data-label="وضعیت">
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                          inst.status === "PAID"
                            ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300"
                            : inst.status === "WAIVED"
                              ? "bg-slate-100 text-slate-600 dark:bg-slate-500/15 dark:text-slate-300"
                              : overdue
                                ? "bg-rose-100 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300"
                                : "bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300"
                        }`}
                      >
                        {inst.status === "PAID" ? "پرداخت‌شده" : inst.status === "WAIVED" ? "بخشوده" : overdue ? "عقب‌افتاده" : "در انتظار"}
                      </span>
                      {inv?.paidAt && (
                        <span className="mt-0.5 block text-[10px] text-[var(--text-tertiary)]">{faDateTime(inv.paidAt)}</span>
                      )}
                    </td>
                    <td data-label="لینک پرداخت">
                      {payLink ? (
                        <div className="flex items-center gap-1">
                          <CopyButton value={payLink} label="کپی" />
                          <a href={payLink} target="_blank" rel="noreferrer" className="btn btn-ghost !px-2 !py-1.5 text-[10px]">
                            باز
                          </a>
                        </div>
                      ) : (
                        <span className="text-[10px] text-[var(--text-tertiary)]">—</span>
                      )}
                    </td>
                    <td data-label="ویرایش">
                      <FeedbackForm action={updateInstallmentAction} label="ذخیره قسط" quiet className="space-y-1">
                        <input type="hidden" name="id" value={inst.id} />
                        <input type="hidden" name="contractId" value={contract.id} />
                        <input name="title" className="input !py-1 text-[11px]" defaultValue={inst.title} placeholder="عنوان" />
                        <input
                          name="amount"
                          className="input !py-1 text-[11px]"
                          inputMode="numeric"
                          defaultValue={inst.amount}
                          placeholder="مبلغ"
                        />
                        <div className="flex gap-1">
                          {inst.status === "PAID" ? (
                            // قسط تسویه‌شده: فقط نمایش — انتخاب «در انتظار» اینجا
                            // نباید بتواند وضعیت را به عقب برگرداند.
                            <span className="rounded bg-emerald-100 px-2 py-1 text-[10px] font-bold text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
                              تسویه شده
                            </span>
                          ) : (
                            <select name="status" className="input !py-1 text-[10px]" defaultValue={inst.status}>
                              <option value="PENDING">در انتظار</option>
                              <option value="WAIVED">بخشوده</option>
                            </select>
                          )}
                        </div>
                        <div className="flex gap-1">
                          <button type="submit" className="btn btn-primary !px-2 !py-1 text-[10px]">
                            ذخیره
                          </button>
                        </div>
                      </FeedbackForm>
                      <FeedbackForm action={deleteInstallmentAction} label="حذف قسط" quiet className="mt-1">
                        <input type="hidden" name="id" value={inst.id} />
                        <input type="hidden" name="contractId" value={contract.id} />
                        <button type="submit" className="btn btn-ghost !px-2 !py-1 text-[10px] text-rose-600">
                          حذف قسط
                        </button>
                      </FeedbackForm>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* افزودن قسط */}
        <FeedbackForm action={addInstallmentAction} label="افزودن قسط" quiet className="grid gap-2 @3xl:grid-cols-4">
          <input type="hidden" name="contractId" value={contract.id} />
          <input name="title" className="input" placeholder="عنوان (مثلا قسط دوم)" />
          <input name="amount" className="input" inputMode="numeric" placeholder="مبلغ (تومان)" required />
          <input name="dueDate" type="date" className="input" />
          <button type="submit" className="btn btn-primary">
            افزودن قسط + ساخت لینک
          </button>
          <p className="text-[11px] text-[var(--text-tertiary)] @3xl:col-span-4">
            برای «قسط شناور» تاریخ را خالی بگذارید؛ بعداً از همین جدول قابل تعیین است.
          </p>
        </FeedbackForm>
      </section>

      {/* -------------------------- ویرایش قرارداد -------------------------- */}
      <section className="glass card space-y-3 p-6">
        <h2 className="text-sm font-black text-[var(--text-primary)]">اطلاعات قرارداد</h2>
        <FeedbackForm action={updateContractAction} label="ذخیره قرارداد" className="grid gap-3 @3xl:grid-cols-2">
          <input type="hidden" name="id" value={contract.id} />
          <div>
            <label className="label">عنوان</label>
            <input name="title" className="input" defaultValue={contract.title} required />
          </div>
          <div>
            <label className="label">شماره قرارداد</label>
            <input name="contractNo" className="input" dir="ltr" defaultValue={contract.contractNo} />
          </div>
          <div>
            <label className="label">مبلغ کل (تومان)</label>
            <input name="amount" className="input" inputMode="numeric" defaultValue={contract.amount} />
          </div>
          <div>
            <label className="label">تاریخ شروع</label>
            <input
              name="startDate"
              type="date"
              className="input"
              defaultValue={contract.startDate ? new Date(contract.startDate).toISOString().slice(0, 10) : ""}
            />
          </div>
          <div>
            <label className="label">نام مشتری</label>
            <input name="customerName" className="input" defaultValue={contract.customerName} />
          </div>
          <div>
            <label className="label">موبایل مشتری</label>
            <input name="customerPhone" className="input" dir="ltr" defaultValue={contract.customerPhone} />
          </div>
          <div className="@3xl:col-span-2">
            <label className="label">خلاصه قرارداد</label>
            <textarea name="summary" className="input min-h-20" defaultValue={contract.summary} />
          </div>
          <div className="@3xl:col-span-2">
            <label className="label">جایگزینی فایل PDF</label>
            <input name="pdf" type="file" accept="application/pdf,.pdf" className="input" />
          </div>
          <div className="@3xl:col-span-2">
            <button type="submit" className="btn btn-primary">
              ذخیره تغییرات
            </button>
          </div>
        </FeedbackForm>
      </section>
    </div>
  );
}
