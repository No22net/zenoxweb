import { and, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { paymentProviderSettings, transactions } from "@/db/schema";
import { newId } from "@/lib/auth";
import { getPaymentProvider, listPaymentProviders } from "./registry";
import { PaymentProviderError } from "./types";

export { PaymentProviderError };


async function resolveProviderKey(requestedKey?: string): Promise<string> {
  const rows = await db.select().from(paymentProviderSettings).where(eq(paymentProviderSettings.isEnabled, true));
  const enabledConfigured = rows.filter((row) => {
    const provider = getPaymentProvider(row.id);
    return provider && provider.isConfigured((row.config as Record<string, unknown>) ?? {});
  });

  if (enabledConfigured.length === 0) {
    throw new PaymentProviderError("درگاه پرداخت در حال حاضر توسط مدیر سایت غیرفعال است.");
  }

  if (requestedKey) {
    const match = enabledConfigured.find((r) => r.id === requestedKey);
    if (!match) {
      throw new PaymentProviderError("درگاه پرداخت انتخاب‌شده در دسترس نیست.");
    }
    return match.id;
  }

  const preferred = enabledConfigured.find((r) => r.isDefault) ?? enabledConfigured[0];
  return preferred.id;
}

export async function startPayment(params: {
  /** سفارش — یکی از orderId یا invoiceId الزامی است */
  orderId?: string;
  /** فاکتور (پرداخت قسط قرارداد یا فاکتور مستقل) */
  invoiceId?: string;
  amount: number;
  baseUrl: string;
  description?: string;
  /** اگر checkout به مشتری اجازه‌ی انتخاب درگاه بدهد */
  requestedProviderKey?: string;
}): Promise<{ redirectUrl: string; transactionId: string }> {
  if (!params.orderId && !params.invoiceId) {
    throw new PaymentProviderError("پرداخت بدون شناسه‌ی سفارش یا فاکتور معتبر نیست.");
  }
  const providerKey = await resolveProviderKey(params.requestedProviderKey);
  const settingsRow = (
    await db
      .select()
      .from(paymentProviderSettings)
      .where(eq(paymentProviderSettings.id, providerKey))
      .limit(1)
  )[0];
  const provider = getPaymentProvider(providerKey);
  if (!provider || !settingsRow) {
    // نباید برسد اینجا چون resolveProviderKey همین‌ها را چک کرده، اما برای type-safety:
    throw new PaymentProviderError("درگاه پرداخت در دسترس نیست.");
  }

  const result = await provider.createPayment({
    orderId: params.orderId,
    invoiceId: params.invoiceId,
    amount: params.amount,
    baseUrl: params.baseUrl,
    description: params.description,
    config: (settingsRow.config as Record<string, unknown>) ?? {},
  });

  const transactionId = newId();
  await db.insert(transactions).values({
    id: transactionId,
    orderId: params.orderId ?? null,
    invoiceId: params.invoiceId ?? null,
    gateway: providerKey,
    amount: params.amount,
    status: "PENDING",
    authority: result.providerRef,
  });

  return { transactionId, redirectUrl: result.redirectUrl };
}

export async function verifyPayment(params: {
  orderId?: string;
  invoiceId?: string;
  providerKey: string;
  amount: number;
  query: Record<string, string | string[] | undefined>;
}): Promise<{ success: true; refId: string; transactionId: string } | { success: false; message: string }> {
  // ── کشف درگاه از خودِ تراکنش، نه از پارامتر URL ─────────────────────────
  // نسخه ۳.۲.۲ (رفع یک آسیب‌پذیری واقعی): `providerKey` از query string همان
  // کال‌بک می‌آمد. یعنی هر کسی می‌توانست با
  //   /api/payment/callback?order=…&provider=TEST&result=SUCCESS
  // درگاه آزمایشی (که همیشه تایید می‌کند) را انتخاب کند و سفارش را بدون
  // پرداخت «پرداخت‌شده» کند — حتی وقتی درگاه آزمایشی در پنل غیرفعال بود،
  // چون verifyPayment اصلاً isEnabled را چک نمی‌کرد.
  //
  // حالا تنها منبع حقیقت، تراکنش PENDING ثبت‌شده در دیتابیس است؛ درگاه از
  // روی همان ردیف خوانده می‌شود، باید در پنل فعال باشد و مبلغ هم دقیقاً با
  // مبلغ سفارش/فاکتور بخواند. پارامتر provider فقط برای لاگ باقی می‌ماند.
  const authority =
    typeof params.query.Authority === "string" ? params.query.Authority : undefined;
  const sepToken =
    typeof params.query.Token === "string"
      ? params.query.Token
      : typeof params.query.token === "string"
        ? params.query.token
        : undefined;
  // شناسه‌ی صریح تراکنش — صفحه‌ی شبیه‌ساز TEST همین را می‌فرستد. بدون آن
  // (و بدون Authority/Token) هیچ تراکنشی نباید حدس زده شود.
  const txId = typeof params.query.tx === "string" ? params.query.tx : undefined;
  const txRows = await db
    .select()
    .from(transactions)
    .where(
      params.invoiceId
        ? eq(transactions.invoiceId, params.invoiceId)
        : eq(transactions.orderId, params.orderId ?? ""),
    )
    .orderBy(desc(transactions.createdAt));

  const pendingRows = txRows.filter((row) => row.status === "PENDING");
  // هیچ fallback «تنها تراکنش در انتظار» نداریم: بدون شناسه‌ی منطبق، درخواست
  // رد می‌شود. این fallback قبلاً اجازه می‌داد کال‌بک دستی با یک سفارش و
  // `?result=SUCCESS` (بدون دانستن tx/Authority) پرداخت را تایید کند.
  const tx =
    (txId ? pendingRows.find((row) => row.id === txId) : undefined) ??
    (authority ? pendingRows.find((row) => row.authority === authority) : undefined) ??
    (sepToken ? pendingRows.find((row) => row.authority === sepToken) : undefined);

  if (!tx) {
    return { success: false, message: "تراکنش در انتظار مرتبط با این پرداخت پیدا نشد." };
  }
  const gateway = tx.gateway;
  if (params.providerKey && params.providerKey !== gateway) {
    console.warn(
      `[payment] callback provider mismatch (query=${params.providerKey}, tx=${gateway}) — tx is authoritative`,
    );
  }
  if (tx.amount !== params.amount) {
    return { success: false, message: "مبلغ تراکنش با مبلغ سفارش هم‌خوانی ندارد." };
  }

  const verifiedProvider = getPaymentProvider(gateway);
  const enabledSettings = (
    await db
      .select()
      .from(paymentProviderSettings)
      .where(and(eq(paymentProviderSettings.id, gateway), eq(paymentProviderSettings.isEnabled, true)))
      .limit(1)
  )[0];
  if (!verifiedProvider || !enabledSettings) {
    return { success: false, message: "درگاه این تراکنش فعال نیست." };
  }

  const result = await verifiedProvider.verifyPayment({
    query: params.query,
    amount: params.amount,
    config: (enabledSettings.config as Record<string, unknown>) ?? {},
  });

  if (result.success) {
    await db
      .update(transactions)
      .set({ status: "SUCCESS", refId: result.refId })
      .where(eq(transactions.id, tx.id));
    return { success: true, refId: result.refId, transactionId: tx.id };
  }

  await db.update(transactions).set({ status: "FAILED" }).where(eq(transactions.id, tx.id));
  return { success: false, message: result.message };
}

export function listAllProviderDefinitions() {
  return listPaymentProviders().map((p) => ({ key: p.key, label: p.label }));
}
