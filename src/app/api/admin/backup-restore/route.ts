import { NextResponse } from "next/server";
import { restoreFromBuffer } from "@/lib/restore";
import { getCurrentUser } from "@/lib/auth";
import { auditLogInBackground } from "@/lib/audit";
import { isSameOriginRequest } from "@/lib/request-guard";
import { checkRateLimit } from "@/lib/rate-limit";
import { envMb } from "@/lib/backup-zip";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** حداکثر حجم فایل بک‌آپ قابل بازیابی — قابل تنظیم با BACKUP_MAX_UPLOAD_MB. */
const MAX_SIZE_BYTES = envMb("BACKUP_MAX_UPLOAD_MB", 256, 8, 4096) * 1024 * 1024;

/**
 * POST /api/admin/backup-restore
 *
 * بازیابی دیتابیس از فایل بک‌آپ — فقط مالک سایت (OWNER).
 *
 * مکمل «بک‌آپ خودکار دیتابیس»: همان فایلی که به ایمیل ارسال یا از
 * /admin/backup/download دانلود می‌شود، این‌جا قابل بارگذاری و
 * بازگرداندن است — برای مهاجرت سرور، بازگردانی پس از حادثه یا برگشتن به یک
 * نسخه‌ی سالم. بازیابی تراکنشی است: یا کامل انجام می‌شود یا دیتابیسِ فعلی
 * دست‌نخورده می‌ماند (rollback کامل در src/lib/restore.ts).
 *
 * نکته‌ی امنیتی: بازیابی از فایل عملاً «جایگزینی همه‌ی داده‌ها»ست؛ به همین
 * دلیل فقط نقش OWNER (نه حتی ادمین‌ها) اجازه‌ی این کار را دارد و عملیات در
 * لاگ حسابرسی ثبت می‌شود.
 */
export async function POST(request: Request) {
  const me = await getCurrentUser();
  if (!me) {
    return NextResponse.json({ ok: false, error: "برای بازیابی باید وارد شوید." }, { status: 401 });
  }
  if (me.role !== "OWNER") {
    return NextResponse.json({ ok: false, error: "دسترسی غیرمجاز است — بازیابی فقط توسط مالک سایت ممکن است." }, { status: 403 });
  }

  // نسخه ۳.۲.۲ — بازیابی کل دیتابیس، حساس‌ترین عملیات پنل است؛ علاوه بر
  // SameSite=Lax، Origin باید صریحاً همان سایت باشد و تعداد تلاش‌ها هم محدود.
  if (!isSameOriginRequest(request)) {
    return NextResponse.json({ ok: false, error: "درخواست از دامنه‌ی مجاز نیامده است." }, { status: 403 });
  }
  const limit = checkRateLimit(`backup-restore:${me.id}`, 3, 60 * 60_000);
  if (!limit.allowed) {
    return NextResponse.json(
      { ok: false, error: "تعداد تلاش‌های بازیابی زیاد است؛ یک ساعت دیگر دوباره تلاش کنید." },
      { status: 429, headers: { "retry-after": String(limit.retryAfterSeconds) } },
    );
  }

  const contentLength = Number(request.headers.get("content-length") ?? "0");
  if (contentLength > MAX_SIZE_BYTES) {
    return NextResponse.json(
      {
        ok: false,
        error: `حجم فایل بک‌آپ نباید بیشتر از ${Math.round(MAX_SIZE_BYTES / 1024 / 1024)} مگابایت باشد (BACKUP_MAX_UPLOAD_MB).`,
      },
      { status: 413 },
    );
  }

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return NextResponse.json({ ok: false, error: "درخواست نامعتبر است." }, { status: 400 });
  }

  const file = formData.get("file");
  if (!(file instanceof File)) {
    return NextResponse.json({ ok: false, error: "فایلی انتخاب نشده است." }, { status: 400 });
  }
  if (file.size === 0) {
    return NextResponse.json({ ok: false, error: "فایل انتخاب‌شده خالی است." }, { status: 400 });
  }
  if (file.size > MAX_SIZE_BYTES) {
    return NextResponse.json(
      {
        ok: false,
        error: `حجم فایل بک‌آپ نباید بیشتر از ${Math.round(MAX_SIZE_BYTES / 1024 / 1024)} مگابایت باشد (BACKUP_MAX_UPLOAD_MB).`,
      },
      { status: 413 },
    );
  }

  // برای ZIP کامل پیش‌فرض روشن است؛ فرم می‌تواند صریحاً false بفرستد.
  const restoreSettings = String(formData.get("restoreSettings") ?? "true") !== "false";
  const report = await restoreFromBuffer(Buffer.from(await file.arrayBuffer()), { restoreSettings });

  auditLogInBackground({
    // در بازیابی کامل ممکن است حساب مالک فعلی در فایل نباشد؛ actor_id
    // nullable است و null از شکست FK در لاگ حسابرسی جلوگیری می‌کند.
    actorId: report.mode === "full" ? null : me.id,
    actorName: me.name,
    action: report.ok ? "BACKUP_RESTORE" : "BACKUP_RESTORE_FAILED",
    entityType: "database",
    details: {
      fileName: file.name,
      fileSize: file.size,
      mode: report.mode,
      backupGeneratedAt: report.backupGeneratedAt,
      tablesImported: report.tablesImported,
      rowsImported: report.rowsImported,
      skippedRows: report.skippedRows,
      mediaRestored: report.mediaRestored,
      mediaBytes: report.mediaBytes,
      deliverablesRestored: report.deliverablesRestored,
      settingsRestored: report.settingsRestored,
      error: report.error,
    },
  });

  return NextResponse.json(report, { status: report.ok ? 200 : 400 });
}
