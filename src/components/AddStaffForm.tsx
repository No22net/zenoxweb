"use client";

import { useActionState, useEffect, useRef } from "react";
import { createStaffAction, type UserActionState } from "@/app/actions/admin";
import { ADMIN_PERMISSIONS, ADMIN_PERMISSION_LABELS } from "@/lib/permissions";

const initial: UserActionState = { ok: false, message: "" };

export default function AddStaffForm() {
  const [state, action, pending] = useActionState(createStaffAction, initial);
  const formRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (state.ok) formRef.current?.reset();
  }, [state.ok, state.message]);

  return (
    <form ref={formRef} action={action} className="space-y-4">
      <div className="grid gap-3 @2xl:grid-cols-2 @4xl:grid-cols-3">
        <div>
          <label className="label">نام</label>
          <input name="name" className="input" required />
        </div>
        <div>
          <label className="label">ایمیل</label>
          <input name="email" type="email" className="input" required />
        </div>
        <div>
          <label className="label">موبایل</label>
          <input name="phone" className="input" required />
        </div>
        <div>
          <label className="label">رمز عبور (۸+)</label>
          <input name="password" className="input" required />
        </div>
        <div className="flex items-end">
          <select name="role" className="input">
            <option value="ADMIN">ادمین</option>
            <option value="SUPPORT">ادمین پشتیبانی (فقط پنل پشتیبانی)</option>
            <option value="OWNER">مالک (دسترسی کامل)</option>
          </select>
        </div>
      </div>

      <div>
        <label className="label">
          دسترسی‌های ادمین (فقط برای نقش «ادمین» اعمال می‌شود؛ «مالک» همیشه دسترسی کامل دارد و «ادمین پشتیبانی» فقط به پنل پشتیبانی دسترسی دارد)
        </label>
        <div className="mt-1 grid grid-cols-2 gap-2 @2xl:grid-cols-3 @4xl:grid-cols-4">
          {ADMIN_PERMISSIONS.map((p) => (
            <label
              key={p}
              className="flex items-center gap-2 rounded-lg bg-[var(--glass-soft-bg)] px-3 py-2 text-xs text-[var(--text-primary)]"
            >
              <input type="checkbox" name="permissions" value={p} />
              {ADMIN_PERMISSION_LABELS[p]}
            </label>
          ))}
        </div>
      </div>

      {state.message && (
        <p
          className={`rounded-xl px-3 py-2 text-xs leading-6 ${
            state.ok ? "bg-emerald-50 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-300" : "bg-rose-50 dark:bg-rose-500/10 text-rose-700 dark:text-rose-300"
          }`}
        >
          {state.message}
        </p>
      )}

      <button type="submit" disabled={pending} className="btn btn-primary">
        {pending ? "در حال افزودن..." : "افزودن"}
      </button>
    </form>
  );
}
