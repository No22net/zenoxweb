"use server";

import { randomBytes, randomUUID } from "node:crypto";
import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { asc, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { contractInstallments, contracts, invoices, users } from "@/db/schema";
import { hashPassword, newId, requireOwner, requireContractWorkspace, requireUser } from "@/lib/auth";
import { ActionError, signalSuccess, type ActionResult } from "@/lib/action-signals";
import { auditLogInBackground } from "@/lib/audit";
import { toman } from "@/lib/format";
import { markContractFullyPaid, recordManualPayment, recomputeContract } from "@/lib/billing";
import { notifyContractCreated, sendSms } from "@/lib/contract-notify";
import { deleteMediaFile, putMediaFile } from "@/lib/media-store";

/**
 * نسخه ۲.۹ — اکشن‌های مدیریت قرارداد (پنل ادمین).
 *
 * جریان پشتیبانی‌شده:
 *   ۱) ثبت قرارداد = مشتری (حساب موجود یا ساخت خودکار) + مبلغ کل + PDF +
 *      اقساط (با تاریخ سررسید دلخواه یا شناور)
 *   ۲) به‌ازای هر قسط یک فاکتور با لینک پرداخت اختصاصی ساخته می‌شود
 *   ۳) ارسال لینک تایید/پرداخت با پیامک
 *   ۴) پرداخت دستی / تسویه کامل / لغو
 *
 * قرارداد نتیجه‌ی این اکشن‌ها: موفقیت پیام‌دار با `return signalSuccess(...)`
 * و خطا با `throw new ActionError(...)`. دلیلِ return به‌جای throw برای
 * موفقیت: پاسخ خطای اکشن (500) از سوی کلاینت دوباره فرستاده می‌شد و هر
 * کلیک تا ۴ بار اجرا می‌شد (۴ قسط/پیامک/سفارش تکراری). FeedbackForm مقدار
 * برگشتی را می‌خواند و به toast تبدیل می‌کند.
 *
 * قاعده‌ی دسترسی: ثبت و ویرایش با `orders` (بخش فروش)؛ عملیات پولی (ثبت
 * پرداخت دستی، تسویه کامل، لغو قرارداد) فقط مالک — هم‌راستا با سیاست
 * امنیتی پروژه که بخش‌های مالی را OWNER-only نگه می‌دارد.
 */

const str = (fd: FormData, key: string) => String(fd.get(key) ?? "").trim();
const int = (fd: FormData, key: string) => {
  const raw = str(fd, key).replace(/[^\d]/g, "");
  const n = Number(raw);
  return Number.isFinite(n) ? n : 0;
};

function newToken(): string {
  return randomBytes(24).toString("hex");
}

async function resolveBaseUrl(): Promise<string> {
  const env = process.env.NEXT_PUBLIC_SITE_URL;
  if (env) return env.replace(/\/$/, "");
  const h = await headers();
  const proto = h.get("x-forwarded-proto") ?? "http";
  return `${proto}://${h.get("host") ?? "localhost:3000"}`;
}

async function nextContractNo(): Promise<string> {
  const rows = await db.select({ c: sql<number>`count(*)` }).from(contracts);
  const n = Number(rows[0]?.c ?? 0) + 1;
  let year = String(new Date().getFullYear());
  try {
    year = new Intl.DateTimeFormat("fa-IR-u-ca-persian", { year: "numeric" }).format(new Date());
  } catch {
    /* fallback به سال میلادی */
  }
  return `ZX-${year}-${String(n).padStart(3, "0")}`;
}

/** ذخیره‌ی PDF قرارداد در دیتابیس (`media_files`) — فقط PDF، سقف ۲۰ مگابایت. */
async function saveContractPdf(file: File): Promise<string> {
  const isPdf = file.type === "application/pdf" || /\.pdf$/i.test(file.name || "");
  if (!isPdf) throw new ActionError("فقط فایل PDF مجاز است.");
  if (file.size > 20 * 1024 * 1024) throw new ActionError("حجم PDF نباید بیشتر از ۲۰ مگابایت باشد.");

  const name = `${randomUUID()}.pdf`;
  const data = Buffer.from(await file.arrayBuffer());
  await putMediaFile({ path: `contracts/${name}`, mimeType: "application/pdf", data });
  return `/uploads/contracts/${name}`;
}

/**
 * ساخت (یا پیداکردن) حساب کاربری مشتری قرارداد.
 * حساب تازه با رمز غیرقابل‌استفاده ساخته می‌شود و مشتری از مسیر «فراموشی رمز»
 * با کد یک‌بارمصرف پیامکی رمز خودش را تعیین می‌کند — یعنی ورود اول با OTP.
 */
async function resolveCustomer(input: {
  mode: string;
  userId: string;
  name: string;
  phone: string;
  email: string;
}): Promise<{ userId: string; isNew: boolean }> {
  const phone = input.phone.replace(/[\s-]/g, "");

  if (input.mode === "existing") {
    if (input.userId) {
      const rows = await db.select({ id: users.id }).from(users).where(eq(users.id, input.userId)).limit(1);
      if (rows[0]) return { userId: rows[0].id, isNew: false };
    }
    if (phone) {
      const rows = await db.select({ id: users.id }).from(users).where(eq(users.phone, phone)).limit(1);
      if (rows[0]) return { userId: rows[0].id, isNew: false };
    }
    throw new ActionError("مشتری انتخاب‌شده پیدا نشد؛ ابتدا او را جست‌وجو کنید یا حساب جدید بسازید.");
  }

  if (!input.name || input.name.length < 3) throw new ActionError("نام و نام خانوادگی مشتری را کامل وارد کنید.");
  if (!/^09\d{9}$/.test(phone)) throw new ActionError("شماره موبایل معتبر نیست (مثال: 09123456789).");

  const existing = await db.select({ id: users.id }).from(users).where(eq(users.phone, phone)).limit(1);
  if (existing[0]) return { userId: existing[0].id, isNew: false };

  const email = input.email.trim().toLowerCase();
  const id = newId();
  await db.insert(users).values({
    id,
    name: input.name,
    email: email || `${phone}@customers.zenoxweb.ir`,
    phone,
    role: "CUSTOMER",
    permissions: [],
    // رمز تصادفی که به هیچ‌کس اعلام نمی‌شود؛ مشتری با «فراموشی رمز» + کد
    // پیامکی رمز خودش را می‌سازد (همان ورود OTP که مالک خواسته).
    passwordHash: hashPassword(randomBytes(24).toString("hex")),
    phoneVerified: true,
    emailVerified: Boolean(email),
  });

  return { userId: id, isNew: true };
}

type ParsedInstallment = { title: string; amount: number; dueDate: Date | null };

function parseInstallments(fd: FormData): ParsedInstallment[] {
  const titles = fd.getAll("instTitle").map((v) => String(v ?? "").trim());
  const amounts = fd.getAll("instAmount").map((v) => Number(String(v ?? "").replace(/[^\d]/g, "")) || 0);
  const dues = fd.getAll("instDue").map((v) => String(v ?? "").trim());
  const out: ParsedInstallment[] = [];
  for (let i = 0; i < titles.length; i++) {
    const amount = amounts[i] ?? 0;
    if (!titles[i] && !amount) continue;
    const raw = dues[i] ?? "";
    let dueDate: Date | null = null;
    if (raw) {
      const d = new Date(raw);
      if (!Number.isNaN(d.getTime())) dueDate = d;
    }
    out.push({ title: titles[i] || `قسط ${i + 1}`, amount, dueDate });
  }
  return out;
}

/* ------------------------------ ثبت قرارداد ------------------------------ */

export async function createContractAction(formData: FormData): Promise<void> {
  const actor = await requireContractWorkspace();

  const title = str(formData, "title") || "قرارداد طراحی سایت";
  const amount = int(formData, "amount");
  const summary = str(formData, "summary");
  const customerName = str(formData, "customerName");
  const customerPhone = str(formData, "phone").replace(/[\s-]/g, "");
  const customerEmail = str(formData, "email");
  const startDateRaw = str(formData, "startDate");
  const mode = str(formData, "customerMode") || "new";

  if (!(amount > 0)) throw new ActionError("مبلغ کل قرارداد را وارد کنید.");

  const customer = await resolveCustomer({
    mode,
    userId: str(formData, "userId"),
    name: customerName,
    phone: customerPhone,
    email: customerEmail,
  });

  const userRows = await db.select().from(users).where(eq(users.id, customer.userId)).limit(1);
  const customerUser = userRows[0];
  if (!customerUser) throw new ActionError("حساب مشتری پیدا نشد.");

  let installments = parseInstallments(formData);
  const sum = installments.reduce((t, i) => t + i.amount, 0);
  if (sum > amount) {
    throw new ActionError(`جمع اقساط (${toman(sum)}) از مبلغ قرارداد (${toman(amount)}) بیشتر است.`);
  }
  if (installments.length === 0) installments = [{ title: "پرداخت کامل", amount, dueDate: null }];

  // PDF فقط بعد از اعتبارسنجی اقساط ذخیره می‌شود تا ورودی نامعتبر فایل یتیم نسازد.
  let pdfPath = "";
  const pdf = formData.get("pdf");
  if (pdf instanceof File && pdf.size > 0) pdfPath = await saveContractPdf(pdf);

  const contractId = newId();
  const contractNo = str(formData, "contractNo") || (await nextContractNo());
  const now = new Date();

  try {
    await db.transaction(async (tx) => {
      await tx.insert(contracts).values({
        id: contractId,
        token: newToken(),
        contractNo,
        title,
        customerName: customerUser.name,
        customerPhone: customerUser.phone ?? "",
        pdfPath,
        summary,
        status: "PENDING",
        amount,
        paidAmount: 0,
        startDate: startDateRaw ? new Date(startDateRaw) : now,
        userId: customer.userId,
        createdBy: actor.id,
        updatedAt: now,
      });

      for (let i = 0; i < installments.length; i++) {
        const inst = installments[i];
        const installmentId = newId();
        await tx.insert(contractInstallments).values({
          id: installmentId,
          contractId,
          seq: i + 1,
          title: inst.title,
          amount: inst.amount,
          dueDate: inst.dueDate,
          status: "PENDING",
          updatedAt: now,
        });
        await tx.insert(invoices).values({
          id: newId(),
          token: newToken(),
          title: `${inst.title} — ${title}`,
          customerName: customerUser.name,
          customerPhone: customerUser.phone ?? "",
          amount: inst.amount,
          description: `پرداخت ${inst.title} قرارداد ${contractNo}.`,
          status: "UNPAID",
          contractId,
          installmentId,
          userId: customer.userId,
          createdBy: actor.id,
        });
      }
    });
  } catch (error) {
    if (pdfPath) {
      await deleteMediaFile(pdfPath.replace(/^\/uploads\//, "")).catch((cleanupError) => {
        console.error("createContract: پاک‌سازی PDF نیمه‌کاره ناموفق بود", cleanupError);
      });
    }
    throw error;
  }

  auditLogInBackground({
    actorId: actor.id,
    actorName: actor.name,
    action: "CONTRACT_CREATED",
    entityType: "contract",
    entityId: contractId,
    details: { contractNo, amount, installments: installments.length, customer: customerUser.phone },
  });

  const baseUrl = await resolveBaseUrl();
  void notifyContractCreated({ contractId, baseUrl, isNewAccount: customer.isNew }).catch((error) =>
    console.error("createContract: notify failed", error),
  );

  revalidatePath("/admin/contracts");
  revalidatePath("/support/contracts");
  revalidatePath("/admin/finance");
  // مسیر بعد از ثبت بسته به این است که قرارداد از پنل ادمین ساخته شده یا از
  // فضای کاری پشتیبانی — نقش SUPPORT به /admin دسترسی ندارد.
  const listBase = actor.role === "SUPPORT" ? "/support/contracts" : "/admin/contracts";
  redirect(`${listBase}/${contractId}?created=${pdfPath ? "1" : "nopdf"}`);
}

/* ------------------------------- ویرایش‌ها ------------------------------- */

export async function updateContractAction(formData: FormData): Promise<ActionResult> {
  const actor = await requireContractWorkspace();
  const id = str(formData, "id");
  if (!id) throw new ActionError("شناسه قرارداد نامعتبر است.");

  const rows = await db.select().from(contracts).where(eq(contracts.id, id)).limit(1);
  if (!rows[0]) throw new ActionError("قرارداد یافت نشد.");

  const amount = int(formData, "amount");
  const values: Partial<typeof contracts.$inferInsert> = {
    title: str(formData, "title") || rows[0].title,
    contractNo: str(formData, "contractNo") || rows[0].contractNo,
    summary: str(formData, "summary"),
    amount: amount > 0 ? amount : rows[0].amount,
    customerName: str(formData, "customerName") || rows[0].customerName,
    customerPhone: str(formData, "customerPhone").replace(/[\s-]/g, "") || rows[0].customerPhone,
    updatedAt: new Date(),
  };
  const startDateRaw = str(formData, "startDate");
  if (startDateRaw) values.startDate = new Date(startDateRaw);

  const pdf = formData.get("pdf");
  if (pdf instanceof File && pdf.size > 0) values.pdfPath = await saveContractPdf(pdf);

  await db.update(contracts).set(values).where(eq(contracts.id, id));
  await recomputeContract(id);

  auditLogInBackground({
    actorId: actor.id,
    actorName: actor.name,
    action: "CONTRACT_UPDATED",
    entityType: "contract",
    entityId: id,
    details: { contractNo: values.contractNo },
  });

  revalidatePath(`/admin/contracts/${id}`);
  revalidatePath("/admin/contracts");
  revalidatePath("/admin/finance");
  return signalSuccess("قرارداد به‌روزرسانی شد.");
}

/* -------------------------------- اقساط --------------------------------- */

export async function addInstallmentAction(formData: FormData): Promise<ActionResult> {
  const actor = await requireContractWorkspace();
  const contractId = str(formData, "contractId");
  const title = str(formData, "title");
  const amount = int(formData, "amount");
  const dueRaw = str(formData, "dueDate");

  const rows = await db.select().from(contracts).where(eq(contracts.id, contractId)).limit(1);
  const contract = rows[0];
  if (!contract) throw new ActionError("قرارداد یافت نشد.");
  if (!(amount > 0)) throw new ActionError("مبلغ قسط را وارد کنید.");

  const existing = await db
    .select({ id: contractInstallments.id })
    .from(contractInstallments)
    .where(eq(contractInstallments.contractId, contractId));
  const seq = existing.length + 1;
  const installmentId = newId();
  const now = new Date();

  await db.insert(contractInstallments).values({
    id: installmentId,
    contractId,
    seq,
    title: title || `قسط ${seq}`,
    amount,
    dueDate: dueRaw ? new Date(dueRaw) : null,
    status: "PENDING",
    updatedAt: now,
  });

  await db.insert(invoices).values({
    id: newId(),
    token: newToken(),
    title: `${title || `قسط ${seq}`} — ${contract.title}`,
    customerName: contract.customerName,
    customerPhone: contract.customerPhone,
    amount,
    description: `پرداخت ${title || `قسط ${seq}`} قرارداد ${contract.contractNo}.`,
    status: "UNPAID",
    contractId,
    installmentId,
    userId: contract.userId,
    createdBy: actor.id,
  });

  auditLogInBackground({
    actorId: actor.id,
    actorName: actor.name,
    action: "INSTALLMENT_ADDED",
    entityType: "contract",
    entityId: contractId,
    details: { seq, amount },
  });

  revalidatePath(`/admin/contracts/${contractId}`);
  revalidatePath("/admin/finance");
  return signalSuccess(`قسط ${seq} اضافه شد و لینک پرداخت آن ساخته شد.`);
}

export async function updateInstallmentAction(formData: FormData): Promise<ActionResult> {
  const actor = await requireContractWorkspace();
  const id = str(formData, "id");
  const contractId = str(formData, "contractId");
  const title = str(formData, "title");
  const amount = int(formData, "amount");
  const dueRaw = str(formData, "dueDate");
  const status = str(formData, "status");

  const rows = await db.select().from(contractInstallments).where(eq(contractInstallments.id, id)).limit(1);
  const inst = rows[0];
  if (!inst) throw new ActionError("قسط یافت نشد.");

  const values: Partial<typeof contractInstallments.$inferInsert> = {
    title: title || inst.title,
    updatedAt: new Date(),
  };
  const nextAmount = amount > 0 ? amount : Number(inst.amount);
  const nextPaid = Number(inst.paidAmount);
  // قاعده‌ی سخت‌گیرانه: یک قسطِ تسویه‌شده هرگز با «ذخیره‌ی ویرایش» به
  // «در انتظار» برنمی‌گردد (قبلاً این اتفاق می‌افتاد چون select وضعیت، مقدار
  // PAID را در گزینه‌ها نداشت و همان گزینه‌ی اول ارسال می‌شد). فقط وقتی مبلغ
  // جدید از پرداختی بیشتر شود، قسط دوباره باز می‌شود.
  if (nextPaid > 0 && nextPaid >= nextAmount) values.status = "PAID";
  else if (["PENDING", "WAIVED"].includes(status)) values.status = status;
  else values.status = "PENDING";
  if (amount > 0) values.amount = amount;
  if (dueRaw) values.dueDate = new Date(dueRaw);
  else if (str(formData, "clearDue") === "1") values.dueDate = null;

  await db.update(contractInstallments).set(values).where(eq(contractInstallments.id, id));

  // مبلغ فاکتورِ لینک‌دار هم باید با مبلغ جدید قسط بخواند
  if (amount > 0) {
    const invRows = await db
      .select({ id: invoices.id, status: invoices.status })
      .from(invoices)
      .where(eq(invoices.installmentId, id));
    for (const inv of invRows) {
      if (inv.status === "UNPAID") await db.update(invoices).set({ amount }).where(eq(invoices.id, inv.id));
    }
  }

  await recomputeContract(contractId);
  auditLogInBackground({
    actorId: actor.id,
    actorName: actor.name,
    action: "INSTALLMENT_UPDATED",
    entityType: "contract",
    entityId: contractId,
    details: { installmentId: id, amount, status },
  });

  revalidatePath(`/admin/contracts/${contractId}`);
  revalidatePath("/admin/finance");
  return signalSuccess("قسط به‌روزرسانی شد.");
}

export async function deleteInstallmentAction(formData: FormData): Promise<ActionResult> {
  const actor = await requireContractWorkspace();
  const id = str(formData, "id");
  const contractId = str(formData, "contractId");

  const rows = await db.select().from(contractInstallments).where(eq(contractInstallments.id, id)).limit(1);
  const inst = rows[0];
  if (!inst) throw new ActionError("قسط یافت نشد.");
  if (Number(inst.paidAmount) > 0) {
    throw new ActionError("این قسط پرداختی دارد و قابل حذف نیست؛ می‌توانید مبلغش را ویرایش کنید.");
  }

  const invRows = await db.select({ id: invoices.id }).from(invoices).where(eq(invoices.installmentId, id));
  for (const inv of invRows) {
    await db.delete(invoices).where(eq(invoices.id, inv.id));
  }
  await db.delete(contractInstallments).where(eq(contractInstallments.id, id));
  await recomputeContract(contractId);

  auditLogInBackground({
    actorId: actor.id,
    actorName: actor.name,
    action: "INSTALLMENT_DELETED",
    entityType: "contract",
    entityId: contractId,
    details: { installmentId: id },
  });

  revalidatePath(`/admin/contracts/${contractId}`);
  revalidatePath("/admin/finance");
  return signalSuccess("قسط حذف شد.");
}

/* ---------------------------- عملیات پولی ----------------------------- */

export async function recordManualPaymentAction(formData: FormData): Promise<ActionResult> {
  const actor = await requireOwner();
  const contractId = str(formData, "contractId");
  const installmentId = str(formData, "installmentId");
  const amount = int(formData, "amount");
  const note = str(formData, "note");

  const result = await recordManualPayment({
    contractId,
    installmentId: installmentId || undefined,
    amount,
    note,
    actorName: actor.name,
  });
  if (!result.ok) throw new ActionError(result.message);

  auditLogInBackground({
    actorId: actor.id,
    actorName: actor.name,
    action: "CONTRACT_MANUAL_PAYMENT",
    entityType: "contract",
    entityId: contractId,
    details: { amount, installmentId, note },
  });

  revalidatePath(`/admin/contracts/${contractId}`);
  revalidatePath("/admin/finance");
  revalidatePath("/admin/contracts");
  return signalSuccess(result.message);
}

export async function markFullyPaidAction(formData: FormData): Promise<ActionResult> {
  const actor = await requireOwner();
  const contractId = str(formData, "contractId");
  const note = str(formData, "note");

  const result = await markContractFullyPaid({ contractId, note, actorName: actor.name });
  if (!result.ok) throw new ActionError(result.message);

  auditLogInBackground({
    actorId: actor.id,
    actorName: actor.name,
    action: "CONTRACT_FULLY_PAID",
    entityType: "contract",
    entityId: contractId,
    details: { note },
  });

  revalidatePath(`/admin/contracts/${contractId}`);
  revalidatePath("/admin/finance");
  revalidatePath("/admin/contracts");
  return signalSuccess(result.message);
}

export async function cancelContractAction(formData: FormData): Promise<ActionResult> {
  const actor = await requireOwner();
  const contractId = str(formData, "contractId");
  const rows = await db.select().from(contracts).where(eq(contracts.id, contractId)).limit(1);
  if (!rows[0]) throw new ActionError("قرارداد یافت نشد.");

  await db.update(contracts).set({ status: "CANCELED", updatedAt: new Date() }).where(eq(contracts.id, contractId));

  const invRows = await db
    .select({ id: invoices.id, status: invoices.status })
    .from(invoices)
    .where(eq(invoices.contractId, contractId));
  for (const inv of invRows) {
    if (inv.status === "UNPAID") await db.update(invoices).set({ status: "CANCELED" }).where(eq(invoices.id, inv.id));
  }

  auditLogInBackground({
    actorId: actor.id,
    actorName: actor.name,
    action: "CONTRACT_CANCELED",
    entityType: "contract",
    entityId: contractId,
  });

  revalidatePath(`/admin/contracts/${contractId}`);
  revalidatePath("/admin/contracts");
  revalidatePath("/admin/finance");
  return signalSuccess("قرارداد لغو شد و لینک‌های پرداخت باطل گردید.");
}

/**
 * بایگانی قرارداد از لیست فروش — نسخه ۳.۲.۲.
 * فقط یک زمان‌مهر است؛ هیچ داده/فاکتور/اقساطی حذف نمی‌شود و لینک عمومی
 * قرارداد (توکن) دست‌نخورده می‌ماند. تصمیم مالک: «فقط از لیست پنهان شود».
 */
export async function archiveContractAction(formData: FormData): Promise<ActionResult> {
  const actor = await requireContractWorkspace();
  const contractId = str(formData, "contractId");
  const rows = await db.select().from(contracts).where(eq(contracts.id, contractId)).limit(1);
  if (!rows[0]) throw new ActionError("قرارداد یافت نشد.");
  await db.update(contracts).set({ archivedAt: new Date(), updatedAt: new Date() }).where(eq(contracts.id, contractId));
  auditLogInBackground({
    actorId: actor.id,
    actorName: actor.name,
    action: "CONTRACT_ARCHIVED",
    entityType: "contract",
    entityId: contractId,
  });
  revalidatePath("/admin/contracts");
  revalidatePath("/support/contracts");
  return signalSuccess("قرارداد از لیست فروش پنهان شد؛ از تب «بایگانی» قابل بازگرداندن است.");
}

/** بازگرداندن قرارداد بایگانی‌شده به لیست فروش. */
export async function restoreContractAction(formData: FormData): Promise<ActionResult> {
  const actor = await requireContractWorkspace();
  const contractId = str(formData, "contractId");
  const rows = await db.select().from(contracts).where(eq(contracts.id, contractId)).limit(1);
  if (!rows[0]) throw new ActionError("قرارداد یافت نشد.");
  await db.update(contracts).set({ archivedAt: null, updatedAt: new Date() }).where(eq(contracts.id, contractId));
  auditLogInBackground({
    actorId: actor.id,
    actorName: actor.name,
    action: "CONTRACT_RESTORED",
    entityType: "contract",
    entityId: contractId,
  });
  revalidatePath("/admin/contracts");
  revalidatePath("/support/contracts");
  return signalSuccess("قرارداد به لیست فروش برگشت.");
}

/** ثبت وضعیت قرارداد بدون تغییر مبالغ — برای دکمه‌های جریان کار. */
export async function setContractStatusAction(formData: FormData): Promise<ActionResult> {
  const actor = await requireContractWorkspace();
  const contractId = str(formData, "contractId");
  const status = str(formData, "status");
  const allowed = ["DRAFT", "PENDING", "APPROVED", "IN_PROGRESS", "DELIVERED", "CANCELED"];
  if (!allowed.includes(status)) throw new ActionError("وضعیت نامعتبر است.");

  const rows = await db.select().from(contracts).where(eq(contracts.id, contractId)).limit(1);
  if (!rows[0]) throw new ActionError("قرارداد یافت نشد.");

  await db.update(contracts).set({ status, updatedAt: new Date() }).where(eq(contracts.id, contractId));
  auditLogInBackground({
    actorId: actor.id,
    actorName: actor.name,
    action: "CONTRACT_STATUS_CHANGED",
    entityType: "contract",
    entityId: contractId,
    details: { status },
  });

  revalidatePath(`/admin/contracts/${contractId}`);
  revalidatePath("/admin/contracts");
  return signalSuccess("وضعیت قرارداد تغییر کرد.");
}

/* ------------------------------ ارسال لینک ------------------------------ */

/**
 * ارسال پیامکی لینک تایید قرارداد + لینک پرداخت قسط‌های باز به مشتری.
 * اگر هیچ سرویس پیامکی پیکربندی نشده باشد خطا نمی‌دهیم؛ فقط در پیام می‌گوییم.
 */
export async function sendContractLinksAction(formData: FormData): Promise<ActionResult> {
  await requireContractWorkspace();
  const contractId = str(formData, "contractId");
  const rows = await db.select().from(contracts).where(eq(contracts.id, contractId)).limit(1);
  const contract = rows[0];
  if (!contract) throw new ActionError("قرارداد یافت نشد.");

  const baseUrl = await resolveBaseUrl();
  const instRows = await db
    .select()
    .from(contractInstallments)
    .where(eq(contractInstallments.contractId, contractId))
    .orderBy(asc(contractInstallments.seq));
  const invRows = await db
    .select({
      token: invoices.token,
      installmentId: invoices.installmentId,
      amount: invoices.amount,
      status: invoices.status,
    })
    .from(invoices)
    .where(eq(invoices.contractId, contractId));

  const openLines: string[] = [];
  for (const inst of instRows) {
    if (inst.status !== "PENDING" || Number(inst.amount) <= 0) continue;
    const inv = invRows.find((i) => i.installmentId === inst.id && i.status === "UNPAID");
    if (inv) openLines.push(`${inst.title}: ${baseUrl}/pay/${inv.token}`);
  }

  const text = [
    `قرارداد «${contract.title}»${contract.contractNo ? ` (${contract.contractNo})` : ""} — مبلغ کل ${toman(contract.amount)}.`,
    `تایید قرارداد: ${baseUrl}/contract/${contract.token}`,
    ...openLines,
  ].join(String.fromCharCode(10));

  const sent = await sendSms({ to: contract.customerPhone, text, event: "CONTRACT_CREATED" });

  revalidatePath(`/admin/contracts/${contractId}`);
  if (!sent) {
    throw new ActionError(
      `لینک‌ها آماده شد اما پیامک ارسال نشد (سرویس پیامکی پیکربندی نشده یا شماره خالی است). شماره: ${contract.customerPhone}`,
    );
  }
  return signalSuccess(`لینک قرارداد و ${openLines.length} لینک پرداخت برای ${contract.customerPhone} ارسال شد.`);
}

/* ------------------------ جست‌وجوی مشتری برای فرم ------------------------ */

export async function searchCustomersAction(query: string): Promise<
  { id: string; name: string; phone: string; email: string }[]
> {
  await requireUser();
  const q = query.trim();
  if (q.length < 2) return [];
  const like = `%${q}%`;
  const rows = await db
    .select({ id: users.id, name: users.name, phone: users.phone, email: users.email })
    .from(users)
    .where(sql`(${users.name} ILIKE ${like} OR ${users.phone} ILIKE ${like} OR ${users.email} ILIKE ${like})`)
    .orderBy(asc(users.name))
    .limit(12);
  // نسخه ۳.۶ — users.phone برای حساب‌های گوگل قبل از تکمیل خالی است؛
  // فرم قرارداد رشته می‌خواهد، نه null.
  return rows.map((r) => ({ ...r, phone: r.phone ?? "" }));
}
