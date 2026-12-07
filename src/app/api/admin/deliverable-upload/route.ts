import { NextResponse } from "next/server";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { orders } from "@/db/schema";
import { requirePermission, type SessionUser } from "@/lib/auth";
import { logOrderEvent } from "@/lib/order-events";
import { isSameOriginRequest } from "@/lib/request-guard";
import { checkRateLimit } from "@/lib/rate-limit";

export const runtime = "nodejs";
export const maxDuration = 300; // آپلود فایل حجیم ممکن است چند دقیقه طول بکشد

const MAX_SIZE_BYTES = 500 * 1024 * 1024; // 500MB طبق تصمیم پروژه

/** امضای فایل ZIP: PK\x03\x04 (معمولی)، PK\x05\x06 (خالی)، PK\x07\x08 (چندبخشی). */
function isZipBuffer(buffer: Buffer): boolean {
  return (
    buffer.length >= 4 &&
    buffer[0] === 0x50 &&
    buffer[1] === 0x4b &&
    ((buffer[2] === 0x03 && buffer[3] === 0x04) ||
      (buffer[2] === 0x05 && buffer[3] === 0x06) ||
      (buffer[2] === 0x07 && buffer[3] === 0x08))
  );
}

/**
 * آپلود فایل نهایی زیپ سایت/ربات برای یک سفارش خاص، توسط ادمین/مالک.
 * فایل در private/deliverables (خارج از public/) ذخیره می‌شود تا فقط از طریق
 * مسیر دانلود احرازهویت‌شده (/account/orders/[id]/download) قابل‌دسترسی باشد،
 * نه با حدس زدن یک URL عمومی.
 */
export async function POST(request: Request) {
  let staff: SessionUser;
  try {
    staff = await requirePermission("orders");
  } catch {
    return NextResponse.json({ error: "دسترسی غیرمجاز است." }, { status: 401 });
  }

  // نسخه ۳.۲.۲ — هر آپلود تا ۵۰۰ مگابایت حافظه/دیسک می‌گیرد؛ Origin و نرخ
  // باید کنترل شوند تا با یک سشن دزدیده‌شده دیسک پر نشود.
  if (!isSameOriginRequest(request)) {
    return NextResponse.json({ error: "درخواست از دامنه‌ی مجاز نیامده است." }, { status: 403 });
  }
  const limit = checkRateLimit(`deliverable-upload:${staff.id}`, 20, 60 * 60_000);
  if (!limit.allowed) {
    return NextResponse.json(
      { error: "تعداد آپلود زیاد است؛ یک ساعت دیگر دوباره تلاش کنید." },
      { status: 429, headers: { "retry-after": String(limit.retryAfterSeconds) } },
    );
  }

  const contentLength = Number(request.headers.get("content-length") ?? "0");
  if (contentLength > MAX_SIZE_BYTES) {
    return NextResponse.json({ error: "حجم فایل نباید بیشتر از ۵۰۰ مگابایت باشد." }, { status: 413 });
  }

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return NextResponse.json({ error: "درخواست نامعتبر است." }, { status: 400 });
  }

  const orderId = String(formData.get("orderId") ?? "");
  const file = formData.get("file");
  if (!orderId) return NextResponse.json({ error: "سفارش مشخص نشده است." }, { status: 400 });
  if (!(file instanceof File)) return NextResponse.json({ error: "فایلی ارسال نشده است." }, { status: 400 });
  if (!file.name.toLowerCase().endsWith(".zip")) {
    return NextResponse.json({ error: "فقط فایل ZIP مجاز است." }, { status: 400 });
  }
  if (file.size > MAX_SIZE_BYTES) {
    return NextResponse.json({ error: "حجم فایل نباید بیشتر از ۵۰۰ مگابایت باشد." }, { status: 400 });
  }

  const order = (await db.select().from(orders).where(eq(orders.id, orderId)).limit(1))[0];
  if (!order) return NextResponse.json({ error: "سفارش پیدا نشد." }, { status: 404 });

  const buffer = Buffer.from(await file.arrayBuffer());
  // نسخه ۳.۲.۲ — اعتبارسنجی محتوای واقعی ZIP (امضای PK) مستقل از نام فایل؛
  // پسوند .zip به‌تنهایی قابل‌جعل است و فایل غیرمجاز نباید در مسیر تحویل
  // ذخیره شود.
  if (!isZipBuffer(buffer)) {
    return NextResponse.json({ error: "محتوای فایل یک آرشیو ZIP معتبر نیست." }, { status: 400 });
  }

  const storedName = `${randomUUID()}.zip`;
  const dir = path.join(process.cwd(), "private", "deliverables");
  await mkdir(dir, { recursive: true });
  await writeFile(path.join(dir, storedName), buffer);

  await db
    .update(orders)
    .set({
      deliverableFileName: file.name,
      deliverableStoredName: storedName,
      deliverableUploadedAt: new Date(),
      updatedAt: new Date(),
    })
    .where(eq(orders.id, orderId));

  logOrderEvent({
    orderId,
    eventType: "FILE_UPLOADED",
    description: `فایل نهایی تحویل (${file.name}) توسط تیم پشتیبانی آپلود شد.`,
    actor: { id: staff.id, name: staff.name, role: staff.role as "ADMIN" | "OWNER" },
  });

  return NextResponse.json({ ok: true, fileName: file.name });
}
