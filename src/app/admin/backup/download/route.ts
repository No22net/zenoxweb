import { NextResponse } from "next/server";
import { requireOwner } from "@/lib/auth";
import { BackupTooLargeError, buildDatabaseBackup, buildFullBackup } from "@/lib/backup";

export const runtime = "nodejs";

/**
 * دانلود دستی بک‌آپ — فقط OWNER.
 *
 * پیش‌فرض: ZIP کامل (دیتابیس + همه‌ی تصاویر/لوگو + فایل‌های تحویل + manifest).
 * `?scope=db`: خروجی قدیمی JSON گزیپ‌شده (فقط دیتابیس) برای سازگاری/تست.
 */
export async function GET(request: Request) {
  try {
    await requireOwner();
  } catch {
    return NextResponse.json({ error: "دسترسی غیرمجاز." }, { status: 403 });
  }

  const scope = new URL(request.url).searchParams.get("scope");
  const legacy = scope === "db";

  try {
    const result = legacy ? await buildDatabaseBackup() : await buildFullBackup();
    const encrypted = result.fileName.endsWith(".enc");
    const baseName = encrypted ? result.fileName.slice(0, -4) : result.fileName;
    const contentType = encrypted
      ? "application/octet-stream"
      : baseName.endsWith(".zip")
        ? "application/zip"
        : "application/gzip";

    return new NextResponse(new Uint8Array(result.buffer), {
      headers: {
        "Content-Type": contentType,
        "Content-Disposition": `attachment; filename="${result.fileName}"`,
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    if (error instanceof BackupTooLargeError) {
      return NextResponse.json({ error: error.message }, { status: 413 });
    }
    // پیام خام خطای دیتابیس می‌تواند نام جدول/ستون یا جزئیات اتصال را لو بدهد.
    console.error("[backup-download] failed", error instanceof Error ? error.message : error);
    return NextResponse.json({ error: "ساخت بک‌آپ ناموفق بود. جزئیات در لاگ سرور ثبت شد." }, { status: 500 });
  }
}
