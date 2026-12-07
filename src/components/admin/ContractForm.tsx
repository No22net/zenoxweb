"use client";

import { useId, useState, useTransition, type ChangeEvent } from "react";
import Link from "next/link";
import { createContractAction, searchCustomersAction } from "@/app/actions/contracts";
import FeedbackForm from "@/components/admin/FeedbackForm";
import { emitError } from "@/lib/ui-feedback";

/**
 * نسخه ۲.۹ — فرم ثبت قرارداد از پنل ادمین.
 *
 * سه بخش:
 *  ۱) مشتری: یا از روی شماره/نام جست‌وجو و انتخاب حساب موجود، یا ساخت خودکار
 *     حساب جدید (با ورود OTP پیامکی برای مشتری).
 *  ۲) اطلاعات قرارداد: عنوان، مبلغ کل، تاریخ شروع، توضیح و فایل PDF.
 *  ۳) اقساط: ردیف‌های پویا با سررسید اختیاری — خالی گذاشتن تاریخ یعنی «قسط
 *     شناور». اگر هیچ قسطی وارد نشود، سیستم خودش یک قسط «پرداخت کامل» می‌سازد.
 */

type Customer = { id: string; name: string; phone: string; email: string };
type InstRow = { key: string; title: string; amount: string; due: string };

const emptyRow = (n: number): InstRow => ({ key: `r${n}`, title: `قسط ${n}`, amount: "", due: "" });

export default function ContractForm() {
  const uid = useId();
  const [mode, setMode] = useState<"new" | "existing">("new");
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<Customer[]>([]);
  const [picked, setPicked] = useState<Customer | null>(null);
  const [searching, startSearch] = useTransition();

  const [amount, setAmount] = useState("");
  const [rows, setRows] = useState<InstRow[]>([emptyRow(1)]);
  const [nextKey, setNextKey] = useState(2);

  const totalAmount = Number(amount.replace(/[^\d]/g, "")) || 0;
  const rowsTotal = rows.reduce((t, r) => t + (Number(r.amount.replace(/[^\d]/g, "")) || 0), 0);
  const overBudget = rowsTotal > totalAmount && totalAmount > 0;

  const onQuery = (e: ChangeEvent<HTMLInputElement>) => {
    const value = e.target.value;
    setQuery(value);
    setPicked(null);
    if (value.trim().length < 2) {
      setResults([]);
      return;
    }
    startSearch(async () => {
      try {
        const found = await searchCustomersAction(value);
        setResults(found);
      } catch {
        setResults([]);
      }
    });
  };

  const pick = (c: Customer) => {
    setPicked(c);
    setQuery(`${c.name} — ${c.phone}`);
    setResults([]);
  };

  const updateRow = (key: string, patch: Partial<InstRow>) =>
    setRows((prev) => prev.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  const removeRow = (key: string) => setRows((prev) => (prev.length > 1 ? prev.filter((r) => r.key !== key) : prev));
  const addRow = () => {
    setRows((prev) => [...prev, emptyRow(nextKey)]);
    setNextKey((n) => n + 1);
  };

  /** توزیع مبلغ کل به‌صورت مساوی بین تعداد ردیف‌ها (سریع‌ترین راه پر‌کردن). */
  const splitEvenly = () => {
    if (!rows.length || !totalAmount) return;
    const base = Math.floor(totalAmount / rows.length);
    let rest = totalAmount - base * rows.length;
    setRows((prev) =>
      prev.map((r, i) => ({ ...r, amount: String(base + (i < rest ? 1 : 0)) })),
    );
  };

  return (
    <FeedbackForm
      action={createContractAction}
      label="ثبت قرارداد"
      successMessage="قرارداد ثبت شد و لینک‌ها برای مشتری ارسال شد."
      className="space-y-6"
    >
      {/* ---------------------------- مشتری ---------------------------- */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-black text-[var(--text-primary)]">مشتری قرارداد</h2>
          <div className="flex gap-1 rounded-lg border border-[var(--border-subtle)] p-1">
            <button
              type="button"
              onClick={() => setMode("new")}
              className={`rounded-md px-3 py-1.5 text-[11px] font-bold ${mode === "new" ? "bg-[var(--brand)] text-white" : "text-[var(--text-secondary)]"}`}
            >
              حساب جدید بساز
            </button>
            <button
              type="button"
              onClick={() => setMode("existing")}
              className={`rounded-md px-3 py-1.5 text-[11px] font-bold ${mode === "existing" ? "bg-[var(--brand)] text-white" : "text-[var(--text-secondary)]"}`}
            >
              حساب موجود
            </button>
          </div>
        </div>

        <input type="hidden" name="customerMode" value={mode} />
        <input type="hidden" name="userId" value={picked?.id ?? ""} />

        {mode === "existing" ? (
          <div className="relative">
            <label className="label">جست‌وجو بر اساس نام، شماره موبایل یا ایمیل</label>
            <input
              className="input"
              value={query}
              onChange={onQuery}
              placeholder="مثلا: 0912… یا نام مشتری"
              autoComplete="off"
            />
            {searching && <p className="mt-1 text-[11px] text-[var(--text-tertiary)]">در حال جست‌وجو…</p>}
            {results.length > 0 && !picked && (
              <ul className="absolute z-20 mt-1 max-h-56 w-full overflow-auto rounded-lg border border-[var(--border-strong)] bg-[var(--bg-raised)] p-1 shadow-lg">
                {results.map((c) => (
                  <li key={c.id}>
                    <button
                      type="button"
                      onClick={() => pick(c)}
                      className="flex w-full items-center justify-between gap-2 rounded-md px-3 py-2 text-right text-xs hover:bg-[var(--surface-hover)]"
                    >
                      <span className="font-bold text-[var(--text-primary)]">{c.name}</span>
                      <span className="text-[10px] text-[var(--text-tertiary)]" dir="ltr">
                        {c.phone}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <p className="mt-1 text-[11px] leading-5 text-[var(--text-tertiary)]">
              اگر مشتری حساب ندارد، سربرگ «حساب جدید بساز» را انتخاب کنید — سیستم خودکار حساب می‌سازد و ورود
              اول او با کد پیامکی انجام می‌شود.
            </p>
          </div>
        ) : (
          <div className="grid gap-3 @3xl:grid-cols-3">
            <div>
              <label className="label">نام و نام خانوادگی</label>
              <input name="customerName" className="input" placeholder="مثال: علی رضایی" required />
            </div>
            <div>
              <label className="label">موبایل</label>
              <input name="phone" className="input" dir="ltr" placeholder="09123456789" required />
            </div>
            <div>
              <label className="label">ایمیل (اختیاری — فقط اطلاع‌رسانی)</label>
              <input name="email" type="email" className="input" dir="ltr" placeholder="user@example.com" />
            </div>
          </div>
        )}
      </section>

      {/* -------------------------- اطلاعات قرارداد -------------------------- */}
      <section className="grid gap-3 @3xl:grid-cols-2">
        <div>
          <label className="label">عنوان قرارداد</label>
          <input name="title" className="input" defaultValue="قرارداد طراحی سایت" required />
        </div>
        <div>
          <label className="label">شماره قرارداد (خالی = خودکار)</label>
          <input name="contractNo" className="input" dir="ltr" placeholder="ZX-۱۴۰۴-۰۰۱" />
        </div>
        <div>
          <label className="label">مبلغ کل قرارداد (تومان)</label>
          <input
            name="amount"
            className="input"
            inputMode="numeric"
            value={amount}
            onChange={(e) => setAmount(e.target.value.replace(/[^\d]/g, ""))}
            placeholder="50000000"
            required
          />
          {totalAmount > 0 && <p className="mt-1 text-[11px] text-[var(--text-tertiary)]">= {totalAmount.toLocaleString("fa-IR")} تومان</p>}
        </div>
        <div>
          <label className="label">تاریخ شروع پروژه</label>
          <input name="startDate" type="date" className="input" />
        </div>
        <div className="@3xl:col-span-2">
          <label className="label">خلاصه قرارداد / شرح خدمات (نمایشی در لینک قرارداد)</label>
          <textarea name="summary" className="input min-h-20" placeholder="دامنه کار، تعهدات طرفین، مدت اجرا…" />
        </div>
        <div className="@3xl:col-span-2">
          <label className="label">فایل PDF قرارداد (امضاشده)</label>
          <input name="pdf" type="file" accept="application/pdf,.pdf" className="input" />
          <p className="mt-1 text-[11px] text-[var(--text-tertiary)]">
            حداکثر ۲۰ مگابایت. بدون PDF هم قرارداد ثبت می‌شود ولی لینک تایید، فایلی برای دانلود نخواهد داشت.
          </p>
        </div>
      </section>

      {/* ------------------------------ اقساط ------------------------------ */}
      <section className="space-y-3 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-sunken)] p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-black text-[var(--text-primary)]">اقساط</h2>
            <p className="text-[11px] text-[var(--text-tertiary)]">
              تاریخ خالی یعنی «قسط شناور» — بعداً از صفحه قرارداد قابل تعیین است.
            </p>
          </div>
          <div className="flex gap-2">
            <button type="button" onClick={splitEvenly} className="btn btn-ghost !px-3 !py-1.5 text-[11px]">
              تقسیم مساوی
            </button>
            <button type="button" onClick={addRow} className="btn btn-ghost !px-3 !py-1.5 text-[11px]">
              + افزودن قسط
            </button>
          </div>
        </div>

        <div className="space-y-2">
          {rows.map((row, i) => (
            <div key={row.key} className="grid gap-2 @3xl:grid-cols-[1.4fr_1fr_1fr_auto]">
              <input
                name="instTitle"
                className="input"
                value={row.title}
                onChange={(e) => updateRow(row.key, { title: e.target.value })}
                placeholder={`قسط ${i + 1}`}
              />
              <input
                name="instAmount"
                className="input"
                inputMode="numeric"
                value={row.amount}
                onChange={(e) => updateRow(row.key, { amount: e.target.value.replace(/[^\d]/g, "") })}
                placeholder="مبلغ"
              />
              <input
                name="instDue"
                type="date"
                className="input"
                value={row.due}
                onChange={(e) => updateRow(row.key, { due: e.target.value })}
              />
              <button
                type="button"
                onClick={() => removeRow(row.key)}
                disabled={rows.length <= 1}
                className="btn btn-ghost !px-3 text-[11px] disabled:opacity-40"
                aria-label="حذف قسط"
              >
                ✕
              </button>
            </div>
          ))}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-subtle)] pt-3 text-xs">
          <span className="text-[var(--text-secondary)]">
            جمع اقساط: <b className={overBudget ? "text-rose-600" : "text-[var(--text-primary)]"}>{rowsTotal.toLocaleString("fa-IR")}</b> از{" "}
            {totalAmount.toLocaleString("fa-IR")} تومان
          </span>
          {overBudget && <span className="font-bold text-rose-600">جمع اقساط از مبلغ قرارداد بیشتر است</span>}
          {!overBudget && rowsTotal < totalAmount && totalAmount > 0 && (
            <span className="text-amber-600">
              مابقی { (totalAmount - rowsTotal).toLocaleString("fa-IR") } تومان به‌صورت بدهی باز می‌ماند
            </span>
          )}
        </div>
        <p className="text-[11px] text-[var(--text-tertiary)]">
          راهنما: اگر فقط «قسط اول» را وارد کنید و بقیه شناور باشد، هر وقت خواستید از صفحه‌ی قرارداد قسط بعدی را
          اضافه می‌کنید. اگر هیچ قسطی وارد نکنید، یک قسط «پرداخت کامل» به مبلغ کل ساخته می‌شود.
        </p>
      </section>

      <div className="flex flex-wrap items-center gap-3">
        <button
          type="submit"
          disabled={overBudget || (mode === "existing" && !picked)}
          className="btn btn-primary disabled:cursor-not-allowed disabled:opacity-50"
          onClick={() => {
            if (overBudget) emitError("جمع اقساط از مبلغ قرارداد بیشتر است.");
            if (mode === "existing" && !picked) emitError("ابتدا مشتری را از فهرست انتخاب کنید.");
          }}
        >
          ثبت قرارداد و ساخت لینک‌ها
        </button>
        <Link href="/admin/contracts" className="btn btn-ghost">
          انصراف
        </Link>
        <span className="text-[11px] text-[var(--text-tertiary)]" id={uid}>
          با ثبت قرارداد، پیامک «قرارداد ثبت شد» + لینک تایید و لینک پرداخت برای مشتری ارسال می‌شود.
        </span>
      </div>
    </FeedbackForm>
  );
}
