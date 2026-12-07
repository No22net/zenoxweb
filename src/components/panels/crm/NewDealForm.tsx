"use client";

import { useState, useTransition } from "react";
import { createDealAction, type CrmActionResult } from "@/app/actions/crm";
import { CRM_DEAL_PRODUCT_TYPE_LABELS } from "@/lib/crm-shared";
import Icon from "@/components/Icon";
import type { CrmCustomer, CrmPipelineStage } from "@/lib/crm";
import { emitError, emitSuccess } from "@/lib/ui-feedback";

type Ref = { id: string; title?: string; name?: string };

export default function NewDealForm({
  customers,
  templates,
  telegramBots,
  addonServices,
  stages,
}: {
  customers: CrmCustomer[];
  templates: Ref[];
  telegramBots: Ref[];
  addonServices: (Ref & { price: number })[];
  stages: CrmPipelineStage[];
}) {
  const [open, setOpen] = useState(false);
  const [productType, setProductType] = useState<"TEMPLATE" | "TELEGRAM_BOT">("TEMPLATE");
  const [pending, startTransition] = useTransition();
  const [result, setResult] = useState<CrmActionResult<unknown> | null>(null);

  return (
    <div className="relative">
      <button type="button" data-crm-new="deal" onClick={() => setOpen((v) => !v)} className="btn btn-primary">
        <Icon src="add" size={16} />
        معامله‌ی جدید
      </button>

      {open && (
        <div className="glass card absolute left-0 top-full z-20 mt-2 max-h-[75vh] w-80 space-y-3 overflow-y-auto p-4 shadow-xl sm:w-96">
          <form
            action={(formData) => {
              setResult(null);
              startTransition(async () => {
                const res = await createDealAction(formData);
                setResult(res);
                if (res.ok) {
                  emitSuccess("معامله‌ی جدید ساخته شد.");
                  setOpen(false);
                } else emitError(res.error ?? "ساخت معامله انجام نشد.");
              });
            }}
            className="space-y-3"
          >
            <div>
              <label className="label">عنوان معامله</label>
              <input name="title" required className="input" placeholder="مثلاً: قالب فروشگاهی برای آقای رضایی" />
            </div>
            <div>
              <label className="label">مشتری</label>
              <select name="customerId" required className="input">
                <option value="">انتخاب کنید</option>
                {customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} {c.phone ? `— ${c.phone}` : ""}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="label">مرحله‌ی شروع (اختیاری)</label>
              <select name="stageId" className="input" defaultValue="">
                <option value="">اولین مرحله (پیش‌فرض)</option>
                {stages.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.title}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="label">نوع محصول</label>
              <select name="productType" className="input" value={productType} onChange={(e) => setProductType(e.target.value as "TEMPLATE" | "TELEGRAM_BOT")}>
                {Object.entries(CRM_DEAL_PRODUCT_TYPE_LABELS).map(([key, label]) => (
                  <option key={key} value={key}>
                    {label}
                  </option>
                ))}
              </select>
            </div>
            {productType === "TEMPLATE" ? (
              <div>
                <label className="label">قالب</label>
                <select name="templateId" className="input" defaultValue="">
                  <option value="">هنوز مشخص نیست</option>
                  {templates.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.title}
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <div>
                <label className="label">ربات تلگرامی</label>
                <select name="telegramBotId" className="input" defaultValue="">
                  <option value="">هنوز مشخص نیست</option>
                  {telegramBots.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.title}
                    </option>
                  ))}
                </select>
              </div>
            )}
            <div>
              <label className="label">هزینه هاستینگ/سرور (اختیاری — تومان)</label>
              <input name="hostingPrice" type="number" min={0} defaultValue={0} className="input" dir="ltr" />
            </div>
            {addonServices.length > 0 && (
              <div>
                <label className="label">خدمات اضافه</label>
                <div className="max-h-28 space-y-1 overflow-y-auto rounded-lg border border-[var(--border-subtle-soft)] p-2">
                  {addonServices.map((a) => (
                    <label key={a.id} className="flex items-center gap-2 text-[11px]">
                      <input type="checkbox" name="addonServiceIds" value={a.id} />
                      {a.title}
                    </label>
                  ))}
                </div>
              </div>
            )}
            <div>
              <label className="label">مبلغ پیش‌فاکتور طراحی (تومان)</label>
              <input name="quotedDesignPrice" type="number" min={0} defaultValue={0} className="input" dir="ltr" />
            </div>

            {result && !result.ok && (
              <p className="rounded-lg bg-rose-50 dark:bg-rose-500/10 px-2 py-1.5 text-[11px] text-rose-700 dark:text-rose-300">{result.error}</p>
            )}

            <div className="flex gap-2">
              <button type="submit" disabled={pending} className="btn btn-primary flex-1">
                {pending ? "در حال ساخت..." : "ساخت معامله"}
              </button>
              <button type="button" onClick={() => setOpen(false)} className="btn btn-ghost">
                انصراف
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
