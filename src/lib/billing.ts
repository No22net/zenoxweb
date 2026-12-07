import { desc, eq, or, sql, type SQL } from "drizzle-orm";
import { db } from "@/db";
import { contractInstallments, contracts, invoices, orders, users } from "@/db/schema";
import { newId } from "@/lib/auth";
import { toman } from "@/lib/format";
import { logOrderEvent } from "@/lib/order-events";
import { notifyInstallmentPaid } from "@/lib/contract-notify";
import { notifyAdminsInBackground } from "@/lib/realtime";

/**
 * نسخه ۲.۹ — موتور تسویه‌ی قرارداد و اقساط.
 *
 * این ماژول «غیر اکشن» است (نه "use server") تا هم از callback درگاه، هم از
 * تست‌ها و هم از اکشن‌های پنل ادمین قابل‌فراخوانی باشد.
 *
 * قواعد:
 *  - هر پرداخت باید به یک قسط (contract_installments) گره بخورد؛ قسط‌های
 *    جزئی هم پشتیبانی می‌شوند (paid_amount کمتر از amount بماند → PENDING).
 *  - contract.paid_amount همیشه «مجموع paid_amount همه‌ی اقساط» است؛ با
 *    بازمحاسبه تعیین می‌شود نه جمع انباشته، تا هیچ‌وقت از دقت نیفتد.
 *  - اولین پرداختِ موفق (قسط اول یا کل مبلغ) → سفارش خودکار ساخته می‌شود و
 *    اجرای پروژه آغاز می‌شود. این دقیقاً همان قاعده‌ای است که مالک سایت
 *    خواسته: «وقتی پرداخت اولیه یا کامل انجام شد، شروع به ساخت می‌کنیم».
 */

export type SettleResult = {
  ok: boolean;
  message: string;
  contractId?: string;
  installmentId?: string;
  orderStarted?: boolean;
  fullyPaid?: boolean;
  alreadySettled?: boolean;
};

/** بازمحاسبه‌ی مجموع پرداختی و وضعیت قرارداد از روی اقساط. */
export async function recomputeContract(contractId: string): Promise<void> {
  const rows = await db.select().from(contracts).where(eq(contracts.id, contractId)).limit(1);
  const contract = rows[0];
  if (!contract) return;

  const instRows = await db
    .select({
      paid: sql<number>`coalesce(sum(${contractInstallments.paidAmount}), 0)`,
      anyPaid: sql<number>`coalesce(count(*) filter (where ${contractInstallments.paidAmount} > 0), 0)`,
      allSettled: sql<number>`coalesce(count(*) filter (where ${contractInstallments.amount} > 0 AND ${contractInstallments.paidAmount} < ${contractInstallments.amount}), 0)`,
    })
    .from(contractInstallments)
    .where(eq(contractInstallments.contractId, contractId));
  const agg = instRows[0];
  const paid = Number(agg?.paid ?? 0);
  const unpaidCount = Number(agg?.allSettled ?? 0);
  const hasPaidSomething = Number(agg?.anyPaid ?? 0) > 0;

  let status = contract.status;
  if (status !== "CANCELED" && status !== "DRAFT") {
    if (contract.amount > 0 && paid >= contract.amount) status = "PAID";
    else if (hasPaidSomething) status = "PARTIALLY_PAID";
    else if (status === "PARTIALLY_PAID" || status === "PAID") status = "APPROVED";
  }
  if (status === "PAID" && unpaidCount > 0) status = "PARTIALLY_PAID";

  await db
    .update(contracts)
    .set({ paidAmount: paid, status, updatedAt: new Date() })
    .where(eq(contracts.id, contractId));
}

/**
 * ساخت خودکار سفارش برای قرارداد — فقط وقتی اولین پرداخت انجام شده باشد و
 * هنوز سفارشی ساخته نشده باشد. وضعیت IN_PROGRESS یعنی «شروع ساخت».
 * اگر قرارداد به حساب کاربری وصل نباشد سفارشی ساخته نمی‌شود (orders.customerId
 * اجباری است) و نتیجه false برمی‌گردد تا ادمین از پنل باخبر شود.
 */
export async function ensureContractOrder(contractId: string): Promise<boolean> {
  const rows = await db.select().from(contracts).where(eq(contracts.id, contractId)).limit(1);
  const contract = rows[0];
  if (!contract || contract.orderId) return Boolean(contract?.orderId);
  if (!contract.userId) return false;

  const userRows = await db.select().from(users).where(eq(users.id, contract.userId)).limit(1);
  if (!userRows[0]) return false;

  const orderId = newId();
  const now = new Date();
  await db.insert(orders).values({
    id: orderId,
    customerId: contract.userId,
    productType: "TEMPLATE",
    customizationNotes: contract.summary || contract.title,
    quotedDesignPrice: contract.amount || null,
    totalPrice: contract.amount || null,
    status: "IN_PROGRESS",
    contractAcceptedAt: contract.approvedAt ?? now,
    approvedAt: contract.approvedAt ?? now,
    paidAt: now,
    adminNote: `ایجادشده خودکار از قرارداد ${contract.contractNo || contract.title} (${contract.id})`,
    updatedAt: now,
  });
  await db.update(contracts).set({ orderId, updatedAt: now }).where(eq(contracts.id, contractId));

  logOrderEvent({
    orderId,
    eventType: "ORDER_CREATED",
    description: `سفارش به‌صورت خودکار از قرارداد ${contract.contractNo || contract.title} ساخته شد.`,
    actor: null,
  });
  logOrderEvent({
    orderId,
    eventType: "PAID",
    description: `پرداخت اولیه قرارداد ${contract.contractNo || contract.title} تایید شد — شروع اجرا.`,
    actor: null,
  });
  logOrderEvent({
    orderId,
    eventType: "STATUS_CHANGED",
    description: `وضعیت سفارش به «در حال اجرا» تغییر کرد (آغاز اجرا پس از پرداخت قرارداد).`,
    actor: null,
  });

  notifyAdminsInBackground({
    type: "new_order",
    title: `پروژه ${contract.customerName} شروع شد`,
    body: `قرارداد ${contract.contractNo || contract.title} — پرداخت اولیه ثبت و سفارش اجرا ساخته شد.`,
    link: `/admin/orders/${orderId}`,
    refType: "order",
    refId: orderId,
  });

  return true;
}

/**
 * تسویه‌ی یک پرداخت فاکتور — مسیر مشترک کال‌بک درگاه، درگاه آزمایشی و
 * «ثبت پرداخت دستی» در پنل ادمین. idempotent است: پرداخت تکراری پاسخ
 * alreadySettled می‌دهد و هیچ اطلاع‌رسانی تکراری نمی‌فرستد.
 */
export async function settleInvoicePayment(params: {
  invoiceId: string;
  refId?: string | null;
  /** مبلغ واقعی دریافتی — اگر کمتر از مبلغ قسط باشد، پرداخت جزئی ثبت می‌شود */
  amount?: number;
  /** پرداخت دستی توسط ادمین (کارت به کارت/نقدی) به‌جای درگاه */
  manual?: boolean;
  actorName?: string;
}): Promise<SettleResult> {
  const invRows = await db.select().from(invoices).where(eq(invoices.id, params.invoiceId)).limit(1);
  const invoice = invRows[0];
  if (!invoice) return { ok: false, message: "فاکتور یافت نشد." };
  if (invoice.status === "PAID") {
    return {
      ok: true,
      message: "این فاکتور قبلاً تسویه شده است.",
      contractId: invoice.contractId ?? undefined,
      installmentId: invoice.installmentId ?? undefined,
      alreadySettled: true,
    };
  }
  if (invoice.status === "CANCELED") return { ok: false, message: "این فاکتور باطل شده است." };

  const now = new Date();
  await db
    .update(invoices)
    .set({ status: "PAID", paidAt: now })
    .where(eq(invoices.id, invoice.id));

  if (!invoice.contractId) {
    notifyAdminsInBackground({
      type: "invoice_paid",
      title: `فاکتور پرداخت شد: ${invoice.customerName}`,
      body: `${invoice.title} — ${toman(invoice.amount)}`,
      link: "/admin/finance",
      refType: "invoice",
      refId: invoice.id,
    });
    return { ok: true, message: "پرداخت فاکتور ثبت شد." };
  }

  const contractId = invoice.contractId;
  const contractRows = await db.select().from(contracts).where(eq(contracts.id, contractId)).limit(1);
  const contract = contractRows[0];
  if (!contract) return { ok: true, message: "پرداخت ثبت شد." };

  let orderStarted = false;
  let installmentId = invoice.installmentId ?? undefined;

  if (installmentId) {
    const instRows = await db
      .select()
      .from(contractInstallments)
      .where(eq(contractInstallments.id, installmentId))
      .limit(1);
    const inst = instRows[0];
    if (inst && inst.status !== "PAID") {
      const credit = params.amount ?? invoice.amount;
      const nextPaid = Math.min(inst.amount, Number(inst.paidAmount) + Math.max(0, credit));
      const settled = nextPaid >= inst.amount;
      await db
        .update(contractInstallments)
        .set({
          paidAmount: nextPaid,
          status: settled ? "PAID" : inst.status,
          paidAt: settled ? now : inst.paidAt,
          payRef: params.refId ?? inst.payRef,
          updatedAt: now,
        })
        .where(eq(contractInstallments.id, inst.id));
    }
  }

  await recomputeContract(contractId);

  const afterRows = await db.select().from(contracts).where(eq(contracts.id, contractId)).limit(1);
  const after = afterRows[0];
  const firstPayment = !after?.orderId && Number(after?.paidAmount ?? 0) > 0;
  if (firstPayment) {
    orderStarted = await ensureContractOrder(contractId);
  }
  const fullyPaid = Boolean(after && after.amount > 0 && after.paidAmount >= after.amount);

  // اطلاع‌رسانی — در پس‌زمینه؛ شکست آن هرگز پاسخ پرداخت را خراب نمی‌کند
  if (installmentId) {
    void notifyInstallmentPaid({
      contractId,
      installmentId,
      amount: params.amount ?? invoice.amount,
      refId: params.refId ?? null,
      full: fullyPaid,
      orderStarted,
    }).catch((error) => console.error("billing: notify failed", error));
  }

  const label = params.actorName ? ` (ثبت دستی توسط ${params.actorName})` : "";
  logOrderEventIfAny(after?.orderId, {
    eventType: "PAID",
    description: `پرداخت ${toman(params.amount ?? invoice.amount)} برای قرارداد ${contract.contractNo || contract.title} تایید شد.${label}`,
  });

  return {
    ok: true,
    message: fullyPaid ? "پرداخت ثبت شد — قرارداد تسویه کامل شد." : "پرداخت ثبت شد.",
    contractId,
    installmentId,
    orderStarted,
    fullyPaid,
  };
}

function logOrderEventIfAny(
  orderId: string | null | undefined,
  entry: { eventType: "PAID" | "STATUS_CHANGED" | "NOTE_ADDED"; description: string },
): void {
  if (!orderId) return;
  try {
    logOrderEvent({ orderId, eventType: entry.eventType, description: entry.description, actor: null });
  } catch (error) {
    console.error("billing: logOrderEvent failed", error);
  }
}

/**
 * ثبت پرداخت دستی روی یک قسط (کارت به کارت، نقدی، چک) — مقدار واردشده به
 * paid_amount اضافه می‌شود؛ اگر به مبلغ قسط برسد قسط PAID و فاکتورش تسویه
 * می‌شود. برای «پرداخت کامل قرارداد» از markContractFullyPaid استفاده کنید.
 */
export async function recordManualPayment(params: {
  contractId: string;
  installmentId?: string;
  amount: number;
  note?: string;
  actorName?: string;
}): Promise<SettleResult> {
  const contractRows = await db.select().from(contracts).where(eq(contracts.id, params.contractId)).limit(1);
  const contract = contractRows[0];
  if (!contract) return { ok: false, message: "قرارداد یافت نشد." };
  if (!(params.amount > 0)) return { ok: false, message: "مبلغ پرداختی معتبر نیست." };

  const instRows = await db
    .select()
    .from(contractInstallments)
    .where(eq(contractInstallments.contractId, params.contractId))
    .orderBy(contractInstallments.seq);
  let inst = params.installmentId
    ? instRows.find((i) => i.id === params.installmentId)
    : instRows.find((i) => i.status !== "PAID" && i.status !== "WAIVED");
  if (!inst) return { ok: false, message: "قسطی برای ثبت پرداخت پیدا نشد؛ ابتدا یک قسط بسازید." };

  const now = new Date();
  const nextPaid = Math.min(inst.amount, Number(inst.paidAmount) + params.amount);
  const settled = nextPaid >= inst.amount;
  await db
    .update(contractInstallments)
    .set({
      paidAmount: nextPaid,
      status: settled ? "PAID" : inst.status,
      paidAt: settled ? now : inst.paidAt,
      payRef: params.note?.trim() || inst.payRef,
      note: params.note?.trim() || inst.note,
      updatedAt: now,
    })
    .where(eq(contractInstallments.id, inst.id));

  // فاکتور مرتبط با این قسط هم تسویه می‌شود تا لینک پرداخت آن برای مشتری
  // دیگر مبلغی نشان ندهد.
  const invRows = await db
    .select()
    .from(invoices)
    .where(eq(invoices.installmentId, inst.id))
    .limit(20);
  for (const inv of invRows) {
    if (inv.status !== "PAID") {
      await db.update(invoices).set({ status: "PAID", paidAt: now }).where(eq(invoices.id, inv.id));
    }
  }

  await recomputeContract(params.contractId);
  const after = (await db.select().from(contracts).where(eq(contracts.id, params.contractId)).limit(1))[0];
  const firstPayment = !after?.orderId && Number(after?.paidAmount ?? 0) > 0;
  const orderStarted = firstPayment ? await ensureContractOrder(params.contractId) : false;
  const fullyPaid = Boolean(after && after.amount > 0 && after.paidAmount >= after.amount);

  if (settled) {
    void notifyInstallmentPaid({
      contractId: params.contractId,
      installmentId: inst.id,
      amount: params.amount,
      refId: params.note ?? "پرداخت دستی",
      full: fullyPaid,
      orderStarted,
    }).catch((error) => console.error("billing: notify failed", error));
  }

  return {
    ok: true,
    message: settled
      ? `قسط «${inst.title || `شماره ${inst.seq}`}» تسویه شد.${fullyPaid ? " قرارداد تسویه کامل شد." : ""}`
      : `پرداخت جزئی ${toman(params.amount)} ثبت شد؛ باقی‌مانده‌ی قسط ${toman(inst.amount - nextPaid)}.`,
    contractId: params.contractId,
    installmentId: inst.id,
    orderStarted,
    fullyPaid,
  };
}

/**
 * «مدیریت پرداخت کامل» — باقی‌مانده‌ی قرارداد را در قالب یک قسط تسویه‌ی
 * نهایی می‌بندد و کل قرارداد را PAID می‌کند. اگر قسط بازِ دیگری مانده باشد
 * اول آن‌ها را تسویه می‌کند تا جمع اقساط همیشه با مبلغ قرارداد بخواند.
 */
export async function markContractFullyPaid(params: {
  contractId: string;
  note?: string;
  actorName?: string;
}): Promise<SettleResult> {
  const contractRows = await db.select().from(contracts).where(eq(contracts.id, params.contractId)).limit(1);
  const contract = contractRows[0];
  if (!contract) return { ok: false, message: "قرارداد یافت نشد." };

  const instRows = await db
    .select()
    .from(contractInstallments)
    .where(eq(contractInstallments.contractId, params.contractId))
    .orderBy(contractInstallments.seq);
  const now = new Date();

  let remaining = Math.max(0, Number(contract.amount) - Number(contract.paidAmount));
  const open = instRows.filter((i) => i.status !== "WAIVED" && Number(i.paidAmount) < Number(i.amount));

  if (open.length > 0) {
    // ابتدا قسط‌های باز تا حد مبلغشان تسویه می‌شوند
    for (const inst of open) {
      if (remaining <= 0) break;
      const gap = Math.min(remaining, Number(inst.amount) - Number(inst.paidAmount));
      await db
        .update(contractInstallments)
        .set({
          paidAmount: Number(inst.paidAmount) + gap,
          status: "PAID",
          paidAt: now,
          payRef: params.note?.trim() || inst.payRef || "تسویه دستی",
          updatedAt: now,
        })
        .where(eq(contractInstallments.id, inst.id));
      remaining -= gap;
    }
  } else if (remaining > 0 && contract.amount > 0) {
    // اقساط تمام شده‌اند ولی مبلغ قرارداد بیشتر است (پرداخت خارج از جدول)
    const lastSeq = instRows.length + 1;
    const id = newId();
    await db.insert(contractInstallments).values({
      id,
      contractId: contract.id,
      seq: lastSeq,
      title: "تسویه نهایی",
      amount: remaining,
      status: "PAID",
      paidAmount: remaining,
      paidAt: now,
      payRef: params.note?.trim() || "تسویه دستی",
      note: params.note ?? "",
      updatedAt: now,
    });
    remaining = 0;
  }

  await recomputeContract(params.contractId);
  const after = (await db.select().from(contracts).where(eq(contracts.id, params.contractId)).limit(1))[0];
  const orderStarted = after && !after.orderId ? await ensureContractOrder(params.contractId) : false;

  return {
    ok: true,
    message: "قرارداد به‌صورت کامل تسویه شد.",
    contractId: params.contractId,
    orderStarted: Boolean(orderStarted),
    fullyPaid: true,
  };
}

/**
 * قراردادهای یک مشتری — برای پروفایل ۳۶۰ درجه CRM (تب «قراردادها»).
 * تطبیق از دو سو انجام می‌شود: حساب کاربریِ لینک‌شده به مشتری CRM، یا
 * شماره موبایلِ ثبت‌شده روی قرارداد — تا مشتری‌هایی که هنوز حسابشان را
 * وصل نکرده‌اند هم قراردادهایشان دیده شود.
 */
export async function listContractsForCustomer(params: {
  userId?: string | null;
  phone?: string;
}) {
  const conditions: SQL<unknown>[] = [];
  if (params.userId) conditions.push(eq(contracts.userId, params.userId));
  const phone = (params.phone ?? "").replace(/[\s-]/g, "");
  if (phone) conditions.push(eq(contracts.customerPhone, phone));
  if (conditions.length === 0) return [];
  return db
    .select()
    .from(contracts)
    .where(conditions.length === 1 ? conditions[0] : or(...conditions))
    .orderBy(desc(contracts.createdAt));
}
