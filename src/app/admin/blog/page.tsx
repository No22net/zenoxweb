import Link from "next/link";
import { redirect } from "next/navigation";
import { desc } from "drizzle-orm";
import { db } from "@/db";
import { blogPosts } from "@/db/schema";
import { deletePostAction } from "@/app/actions/admin";
import { getCurrentUser } from "@/lib/auth";
import { hasAdminPermission } from "@/lib/permissions";
import { faDate } from "@/lib/format";
import FeedbackForm from "@/components/admin/FeedbackForm";
import { blockSummary, parseBlogBlocks } from "@/lib/blog-blocks";

export const dynamic = "force-dynamic";

/**
 * نسخه ۲.۱۰ — فهرست مدیریت وبلاگ.
 *
 * فرم ساخت/ویرایش از این صفحه جدا شد و به صفحه‌ی اختصاصی ویرایشگر منتقل شد
 * (`/admin/blog/new` و `/admin/blog/[id]`) تا ویرایشگر ماژولار با پیش‌نمایش
 * زنده فضای کافی داشته باشد. این‌جا فقط فهرست، وضعیت هر مقاله (تعداد بلوک‌ها)
 * و لینک ویرایش/حذف است.
 */
export default async function AdminBlogPage() {
  const me = await getCurrentUser();
  if (!me || !hasAdminPermission(me, "blog")) redirect("/admin");

  const rows = await db.select().from(blogPosts).orderBy(desc(blogPosts.createdAt));

  return (
    <div className="space-y-4">
      <div className="glass card flex flex-wrap items-center justify-between gap-3 p-6">
        <div>
          <h1 className="text-xl font-black text-[var(--text-primary)]">مدیریت وبلاگ</h1>
          <p className="mt-1 text-xs text-[var(--text-secondary)]">
            هر مقاله از بلوک‌ها ساخته می‌شود: متن، تیتر، عکس (هرجای متن)، گالری، لیست، ویدیو، دکمه و جداکننده.
          </p>
        </div>
        <Link href="/admin/blog/new" className="btn btn-primary text-xs">
          <span className="material-symbols text-base" aria-hidden>
            add
          </span>
          مقاله‌ی جدید
        </Link>
      </div>

      <section className="glass card overflow-x-auto p-6">
        <table className="data w-full min-w-[680px] table-cards">
          <thead>
            <tr>
              <th>عنوان</th>
              <th>اسلاگ</th>
              <th>محتوا</th>
              <th>وضعیت</th>
              <th>تاریخ</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {rows.map((p) => {
              const blocks = parseBlogBlocks(p.blocks);
              return (
                <tr key={p.id}>
                  <td className="font-bold text-[var(--text-primary)]" data-label="عنوان">{p.title}</td>
                  <td className="text-[var(--text-tertiary)]" data-label="اسلاگ">{p.slug}</td>
                  <td className="text-[11px] text-[var(--text-tertiary)]" data-label="محتوا">
                    {blocks.length > 0 ? blockSummary(blocks) : "متن ساده (قدیمی)"}
                  </td>
                  <td data-label="وضعیت">{p.isPublished ? "منتشر شده" : "پیش‌نویس"}</td>
                  <td data-label="تاریخ">{faDate(p.publishedAt ?? p.createdAt)}</td>
                  <td className="flex gap-3">
                    <Link href={`/admin/blog/${p.id}`} className="text-xs font-bold text-[var(--brand)]">
                      ویرایش
                    </Link>
                    <FeedbackForm action={deletePostAction} label="حذف نوشته" quiet>
                      <input type="hidden" name="id" value={p.id} />
                      <button type="submit" className="text-xs font-bold text-rose-600">
                        حذف
                      </button>
                    </FeedbackForm>
                  </td>
                </tr>
              );
            })}
            {rows.length === 0 && (
              <tr>
                <td colSpan={6} className="py-6 text-center text-xs text-[var(--text-tertiary)]">
                  هنوز مقاله‌ای ثبت نشده — با دکمه‌ی «مقاله‌ی جدید» شروع کنید.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </section>
    </div>
  );
}
