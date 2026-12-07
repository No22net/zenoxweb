import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { orders, users } from "@/db/schema";
import type { AudienceType } from "@/lib/marketing-shared";
import { normalizeIranianMobile } from "./phone";
import type { AudienceRecipient, AudienceSnapshot, MarketingChannel } from "./types";

/**
 * تبدیل فیلتر مخاطب به لیست نهایی و قابل‌ارسال.
 *
 * قواعد ثابت این لایه:
 *   • فقط کاربران فعال.
 *   • فقط کسانی که کانال انتخابی را واقعاً دارند (شماره/ایمیل خالی حذف).
 *   • شماره‌ی موبایل با normalizeIranianMobile یکدست می‌شود.
 *   • تکراری‌ها (یک شماره برای دو حساب) فقط یک بار پیام می‌گیرند.
 *   • کسانی که از پیامک تبلیغاتی انصراف داده‌اند در کانال SMS کنار می‌روند.
 *   • شماره/ایمیل خراب باعث خطای کل کمپین نمی‌شود؛ فقط شمرده و رد می‌شود.
 *
 * خروجی یک snapshot است؛ سرویس کمپین همان لحظه آن را در جدول گیرندگان ذخیره
 * می‌کند تا تغییر مخاطب بین دسته‌های ارسال، ترکیب کمپین را عوض نکند.
 */

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

type UserRow = {
  id: string;
  name: string;
  phone: string | null;
  email: string;
  smsMarketingOptOut: boolean;
};

const userColumns = {
  id: users.id,
  name: users.name,
  phone: users.phone,
  email: users.email,
  smsMarketingOptOut: users.smsMarketingOptOut,
};

async function fetchUsers(audienceType: AudienceType, audienceParam: string): Promise<UserRow[]> {
  if (audienceType === "ALL") {
    return db.select(userColumns).from(users).where(eq(users.isActive, true));
  }

  if (audienceType === "VERIFIED_ONLY") {
    // verification وابسته به کانال است؛ هر دو حالت تاییدشده پذیرفته می‌شوند و
    // فیلتر نهایی کانال در ادامه انجام می‌شود (مثلاً ایمیل تاییدشده با موبایل
    // خالی نباید در لیست SMS بماند).
    return db
      .select(userColumns)
      .from(users)
      .where(and(eq(users.isActive, true)));
  }

  if (audienceType === "ROLE") {
    const role = audienceParam === "ADMIN" ? "ADMIN" : audienceParam === "OWNER" ? "OWNER" : "CUSTOMER";
    return db
      .select(userColumns)
      .from(users)
      .where(and(eq(users.isActive, true), eq(users.role, role)));
  }

  if (audienceType === "PRODUCT_BUYERS") {
    const orderRows = await db
      .select({ customerId: orders.customerId })
      .from(orders)
      .where(eq(orders.productType, audienceParam || "TEMPLATE"));
    const customerIds = [...new Set(orderRows.map((o) => o.customerId))];
    if (customerIds.length === 0) return [];
    return db
      .select(userColumns)
      .from(users)
      .where(and(eq(users.isActive, true), inArray(users.id, customerIds)));
  }

  if (audienceType === "ORDER_STATUS") {
    const orderRows = await db
      .select({ customerId: orders.customerId })
      .from(orders)
      .where(eq(orders.status, audienceParam || "PAID"));
    const customerIds = [...new Set(orderRows.map((o) => o.customerId))];
    if (customerIds.length === 0) return [];
    return db
      .select(userColumns)
      .from(users)
      .where(and(eq(users.isActive, true), inArray(users.id, customerIds)));
  }

  return [];
}

export async function resolveAudience(
  audienceType: AudienceType,
  audienceParam: string,
  channel: MarketingChannel,
): Promise<AudienceSnapshot> {
  const rows =
    audienceType === "VERIFIED_ONLY"
      ? await db
          .select(userColumns)
          .from(users)
          .where(
            and(
              eq(users.isActive, true),
              eq(channel === "SMS" ? users.phoneVerified : users.emailVerified, true),
            ),
          )
      : await fetchUsers(audienceType, audienceParam);

  const seen = new Set<string>();
  const recipients: AudienceRecipient[] = [];
  let duplicates = 0;
  let invalid = 0;
  let optOut = 0;

  for (const row of rows) {
    if (channel === "SMS" && row.smsMarketingOptOut) {
      optOut += 1;
      continue;
    }

    const raw = channel === "SMS" ? row.phone : row.email;
    if (!raw || !raw.trim()) continue; // این کاربر کانال انتخابی را ندارد.

    const address =
      channel === "SMS" ? normalizeIranianMobile(raw) : row.email.trim().toLowerCase();

    if (!address || (channel === "EMAIL" && !EMAIL_PATTERN.test(address))) {
      invalid += 1;
      continue;
    }

    if (seen.has(address)) {
      duplicates += 1;
      continue;
    }
    seen.add(address);
    recipients.push({ userId: row.id, name: row.name, address });
  }

  return { recipients, duplicates, invalid, optOut };
}
