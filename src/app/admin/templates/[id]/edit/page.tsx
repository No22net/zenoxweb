import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { portfolioItems } from "@/db/schema";
import { deletePortfolioAction } from "@/app/actions/portfolio";
import { getCurrentUser } from "@/lib/auth";
import { hasAdminPermission } from "@/lib/permissions";
import { getSettings } from "@/lib/settings";
import {
  automaticTags,
  parsePortfolioCategories,
  parsePortfolioTagRules,
} from "@/lib/portfolio-taxonomy";
import PortfolioForm from "@/components/admin/PortfolioForm";
import ContentRevisions from "@/components/admin/ContentRevisions";
import UnsavedChangesGuard from "@/components/admin/UnsavedChangesGuard";
import FeedbackForm from "@/components/admin/FeedbackForm";
import { listRevisions } from "@/lib/content-revisions";

export const dynamic = "force-dynamic";

type Params = Promise<{ id: string }>;

/**
 * صفحه‌ی اختصاصی ویرایش نمونه‌کار — جدا از «ساخت جدید».
 *
 * چرا؟ فرم ساخت و ویرایش در یک صفحه بود و دکمه‌ی حذف/تغییر وضعیت کنار
 * «افزودن» قرار داشت. اینجا فقط یک آیتم ویرایش می‌شود، فیلدها گروه‌بندی
 * شده‌اند، حذف پایین و جدا است و ترک صفحه با تغییر ذخیره‌نشده هشدار دارد.
 */
export default async function EditPortfolioPage({ params }: { params: Params }) {
  const me = await getCurrentUser();
  if (!me || !hasAdminPermission(me, "templates")) redirect("/admin");

  const { id } = await params;
  const row = (await db.select().from(portfolioItems).where(eq(portfolioItems.id, id)).limit(1))[0];
  if (!row) notFound();

  const settings = await getSettings().catch(() => null);
  const categories = parsePortfolioCategories(settings?.portfolioCategories).filter(
    (category) => category.enabled,
  );
  const editingCategory = categories.find((category) => category.id === row.categoryId) ?? null;
  const autoTags = editingCategory
    ? automaticTags(editingCategory.name, parsePortfolioTagRules(settings?.portfolioTagRules))
    : [];

  return (
    <div className="space-y-4">
      <div className="glass card flex flex-wrap items-start justify-between gap-3 p-6">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-xl font-black text-[var(--text-primary)]">ویرایش نمونه‌کار</h1>
            <span
              className={`rounded-full px-2 py-1 text-[11px] font-bold ${
                row.isPublished
                  ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300"
                  : "bg-[var(--surface-2)] text-[var(--text-secondary)]"
              }`}
            >
              {row.isPublished ? "منتشرشده" : "پیش‌نویس"}
            </span>
          </div>
          <p className="mt-1 text-xs text-[var(--text-secondary)]">{row.title}</p>
          <p className="mt-1 text-[10px] text-[var(--text-tertiary)]" dir="ltr">/ideas/{row.slug}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href="/admin/templates" className="btn btn-ghost text-xs">بازگشت به لیست</Link>
          {row.isPublished && (
            <Link href={`/ideas/${row.slug}`} target="_blank" rel="noreferrer" className="btn btn-ghost text-xs">
              مشاهده در سایت
            </Link>
          )}
        </div>
      </div>

      <div className="rounded-xl border border-amber-300/60 bg-amber-50 px-4 py-3 text-[11px] leading-6 text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
        این صفحه فقط همین نمونه‌کار را ویرایش می‌کند. اگر صفحه را با تغییر ذخیره‌نشده ببندید، مرورگر هشدار می‌دهد.
      </div>

      <UnsavedChangesGuard>
        <PortfolioForm
          editing={row}
          categories={categories}
          autoTags={autoTags}
          editingCategory={editingCategory}
        />
      </UnsavedChangesGuard>

      <ContentRevisions
        entityType="portfolio"
        entityId={row.id}
        revisions={await listRevisions("portfolio", row.id, 12)}
        publicHref={`/ideas/${row.slug}`}
      />

      <section className="glass card border-rose-300/50 p-6">
        <h2 className="text-sm font-bold text-rose-700 dark:text-rose-300">ناحیه‌ی حساس — حذف نمونه‌کار</h2>
        <p className="mt-1 max-w-2xl text-[11px] leading-6 text-[var(--text-tertiary)]">
          حذف برگشت‌پذیر نیست و این آیتم از /ideas و ویترین‌های صفحه اصلی حذف می‌شود. اگر فقط می‌خواهید موقتاً دیده نشود، تیک «منتشر شده» را بردارید و ذخیره کنید.
        </p>
        <div className="mt-4">
          <FeedbackForm action={deletePortfolioAction} label="حذف قطعی نمونه‌کار" quiet>
            <input type="hidden" name="id" value={row.id} />
            <button type="submit" className="btn border-rose-600 bg-rose-600 text-white hover:bg-rose-700">
              حذف قطعی «{row.title}»
            </button>
          </FeedbackForm>
        </div>
      </section>
    </div>
  );
}
