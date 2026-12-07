import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { hasAdminPermission } from "@/lib/permissions";
import { ensureSchema } from "@/lib/migrate";
import { getRecentInsights } from "@/lib/ai-insights";
import { getZaiStatus } from "@/lib/zai";
import { faDateTime, num, toFa } from "@/lib/format";
import InsightRunner from "./InsightRunner";

export const dynamic = "force-dynamic";

export const metadata = { title: "دستیار هوشمند | پنل مدیریت" };

/**
 * دستیار هوشمند z.ai (نسخه ۲.۱):
 *  - هر ۴ ساعت یک چک خودکار (زمان‌بند instrumentation) و اجرای دستی از این صفحه.
 *  - استخر چند کلید: ZAI_API_KEYS — سهمیه هر کلید که تمام شد خودکار بعدی.
 *  - سوییچ خودکار مدل: glm-5.3 → glm-5.3-flash.
 *  - مانیتور مصرف توکن هر کلید با ریست روزانه (۰۰:۰۰ UTC).
 */

function parseRecs(json: string): string[] {
  try {
    const arr = JSON.parse(json);
    return Array.isArray(arr) ? arr.filter((r): r is string => typeof r === "string") : [];
  } catch {
    return [];
  }
}

export default async function AdminAiPage() {
  await ensureSchema();
  const me = await getCurrentUser();
  if (!me || (!hasAdminPermission(me, "orders") && me.role !== "OWNER")) redirect("/admin");

  const [insights, ai] = await Promise.all([getRecentInsights(30), getZaiStatus()]);
  const successCount = insights.filter((i) => i.status === "SUCCESS").length;
  const PROVIDER_LABELS: Record<string, string> = { zai: "z.ai / GLM", qwen: "Qwen (DashScope)", google: "Google (Gemini)" };

  return (
    <div className="space-y-4">
      <div className="glass card flex flex-wrap items-center justify-between gap-3 p-6">
        <div className="flex items-start gap-3">
          <span className="material-symbols text-3xl text-[var(--brand)]" aria-hidden>auto_awesome</span>
          <div>
            <h1 className="text-xl font-black text-[var(--text-primary)]">دستیار هوشمند داشبورد</h1>
            <p className="mt-1 text-xs leading-6 text-[var(--text-secondary)]">
              هر ۴ ساعت یک‌بار، کل تغییرات مهم سایت (سفارش، پرداخت، تیکت، بازدید و روند دو هفته‌ای) به‌صورت خودکار بررسی می‌شود
              و خلاصه + پیشنهاد عملی این‌جا ثبت می‌گردد.
            </p>
          </div>
        </div>
        <InsightRunner />
      </div>

      {/* مانیتور استخر کلیدها — مصرف توکن و وضعیت سهمیه هر کلید */}
      <div className="glass card p-6">
        <div className="flex items-center justify-between">
          <h2 className="flex items-center gap-2 text-sm font-black text-[var(--text-primary)]">
            <span className="material-symbols text-lg text-[var(--brand)]" aria-hidden>key</span>
            استخر کلیدهای API — مصرف و سهمیه
          </h2>
          <span className="text-[11px] text-[var(--text-tertiary)]">
            {ai.configured ? `${toFa(ai.providers.reduce((n, p) => n + p.keyCount, 0))} کلید فعال` : "غیرفعال"}
          </span>
        </div>

        {!ai.configured ? (
          <div className="mt-3 rounded-xl border-r-4 border-amber-400 bg-amber-50/50 p-4 text-xs leading-6 text-[var(--text-secondary)] dark:bg-amber-500/5">
            <p className="font-bold text-[var(--text-primary)]">کلید API تنظیم نشده است.</p>
            <p className="mt-1">
              متغیرهای زیر را در فایل <code className="rounded bg-[var(--surface-2)] px-1.5 py-0.5 text-[11px]">.env</code> سرور تنظیم و کانتینر را ری‌استارت کنید:
            </p>
            <code className="mt-2 block rounded bg-[var(--surface-2)] px-2 py-1 text-left text-[11px] direction-ltr">
              ZAI_API_KEYS=کلید-اول,کلید-دوم | QWEN_API_KEYS=کلید-کوئن | GOOGLE_API_KEYS=کلید-گوگل
            </code>
            <p className="mt-2 text-[11px] text-[var(--text-tertiary)]">
              وقتی سهمیه یک کلید/سرویس تمام شود، خودکار بعدی استفاده می‌شود (اول z.ai، بعد Qwen، بعد Google).
              ترتیب مدل‌های GLM با <code dir="ltr">AI_ZAI_MODELS=glm-5.3-flash,glm-4.7-flash</code> قابل تغییر است.
              یا کلیدها را بدون env از <a href="/admin/connections" className="u-link font-bold">مرکز اتصالات</a> ثبت کنید.
            </p>
          </div>
        ) : (
          <div className="mt-3 space-y-3">
            {ai.providers.filter((p) => p.keyCount > 0).map((p) => (
              <div key={p.key} className="space-y-2">
                <p className="text-[11px] font-black text-[var(--text-secondary)]">{PROVIDER_LABELS[p.key] ?? p.key}</p>
                {p.keys.map((k) => (
                  <div key={k.index} className="flex flex-wrap items-center gap-3 rounded-xl bg-[var(--glass-soft-bg)] px-4 py-3">
                <span className="material-symbols text-lg text-[var(--brand)]" aria-hidden>
                  {k.invalid ? "key_off" : k.quotaExhausted ? "battery_alert" : "battery_charging_full"}
                </span>
                <span className="text-xs font-bold text-[var(--text-primary)]">کلید {toFa(k.index)}</span>
                <code dir="ltr" className="text-[11px] text-[var(--text-tertiary)]">{k.masked}</code>
                <div className="ms-auto flex items-center gap-4 text-[11px]">
                  <span className="text-[var(--text-secondary)]">
                    <span className="material-symbols me-1 inline-block align-[-3px] text-sm" aria-hidden>token</span>
                    {num(k.usedTokens)} توکن مصرف‌شده
                  </span>
                  <span className="text-[var(--text-secondary)]">
                    <span className="material-symbols me-1 inline-block align-[-3px] text-sm" aria-hidden>call_made</span>
                    {num(k.requestCount)} درخواست
                  </span>
                  {k.invalid ? (
                    <span className="rounded-full bg-rose-100 px-2 py-0.5 font-bold text-rose-700 dark:bg-rose-500/10 dark:text-rose-300">کلید نامعتبر (۴۰۱)</span>
                  ) : k.quotaExhausted ? (
                    <span className="rounded-full bg-amber-100 px-2 py-0.5 font-bold text-amber-700 dark:bg-amber-500/10 dark:text-amber-300">سهمیه تمام شد — کلید بعدی</span>
                  ) : (
                    <span className="rounded-full bg-emerald-100 px-2 py-0.5 font-bold text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300">فعال</span>
                  )}
                </div>
                    {k.lastError && (
                      <p dir="ltr" className="w-full text-left text-[10px] text-[var(--text-tertiary)]">{k.lastError}</p>
                    )}
                  </div>
                ))}
              </div>
            ))}
            <p className="text-[11px] text-[var(--text-tertiary)]">
              سهمیه‌ی هر کلید هر روز ساعت ۰۳:۳۰ به وقت تهران (۰۰:۰۰ UTC) تازه می‌شود.
              وقتی سهمیه‌ی هر کلید تمام شود، درخواست به کلید بعدی (و سپس Qwen و Google) می‌رود — هیچ درخواستی به‌خاطر سهمیه از دست نمی‌رود.
            </p>
          </div>
        )}
      </div>

      <div className="glass card flex items-center gap-2 p-5 text-xs text-[var(--text-secondary)]">
        <span className="material-symbols text-lg text-[var(--brand)]" aria-hidden>insights</span>
        <span>
          <span className="font-bold text-[var(--text-primary)]">{toFa(successCount)}</span> گزارش موفق از {toFa(insights.length)} بررسی اخیر
          {ai.configured && " — هر چک فقط چند هزار توکن مصرف می‌کند."}
        </span>
      </div>

      <div className="space-y-3">
        {insights.length === 0 && (
          <div className="glass card p-10 text-center">
            <p className="text-sm font-bold text-[var(--text-primary)]">هنوز گزارشی ثبت نشده است.</p>
            <p className="mt-1 text-xs text-[var(--text-tertiary)]">
              بعد از تنظیم کلید API، اولین چک خودکار حداکثر ۴ ساعت بعد اجرا می‌شود — یا همین حالا دکمه «بررسی همین حالا» را بزنید.
            </p>
          </div>
        )}
        {insights.map((insight) => (
          <div key={insight.id} className={`glass card p-5 ${insight.status === "FAILED" ? "border-r-4 border-rose-400" : ""}`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-bold text-[var(--text-primary)]">{faDateTime(insight.createdAt)}</p>
              <div className="flex items-center gap-2 text-[10px] text-[var(--text-tertiary)]">
                <span className="rounded-full bg-[var(--surface-2)] px-2 py-0.5 direction-ltr">{insight.model}</span>
                {insight.status === "SUCCESS" ? (
                  <span className="flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300">
                    <span className="material-symbols text-xs" aria-hidden>token</span>
                    {toFa(insight.promptTokens + insight.completionTokens)} توکن
                  </span>
                ) : (
                  <span className="rounded-full bg-rose-100 px-2 py-0.5 text-rose-700 dark:bg-rose-500/10 dark:text-rose-300">خطا</span>
                )}
              </div>
            </div>
            {insight.status === "SUCCESS" ? (
              <>
                <p className="mt-3 text-sm leading-7 text-[var(--text-primary)]">{insight.summary}</p>
                {parseRecs(insight.recommendations).length > 0 && (
                  <ul className="mt-3 space-y-1.5">
                    {parseRecs(insight.recommendations).map((r, i) => (
                      <li key={i} className="flex items-start gap-2 text-xs leading-6 text-[var(--text-secondary)]">
                        <span className="material-symbols mt-1 text-sm text-[var(--brand)]" aria-hidden>arrow_back</span>
                        {r}
                      </li>
                    ))}
                  </ul>
                )}
              </>
            ) : (
              <p dir="ltr" className="mt-2 text-left text-xs text-rose-600 dark:text-rose-400">{insight.errorMessage}</p>
            )}
          </div>
        ))}
      </div>

      <div className="glass card flex items-start gap-2 p-5 text-xs leading-6 text-[var(--text-tertiary)]">
        <span className="material-symbols text-lg" aria-hidden>lightbulb</span>
        <span>
          نقشه آینده: چت سوال‌و‌جواب مشتریان هم به همین سرویس متصل خواهد شد (زیرساخت آن از الان آماده است — تابع
          <code className="mx-1 rounded bg-[var(--surface-2)] px-1 py-0.5 direction-ltr text-[10px]">chatCompletion</code> در
          <code className="mx-1 rounded bg-[var(--surface-2)] px-1 py-0.5 direction-ltr text-[10px]">src/lib/zai.ts</code>).
        </span>
      </div>
    </div>
  );
}
