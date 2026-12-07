"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { contracts, invoices } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { PaymentProviderError, startPayment } from "@/lib/payment";

/**
 * نسخه ۲.۹ — شروع پرداخت یک فاکتور/قسط.
 *
 * دو مسیر ورودی:
 *  - `token`  → لینک عمومی `/pay/[token]` (بدون لاگین، توکن ۴۸ کاراکتری غیرقابل‌حدس)
 *  - `invoiceId` → از پنل کاربری؛ فقط صاحب فاکتور یا کارکنان مجاز
 *
 * خروجی همیشه یک redirect است: یا درگاه (provider خودش صفحه‌ی واسط را
 * می‌سازد) یا صفحه‌ی نتیجه‌ی ناموفق با دلیل قابل‌نمایش.
 */

async function baseUrl(): Promise<string> {
  const env = process.env.NEXT_PUBLIC_SITE_URL;
  if (env) return env.replace(/\/$/, "");
  const h = await headers();
  return `${h.get("x-forwarded-proto") ?? "http"}://${h.get("host") ?? "localhost:3000"}`;
}

function fail(params: Record<string, string>): never {
  const search = new URLSearchParams(params);
  redirect(`/payment/failed?${search.toString()}`);
}

/** پرداخت از لینک توکن‌دار (عمومی) — فرم صفحه /pay/[token] این را صدا می‌زند. */
export async function payInvoiceByTokenAction(formData: FormData): Promise<void> {
  const token = String(formData.get("token") ?? "").trim();
  if (!token) fail({ reason: "missing_target" });

  const rows = await db.select().from(invoices).where(eq(invoices.token, token)).limit(1);
  const invoice = rows[0];
  if (!invoice) fail({ reason: "invoice_not_found" });
  await startInvoicePayment(invoice);
}

/** پرداخت از پنل کاربری — فقط برای صاحب فاکتور/قرارداد. */
export async function payInvoiceAction(formData: FormData): Promise<void> {
  const invoiceId = String(formData.get("invoiceId") ?? "").trim();
  if (!invoiceId) fail({ reason: "missing_target" });

  const me = await getCurrentUser();
  if (!me) fail({ reason: "login_required" });

  const rows = await db.select().from(invoices).where(eq(invoices.id, invoiceId)).limit(1);
  const invoice = rows[0];
  if (!invoice) fail({ reason: "invoice_not_found" });

  const isStaff = me.role === "OWNER" || me.role === "ADMIN" || me.role === "SUPPORT";
  if (!isStaff && invoice.userId !== me.id) fail({ reason: "forbidden" });

  await startInvoicePayment(invoice);
}

async function startInvoicePayment(invoice: typeof invoices.$inferSelect): Promise<never> {
  if (invoice.status === "PAID") {
    redirect(`/payment/success?invoice=${invoice.id}&dup=1`);
  }
  if (invoice.status === "CANCELED") {
    fail({ invoice: invoice.id, reason: "invoice_canceled" });
  }
  if (!(invoice.amount > 0)) {
    fail({ invoice: invoice.id, reason: "zero_amount" });
  }
  // قرارداد لغوشده دیگر قابل پرداخت نیست
  if (invoice.contractId) {
    const cRows = await db.select().from(contracts).where(eq(contracts.id, invoice.contractId)).limit(1);
    if (cRows[0]?.status === "CANCELED") fail({ invoice: invoice.id, reason: "invoice_canceled" });
  }

  // redirect() خودش با NEXT_REDIRECT «throw» می‌کند؛ اگر داخل try/catch باشد
  // همان موفقیت به‌عنوان خطا گرفته می‌شود و پرداخت با «خطای درگاه» می‌شکند
  // (باگی که تست سرتاسری آن را آشکار کرد). پس ساخت لینک درگاه داخل try است،
  // ولی خودِ ریدایرکت بیرون از آن.
  let target: string;
  try {
    const result = await startPayment({
      invoiceId: invoice.id,
      amount: invoice.amount,
      baseUrl: await baseUrl(),
      description: invoice.title,
    });
    target = result.redirectUrl;
  } catch (error) {
    if (error instanceof PaymentProviderError) {
      fail({ invoice: invoice.id, reason: error.message });
    }
    console.error("payInvoice: startPayment failed", error);
    fail({ invoice: invoice.id, reason: "gateway_error" });
  }
  redirect(target);
}
