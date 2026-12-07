import Link from "next/link";
import { listDueFollowUps, listLeadsFiltered, listSavedSegments } from "@/lib/crm";
import { listUnresponsiveLeads } from "@/lib/crm";
import { getSettings } from "@/lib/settings";
import { LEAD_SOURCE_LABELS, LEAD_TEMPERATURE_LABELS, leadTemperatureColor } from "@/lib/crm-shared";
import { faDateTime, toFa, toman } from "@/lib/format";
import NewLeadForm from "@/components/panels/crm/NewLeadForm";
import LeadRowActions from "@/components/panels/crm/LeadRowActions";
import LeadFollowUpForm from "@/components/panels/crm/LeadFollowUpForm";
import SaveSegmentForm from "@/components/panels/crm/SaveSegmentForm";
import CrmTabs from "@/components/panels/CrmTabs";
import OpenCrmForm from "@/components/panels/crm/OpenCrmForm";

export const dynamic = "force-dynamic";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

function one(v: string | string[] | undefined): string {
  return Array.isArray(v) ? (v[0] ?? "") : (v ?? "");
}

const PAGE_SIZE = 20;

/** لیست سرنخ‌ها — نمای مشترک پنل ادمین و پنل پشتیبانی (نسخه ۲.۰.۳). */
export default async function CrmLeadsView({
  searchParams,
  base,
}: {
  searchParams: SearchParams;
  base: "/admin/crm" | "/support/crm";
}) {
  const sp = await searchParams;
  const settings = await getSettings();

  const q = one(sp.q).trim();
  const source = one(sp.source);
  const temperature = one(sp.temperature);
  const tag = one(sp.tag);
  const page = Math.max(1, Number(one(sp.page) || "1") || 1);

  const [result, unresponsive, segments] = await Promise.all([
    listLeadsFiltered({ q: q || undefined, source: source || undefined, temperature: temperature || undefined, tag: tag || undefined, page, pageSize: PAGE_SIZE }),
    listUnresponsiveLeads(settings.crmUnresponsiveLeadDays),
    listSavedSegments("LEAD"),
  ]);
  const due = await listDueFollowUps();
  const unresponsiveIds = new Set(unresponsive.map((l) => l.id));
  const dueIds = new Set(due.leads.map((l) => l.id));
  const totalPages = Math.max(1, Math.ceil(result.total / PAGE_SIZE));

  // ساخت query string برای لینک‌های pagination با حفظ فیلترها
  const baseParams = new URLSearchParams();
  if (q) baseParams.set("q", q);
  if (source) baseParams.set("source", source);
  if (temperature) baseParams.set("temperature", temperature);
  if (tag) baseParams.set("tag", tag);
  const pageHref = (p: number) => {
    const params = new URLSearchParams(baseParams);
    params.set("page", String(p));
    return `${base}/leads?${params.toString()}`;
  };

  return (
    <div className="space-y-4">
      <CrmTabs base={base} active="leads" />
      <div className="glass card flex flex-wrap items-center justify-between gap-3 p-6">
        <div>
          <h1 className="text-xl font-black text-[var(--text-primary)]">سرنخ‌ها</h1>
          <p className="mt-1 text-xs text-[var(--text-tertiary)]">
            {unresponsive.length > 0
              ? `${toFa(unresponsive.length)} سرنخ بیش از ${toFa(settings.crmUnresponsiveLeadDays)} روز پیگیری نشده‌اند.`
              : "همه‌ی سرنخ‌ها به‌موقع پیگیری شده‌اند."}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <SaveSegmentForm entity="LEAD" currentFilters={{ q, source, temperature, tag }} />
          <NewLeadForm />
        </div>
      </div>

      {/* سگمنت‌های ذخیره‌شده */}
      {segments.length > 0 && (
        <div className="glass card flex flex-wrap items-center gap-2 px-4 py-3">
          <span className="text-[11px] font-bold text-[var(--text-tertiary)]">سگمنت‌ها:</span>
          {segments.map((s) => {
            const f = (s.filters as Record<string, string>) ?? {};
            const params = new URLSearchParams();
            if (f.q) params.set("q", f.q);
            if (f.source) params.set("source", f.source);
            if (f.temperature) params.set("temperature", f.temperature);
            if (f.tag) params.set("tag", f.tag);
            return (
              <Link
                key={s.id}
                href={`${base}/leads${params.toString() ? `?${params.toString()}` : ""}`}
                className="rounded-full bg-indigo-50 px-3 py-1 text-[11px] font-bold text-indigo-700 transition hover:bg-indigo-100 dark:bg-indigo-500/10 dark:text-indigo-300"
              >
                {s.name}
              </Link>
            );
          })}
        </div>
      )}

      {/* فیلترها و جستجو — server-rendered (فرم GET) بدون JS اضافه */}
      <form className="glass card grid grid-cols-2 gap-2 p-4 sm:grid-cols-5" method="get">
        <input
          name="q"
          defaultValue={q}
          placeholder="جستجو: نام، موبایل، ایمیل، تلگرام"
          className="col-span-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-raised)]/80 px-3 py-2 text-xs outline-none focus:border-[var(--brand)] bg-[var(--bg-raised)]/60 sm:col-span-2"
        />
        <select name="source" defaultValue={source} className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-raised)]/80 px-2 py-2 text-xs bg-[var(--bg-raised)]/60">
          <option value="">همه‌ی منابع</option>
          {Object.entries(LEAD_SOURCE_LABELS).map(([k, v]) => (
            <option key={k} value={k}>{v}</option>
          ))}
        </select>
        <select name="temperature" defaultValue={temperature} className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-raised)]/80 px-2 py-2 text-xs bg-[var(--bg-raised)]/60">
          <option value="">همه‌ی دماها</option>
          {Object.entries(LEAD_TEMPERATURE_LABELS).map(([k, v]) => (
            <option key={k} value={k}>{v}</option>
          ))}
        </select>
        <button type="submit" className="btn btn-primary py-2 text-xs">اعمال فیلتر</button>
      </form>

      <div className="glass card overflow-x-auto p-0">
        <table className="w-full text-right text-xs table-cards">
          <thead className="bg-[var(--bg-sunken)] bg-[var(--bg-raised)]/50 text-[var(--text-tertiary)]">
            <tr>
              <th className="px-4 py-3 font-bold">نام</th>
              <th className="px-4 py-3 font-bold">منبع</th>
              <th className="px-4 py-3 font-bold">دما</th>
              <th className="px-4 py-3 font-bold">ارزش برآوردی</th>
              <th className="px-4 py-3 font-bold">پیگیری بعدی</th>
              <th className="px-4 py-3 font-bold"></th>
            </tr>
          </thead>
          <tbody>
            {result.items.map((lead) => (
              <tr
                key={lead.id}
                className={`border-t border-[var(--border-subtle-soft)] ${
                  dueIds.has(lead.id)
                    ? "bg-rose-50/70 dark:bg-rose-500/5"
                    : unresponsiveIds.has(lead.id)
                      ? "bg-amber-50/60 dark:bg-amber-500/5"
                      : ""
                }`}
              >
                <td className="px-4 py-3" data-label="نام">
                  <div className="font-bold text-[var(--text-primary)]">{lead.name}</div>
                  <div className="text-[11px] text-[var(--text-tertiary)]">
                    {lead.phone || lead.email || "—"}
                    {lead.telegramId ? ` — @${lead.telegramId}` : ""}
                  </div>
                  {/* لینک‌های تماس سریع — تماس/واتساپ/تلگرام بدون نیاز به باز کردن پروفایل */}
                  {(lead.phone || lead.telegramId) && (
                    <div className="mt-1 flex flex-wrap gap-1">
                      {lead.phone && (
                        <>
                          <a
                            href={`tel:${lead.phone}`}
                            title="تماس تلفنی"
                            className="rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-bold text-emerald-700 transition hover:bg-emerald-100 dark:bg-emerald-500/10 dark:text-emerald-300"
                          >
                            تماس
                          </a>
                          <a
                            href={`https://wa.me/${lead.phone.replace(/[^0-9]/g, "")}`}
                            target="_blank"
                            rel="noreferrer"
                            title="پیام در واتساپ"
                            className="rounded bg-green-50 px-1.5 py-0.5 text-[10px] font-bold text-green-700 transition hover:bg-green-100 dark:bg-green-500/10 dark:text-green-300"
                          >
                            واتساپ
                          </a>
                        </>
                      )}
                      {lead.telegramId && (
                        <a
                          href={`https://t.me/${lead.telegramId}`}
                          target="_blank"
                          rel="noreferrer"
                          title="پیام در تلگرام"
                          className="rounded bg-sky-50 px-1.5 py-0.5 text-[10px] font-bold text-sky-700 transition hover:bg-sky-100 dark:bg-sky-500/10 dark:text-sky-300"
                        >
                          تلگرام
                        </a>
                      )}
                    </div>
                  )}
                  {lead.tags.length > 0 && (
                    <div className="mt-1 flex flex-wrap gap-1">
                      {lead.tags.map((t) => (
                        <span key={t} className="rounded bg-[var(--surface-2)] px-1.5 py-0.5 text-[10px] text-[var(--text-secondary)]">
                          {t}
                        </span>
                      ))}
                    </div>
                  )}
                </td>
                <td className="px-4 py-3 text-[var(--text-secondary)]" data-label="منبع">{LEAD_SOURCE_LABELS[lead.source as keyof typeof LEAD_SOURCE_LABELS] ?? lead.source}</td>
                <td className="px-4 py-3" data-label="دما">
                  <span className={`rounded-full border px-2 py-0.5 text-[11px] font-bold ${leadTemperatureColor(lead.temperature)}`}>
                    {LEAD_TEMPERATURE_LABELS[lead.temperature as keyof typeof LEAD_TEMPERATURE_LABELS] ?? lead.temperature}
                  </span>
                </td>
                <td className="px-4 py-3 font-bold text-emerald-700 dark:text-emerald-400" data-label="ارزش برآوردی">{lead.valueEstimate > 0 ? toman(lead.valueEstimate) : "—"}</td>
                <td className="px-4 py-3 text-[var(--text-tertiary)]" data-label="پیگیری بعدی">
                  {lead.followUpAt ? faDateTime(lead.followUpAt) : "—"}
                  {dueIds.has(lead.id) && <span className="mr-1 rounded bg-rose-100 px-1.5 py-0.5 text-[10px] font-bold text-rose-700 dark:bg-rose-500/10 dark:text-rose-300">سرسید</span>}
                </td>
                <td className="px-4 py-3">
                  <div className="flex items-center gap-1.5">
                    <LeadFollowUpForm leadId={lead.id} currentFollowUpAt={lead.followUpAt ? lead.followUpAt.toISOString() : ""} currentTags={lead.tags} currentTelegramId={lead.telegramId} currentValue={lead.valueEstimate} />
                    <LeadRowActions leadId={lead.id} currentTemperature={lead.temperature} alreadyConverted={Boolean(lead.convertedToCustomerId)} />
                  </div>
                </td>
              </tr>
            ))}
            {result.items.length === 0 && (
              <tr>
                <td colSpan={6} className="px-4 py-10 text-center">
                  <p className="text-sm font-bold text-[var(--text-tertiary)]">سرنخی پیدا نشد</p>
                  <p className="mt-1 text-xs text-[var(--text-tertiary)]">
                    {q || source || temperature || tag ? "فیلترها را تغییر دهید یا جستجو را پاک کنید." : "اولین سرنخ را ثبت کنید تا پیگیری‌ها از همین‌جا شروع شود."}
                  </p>
                  {!q && !source && !temperature && !tag && <OpenCrmForm target="lead" label="ثبت سرنخ جدید" />}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* pagination سمت سرور */}
      {totalPages > 1 && (
        <div className="flex items-center justify-center gap-3">
          {page > 1 ? (
            <Link href={pageHref(page - 1)} className="btn btn-ghost px-3 py-1.5 text-xs">قبلی</Link>
          ) : (
            <span className="btn btn-ghost px-3 py-1.5 text-xs opacity-40">قبلی</span>
          )}
          <span className="text-xs text-[var(--text-tertiary)]">
            صفحه {toFa(page)} از {toFa(totalPages)} — {toFa(result.total)} سرنخ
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
