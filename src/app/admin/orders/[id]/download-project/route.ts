import { readFile } from "node:fs/promises";
import path from "node:path";
import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { db } from "@/db";
import { orders } from "@/db/schema";
import { requirePermission } from "@/lib/auth";

export const runtime = "nodejs";

/**
 * دانلود فایل پروژه‌ای که مشتری برای سفارش «فقط دیپلوی» آپلود کرده — فقط
 * ادمین/مالک به آن دسترسی دارد (نه سایر مشتریان)، تا بتواند آن را دریافت و
 * روی سرور دیپلوی کند. فایل از همان مسیر خصوصی deliverables خوانده می‌شود،
 * نه از public/.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    await requirePermission("orders");
  } catch {
    return NextResponse.json({ error: "دسترسی غیرمجاز." }, { status: 403 });
  }
  const { id } = await params;

  const order = (await db.select().from(orders).where(eq(orders.id, id)).limit(1))[0];
  if (!order || !order.customerProjectStoredName) {
    return NextResponse.json({ error: "فایل پروژه‌ای برای این سفارش یافت نشد." }, { status: 404 });
  }

  const filePath = path.join(process.cwd(), "private", "deliverables", order.customerProjectStoredName);
  let buffer: Buffer;
  try {
    buffer = await readFile(filePath);
  } catch {
    return NextResponse.json({ error: "فایل روی سرور پیدا نشد." }, { status: 404 });
  }

  return new NextResponse(new Uint8Array(buffer), {
    headers: {
      "Content-Type": "application/zip",
      "Content-Disposition": `attachment; filename="${encodeURIComponent(order.customerProjectFileName ?? "project.zip")}"`,
    },
  });
}
