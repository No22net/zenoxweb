import Link from "next/link";
import { redirect } from "next/navigation";
import { desc } from "drizzle-orm";
import { db } from "@/db";
import { portfolioItems } from "@/db/schema";
import { deletePortfolioAction } from "@/app/actions/portfolio";
import { getCurrentUser } from "@/lib/auth";
import { hasAdminPermission } from "@/lib/permissions";
import { faDate, helperNow, isSupportActive } from "@/lib/format";
import { PORTFOLIO_KIND_LABELS, type PortfolioKind } from "@/lib/portfolio-kinds";
import { getSettings } from "@/lib/settings";
import {
  parsePortfolioCategories,
} from "@/lib/portfolio-taxonomy";
import FeedbackForm from "@/components/admin/FeedbackForm";
import PortfolioForm from "@/components/admin/PortfolioForm";

export const dynamic = "force-dynamic";

type SearchParams = Promise<{ edit?: string }>;

/**
 * مدیریت نمونه‌کارها — سورس صفحه‌ی /ideas و هیروی چرخان صفحه اصلی.
 * شامل همه‌ی انواع خدمت: وب‌سایت، ربات تلگرامی، لوگو، بنر، ارتقا، اتوماسیون.
 */
export default async function AdminPortfolioPage({ searchParams }: { searchParams: SearchParams }) {
  const me = await getCurrentUser();
  if (!me || !hasAdminPermission(me, "templates")) redirect("/admin");
  const { edit } = await searchParams;
  // مسیر قدیمی ?edit= برای بوکمارک‌ها حفظ می‌شود، اما ویرایش فقط در صفحه‌ی
  // اختصاصی خودش انجام می‌شود تا ساخت و ویرایش قاطی نشوند.
  if (edit) redirect(`/admin/templates/${encodeURIComponent(edit)}/edit`);
  const rows = await db.select().from(portfolioItems).orderBy(portfolioItems.sortOrder, desc(portfolioItems.createdAt));
  // برای ستون وضعیت پشتیبانی جدول — از helper تاریخ (قاعده‌ی purity رندر)
  const now = helperNow();

  // دسته‌بندی‌ها و قواعد تگ از پنل سئو می‌آیند. تگ خودکار در لحظه ساخته
  // می‌شود؛ پس اگر مالک قاعده را عوض کند، همه‌ی نمونه‌کارهای قبلی هم تگ تازه
  // می‌گیرند و نیازی به ذخیره‌ی دوباره‌ی هر آیتم نیست.
  const settings = await getSettings().catch(() => null);
  const categories = parsePortfolioCategories(settings?.portfolioCategories).filter(
    (category) => category.enabled,
  );
  const categoryById = new Map(categories.map((category) => [category.id, category.name]));

  return (
    <div className="space-y-4">
      <div className="glass card flex items-center justify-between p-6">
        <h1 className="text-xl font-black text-[var(--text-primary)]">مدیریت نمونه‌کارها</h1>
        <Link href="/ideas" className="btn btn-ghost" target="_blank" rel="noreferrer">
          مشاهده صفحه‌ی عمومی
        </Link>
      </div>

      <section className="glass card p-6">
        <h2 className="mb-4 text-sm font-bold text-[var(--text-primary)]">افزودن نمونه‌کار جدید</h2>
        <PortfolioForm editing={null} categories={categories} autoTags={[]} editingCategory={null} />
      </section>



      <section className="glass card overflow-x-auto p-6">
        <table className="data w-full min-w-[780px] table-cards">
          <thead>
            <tr>
              <th>عنوان</th>
              <th>نوع</th>
              <th>اسلاگ</th>
              <th>گارانتی</th>
              <th>وضعیت</th>
              <th>بخش</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {rows.map((t) => (
              <tr key={t.id}>
                <td className="font-bold text-[var(--text-primary)]" data-label="عنوان">{t.title}</td>
                <td data-label="نوع">
                  {PORTFOLIO_KIND_LABELS[t.kind as PortfolioKind] ?? t.kind}
                  {categoryById.get(t.categoryId) ? (
                    <span className="block text-[10px] text-[var(--text-tertiary)]">
                      {categoryById.get(t.categoryId)}
                    </span>
                  ) : null}
                </td>
                <td className="text-[var(--text-tertiary)]" data-label="اسلاگ">{t.slug}</td>
                <td className="whitespace-nowrap text-[11px]" data-label="گارانتی">
                  {/* نسخه ۲.۵ — سه وضعیت صریح گارانتی (خالی دیگر «فعال» نیست) */}
                  {!t.supportEndDate ? (
                    <span className="rounded-full bg-[var(--surface-2)] px-2 py-0.5 text-[var(--text-tertiary)]">ثبت نشده</span>
                  ) : !isSupportActive(t.supportEndDate, now) ? (
                    <span className="rounded-full bg-rose-100 px-2 py-0.5 font-bold text-rose-700 dark:bg-rose-500/15 dark:text-rose-300">
                      تمام شده ({faDate(t.supportEndDate)})
                    </span>
                  ) : (
                    <span className="rounded-full bg-emerald-100 px-2 py-0.5 font-bold text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
                      فعال تا {faDate(t.supportEndDate)}
                    </span>
                  )}
                </td>
                <td data-label="وضعیت">
                  <span
                    className={`rounded-full px-2 py-1 text-[11px] ${t.isPublished ? "bg-emerald-100 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300" : "bg-[var(--surface-2)] text-[var(--text-secondary)]"}`}
                  >
                    {t.isPublished ? "منتشرشده" : "پیش‌نویس"}
                  </span>
                </td>
                <td data-label="بخش">
                  {/* نسخه ۲.۹.۱ — دو فلگ انحصاری جدا هستند (platform و ecosystem) و هر دو حالا
                      با نام «زنوکس اکوسیستم» دیده می‌شوند؛ برای اینکه مالک قاطی نکند، به
                      محل نمایششان اشاره شده است. */}
                  {t.platform ? (
                    <span className="rounded-full bg-indigo-100 px-2 py-1 text-[11px] font-bold text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300">
                      زنوکس اکوسیستم — ابزارها
                    </span>
                  ) : t.ecosystem ? (
                    <span className="rounded-full bg-teal-100 px-2 py-1 text-[11px] font-bold text-teal-700 dark:bg-teal-500/15 dark:text-teal-300">
                      زنوکس اکوسیستم — سایت‌های عضو
                    </span>
                  ) : (
                    <span className="rounded-full bg-[var(--surface-2)] px-2 py-1 text-[11px] text-[var(--text-secondary)]">عمومی</span>
                  )}
                </td>
                <td className="flex gap-2">
                  <Link href={`/admin/templates/${t.id}/edit`} className="text-xs font-bold text-[var(--brand)]">
                    ویرایش
                  </Link>
                  <FeedbackForm action={deletePortfolioAction} label="حذف نمونه‌کار" quiet>
                    <input type="hidden" name="id" value={t.id} />
                    <button type="submit" className="text-xs font-bold text-rose-600">
                      حذف
                    </button>
                  </FeedbackForm>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </div>
  );
}
