import { auditRobotsText, CRITICAL_PUBLIC_PATHS, EXPECTED_PRIVATE_PATHS } from "@/lib/robots-match";

/**
 * کارت «تست دسترسی خزنده» — این دور
 *
 * چرا؟ یک `Disallow: /id` در متن robots کافی بود تا کل `/ideas/*` مسدود شود و
 * هیچ‌جای پنل هشدار ندهد. این کارت همان متن مؤثر (ذخیره‌شده یا پیش‌فرض) را با
 * الگوریتم گوگل می‌سنجد و برای هر آدرس مهم نشان می‌دهد باز است یا بسته و
 * کدام خط برنده شده است.
 *
 * سرور-کامپوننت است؛ هیچ درخواست شبکه‌ای نمی‌زند و متن همان لحظه را می‌بیند.
 */
export default function RobotsAccessTester({ text }: { text: string }) {
  const rows = auditRobotsText(text, [...CRITICAL_PUBLIC_PATHS, ...EXPECTED_PRIVATE_PATHS]);
  const blockedPublic = rows.filter((row) => row.shouldBeAllowed && !row.allowed);

  return (
    <div className="glass card space-y-3 p-6">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="text-sm font-bold text-[var(--text-primary)]">تست دسترسی خزنده</h2>
          <p className="mt-1 max-w-3xl text-[11px] leading-6 text-[var(--text-tertiary)]">
            همین متن با الگوریتم گوگل (طولانی‌ترین الگوی منطبق؛ در تساوی Allow برنده) برای
            Googlebot سنجیده می‌شود. کارت فقط می‌خواند و چیزی ذخیره نمی‌کند.
          </p>
        </div>
        <span
          className={`rounded-full px-3 py-1 text-[11px] font-bold ${
            blockedPublic.length > 0
              ? "bg-rose-100 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300"
              : "bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300"
          }`}
        >
          {blockedPublic.length > 0
            ? `${blockedPublic.length} آدرس عمومی مسدود`
            : "همه‌ی آدرس‌های عمومی باز"}
        </span>
      </div>

      {blockedPublic.length > 0 && (
        <p className="rounded-lg border border-rose-200 bg-rose-50/70 p-3 text-[12px] leading-6 text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-200">
          این آدرس‌ها محتوای عمومی دارند ولی robots فعلی جلوی خزششان را می‌گیرد. علت هر ردیف در
          ستون «قاعده‌ی برنده» مشخص است؛ همان خط را اصلاح یا حذف کنید.
        </p>
      )}

      <div className="overflow-x-auto">
        <table className="w-full min-w-[36rem] text-right text-[11px]">
          <thead className="text-[var(--text-tertiary)]">
            <tr className="border-b border-[var(--border-subtle)]">
              <th className="py-2 font-bold">آدرس</th>
              <th className="py-2 font-bold">نتیجه</th>
              <th className="py-2 font-bold">قاعده‌ی برنده</th>
              <th className="py-2 font-bold">خط</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => {
              const bad = row.shouldBeAllowed && !row.allowed;
              return (
                <tr key={row.url} className="border-b border-[var(--border-subtle)]/60">
                  <td dir="ltr" className="py-1.5 font-mono text-[10.5px] text-[var(--text-secondary)]">
                    {row.url}
                  </td>
                  <td className="py-1.5">
                    {row.allowed ? (
                      <span className="font-bold text-emerald-600 dark:text-emerald-400">باز</span>
                    ) : (
                      <span className={bad ? "font-bold text-rose-600 dark:text-rose-400" : "font-bold text-[var(--text-secondary)]"}>
                        بسته
                      </span>
                    )}
                  </td>
                  <td dir="ltr" className="py-1.5 font-mono text-[10.5px] text-[var(--text-tertiary)]">
                    {row.rule ? `${row.rule.type === "allow" ? "Allow" : "Disallow"}: ${row.rule.pattern}` : "—"}
                  </td>
                  <td className="py-1.5 text-[var(--text-tertiary)]">{row.rule?.line ?? "—"}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
