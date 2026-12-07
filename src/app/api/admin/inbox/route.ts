import { getCurrentUser } from "@/lib/auth";
import { cached } from "@/lib/cache";
import { fetchRecentInboxMessages, isInboxConfigured } from "@/lib/inbox";
import type { InboxMessage } from "@/lib/inbox";

/**
 * صندوق ورودی ایمیل (IMAP) — نسخه ۳.۱
 *
 * چرا این روت اضافه شد؟ قبلاً این بخش یک Server Component بود که **داخل بدنه‌ی
 * صفحه‌ی /admin/notifications** اجرا می‌شد و اتصال IMAP می‌تواند چند ثانیه طول
 * بکشد (یا timeout بخورد). نتیجه‌ی عملی: هر باز کردن صفحه و هر `router.refresh()`
 * بعد از هر اکشن، منتظر IMAP می‌ماند و صفحه «قفل‌شده» به نظر می‌رسد — همان
 * چیزی که مالک گزارش کرد («وقتی روی یک اکشن کلیک می‌کنی قفل می‌شود»).
 *
 * حالا:
 *  - بارگذاری **درخواستی و کلاینتی** است (دکمه‌ی «دریافت ایمیل‌ها»)؛
 *  - نتیجه ۶۰ ثانیه در کش درون‌پردازه‌ای می‌ماند (single-flight) تا ایمیل‌های
 *    تکراری/کلیک‌های پشت‌سرهم، اتصال IMAP جدید نسازند؛
 *  - فقط مالک (OWNER) دسترسی دارد — مثل خودِ صفحه.
 */

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** عمر کش پیش‌نمایش صندوق: ۶۰ ثانیه. */
const INBOX_CACHE_MS = 60_000;

export async function GET() {
  const user = await getCurrentUser();
  if (!user || user.role !== "OWNER") {
    return Response.json({ ok: false, error: "FORBIDDEN" }, { status: 403 });
  }

  if (!isInboxConfigured()) {
    return Response.json({ ok: true, configured: false, messages: [] as InboxMessage[] });
  }

  try {
    const result = await cached("admin:inbox:preview", INBOX_CACHE_MS, () =>
      fetchRecentInboxMessages(20),
    );
    if (!result.ok) {
      return Response.json({ ok: false, configured: true, error: result.error }, { status: 200 });
    }
    return Response.json({ ok: true, configured: true, messages: result.messages });
  } catch (error) {
    console.error("[admin/inbox] fetch failed", error);
    return Response.json({ ok: false, configured: true, error: "اتصال به صندوق ایمیل ناموفق بود." }, { status: 200 });
  }
}
