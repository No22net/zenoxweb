import { desc, eq } from "drizzle-orm";
import { redirect } from "next/navigation";
import { db } from "@/db";
import { orders, paymentProviderSettings, transactions, users } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { savePaymentProviderAction, setDefaultPaymentProviderAction } from "@/app/actions/admin";
import { listAllProviderDefinitions } from "@/lib/payment";
import { faDate, toman } from "@/lib/format";
import FeedbackForm from "@/components/admin/FeedbackForm";

export const dynamic = "force-dynamic";

type ZarinpalConfig = { merchantId?: string; terminalId?: string };

export default async function AdminPaymentsPage() {
  const me = await getCurrentUser();
  if (!me || me.role !== "OWNER") redirect("/admin");

  const definitions = listAllProviderDefinitions();
  const settingsRows = await db.select().from(paymentProviderSettings);
  const settingsByKey = new Map(settingsRows.map((r) => [r.id, r]));

  const anyEnabledAndConfigured = settingsRows.some((r) => {
    const cfg = (r.config as ZarinpalConfig) ?? {};
    if (!r.isEnabled) return false;
    if (r.id === "ZARINPAL") return Boolean(cfg.merchantId?.trim() || process.env.ZARINPAL_MERCHANT_ID);
    if (r.id === "SAMAN_SEP") return Boolean(cfg.terminalId?.trim() || process.env.SEP_TERMINAL_ID);
    return true; // TEST
  });

  const txRows = await db
    .select({ tx: transactions, customer: users.name, orderId: orders.id })
    .from(transactions)
    .innerJoin(orders, eq(transactions.orderId, orders.id))
    .innerJoin(users, eq(orders.customerId, users.id))
    .orderBy(desc(transactions.createdAt))
    .limit(50);

  return (
    <div className="space-y-4">
      <div className="glass card p-6">
        <h1 className="text-xl font-black text-[var(--text-primary)]">تنظیمات مالی و درگاه‌های پرداخت</h1>
        <p className="mt-1 text-xs text-[var(--text-secondary)]">این بخش فقط برای مالک قابل دسترسی است.</p>
        <p className="mt-3 rounded-xl bg-[var(--glass-soft-bg)] px-3 py-2 text-xs text-[var(--text-secondary)]">
          کلیدهای سرویس‌های دیگر (ایمیل، پیامک، هوش مصنوعی) به «مرکز اتصالات و API» منتقل شده‌اند:
          <a href="/admin/connections" className="mr-1 font-bold text-[var(--brand)] underline">/admin/connections</a>
        </p>
        {!anyEnabledAndConfigured && (
          <p className="mt-3 rounded-xl bg-rose-50 dark:bg-rose-500/10 px-3 py-2 text-xs font-bold text-rose-700 dark:text-rose-300">
            هیچ درگاه فعال و پیکربندی‌شده‌ای وجود ندارد — سایت در حالت «پرداخت غیرفعال» است و
            مشتریان نمی‌توانند پرداخت کنند.
          </p>
        )}
      </div>

      <div className="grid gap-4 @3xl:grid-cols-2">
        {definitions.map((def) => {
          const row = settingsByKey.get(def.key);
          const config = (row?.config as ZarinpalConfig) ?? {};
          const needsMerchantId = def.key === "ZARINPAL";
          const needsTerminalId = def.key === "SAMAN_SEP";
          const envFallback =
            (def.key === "ZARINPAL" && Boolean(process.env.ZARINPAL_MERCHANT_ID)) ||
            (def.key === "SAMAN_SEP" && Boolean(process.env.SEP_TERMINAL_ID));
          const isConfigured =
            (!needsMerchantId && !needsTerminalId) ||
            (needsMerchantId && Boolean(config.merchantId?.trim() || envFallback)) ||
            (needsTerminalId && Boolean(config.terminalId?.trim() || envFallback));
          return (
            <div key={def.key} className="glass card space-y-3 p-6">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold text-[var(--text-primary)]">{def.label}</h2>
                {row?.isDefault && (
                  <span className="rounded-full bg-indigo-100 dark:bg-indigo-500/15 px-2 py-0.5 text-[11px] font-bold text-[var(--brand)]">
                    پیش‌فرض
                  </span>
                )}
              </div>

              <FeedbackForm action={savePaymentProviderAction} label="ذخیره تنظیمات درگاه" className="space-y-3">
                <input type="hidden" name="providerKey" value={def.key} />
                {needsMerchantId && (
                  <div>
                    <label className="label">Merchant ID زرین‌پال</label>
                    <input
                      name="merchantId"
                      className="input"
                      defaultValue={config.merchantId ?? ""}
                      placeholder="مثلا xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx"
                    />
                  </div>
                )}
                {needsTerminalId && (
                  <div>
                    <label className="label">کد ترمینال سپ (Terminal ID)</label>
                    <input
                      name="terminalId"
                      className="input"
                      dir="ltr"
                      defaultValue={config.terminalId ?? ""}
                      placeholder="مثلا 12345678"
                    />
                    <p className="mt-1 text-[11px] text-[var(--text-tertiary)]">
                      کد ترمینال ۸ رقمی درگاه سامان سپ (از پنل سپ یا بانک). اگر این‌جا خالی بماند و
                      متغیر SEP_TERMINAL_ID در .env تنظیم شده باشد، از همان استفاده می‌شود.
                    </p>
                  </div>
                )}
                <label className="flex items-center gap-2 text-xs">
                  <input type="checkbox" name="isEnabled" defaultChecked={row?.isEnabled ?? false} />
                  فعال باشد
                </label>
                <label className="flex items-center gap-2 text-xs">
                  <input
                    type="checkbox"
                    name="allowCustomerChoice"
                    defaultChecked={row?.allowCustomerChoice ?? false}
                  />
                  در صفحه پرداخت به مشتری اجازه‌ی انتخاب این درگاه داده شود
                </label>
                {needsMerchantId && !isConfigured && (
                  <p className="text-[11px] text-amber-700 dark:text-amber-300">
                    تا وقتی Merchant ID تنظیم نشود، این درگاه حتی اگر «فعال» باشد قابل استفاده نیست.
                  </p>
                )}
                {needsTerminalId && !isConfigured && (
                  <p className="text-[11px] text-amber-700 dark:text-amber-300">
                    تا وقتی Terminal ID تنظیم نشود، این درگاه حتی اگر «فعال» باشد قابل استفاده نیست.
                  </p>
                )}
                <button type="submit" className="btn btn-primary w-full">
                  ذخیره
                </button>
              </FeedbackForm>

              {row?.isEnabled && isConfigured && !row?.isDefault && (
                <FeedbackForm action={setDefaultPaymentProviderAction} label="انتخاب درگاه پیش‌فرض" quiet>
                  <input type="hidden" name="providerKey" value={def.key} />
                  <button type="submit" className="btn btn-ghost w-full">
                    انتخاب به‌عنوان درگاه پیش‌فرض
                  </button>
                </FeedbackForm>
              )}
            </div>
          );
        })}
      </div>

      <section className="glass card overflow-x-auto p-6">
        <h2 className="mb-3 text-sm font-bold text-[var(--text-primary)]">تراکنش‌ها</h2>
        <table className="data w-full min-w-[680px] table-cards">
          <thead>
            <tr>
              <th>مشتری</th>
              <th>درگاه</th>
              <th>مبلغ</th>
              <th>وضعیت</th>
              <th>کد رهگیری</th>
              <th>تاریخ</th>
            </tr>
          </thead>
          <tbody>
            {txRows.map((r) => (
              <tr key={r.tx.id}>
                <td className="font-bold text-[var(--text-primary)]" data-label="مشتری">{r.customer}</td>
                <td data-label="درگاه">{r.tx.gateway}</td>
                <td data-label="مبلغ">{toman(r.tx.amount)}</td>
                <td className={r.tx.status === "SUCCESS" ? "text-emerald-600" : "text-[var(--text-tertiary)]"} data-label="وضعیت">
                  {r.tx.status}
                </td>
                <td data-label="کد رهگیری">{r.tx.refId ?? "—"}</td>
                <td data-label="تاریخ">{faDate(r.tx.createdAt)}</td>
              </tr>
            ))}
            {txRows.length === 0 && (
              <tr>
                <td colSpan={6} className="text-xs text-[var(--text-tertiary)]">
                  تراکنشی ثبت نشده است.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </section>
    </div>
  );
}
