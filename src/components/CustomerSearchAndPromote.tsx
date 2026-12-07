"use client";

import { Fragment, useMemo, useState } from "react";
import Link from "next/link";
import { manuallyVerifyUserAction, promoteCustomerToAdminAction } from "@/app/actions/admin";
import { ADMIN_PERMISSIONS, ADMIN_PERMISSION_LABELS } from "@/lib/permissions";
import { faDate } from "@/lib/format";
import Icon from "@/components/Icon";
import FeedbackForm from "@/components/admin/FeedbackForm";

type Customer = {
  id: string;
  name: string;
  email: string;
  phone: string;
  phoneVerified: boolean;
  emailVerified: boolean;
  createdAt: string | Date;
};

export default function CustomerSearchAndPromote({
  customers,
  checkIcon,
  crossIcon,
}: {
  customers: Customer[];
  checkIcon: string;
  crossIcon: string;
}) {
  const [query, setQuery] = useState("");
  const [promotingId, setPromotingId] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return customers;
    return customers.filter(
      (u) => u.name.toLowerCase().includes(q) || u.email.toLowerCase().includes(q) || u.phone.includes(q),
    );
  }, [customers, query]);

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2">
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          className="input"
          placeholder="جست‌وجو بر اساس نام، ایمیل یا شماره موبایل..."
        />
        {query && (
          <button type="button" onClick={() => setQuery("")} className="text-xs font-bold text-[var(--text-tertiary)]">
            پاک کردن
          </button>
        )}
      </div>

      <table className="data w-full min-w-[620px] table-cards">
        <thead>
          <tr>
            <th>نام</th>
            <th>ایمیل</th>
            <th>موبایل</th>
            <th>احراز هویت</th>
            <th>تاریخ عضویت</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          {filtered.map((u) => (
            <Fragment key={u.id}>
              <tr>
                <td className="font-bold text-[var(--text-primary)]" data-label="نام">
                  <Link href={`/admin/users/${u.id}`} className="hover:text-[var(--brand)] hover:underline">
                    {u.name}
                  </Link>
                </td>
                <td data-label="ایمیل">{u.email}</td>
                <td data-label="موبایل">{u.phone}</td>
                <td data-label="احراز هویت">
                  <span className="inline-flex items-center gap-1.5 text-[11px]">
                    <span className="inline-flex items-center gap-1">
                      موبایل <Icon src={u.phoneVerified ? checkIcon : crossIcon} size={12} />
                      {!u.phoneVerified && (
                        <FeedbackForm action={manuallyVerifyUserAction} label="تایید دستی کاربر" quiet>
                          <input type="hidden" name="id" value={u.id} />
                          <input type="hidden" name="field" value="phone" />
                          <button
                            type="submit"
                            className="rounded-md bg-[var(--brand-soft)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--brand)] hover:bg-indigo-100"
                            title="تایید دستی شماره موبایل توسط مالک"
                          >
                            تایید دستی
                          </button>
                        </FeedbackForm>
                      )}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      / ایمیل <Icon src={u.emailVerified ? checkIcon : crossIcon} size={12} />
                      {!u.emailVerified && (
                        <FeedbackForm action={manuallyVerifyUserAction} label="تایید دستی کاربر" quiet>
                          <input type="hidden" name="id" value={u.id} />
                          <input type="hidden" name="field" value="email" />
                          <button
                            type="submit"
                            className="rounded-md bg-[var(--brand-soft)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--brand)] hover:bg-indigo-100"
                            title="تایید دستی ایمیل توسط مالک"
                          >
                            تایید دستی
                          </button>
                        </FeedbackForm>
                      )}
                    </span>
                  </span>
                </td>
                <td data-label="تاریخ عضویت">{faDate(u.createdAt)}</td>
                <td>
                  <button
                    type="button"
                    onClick={() => setPromotingId(promotingId === u.id ? null : u.id)}
                    className="text-xs font-bold text-[var(--brand)]"
                  >
                    {promotingId === u.id ? "انصراف" : "ترفیع به ادمین"}
                  </button>
                </td>
              </tr>
              {promotingId === u.id && (
                <tr key={`${u.id}-promote`}>
                  <td colSpan={6} className="bg-[var(--bg-raised)]/40 !py-4">
                    <form
                      action={async (formData) => {
                        await promoteCustomerToAdminAction(formData);
                        setPromotingId(null);
                      }}
                      className="space-y-3"
                    >
                      <input type="hidden" name="id" value={u.id} />
                      <p className="text-[11px] font-bold text-[var(--text-secondary)]">
                        ترفیع {u.name} — حساب کاربری و رمز عبور فعلی او تغییری نمی‌کند، فقط نقش و
                        دسترسی‌هایش تنظیم می‌شود.
                      </p>
                      <div className="flex flex-wrap items-center gap-3">
                        <select name="role" className="input !w-auto">
                          <option value="ADMIN">ادمین</option>
                          <option value="SUPPORT">ادمین پشتیبانی (فقط پنل پشتیبانی)</option>
                          <option value="OWNER">مالک (دسترسی کامل)</option>
                        </select>
                      </div>
                      <div>
                        <label className="label">
                          دسترسی‌های ادمین (فقط برای نقش «ادمین»؛ «مالک» دسترسی کامل دارد و
                          «ادمین پشتیبانی» فقط پنل پشتیبانی را می‌بیند)
                        </label>
                        <div className="mt-1 grid grid-cols-2 gap-2 @2xl:grid-cols-3 @4xl:grid-cols-4">
                          {ADMIN_PERMISSIONS.map((p) => (
                            <label
                              key={p}
                              className="flex items-center gap-2 rounded-lg bg-[var(--glass-soft-bg)] px-3 py-1.5 text-xs text-[var(--text-primary)]"
                            >
                              <input type="checkbox" name="permissions" value={p} />
                              {ADMIN_PERMISSION_LABELS[p]}
                            </label>
                          ))}
                        </div>
                      </div>
                      <button type="submit" className="btn btn-primary !py-1.5 !px-4 text-xs">
                        تایید و ترفیع
                      </button>
                    </form>
                  </td>
                </tr>
              )}
            </Fragment>
          ))}
          {filtered.length === 0 && (
            <tr>
              <td colSpan={6} className="text-xs text-[var(--text-tertiary)]">
                {customers.length === 0 ? "مشتری‌ای ثبت نشده است." : "نتیجه‌ای برای این جست‌وجو پیدا نشد."}
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}
