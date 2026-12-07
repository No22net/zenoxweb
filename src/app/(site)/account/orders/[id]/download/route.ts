import { readFile } from "node:fs/promises";
import path from "node:path";
import { and, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { db } from "@/db";
import { orders } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { hasAdminPermission } from "@/lib/permissions";

export const runtime = "nodejs";

/**
 * دانلود فایل نهایی تحویلی سفارش. فایل هرگز از مسیر public سرو نمی‌شود —
 * فقط مشتری صاحب همین سفارش، یا OWNER، یا ADMINی با دسترسی "orders" می‌تواند
 * دانلود کند (نه هر ADMINی صرفا به این خاطر که staff است).
 */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "ابتدا وارد حساب کاربری شوید." }, { status: 401 });

  const isStaff = user.role === "OWNER" || hasAdminPermission(user, "orders");
  const rows = await db
    .select()
    .from(orders)
    .where(isStaff ? eq(orders.id, id) : and(eq(orders.id, id), eq(orders.customerId, user.id)))
    .limit(1);
  const order = rows[0];
  if (!order || !order.deliverableStoredName) {
    return NextResponse.json({ error: "فایلی برای این سفارش یافت نشد." }, { status: 404 });
  }

  const filePath = path.join(process.cwd(), "private", "deliverables", order.deliverableStoredName);
  let buffer: Buffer;
  try {
    buffer = await readFile(filePath);
  } catch {
    return NextResponse.json({ error: "فایل روی سرور پیدا نشد." }, { status: 404 });
  }

  return new NextResponse(new Uint8Array(buffer), {
    headers: {
      "Content-Type": "application/zip",
      "Content-Disposition": `attachment; filename="${encodeURIComponent(order.deliverableFileName ?? "website.zip")}"`,
    },
  });
}
