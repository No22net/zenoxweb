import Link from "next/link";
import { listCustomersFiltered, listSavedSegments } from "@/lib/crm";
import { faDateTime, toFa, toman } from "@/lib/format";
import NewCustomerForm from "@/components/panels/crm/NewCustomerForm";
import SaveSegmentForm from "@/components/panels/crm/SaveSegmentForm";
import CrmTabs from "@/components/panels/CrmTabs";
import OpenCrmForm from "@/components/panels/crm/OpenCrmForm";

export const dynamic = "force-dynamic";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

function one(v: string | string[] | undefined): string {
  return Array.isArray(v) ? (v[0] ?? "") : (v ?? "");
}

const PAGE_SIZE = 20;

/** لیست مشتریان CRM — نمای مشترک پنل ادمین و پنل پشتیبانی (نسخه ۲.۰.۳). */
export default async function CrmCustomersView({
  searchParams,
  base,
}: {
  searchParams: SearchParams;
  base: "/admin/crm" | "/support/crm";
}) {
  const sp = await searchParams;

  const q = one(sp.q).trim();
  const tag = one(sp.tag);
  const page = Math.max(1, Number(one(sp.page) || "1") || 1);

  const [result, segments] = await Promise.all([
    listCustomersFiltered({ q: q || undefined, tag: tag || undefined, page, pageSize: PAGE_SIZE }),
    listSavedSegments("CUSTOMER"),
  ]);
  const totalPages = Math.max(1, Math.ceil(result.total / PAGE_SIZE));

  const baseParams = new URLSearchParams();
  if (q) baseParams.set("q", q);
  if (tag) baseParams.set("tag", tag);
  const pageHref = (p: number) => {
    const params = new URLSearchParams(baseParams);
    params.set("page", String(p));
    return `${base}/customers?${params.toString()}`;
  };

  return (
    <div className="space-y-4">
      <CrmTabs base={base} active="customers" />
      <div className="glass card flex flex-wrap items-center justify-between gap-3 p-6">
        <div>
          <h1 className="text-xl font-black text-[var(--text-primary)]">مشتریان CRM</h1>
          <p className="mt-1 text-xs text-[var(--text-tertiary)]">
            مجموع {toFa(result.total)} مشتری — پروفایل هر مشتری شامل سفارش‌ها، پرداخت‌ها، تیکت‌ها و تایم‌لاین است.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <SaveSegmentForm entity="CUSTOMER" currentFilters={{ q, tag }} />
          <NewCustomerForm />
        </div>
      </div>

      {segments.length > 0 && (
        <div className="glass card flex flex-wrap items-center gap-2 px-4 py-3">
          <span className="text-[11px] font-bold text-[var(--text-tertiary)]">سگمنت‌ها:</span>
          {segments.map((s) => {
            const f = (s.filters as Record<string, string>) ?? {};
            const params = new URLSearchParams();
            if (f.q) params.set("q", f.q);
            if (f.tag) params.set("tag", f.tag);
            return (
              <Link
                key={s.id}
                href={`${base}/customers${params.toString() ? `?${params.toString()}` : ""}`}
                className="rounded-full bg-indigo-50 px-3 py-1 text-[11px] font-bold text-indigo-700 transition hover:bg-indigo-100 dark:bg-indigo-500/10 dark:text-indigo-300"
              >
                {s.name}
              </Link>
            );
          })}
        </div>
      )}

      <form className="glass card grid grid-cols-2 gap-2 p-4 sm:grid-cols-4" method="get">
        <input
          name="q"
          defaultValue={q}
          placeholder="جستجو: نام، موبایل، ایمیل، تلگرام"
          className="col-span-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-raised)]/80 px-3 py-2 text-xs outline-none focus:border-[var(--brand)] bg-[var(--bg-raised)]/60"
        />
        <input
          name="tag"
          defaultValue={tag}
          placeholder="تگ"
          className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-raised)]/80 px-3 py-2 text-xs outline-none focus:border-[var(--brand)] bg-[var(--bg-raised)]/60"
        />
        <button type="submit" className="btn btn-primary py-2 text-xs">اعمال فیلتر</button>
      </form>

      <div className="glass card overflow-x-auto p-0">
        <table className="w-full text-right text-xs table-cards">
          <thead className="bg-[var(--bg-sunken)] bg-[var(--bg-raised)]/50 text-[var(--text-tertiary)]">
            <tr>
              <th className="px-4 py-3 font-bold">مشتری</th>
              <th className="px-4 py-3 font-bold">ارزش واقعی</th>
              <th className="px-4 py-3 font-bold">حساب کاربری</th>
              <th className="px-4 py-3 font-bold">ثبت</th>
              <th className="px-4 py-3 font-bold"></th>
            </tr>
          </thead>
          <tbody>
            {result.items.map((c) => (
              <tr key={c.id} className="border-t border-[var(--border-subtle-soft)]">
                <td className="px-4 py-3" data-label="مشتری">
                  <Link href={`${base}/customers/${c.id}`} className="font-bold text-[var(--text-primary)] hover:text-[var(--brand)] dark:hover:text-indigo-400">
                    {c.name}
                  </Link>
                  <div className="text-[11px] text-[var(--text-tertiary)]">
                    {c.phone || c.email || "—"}
                    {c.telegramId ? ` — @${c.telegramId}` : ""}
                  </div>
                  {c.tags.length > 0 && (
                    <div className="mt-1 flex flex-wrap gap-1">
                      {c.tags.map((t) => (
                        <span key={t} className="rounded bg-[var(--surface-2)] px-1.5 py-0.5 text-[10px] text-[var(--text-secondary)]">
                          {t}
                        </span>
                      ))}
                    </div>
                  )}
                </td>
                <td className="px-4 py-3 font-bold text-emerald-700 dark:text-emerald-400" data-label="ارزش واقعی">
                  {c.valueEstimate > 0 ? toman(c.valueEstimate) : "—"}
                </td>
                <td className="px-4 py-3" data-label="حساب کاربری">
                  {c.linkedUserId ? (
                    <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300">
                      متصل
                    </span>
                  ) : (
                    <span className="rounded-full bg-[var(--surface-2)] px-2 py-0.5 text-[10px] text-[var(--text-tertiary)]">بدون اتصال</span>
                  )}
                </td>
                <td className="px-4 py-3 text-[var(--text-tertiary)]" data-label="ثبت">{faDateTime(c.createdAt)}</td>
                <td className="px-4 py-3">
                  <Link href={`${base}/customers/${c.id}`} className="rounded-lg bg-indigo-50 px-2.5 py-1 text-[11px] font-bold text-indigo-700 transition hover:bg-indigo-100 dark:bg-indigo-500/10 dark:text-indigo-300">
                    پروفایل ۳۶۰
                  </Link>
                </td>
              </tr>
            ))}
            {result.items.length === 0 && (
              <tr>
                <td colSpan={5} className="px-4 py-10 text-center">
                  <p className="text-sm font-bold text-[var(--text-tertiary)]">مشتری‌ای پیدا نشد</p>
                  <p className="mt-1 text-xs text-[var(--text-tertiary)]">
                    {q || tag ? "فیلتر را تغییر دهید." : "با ثبت‌نام کاربران جدید، پروفایل CRM به‌صورت خودکار ساخته می‌شود؛ برای مشتریِ بدون حساب، دستی ثبت کنید."}
                  </p>
                  {!q && !tag && <OpenCrmForm target="customer" label="ثبت مشتری جدید" />}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {totalPages > 1 && (
        <div className="flex items-center justify-center gap-3">
          {page > 1 ? (
            <Link href={pageHref(page - 1)} className="btn btn-ghost px-3 py-1.5 text-xs">قبلی</Link>
          ) : (
            <span className="btn btn-ghost px-3 py-1.5 text-xs opacity-40">قبلی</span>
          )}
          <span className="text-xs text-[var(--text-tertiary)]">
            صفحه {toFa(page)} از {toFa(totalPages)} — {toFa(result.total)} مشتری
          </span>
          {page < totalPages ? (
            <Link href={pageHref(page + 1)} className="btn btn-ghost px-3 py-1.5 text-xs">بعدی</Link>
          ) : (
            <span className="btn btn-ghost px-3 py-1.5 text-xs opacity-40">بعدی</span>
          )}
        </div>
      )}
    </div>
  );
}
