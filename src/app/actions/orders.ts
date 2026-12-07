"use server";

import { and, eq } from "drizzle-orm";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { db } from "@/db";
import { orders } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { PaymentProviderError, startPayment } from "@/lib/payment";
import { logOrderEvent } from "@/lib/order-events";

/**
 * نسخه ۲.۲.۰ — سفارش آنلاین قالب/ربات (submitCartAction) و سفارش «فقط دیپلوی»
 * (submitDeploymentOrderAction) حذف شدند: از pivot ۲.۰ جریان فروش سایت
 * «مشاوره → پیشنهاد → فاکتور/قرارداد → پرداخت» است و هیچ صفحه‌ای این دو
 * اکشن را صدا نمی‌زد (سبد خرید و صفحه دیپلوی فقط ریدایرکت می‌کنند).
 * مابقی جریان (تایید پیش‌فاکتور، تایید قرارداد و پرداخت) دست‌نخورده مانده است.
 */

export async function approveQuoteAction(formData: FormData) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  const orderId = String(formData.get("orderId") ?? "");
  const rows = await db
    .select()
    .from(orders)
    .where(and(eq(orders.id, orderId), eq(orders.customerId, user.id)))
    .limit(1);
  const order = rows[0];
  if (!order || order.status !== "QUOTED") redirect("/account");

  await db
    .update(orders)
    .set({ status: "APPROVED_BY_CUSTOMER", approvedAt: new Date(), updatedAt: new Date() })
    .where(eq(orders.id, orderId));
  logOrderEvent({
    orderId,
    eventType: "APPROVED",
    description: "مشتری پیش‌فاکتور را تایید کرد.",
    actor: { id: user.id, name: user.name, role: "CUSTOMER" },
  });
  revalidatePath(`/account/orders/${orderId}`);
  redirect(`/account/orders/${orderId}`);
}

/**
 * تایید صریح قرارداد توسط مشتری — پیش‌نیاز اجباری پرداخت. فقط زمان تایید
 * (contractAcceptedAt) را ثبت می‌کند و وضعیت سفارش را تغییر نمی‌دهد؛ خودِ
 * دکمه‌ی پرداخت هم در UI و هم در payOrderAction این ستون را چک می‌کند.
 */
export async function acceptContractAction(formData: FormData) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  const orderId = String(formData.get("orderId") ?? "");
  const rows = await db
    .select()
    .from(orders)
    .where(and(eq(orders.id, orderId), eq(orders.customerId, user.id)))
    .limit(1);
  const order = rows[0];
  if (!order || order.status !== "APPROVED_BY_CUSTOMER") redirect(`/account/orders/${orderId}`);

  if (!order.contractAcceptedAt) {
    await db
      .update(orders)
      .set({ contractAcceptedAt: new Date(), updatedAt: new Date() })
      .where(eq(orders.id, orderId));
    logOrderEvent({
      orderId,
      eventType: "APPROVED",
      description: "مشتری قرارداد سفارش را مطالعه و تایید کرد.",
      actor: { id: user.id, name: user.name, role: "CUSTOMER" },
    });
  }
  revalidatePath(`/account/orders/${orderId}`);
  redirect(`/account/orders/${orderId}`);
}

export async function payOrderAction(formData: FormData) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  const orderId = String(formData.get("orderId") ?? "");
  const requestedProviderKey = String(formData.get("providerKey") ?? "") || undefined;
  const rows = await db
    .select()
    .from(orders)
    .where(and(eq(orders.id, orderId), eq(orders.customerId, user.id)))
    .limit(1);
  const order = rows[0];
  if (!order || order.status !== "APPROVED_BY_CUSTOMER" || !order.totalPrice) {
    redirect(`/account/orders/${orderId}`);
  }
  // دفاع سمت سرور: حتی اگر کسی دکمه‌ی غیرفعال UI را دور بزند و مستقیم این
  // action را صدا کند، بدون تایید قرارداد (contractAcceptedAt) پرداخت شروع
  // نمی‌شود — این چک هرگز نباید فقط به رابط کاربری واگذار شود.
  if (!order!.contractAcceptedAt) {
    redirect(`/account/orders/${orderId}?paymentError=${encodeURIComponent("ابتدا باید قرارداد سفارش را مطالعه و تایید کنید.")}`);
  }

  // baseUrl برای callback_url درگاه پرداخت استفاده می‌شود، پس نباید مستقیماً
  // از هدر Host (که در تئوری توسط کلاینت قابل جعل است، مخصوصا اگر پراکسی
  // جلوی سرور آن را validate نکند) ساخته شود. در عوض همان متغیر محیطی
  // NEXT_PUBLIC_SITE_URL که در کل پروژه به‌عنوان آدرس معتبر سایت استفاده
  // می‌شود منبع اصلی است؛ Host header فقط fallback توسعه/تست است.
  let baseUrl = process.env.NEXT_PUBLIC_SITE_URL;
  if (!baseUrl) {
    const h = await headers();
    const host = h.get("host") ?? "localhost:3000";
    const proto = h.get("x-forwarded-proto") ?? "http";
    baseUrl = `${proto}://${host}`;
  }

  let result;
  try {
    result = await startPayment({
      orderId: order.id,
      amount: order.totalPrice as number,
      baseUrl,
      requestedProviderKey,
      description: `سفارش ${order.id}`,
    });
  } catch (error) {
    if (error instanceof PaymentProviderError) {
      redirect(`/account/orders/${orderId}?paymentError=${encodeURIComponent(error.message)}`);
    }
    throw error;
  }
  redirect(result.redirectUrl);
}
