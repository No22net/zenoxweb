import Link from "next/link";
import { redirect } from "next/navigation";
import { desc } from "drizzle-orm";
import { db } from "@/db";
import { telegramBots } from "@/db/schema";
import { deleteTelegramBotAction, saveTelegramBotAction } from "@/app/actions/admin";
import { getCurrentUser } from "@/lib/auth";
import { hasAdminPermission } from "@/lib/permissions";
import { toman } from "@/lib/format";
import ImageUploader from "@/components/ImageUploader";
import MultiImageUploader from "@/components/MultiImageUploader";
import FeedbackForm from "@/components/admin/FeedbackForm";

export const dynamic = "force-dynamic";

type SearchParams = Promise<{ edit?: string }>;

export default async function AdminTelegramBotsPage({ searchParams }: { searchParams: SearchParams }) {
  const me = await getCurrentUser();
  if (!me || !hasAdminPermission(me, "telegram_bots")) redirect("/admin");
  const { edit } = await searchParams;
  const rows = await db.select().from(telegramBots).orderBy(desc(telegramBots.createdAt));
  const editing = edit ? rows.find((r) => r.id === edit) ?? null : null;

  return (
    <div className="space-y-4">
      <div className="glass card flex items-center justify-between p-6">
        <div>
          <h1 className="text-xl font-black text-[var(--text-primary)]">مدیریت ربات‌های تلگرامی</h1>
          <p className="mt-1 text-xs text-[var(--text-secondary)]">
            ربات‌های آماده‌ی تلگرامی که مانند نمونه‌کارهای سایت به مشتریان فروخته می‌شوند.
          </p>
        </div>
        {editing && (
          <Link href="/admin/telegram-bots" className="btn btn-ghost">
            + ربات جدید
          </Link>
        )}
      </div>

      <section className="glass card p-6">
        <h2 className="mb-4 text-sm font-bold text-[var(--text-primary)]">
          {editing ? `ویرایش: ${editing.title}` : "افزودن ربات جدید"}
        </h2>
        <FeedbackForm action={saveTelegramBotAction} label="ذخیره ربات تلگرام" className="grid gap-4 @3xl:grid-cols-2">
          <input type="hidden" name="id" value={editing?.id ?? ""} />
          <div>
            <label className="label">عنوان</label>
            <input name="title" className="input" defaultValue={editing?.title ?? ""} required />
          </div>
          <div>
            <label className="label">اسلاگ (انگلیسی)</label>
            <input name="slug" className="input" defaultValue={editing?.slug ?? ""} placeholder="shop-bot" />
          </div>
          <div className="@3xl:col-span-2">
            <label className="label">توضیحات</label>
            <textarea name="description" className="input min-h-24" defaultValue={editing?.description ?? ""} />
          </div>
          <div>
            <label className="label">قیمت (تومان)</label>
            <input name="basePrice" className="input" inputMode="numeric" defaultValue={editing?.basePrice ?? 0} />
          </div>
          <div>
            <label className="label">لینک دمو (مثلا @nameOfBot در تلگرام)</label>
            <input name="demoUrl" className="input" defaultValue={editing?.demoUrl ?? ""} />
          </div>
          <div>
            <ImageUploader name="coverImage" label="تصویر کاور" defaultValue={editing?.coverImage ?? ""} />
          </div>
          <div>
            <MultiImageUploader name="images" label="گالری اسکرین‌شات‌ها" defaultValue={editing?.images ?? []} />
          </div>
          <div>
            <label className="label">امکانات (هر خط یک مورد)</label>
            <textarea
              name="features"
              className="input min-h-24"
              defaultValue={(editing?.features ?? []).join("\n")}
            />
          </div>
          <div>
            <label className="label">تکنولوژی‌ها (هر خط یک مورد)</label>
            <textarea
              name="techStack"
              className="input min-h-24"
              defaultValue={(editing?.techStack ?? []).join("\n")}
            />
          </div>
          <div className="flex gap-4">
            <label className="flex items-center gap-2 text-xs">
              <input type="checkbox" name="isActive" defaultChecked={editing ? editing.isActive : true} /> فعال
            </label>
            <label className="flex items-center gap-2 text-xs">
              <input type="checkbox" name="isFeatured" defaultChecked={editing?.isFeatured ?? false} /> نمایش در
              پیشنهادهای ویژه
            </label>
          </div>
          <div className="@3xl:col-span-2">
            <button type="submit" className="btn btn-primary">
              {editing ? "ذخیره تغییرات" : "افزودن ربات"}
            </button>
          </div>
        </FeedbackForm>
      </section>

      <section className="glass card overflow-x-auto p-6">
        <table className="data w-full min-w-[620px] table-cards">
          <thead>
            <tr>
              <th>عنوان</th>
              <th>اسلاگ</th>
              <th>قیمت</th>
              <th>وضعیت</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {rows.map((b) => (
              <tr key={b.id}>
                <td className="font-bold text-[var(--text-primary)]" data-label="عنوان">{b.title}</td>
                <td className="text-[var(--text-tertiary)]" data-label="اسلاگ">{b.slug}</td>
                <td data-label="قیمت">{toman(b.basePrice)}</td>
                <td data-label="وضعیت">
                  <span
                    className={`rounded-full px-2 py-1 text-[11px] ${b.isActive ? "bg-emerald-100 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300" : "bg-[var(--surface-2)] text-[var(--text-secondary)]"}`}
                  >
                    {b.isActive ? "فعال" : "غیرفعال"}
                  </span>
                </td>
                <td className="flex gap-2">
                  <Link href={`/admin/telegram-bots?edit=${b.id}`} className="text-xs font-bold text-[var(--brand)]">
                    ویرایش
                  </Link>
                  <FeedbackForm action={deleteTelegramBotAction} label="حذف ربات" quiet>
                    <input type="hidden" name="id" value={b.id} />
                    <button type="submit" className="text-xs font-bold text-rose-600">
                      حذف
                    </button>
                  </FeedbackForm>
                </td>
              </tr>
            ))}
            {rows.length === 0 && (
              <tr>
                <td colSpan={5} className="text-xs text-[var(--text-tertiary)]">
                  هنوز رباتی ثبت نشده است.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </section>
    </div>
  );
}
