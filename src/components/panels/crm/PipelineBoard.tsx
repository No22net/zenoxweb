"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { moveDealStageAction, convertDealToOrderAction } from "@/app/actions/crm";
import { toman, toFa } from "@/lib/format";
import Icon from "@/components/Icon";
import type { CrmCustomer, CrmDeal, CrmPipelineStage } from "@/lib/crm";
import LivePoller from "@/components/LivePoller";
import { emitError, emitSuccess } from "@/lib/ui-feedback";

export default function PipelineBoard({
  stages,
  deals,
  customers,
}: {
  stages: CrmPipelineStage[];
  deals: CrmDeal[];
  customers: CrmCustomer[];
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  // آپدیت خوش‌بینانه: نگاشت dealId -> stageId که فوراً روی UI اعمال می‌شود، تا
  // پاسخ سرور برسد و router.refresh() داده‌ی واقعی را جایگزین کند. اگر سرور
  // خطا برگرداند، این override پاک می‌شود و کارت به ستون قبلی برمی‌گردد.
  const [optimisticStage, setOptimisticStage] = useState<Record<string, string>>({});
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dragOverStage, setDragOverStage] = useState<string | null>(null);
  // فاز ۲: مودال «دلیل از دست رفت» — قبل از ثبت در ستون بازنده باز می‌شود
  const [lostModal, setLostModal] = useState<{ dealId: string; stageId: string } | null>(null);

  const customerById = useMemo(() => new Map(customers.map((c) => [c.id, c])), [customers]);

  function effectiveStageId(deal: CrmDeal): string {
    return optimisticStage[deal.id] ?? deal.stageId;
  }

  function onDrop(stageId: string) {
    setDragOverStage(null);
    const dealId = draggingId;
    setDraggingId(null);
    if (!dealId) return;
    const deal = deals.find((d) => d.id === dealId);
    if (!deal || effectiveStageId(deal) === stageId) return;
    if (deal.convertedOrderId) {
      setError("این معامله قبلاً به سفارش تبدیل شده و قابل جابه‌جایی نیست.");
      return;
    }

    // فاز ۲: دراپ روی ستون «بازنده» → مودال دلیل اجباری
    const targetStage = stages.find((s) => s.id === stageId);
    if (targetStage?.title === "بازنده") {
      setLostModal({ dealId, stageId });
      return;
    }

    setError(null);
    setOptimisticStage((prev) => ({ ...prev, [dealId]: stageId }));
    startTransition(async () => {
      const res = await moveDealStageAction(dealId, stageId);
      if (!res.ok) {
        setError(res.error);
        emitError(res.error ?? "جابه‌جایی معامله انجام نشد.");
        setOptimisticStage((prev) => {
          const next = { ...prev };
          delete next[dealId];
          return next;
        });
      } else {
        router.refresh();
      }
    });
  }

  function submitLostReason(reason: string) {
    if (!lostModal) return;
    const { dealId, stageId } = lostModal;
    setLostModal(null);
    setError(null);
    setOptimisticStage((prev) => ({ ...prev, [dealId]: stageId }));
    startTransition(async () => {
      const res = await moveDealStageAction(dealId, stageId, reason);
      if (!res.ok) {
        setError(res.error);
        emitError(res.error ?? "جابه‌جایی معامله انجام نشد.");
        setOptimisticStage((prev) => {
          const next = { ...prev };
          delete next[dealId];
          return next;
        });
      } else {
        emitSuccess("معامله با ثبت دلیل، بسته شد.");
        router.refresh();
      }
    });
  }

  function handleConvert(dealId: string) {
    setError(null);
    startTransition(async () => {
      const res = await convertDealToOrderAction(dealId);
      if (!res.ok) {
        setError(res.error);
        emitError(res.error ?? "تبدیل معامله به سفارش انجام نشد.");
      } else {
        emitSuccess("معامله به سفارش تبدیل شد.");
        router.refresh();
      }
    });
  }

  return (
    <div className="space-y-2">
      <LivePoller intervalMs={30000} />
      {error && (
        <div className="rounded-lg bg-rose-50 dark:bg-rose-500/10 px-3 py-2 text-xs text-rose-700 dark:text-rose-300">{error}</div>
      )}

      {/* فاز ۲: مودال اجباری «دلیل از دست رفت» */}
      {lostModal && (
        <LostReasonModal
          dealTitle={deals.find((d) => d.id === lostModal.dealId)?.title ?? ""}
          onCancel={() => setLostModal(null)}
          onSubmit={submitLostReason}
        />
      )}
      <div className="flex gap-3 overflow-x-auto pb-2">
        {stages.map((stage) => {
          const stageDeals = deals.filter((d) => effectiveStageId(d) === stage.id);
          const stageTotal = stageDeals.reduce((sum, d) => sum + d.totalAmount, 0);
          const isOver = dragOverStage === stage.id;

          return (
            <div
              key={stage.id}
              onDragOver={(e) => {
                e.preventDefault();
                setDragOverStage(stage.id);
              }}
              onDragLeave={() => setDragOverStage((s) => (s === stage.id ? null : s))}
              onDrop={(e) => {
                e.preventDefault();
                onDrop(stage.id);
              }}
              className={`glass card flex w-72 shrink-0 flex-col p-3 transition-colors ${isOver ? "ring-2 ring-indigo-400" : ""}`}
            >
              <div className="mb-2 flex items-center justify-between px-1">
                <h3 className={`text-xs font-black ${stage.isTerminal ? "text-[var(--text-tertiary)]" : "text-[var(--text-primary)]"}`}>{stage.title}</h3>
                <span className="text-[10px] font-bold text-[var(--text-tertiary)]">{toman(stageTotal)}</span>
              </div>

              {stageDeals.length > 0 && (
                <div className="mb-1 px-1 text-left text-[10px] font-bold text-[var(--text-tertiary)]">{toFa(stageDeals.length)} معامله</div>
              )}

              <div className="flex min-h-24 flex-col gap-2">
                {stageDeals.map((deal) => {
                  const customer = customerById.get(deal.customerId);
                  return (
                    <div
                      key={deal.id}
                      draggable={!deal.convertedOrderId}
                      onDragStart={() => setDraggingId(deal.id)}
                      onDragEnd={() => setDraggingId(null)}
                      className={`cursor-grab rounded-xl border border-[var(--border-subtle-soft)] bg-[var(--bg-raised)] p-3 text-xs shadow-sm active:cursor-grabbing ${
                        draggingId === deal.id ? "opacity-40" : ""
                      } ${deal.convertedOrderId ? "cursor-default opacity-70" : ""}`}
                    >
                      <p className="font-bold text-[var(--text-primary)]">{deal.title}</p>
                      <p className="mt-0.5 text-[11px] text-[var(--text-tertiary)]">{customer?.name ?? "—"}</p>
                      {deal.lostReason && (
                        <p className="mt-1 rounded bg-rose-50 px-1.5 py-0.5 text-[10px] text-rose-700 dark:bg-rose-500/10 dark:text-rose-300">دلیل: {deal.lostReason}</p>
                      )}
                      <div className="mt-2 flex items-center justify-between">
                        <span className="text-[11px] font-bold text-emerald-700 dark:text-emerald-400">{toman(deal.totalAmount)}</span>
                        {deal.convertedOrderId ? (
                          <Link href={`/admin/orders/${deal.convertedOrderId}`} className="text-[10px] font-bold text-[var(--brand)] hover:underline">
                            مشاهده‌ی سفارش
                          </Link>
                        ) : (
                          <button
                            type="button"
                            title="ساخت سفارش واقعی از این معامله (نیاز به قالب/ربات انتخاب‌شده و مشتری متصل به حساب کاربری)"
                            disabled={pending}
                            onClick={() => handleConvert(deal.id)}
                            className="rounded-lg bg-[var(--brand)] px-2 py-1 text-[10px] font-bold text-white hover:bg-indigo-700 disabled:opacity-50"
                          >
                            تبدیل به سفارش
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
                {stageDeals.length === 0 && (
                  <div className="flex flex-1 items-center justify-center rounded-xl border border-dashed border-[var(--border-subtle)] py-6 text-[11px] text-[var(--text-tertiary)]">
                    خالی
                  </div>
                )}
              </div>
            </div>
          );
        })}
        {stages.length === 0 && (
          <div className="glass card flex w-full items-center justify-center gap-2 p-8 text-xs text-[var(--text-tertiary)]">
            <Icon src="info" size={16} />
            هیچ مرحله‌ای تعریف نشده — از تنظیمات CRM اضافه کنید.
          </div>
        )}
      </div>
    </div>
  );
}

/* فاز ۲: مودال ثبت دلیل از دست رفت — اجباری هنگام دراپ روی ستون «بازنده» */
function LostReasonModal({
  dealTitle,
  onCancel,
  onSubmit,
}: {
  dealTitle: string;
  onCancel: () => void;
  onSubmit: (reason: string) => void;
}) {
  const [reason, setReason] = useState("");
  const suggestions = ["قیمت بالاتر از بودجه", "رفت به رقیب", "پاسخ نداد", "لغو شد از سمت مشتری", "زمان‌بندی مناسب نبود"];

  return (
    <div className="fixed inset-0 z-[90] grid place-items-center bg-black/50 p-4" onClick={onCancel}>
      <div className="glass card w-full max-w-md p-5" onClick={(e) => e.stopPropagation()}>
        <h3 className="text-sm font-black text-[var(--text-primary)]">دلیل از دست رفت</h3>
        <p className="mt-1 text-xs text-[var(--text-tertiary)]">معامله «{dealTitle}» به «بازنده» منتقل می‌شود — ثبت دلیل اجباری است.</p>
        <textarea
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          rows={3}
          autoFocus
          placeholder="مثلا: قیمت بالاتر از بودجه مشتری بود..."
          className="mt-3 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-raised)]/80 px-3 py-2 text-xs outline-none focus:border-[var(--brand)] bg-[var(--bg-raised)]/60"
        />
        <div className="mt-2 flex flex-wrap gap-1.5">
          {suggestions.map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => setReason(s)}
              className="rounded-full bg-[var(--surface-2)] px-2.5 py-1 text-[10px] font-bold text-[var(--text-secondary)] transition hover:bg-[var(--border-subtle)] "
            >
              {s}
            </button>
          ))}
        </div>
        <div className="mt-4 flex items-center gap-2">
          <button
            type="button"
            disabled={!reason.trim()}
            onClick={() => onSubmit(reason.trim())}
            className="btn btn-primary flex-1 py-2 text-xs disabled:opacity-40"
          >
            ثبت در «بازنده»
          </button>
          <button type="button" onClick={onCancel} className="btn btn-ghost px-4 py-2 text-xs">
            انصراف
          </button>
        </div>
      </div>
    </div>
  );
}
