import Link from "next/link";
import { desc } from "drizzle-orm";
import { redirect } from "next/navigation";
import { db } from "@/db";
import { users } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import {
  deleteUserAction,
  demoteAdminToCustomerAction,
  toggleUserActiveAction,
  updateStaffPermissionsAction,
  updateStaffRoleAction,
} from "@/app/actions/admin";
import { ADMIN_PERMISSIONS, ADMIN_PERMISSION_LABELS, sanitizePermissions } from "@/lib/permissions";
import { getSettings, resolveCheckIcon, resolveCrossIcon } from "@/lib/settings";
import { getPrimaryOwnerId, PRIMARY_OWNER_LOCKED_MESSAGE } from "@/lib/owner-guard";
import AddStaffForm from "@/components/AddStaffForm";
import AddCustomerForm from "@/components/AddCustomerForm";
import CustomerSearchAndPromote from "@/components/CustomerSearchAndPromote";
import FeedbackForm from "@/components/admin/FeedbackForm";

export const dynamic = "force-dynamic";

export default async function AdminUsersPage() {
  const me = await getCurrentUser();
  if (!me || me.role !== "OWNER") redirect("/admin");
  const [rows, settings, primaryOwnerId] = await Promise.all([
    db.select().from(users).orderBy(desc(users.createdAt)),
    getSettings(),
    // نسخه ۳.۴ — مالک اصلی (قدیمی‌ترین OWNER) در UI هم قفل می‌شود تا دکمه‌ی
    // حذف/غیرفعال‌سازی نمایش داده نشود؛ گارد سرور هم مستقل وجود دارد.
    getPrimaryOwnerId(),
  ]);
  const staff = rows.filter((u) => u.role !== "CUSTOMER");
  const customers = rows.filter((u) => u.role === "CUSTOMER");
  const checkIcon = resolveCheckIcon(settings);
  const crossIcon = resolveCrossIcon(settings);

  return (
    <div className="space-y-4">
      <div className="glass card p-6">
        <h1 className="text-xl font-black text-[var(--text-primary)]">کاربران و ادمین‌ها</h1>
        <p className="mt-1 text-xs text-[var(--text-secondary)]">فقط مالک می‌تواند ادمین اضافه یا حذف کند.</p>
      </div>

      <section className="glass card p-6">
        <h2 className="mb-4 text-sm font-bold text-[var(--text-primary)]">افزودن ادمین جدید</h2>
        <p className="mb-4 text-[11px] leading-6 text-[var(--text-tertiary)]">
          این فرم یک حساب کاربری کاملاً جدید می‌سازد. اگر می‌خواهید یکی از مشتریان فعلی سایت را به
          ادمین تبدیل کنید (بدون تعیین دوباره‌ی ایمیل/موبایل/رمز عبور)، به‌جای این فرم از بخش
          «مشترکین» در پایین صفحه و دکمه‌ی «ترفیع به ادمین» استفاده کنید.
        </p>
        <AddStaffForm />
      </section>

      {/* نسخه ۲.۳ — ساخت اکانت مشتری از پنل + پیام خوش‌آمد خودکار */}
      <section className="glass card p-6">
        <h2 className="mb-4 text-sm font-bold text-[var(--text-primary)]">افزودن مشتری جدید</h2>
        <p className="mb-4 text-[11px] leading-6 text-[var(--text-tertiary)]">
          حساب کاربری مشتری را بدون نیاز به ثبت‌نام خودش بسازید — پیام خوش‌آمد شامل آدرس ورود و اطلاعات
          حساب به‌صورت خودکار برای او ارسال می‌شود.
        </p>
        <AddCustomerForm />
      </section>

      <section className="glass card overflow-x-auto p-6">
        <h2 className="mb-3 text-sm font-bold text-[var(--text-primary)]">تیم مدیریت</h2>
        <table className="data w-full min-w-[620px] table-cards">
          <thead>
            <tr>
              <th>نام</th>
              <th>ایمیل</th>
              <th>نقش</th>
              <th>وضعیت</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {staff.map((u) => {
              const currentPermissions = sanitizePermissions(u.permissions);
              return (
                <StaffRow
                  key={u.id}
                  user={u}
                  isSelf={u.id === me.id}
                  isPrimaryOwner={u.id === primaryOwnerId}
                  currentPermissions={currentPermissions}
                />
              );
            })}
          </tbody>
        </table>
      </section>

      <section className="glass card overflow-x-auto p-6">
        <h2 className="mb-1 text-sm font-bold text-[var(--text-primary)]">مشترکین</h2>
        <p className="mb-3 text-[11px] leading-6 text-[var(--text-tertiary)]">
          جست‌وجو بر اساس نام، ایمیل یا شماره موبایل و در صورت نیاز، ترفیع مستقیم هر مشتری به ادمین.
        </p>
        <CustomerSearchAndPromote
          customers={customers.map((u) => ({
            id: u.id,
            name: u.name,
            email: u.email,
            phone: u.phone ?? "",
            phoneVerified: u.phoneVerified,
            emailVerified: u.emailVerified,
            createdAt: u.createdAt,
          }))}
          checkIcon={checkIcon}
          crossIcon={crossIcon}
        />
      </section>
    </div>
  );
}

function StaffRow({
  user: u,
  isSelf,
  isPrimaryOwner,
  currentPermissions,
}: {
  user: typeof users.$inferSelect;
  isSelf: boolean;
  isPrimaryOwner: boolean;
  currentPermissions: ReturnType<typeof sanitizePermissions>;
}) {
  return (
    <>
      <tr>
        <td className="font-bold text-[var(--text-primary)]" data-label="نام">
          {/* نسخه ۳.۲.۲ — همان الگوی مشتری‌ها: کلیک روی نام = دیدن فعالیت کامل */}
          <Link
            href={`/admin/users/${u.id}`}
            className="hover:text-[var(--brand)] hover:underline"
            title="مشاهده‌ی پروفایل و فعالیت‌ها"
          >
            {u.name}
          </Link>
        </td>
        <td data-label="ایمیل">{u.email}</td>
        <td data-label="نقش">
          {u.role === "OWNER" ? "مالک" : u.role === "SUPPORT" ? "ادمین پشتیبانی" : "ادمین"}
          {isPrimaryOwner && (
            <span className="ms-1 rounded-full bg-indigo-50 px-2 py-0.5 text-[10px] font-bold text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300">
              مالک اصلی
            </span>
          )}
        </td>
        <td data-label="وضعیت">{u.isActive ? "فعال" : "غیرفعال"}</td>
        <td className="flex flex-wrap gap-2">
          {/* نسخه ۳.۴ — مالک اصلی هیچ دکمه‌ای ندارد: نه غیرفعال‌سازی، نه حذف.
              (اکشن‌های سرور هم مستقل گارد دارند؛ این فقط شفافیت UI است.) */}
          {isPrimaryOwner ? (
            <span
              title={PRIMARY_OWNER_LOCKED_MESSAGE}
              className="inline-flex items-center gap-1 text-[11px] font-bold text-[var(--text-tertiary)]"
            >
              <span aria-hidden>🔒</span> محافظت‌شده — قابل حذف/غیرفعال‌سازی نیست
            </span>
          ) : (
            <>
              <FeedbackForm action={toggleUserActiveAction} label="تغییر وضعیت کاربر" quiet>
                <input type="hidden" name="id" value={u.id} />
                <input type="hidden" name="active" value={String(!u.isActive)} />
                <button type="submit" className="text-xs font-bold text-[var(--brand)]">
                  {u.isActive ? "غیرفعال‌سازی" : "فعال‌سازی"}
                </button>
              </FeedbackForm>
              {u.role !== "OWNER" && (
                <FeedbackForm action={updateStaffRoleAction} label="تغییر نقش عضو تیم" quiet>
                  <input type="hidden" name="id" value={u.id} />
                  <select name="role" defaultValue={u.role} className="input !w-auto !px-2 !py-1 text-[11px]">
                    <option value="ADMIN">ادمین</option>
                    <option value="SUPPORT">ادمین پشتیبانی</option>
                  </select>
                  <button type="submit" className="text-xs font-bold text-[var(--brand)]">
                    ثبت نقش
                  </button>
                </FeedbackForm>
              )}
              {(u.role === "ADMIN" || u.role === "SUPPORT") && (
                <FeedbackForm action={demoteAdminToCustomerAction} label="تغییر نقش کاربر" quiet>
                  <input type="hidden" name="id" value={u.id} />
                  <button type="submit" className="text-xs font-bold text-amber-700 dark:text-amber-300">
                    بازگرداندن به مشتری
                  </button>
                </FeedbackForm>
              )}
              {!isSelf && u.role !== "OWNER" && (
                <FeedbackForm action={deleteUserAction} label="حذف کاربر" quiet>
                  <input type="hidden" name="id" value={u.id} />
                  <button type="submit" className="text-xs font-bold text-rose-600">
                    حذف
                  </button>
                </FeedbackForm>
              )}
            </>
          )}
        </td>
      </tr>
      {(u.role === "ADMIN" || u.role === "SUPPORT") && (
        <tr>
          <td colSpan={5} className="bg-[var(--bg-raised)]/40 !py-3">
            {u.role === "SUPPORT" ? (
              <p className="text-[11px] leading-6 text-[var(--text-tertiary)]">
                این عضو «ادمین پشتیبانی» است و فقط پنل پشتیبانی را می‌بیند؛ دسترسی‌های ادمینی
                برایش اعمال نمی‌شود. برای دادن دسترسی، نقش را به «ادمین» تغییر دهید.
              </p>
            ) : (
            <FeedbackForm action={updateStaffPermissionsAction} label="ذخیره دسترسی‌ها" className="space-y-2">
              <input type="hidden" name="id" value={u.id} />
              <div className="text-[11px] font-bold text-[var(--text-secondary)]">
                دسترسی‌های {u.name} ({currentPermissions.length} از {ADMIN_PERMISSIONS.length}):
              </div>
              <div className="grid grid-cols-2 gap-2 @2xl:grid-cols-3 @3xl:grid-cols-4">
                {ADMIN_PERMISSIONS.map((p) => (
                  <label
                    key={p}
                    className="flex items-center gap-2 rounded-lg bg-[var(--glass-soft-bg)] px-3 py-1.5 text-xs text-[var(--text-primary)]"
                  >
                    <input
                      type="checkbox"
                      name="permissions"
                      value={p}
                      defaultChecked={currentPermissions.includes(p)}
                    />
                    {ADMIN_PERMISSION_LABELS[p]}
                  </label>
                ))}
              </div>
              <button type="submit" className="btn btn-ghost !py-1 !px-3 text-xs">
                ذخیره دسترسی‌ها
              </button>
            </FeedbackForm>
            )}
          </td>
        </tr>
      )}
    </>
  );
}

