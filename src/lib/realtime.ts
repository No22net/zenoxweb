/**
 * هسته‌ی زیرساخت Realtime پنل ادمین (فاز ۱).
 *
 * معماری: هر رویداد مهم (سفارش جدید، پرداخت موفق، تیکت جدید، ...) یک ردیف در
 * جدول admin_notifications ثبت می‌کند و هم‌زمان با pg_notify روی کانال
 * admin_events پخش می‌شود. endpoint متمرکز /api/admin/realtime با یک کلاینت
 * pg اختصاصی روی این کانال LISTEN می‌کند و رویدادها را به‌صورت SSE به همه‌ی
 * ادمین‌های لاگین‌شده می‌فرستد.
 *
 * چرا pg_notify و نه polling دیتابیس در endpoint؟
 * - NOTIFY فوری است (زیر چند ده میلی‌ثانیه) و هیچ کوئری دوره‌ای به دیتابیس
 *   نمی‌فرستد — روی سرور ۲ هسته/۴ گیگ، سبک‌ترین راه ممکن.
 * - payload رویداد عمداً کوچک نگه داشته می‌شود (فقط id و نوع)؛ کلاینت بعد از
 *   دریافت رویداد، لیست/آمار مرتبط را با همان مکانیزم عادی خودش (React Query
 *   invalidation) تازه می‌کند — پس payload سنگین هرگز از دیتابیس به سیم
 *   منتقل نمی‌شود.
 */

import { sql } from "drizzle-orm";

import { db } from "@/db";
import { adminNotifications } from "@/db/schema";
import { newId } from "@/lib/auth";
import { sendStaffNotification } from "@/lib/telegram-staff";

/** نام کانال LISTEN/NOTIFY — یکتا برای کل پروژه. */
export const ADMIN_EVENTS_CHANNEL = "admin_events";

/** انواع رویداد پشتیبانی‌شده — باید با نقشه‌ی invalidation کلاینت هم‌خوان باشد. */
export type AdminEventType =
  | "new_order"
  | "order_status_changed"
  | "new_payment"
  | "new_ticket"
  | "new_ticket_message"
  | "new_user"
  | "new_contact_message"
  | "task_updated"
  | "reminder_due"
  | "lead_stage_changed"
  // افزوده‌ی فاز ۱ برای CRM — سرنخ تازه وارد به funnel
  | "new_lead"
  // افزوده‌ی pivot ۲.۰ — مشاوره و چت
  | "consultation_new"
  | "chat_new"
  | "invoice_paid"
  | "contract_approved";

export type AdminEventPayload = {
  id: string;
  type: AdminEventType;
  title: string;
  body?: string;
  link?: string;
  refType?: string | null;
  refId?: string | null;
  actorName?: string;
  createdAt: string;
};

/**
 * ثبت اعلان + پخش آن به همه‌ی کلاینت‌های زنده.
 *
 * این تابع هرگز throw نمی‌کند: اطلاع‌رسانی داخلی یک «مزیت» است، نه بخشی از
 * تراکنش اصلی — اگر به هر دلیلی (مثلا قطع موقت دیتابیس) شکست بخورد، اکشن
 * اصلی کاربر (ثبت سفارش/تیکت/...) باید بی‌تغییر موفق بماند. این قرارداد
 * دقیقا هم‌الگوی رفتار اطلاع‌رسانی پیامک/ایمیل موجود پروژه است.
 */
export async function notifyAdmins(event: {
  type: AdminEventType;
  title: string;
  body?: string;
  link?: string;
  refType?: string;
  refId?: string;
  actorName?: string;
}): Promise<void> {
  try {
    const id = newId();
    const createdAt = new Date();
    await db.insert(adminNotifications).values({
      id,
      type: event.type,
      title: event.title,
      body: event.body ?? "",
      link: event.link ?? "",
      refType: event.refType ?? null,
      refId: event.refId ?? null,
      actorName: event.actorName ?? "",
      createdAt,
    });

    const payload: AdminEventPayload = {
      id,
      type: event.type,
      title: event.title,
      body: event.body ?? "",
      link: event.link ?? "",
      refType: event.refType ?? null,
      refId: event.refId ?? null,
      actorName: event.actorName ?? "",
      createdAt: createdAt.toISOString(),
    };

    // pg_notify با پارامترهای bind — drizzle خودش مقدارها را امن منتقل می‌کند
    // (هر کاراکتر خاصی در متن فارسی/نام کاربر مشکلی نسازد). حد مجاز payload
    // در pg_notify حدود 8000 بایت است؛ payload ما چند صد بایت است پس همیشه امن.
    await db.execute(sql`SELECT pg_notify(${ADMIN_EVENTS_CHANNEL}, ${JSON.stringify(payload)})`);

    // همین اعلان، در همان لحظه به چت‌های خصوصی تأییدشده‌ی ربات تلگرام هم
    // می‌رود (سفارش، پشتیبانی، تماس، قرارداد، امنیت و ...). عمداً await
    // نمی‌شود تا شبکه‌ی تلگرام هرگز اکشن اصلی را کند/متوقف نکند؛ خود تابع
    // همه‌ی خطاها را می‌بلعد.
    void sendStaffNotification({ title: event.title, body: event.body, link: event.link });
  } catch (error) {
    console.error("[realtime] notifyAdmins failed", error);
  }
}

/** نسخه‌ی fire-and-forget برای فراخوانی در مسیرهایی که await نمی‌خواهند. */
export function notifyAdminsInBackground(event: Parameters<typeof notifyAdmins>[0]): void {
  void notifyAdmins(event);
}
