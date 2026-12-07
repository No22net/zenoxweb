import { asc } from "drizzle-orm";
import { redirect } from "next/navigation";
import { db } from "@/db";
import { addonServices } from "@/db/schema";
import { deleteAddonServiceAction, saveAddonServiceAction } from "@/app/actions/admin";
import { getCurrentUser } from "@/lib/auth";
import { hasAdminPermission } from "@/lib/permissions";
import { toman } from "@/lib/format";
import FeedbackForm from "@/components/admin/FeedbackForm";

export const dynamic = "force-dynamic";

const PRODUCT_TYPE_OPTIONS = [
  { value: "TEMPLATE", label: "قالب سایت" },
  { value: "TELEGRAM_BOT", label: "ربات تلگرامی" },
];

export default async function AdminAddonServicesPage() {
  const me = await getCurrentUser();
  if (!me || !hasAdminPermission(me, "addon_services")) redirect("/admin");
  const rows = await db.select().from(addonServices).orderBy(asc(addonServices.sortOrder));

  return (
    <div className="space-y-4">
      <div className="glass card p-6">
        <h1 className="text-xl font-black text-[var(--text-primary)]">خدمات اضافه</h1>
        <p className="mt-1 text-xs leading-6 text-[var(--text-secondary)]">
          خدماتی که مشتری می‌تواند هنگام سفارش قالب سایت یا ربات تلگرامی، جدا از قیمت اصلی محصول
          انتخاب کند (مثلا «سئوی حرفه‌ای»، «دیپلوی روی سرور اختصاصی»). هر خدمت روی صفحه‌ی محصولات
          مرتبط، به‌صورت یک تیک قابل‌انتخاب همراه با توضیح کوتاه و هزینه نمایش داده می‌شود، و
          هرچه این‌جا فعال باشد به‌صورت خودکار در بخش «خدمات زنوکس» صفحه‌ی اصلی هم — همراه با
          توضیح کامل و قیمت — دیده می‌شود.
        </p>
      </div>

      <section className="glass card p-6">
        <h2 className="mb-4 text-sm font-bold text-[var(--text-primary)]">افزودن خدمت جدید</h2>
        <FeedbackForm action={saveAddonServiceAction} label="ذخیره خدمت اضافه" className="grid gap-3 @3xl:grid-cols-4">
          <input type="hidden" name="id" value="" />
          <div>
            <label className="label">عنوان خدمت</label>
            <input name="title" className="input" placeholder="مثلا: سئوی حرفه‌ای" required />
          </div>
          <div>
            <label className="label">هزینه (تومان)</label>
            <input name="price" className="input" inputMode="numeric" defaultValue={0} />
          </div>
          <div className="@3xl:col-span-2">
            <label className="label">توضیح کوتاه (صفحه‌ی ثبت سفارش)</label>
            <input name="description" className="input" placeholder="توضیح کوتاهی که کنار چک‌باکس به مشتری نمایش داده می‌شود" />
          </div>
          <div className="@3xl:col-span-4">
            <label className="label">توضیح کامل (بخش «خدمات زنوکس» صفحه‌ی اصلی)</label>
            <textarea
              name="fullDescription"
              className="input min-h-20"
              placeholder="اگر خالی بماند، همان توضیح کوتاه در صفحه‌ی اصلی هم نمایش داده می‌شود"
            />
          </div>
          <div className="@3xl:col-span-2">
            <label className="label">قابل‌نمایش روی</label>
            <div className="flex gap-4 pt-1">
              {PRODUCT_TYPE_OPTIONS.map((p) => (
                <label key={p.value} className="flex items-center gap-2 text-xs text-[var(--text-primary)]">
                  <input type="checkbox" name="targetProductTypes" value={p.value} defaultChecked className="h-4 w-4 rounded border-[var(--input-border)]  accent-indigo-600" />
                  {p.label}
                </label>
              ))}
            </div>
          </div>
          {rows.length > 0 && (
            <div className="@3xl:col-span-2">
              <label className="label">با انتخاب این خدمت، غیرقابل‌انتخاب شود:</label>
              <div className="flex flex-wrap gap-3 pt-1">
                {rows.map((r) => (
                  <label key={r.id} className="flex items-center gap-2 text-xs text-[var(--text-primary)]">
                    <input
                      type="checkbox"
                      name="excludesAddonServiceIds"
                      value={r.id}
                      className="h-4 w-4 rounded border-[var(--input-border)]  accent-indigo-600"
                    />
                    {r.title}
                  </label>
                ))}
              </div>
            </div>
          )}
          <div className="flex items-end gap-2 @3xl:col-span-4">
            <label className="flex items-center gap-2 pb-2 text-xs">
              <input type="checkbox" name="isActive" defaultChecked /> فعال
            </label>
            <label className="flex items-center gap-2 pb-2 text-xs text-[var(--text-primary)]">
              <input type="checkbox" name="isSeoService" className="h-4 w-4 rounded border-[var(--input-border)]  accent-indigo-600" />
              این خدمت، خدمت سئو است (پروژه‌ی سئوی قابل‌پیگیری می‌سازد)
            </label>
            <button type="submit" className="btn btn-primary flex-1">
              افزودن
            </button>
          </div>
        </FeedbackForm>
      </section>

      <section className="glass card space-y-4 p-6">
        {rows.map((s) => {
          const otherRows = rows.filter((r) => r.id !== s.id);
          return (
            <form key={s.id} action={saveAddonServiceAction} className="grid items-start gap-3 rounded-xl bg-[var(--bg-raised)]/60 p-4 @2xl:grid-cols-2 @4xl:grid-cols-3">
              <input type="hidden" name="id" value={s.id} />
              <input type="hidden" name="sortOrder" value={s.sortOrder} />
              <div>
                <label className="label">عنوان</label>
                <input name="title" className="input" defaultValue={s.title} />
              </div>
              <div>
                <label className="label">هزینه (تومان)</label>
                <input name="price" className="input" defaultValue={s.price} />
                <p className="mt-1 text-[11px] text-[var(--text-tertiary)]">{toman(s.price)}</p>
              </div>
              <div className="@3xl:col-span-2">
                <label className="label">توضیح کوتاه (ثبت سفارش)</label>
                <input name="description" className="input" defaultValue={s.description} />
              </div>
              <div>
                <label className="label">قابل‌نمایش روی</label>
                <div className="flex flex-col gap-1 pt-1">
                  {PRODUCT_TYPE_OPTIONS.map((p) => (
                    <label key={p.value} className="flex items-center gap-2 text-xs text-[var(--text-primary)]">
                      <input
                        type="checkbox"
                        name="targetProductTypes"
                        value={p.value}
                        defaultChecked={s.targetProductTypes.includes(p.value)}
                        className="h-4 w-4 rounded border-[var(--input-border)]  accent-indigo-600"
                      />
                      {p.label}
                    </label>
                  ))}
                </div>
              </div>
              <div className="flex flex-col gap-2">
                <label className="flex items-center gap-2 text-xs">
                  <input type="checkbox" name="isActive" defaultChecked={s.isActive} /> فعال
                </label>
                <label className="flex items-center gap-2 text-xs text-[var(--text-primary)]">
                  <input
                    type="checkbox"
                    name="isSeoService"
                    defaultChecked={s.isSeoService}
                    className="h-4 w-4 rounded border-[var(--input-border)]  accent-indigo-600"
                  />
                  خدمت سئو
                </label>
                <div className="flex gap-2">
                  <button type="submit" className="btn btn-ghost flex-1">
                    ذخیره
                  </button>
                  <button type="submit" formAction={deleteAddonServiceAction} className="btn btn-ghost text-rose-600">
                    غیرفعال
                  </button>
                </div>
              </div>
              <div className="@3xl:col-span-4">
                <label className="label">توضیح کامل (صفحه‌ی اصلی)</label>
                <textarea name="fullDescription" className="input min-h-16" defaultValue={s.fullDescription} />
              </div>
              {otherRows.length > 0 && (
                <div className="@3xl:col-span-2">
                  <label className="label">با انتخاب این خدمت، غیرقابل‌انتخاب شود:</label>
                  <div className="flex flex-wrap gap-3 pt-1">
                    {otherRows.map((r) => (
                      <label key={r.id} className="flex items-center gap-2 text-xs text-[var(--text-primary)]">
                        <input
                          type="checkbox"
                          name="excludesAddonServiceIds"
                          value={r.id}
                          defaultChecked={s.excludesAddonServiceIds.includes(r.id)}
                          className="h-4 w-4 rounded border-[var(--input-border)]  accent-indigo-600"
                        />
                        {r.title}
                      </label>
                    ))}
                  </div>
                </div>
              )}
            </form>
          );
        })}
        {rows.length === 0 && <p className="text-xs text-[var(--text-tertiary)]">هنوز خدمتی ثبت نشده.</p>}
      </section>
    </div>
  );
}
