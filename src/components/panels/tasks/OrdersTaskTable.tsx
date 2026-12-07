import Link from "next/link";
import { faDateTime, ORDER_STATUS_LABELS, statusColor, toman } from "@/lib/format";
import { TASK_STATUS_LABELS, taskStatusColor } from "@/lib/tasks-shared";
import type { listOrdersWithTasks } from "@/lib/tasks";

type Row = Awaited<ReturnType<typeof listOrdersWithTasks>>[number];

export default function OrdersTaskTable({ rows }: { rows: Row[] }) {
  return (
    <div className="glass card overflow-x-auto p-6">
      <table className="data w-full min-w-[820px] table-cards">
        <thead>
          <tr>
            <th>شناسه سفارش</th>
            <th>مشتری</th>
            <th>وضعیت سفارش</th>
            <th>مبلغ</th>
            <th>تاریخ ثبت</th>
            <th>تسک مرتبط</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.order.id}>
              <td className="font-mono text-[11px]" data-label="شناسه سفارش">#{r.order.id.slice(0, 8)}</td>
              <td data-label="مشتری">{r.customerName ?? "—"}</td>
              <td data-label="وضعیت سفارش">
                <span className={`rounded-full border px-2 py-1 text-[11px] ${statusColor(r.order.status)}`}>
                  {ORDER_STATUS_LABELS[r.order.status] ?? r.order.status}
                </span>
              </td>
              <td data-label="مبلغ">{r.order.totalPrice ? toman(r.order.totalPrice) : "—"}</td>
              <td data-label="تاریخ ثبت">{faDateTime(r.order.createdAt)}</td>
              <td data-label="تسک مرتبط">
                {r.task ? (
                  <span className={`rounded-full border px-2 py-1 text-[11px] ${taskStatusColor(r.task.status)}`}>
                    {TASK_STATUS_LABELS[r.task.status as keyof typeof TASK_STATUS_LABELS]}
                  </span>
                ) : (
                  <span className="text-[11px] text-[var(--text-tertiary)] dark:text-[var(--text-tertiary)]">بدون تسک</span>
                )}
              </td>
              <td>
                <Link href={`/admin/orders/${r.order.id}`} className="btn btn-ghost !py-1 !px-3 text-xs">
                  مشاهده سفارش
                </Link>
              </td>
            </tr>
          ))}
          {rows.length === 0 && (
            <tr>
              <td colSpan={7} className="text-xs text-[var(--text-tertiary)]">
                سفارشی یافت نشد.
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}
