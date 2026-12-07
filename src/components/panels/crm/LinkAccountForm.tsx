"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { findUserByExactPhoneOrEmailAction, linkCustomerToUserAction } from "@/app/actions/crm";
import Icon from "@/components/Icon";
import { emitError, emitSuccess } from "@/lib/ui-feedback";

export default function LinkAccountForm({ customerId }: { customerId: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [found, setFound] = useState<{ id: string; name: string; phone: string; email: string } | null | undefined>(undefined);
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function search() {
    setError(null);
    setFound(undefined);
    startTransition(async () => {
      const res = await findUserByExactPhoneOrEmailAction(query);
      if (!res.ok) {
        setError(res.error);
        return;
      }
      setFound(res.data ?? null);
    });
  }

  function link() {
    if (!found) return;
    setError(null);
    startTransition(async () => {
      const res = await linkCustomerToUserAction(customerId, found.id);
      if (!res.ok) {
        setError(res.error);
        emitError(res.error ?? "اتصال حساب انجام نشد.");
      } else {
        emitSuccess("مشتری به حساب کاربری متصل شد.");
        setOpen(false);
        router.refresh();
      }
    });
  }

  return (
    <div className="relative">
      <button type="button" onClick={() => setOpen((v) => !v)} className="btn btn-ghost text-xs">
        <Icon src="link" size={14} />
        اتصال به حساب کاربری
      </button>
      {open && (
        <div className="glass card absolute left-0 top-full z-20 mt-2 w-72 space-y-2 p-4 shadow-xl">
          <label className="label">شماره تلفن یا ایمیل دقیق</label>
          <div className="flex gap-2">
            <input value={query} onChange={(e) => setQuery(e.target.value)} className="input" dir="ltr" placeholder="09xxxxxxxxx یا email" />
            <button type="button" disabled={pending || !query.trim()} onClick={search} className="btn btn-ghost">
              جست‌وجو
            </button>
          </div>

          {found === null && <p className="text-[11px] text-[var(--text-tertiary)]">حساب کاربری‌ای با این مشخصات پیدا نشد.</p>}
          {found && (
            <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-2 text-[11px] dark:border-emerald-500/20 dark:bg-emerald-500/10">
              <p className="font-bold text-emerald-800 dark:text-emerald-300">{found.name}</p>
              <p className="text-emerald-700 dark:text-emerald-400">{found.phone} — {found.email}</p>
              <button type="button" disabled={pending} onClick={link} className="btn btn-primary mt-2 w-full text-[11px]">
                اتصال به این مشتری
              </button>
            </div>
          )}
          {error && <p className="text-[11px] text-rose-600">{error}</p>}
        </div>
      )}
    </div>
  );
}
