import { after } from "next/server";
import { db } from "@/db";
import { orderEvents } from "@/db/schema";
import { newId } from "@/lib/auth";
import { notifyAdminsInBackground, type AdminEventType } from "@/lib/realtime";

/**
 * نگاشت رویداد سفارش به نوع اعلان Realtime ادمین‌ها — تنها نقطه‌ی مرکزی
 * اطلاع‌رسانی سفارش؛ همه‌ی مسیرهای ساخته‌شدن/تغییر سفارش (سبد خرید، دیپلوی،
 * کال‌بک درگاه، اکشن‌های ادمین) از logOrderEvent عبور می‌کنند.
 */
function realtimeTypeFor(eventType: OrderEventType): AdminEventType | null {
  switch (eventType) {
    case "ORDER_CREATED":
      return "new_order";
    case "PAID":
      return "new_payment";
    case "QUOTE_ISSUED":
    case "APPROVED":
    case "STATUS_CHANGED":
    case "PAYMENT_FAILED":
      return "order_status_changed";
    default:
      // FILE_UPLOADED / NOTE_ADDED — جزئیات روزمره‌اند؛ برای کاهش نویز اعلان گروهی نمی‌فرستیم
      return null;
  }
}

const REALTIME_TITLES: Record<OrderEventType, string> = {
  ORDER_CREATED: "سفارش جدید ثبت شد",
  QUOTE_ISSUED: "پیش‌فاکتور صادر شد",
  APPROVED: "سفارش توسط مشتری تایید شد",
  PAID: "پرداخت با موفقیت انجام شد",
  STATUS_CHANGED: "وضعیت سفارش تغییر کرد",
  FILE_UPLOADED: "فایل جدید روی سفارش",
  NOTE_ADDED: "یادداشت جدید روی سفارش",
  PAYMENT_FAILED: "پرداخت ناموفق بود",
};

export type OrderEventType =
  | "ORDER_CREATED"
  | "QUOTE_ISSUED"
  | "APPROVED"
  | "PAID"
  | "STATUS_CHANGED"
  | "FILE_UPLOADED"
  | "NOTE_ADDED"
  | "PAYMENT_FAILED";

type Actor = { id: string; name: string; role: "CUSTOMER" | "ADMIN" | "OWNER" } | null;

/**
 * ثبت یک رویداد در تاریخچه‌ی سفارش — هم مشتری (در پنل خودش) و هم ادمین (در
 * پنل مدیریت) این تایم‌لاین را می‌بینند، شبیه تاریخچه‌ی سفارش در سایت‌های
 * فروشگاهی («سفارش ثبت شد»، «پرداخت انجام شد»، «وضعیت به ... تغییر کرد»).
 * نوشتن رویداد با after() به پس‌زمینه موکول می‌شود تا کاربر منتظر آن نماند؛
 * چون این جدول صرفاً برای نمایش است، تاخیر چندمیلی‌ثانیه‌ای در ثبت آن قابل
 * چشم‌پوشی است و نباید مسیر اصلی سفارش را کند کند.
 */
export function logOrderEvent(params: {
  orderId: string;
  eventType: OrderEventType;
  description: string;
  actor: Actor;
}): void {
  after(async () => {
    await db.insert(orderEvents).values({
      id: newId(),
      orderId: params.orderId,
      actorId: params.actor?.id ?? null,
      actorName: params.actor?.name ?? "سیستم",
      actorRole: params.actor?.role ?? "SYSTEM",
      eventType: params.eventType,
      description: params.description,
    });

    // Realtime ادمین‌ها — همان‌جا که رویداد سفارش ثبت می‌شود، اعلان زنده هم
    // پخش می‌شود. شکست این بخش (notifyAdmins هرگز throw نمی‌کند) هیچ اثری روی
    // ثبت تاریخچه یا جریان سفارش ندارد.
    const rtType = realtimeTypeFor(params.eventType);
    if (rtType) {
      notifyAdminsInBackground({
        type: rtType,
        title: REALTIME_TITLES[params.eventType],
        body: params.description,
        link: `/admin/orders/${params.orderId}`,
        refType: "order",
        refId: params.orderId,
        actorName: params.actor?.name ?? "سیستم",
      });
    }
  });
}
