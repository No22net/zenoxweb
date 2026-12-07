import Link from "next/link";
import { requireSupportAgent } from "@/lib/auth";
import { listInvoices, listContracts } from "@/lib/queries-v2";
import LivePoller from "@/components/LivePoller";
import { num } from "@/lib/format";

export const dynamic = "force-dynamic";

export const metadata = { title: "فاکتور و قرارداد | پنل پشتیبانی" };

/**
 * فاکتور و قرارداد پنل پشتیبانی — بازنویسی نسخه ۲.۵ با سیستم طراحی فعلی
 * (قبلاً با کلاس‌های پوسته‌ی قدیمی badge-ok/bg-card/text-label که در Tailwind
 * v4 موجود نیستند نوشته شده بود و بدون استایل رندر می‌شد) + LivePoller.
 */
const invoiceStatus: Record<string, string> = {
  UNPAID: "در انتظار پرداخت",
  PAID: "پرداخت‌شده",
  CANCELED: "لغو‌شده",
};

function StatusBadge({ tone, children }: { tone: "ok" | "muted" | "danger"; children: React.ReactNode }) {
  const style =
    tone === "ok"
      ? "bg-emerald-100 text-emerald-700 border-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-300 dark:border-emerald-500/30"
      : tone === "danger"
        ? "bg-rose-100 text-rose-700 border-rose-200 dark:bg-rose-500/10 dark:text-rose-300 dark:border-rose-500/30"
        : "bg-[var(--surface-2)] text-[var(--text-secondary)] border-transparent";
  return <span className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${style}`}>{children}</span>;
}

export default async function SupportBillingPage() {
  await requireSupportAgent();
  const [invoices, contracts] = await Promise.all([listInvoices(), listContracts()]);

  return (
    <div className="space-y-10">
      <LivePoller intervalMs={15_000} />

      <header>
        <p className="eyebrow">پشتیبانی</p>
        <h1 className="display mt-1 text-2xl text-[var(--text-primary)]">فاکتور و قرارداد</h1>
        <p className="mt-2 text-sm text-[var(--text-secondary)]">
          ثبت و ویرایش قرارداد و قسط از بخش {' '}
          <Link href="/support/contracts" className="text-[var(--brand)] underline">
            قراردادها
          </Link>{' '}
          انجام می‌شود؛ اینجا وضعیت فاکتورها و قراردادها را یکجا می‌بینید.
        </p>
      </header>

      <section className="space-y-3">
        <h2 className="text-sm font-black text-[var(--text-primary)]">فاکتورها ({num(invoices.length)})</h2>
        {invoices.length === 0 ? (
          <p className="glass card rounded-lg border-dashed p-6 text-center text-sm text-[var(--text-secondary)]">
            فاکتوری صادر نشده است.
          </p>
        ) : (
          <div className="glass card overflow-x-auto p-6">
            <table className="data w-full min-w-[720px] table-cards">
              <thead>
                <tr>
                  <th>عنوان</th>
                  <th>مشتری</th>
                  <th>مبلغ</th>
                  <th>وضعیت</th>
                  <th>لینک پرداخت</th>
                </tr>
              </thead>
              <tbody>
                {invoices.map((inv) => (
                  <tr key={inv.id}>
                    <td className="font-bold text-[var(--text-primary)]" data-label="عنوان">{inv.title}</td>
                    <td data-label="مشتری">{inv.customerName || "—"}</td>
                    <td data-label="مبلغ">{num(inv.amount)} تومان</td>
                    <td data-label="وضعیت">
                      <StatusBadge tone={inv.status === "PAID" ? "ok" : inv.status === "CANCELED" ? "danger" : "muted"}>
                        {invoiceStatus[inv.status] ?? inv.status}
                      </StatusBadge>
                    </td>
                    <td data-label="لینک پرداخت">
                      <a href={`/pay/${inv.token}`} className="font-bold text-[var(--brand)] hover:underline" dir="ltr">
                        /pay/{inv.token.slice(0, 8)}…
                      </a>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="space-y-3">
        <h2 className="text-sm font-black text-[var(--text-primary)]">قراردادها ({num(contracts.length)})</h2>
        {contracts.length === 0 ? (
          <p className="glass card rounded-lg border-dashed p-6 text-center text-sm text-[var(--text-secondary)]">
            قراردادی ثبت نشده است.
          </p>
        ) : (
          <div className="glass card overflow-x-auto p-6">
            <table className="data w-full min-w-[640px] table-cards">
              <thead>
                <tr>
                  <th>عنوان</th>
                  <th>مشتری</th>
                  <th>وضعیت</th>
                  <th>لینک</th>
                </tr>
              </thead>
              <tbody>
                {contracts.map((ct) => (
                  <tr key={ct.id}>
                    <td className="font-bold text-[var(--text-primary)]" data-label="عنوان">{ct.title}</td>
                    <td data-label="مشتری">{ct.customerName || "—"}</td>
                    <td data-label="وضعیت">
                      <StatusBadge tone={ct.status === "APPROVED" ? "ok" : "muted"}>
                        {ct.status === "APPROVED" ? "تأیید شده" : "در انتظار تأیید"}
                      </StatusBadge>
                    </td>
                    <td data-label="لینک">
                      <a href={`/contract/${ct.token}`} className="font-bold text-[var(--brand)] hover:underline" dir="ltr">
                        /contract/{ct.token.slice(0, 8)}…
                      </a>
                    </td>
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
