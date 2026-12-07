import { NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { requireSupportAgent } from "@/lib/auth";
import { db } from "@/db";
import { mediaFiles, uploadedImages } from "@/db/schema";
import { buildMediaRow } from "@/lib/media-store";
import { convertToWebp, convertToCardWebp, convertToServiceWebp, MAX_UPLOAD_BYTES } from "@/lib/image";
import { sniffImageType } from "@/lib/media";
import { isSameOriginRequest } from "@/lib/request-guard";
import { checkRateLimit } from "@/lib/rate-limit";

export const runtime = "nodejs";

const ALLOWED_TYPES = new Set(["image/jpeg", "image/png", "image/webp", "image/gif"]);

/**
 * آپلود تصویر (نسخه ۲.۱ — تصمیم مالک):
 *  ۱) هر تصویر (JPG/PNG/WEBP/GIF) قبل از ذخیره به WebP تبدیل می‌شود — حجم
 *     کمتر، لود سریع‌تر، بدون نیاز به پردازش بعدی.
 *  ۲) متادیتای تصویر (ابعاد/حجم/مالک) در جدول uploaded_images ثبت می‌شود تا
 *     در پنل ادمین لیست تصاویر قابل مشاهده باشد.
 *  ۳) فایل روی public/uploads ذخیره و با کش بلندمدت immutable سرو می‌شود
 *     (هدر در next.config.ts) — بازدید دوم همیشه آنی است.
 * فقط ادمین/مالک/پشتیبان اجازه آپلود دارند (requireStaff).
 */
export async function POST(request: Request) {
  let staff: { id: string } | null = null;
  try {
    staff = await requireSupportAgent();
  } catch {
    return NextResponse.json({ error: "دسترسی غیرمجاز است." }, { status: 401 });
  }

  // نسخه ۳.۲.۲ — آپلود کوکی‌محور باید از Origin خود سایت بیاید؛ همچنین
  // سقف نرخ تا یک حساب نتواند بی‌نهایت فایل روی دیسک بنویسد.
  if (!isSameOriginRequest(request)) {
    return NextResponse.json({ error: "درخواست از دامنه‌ی مجاز نیامده است." }, { status: 403 });
  }
  const limit = checkRateLimit(`image-upload:${staff.id}`, 60, 60_000);
  if (!limit.allowed) {
    return NextResponse.json(
      { error: "تعداد آپلود زیاد است؛ یک دقیقه دیگر دوباره تلاش کنید." },
      { status: 429, headers: { "retry-after": String(limit.retryAfterSeconds) } },
    );
  }

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return NextResponse.json({ error: "درخواست نامعتبر است." }, { status: 400 });
  }

  const file = formData.get("file");
  if (!(file instanceof File)) {
    return NextResponse.json({ error: "فایلی ارسال نشده است." }, { status: 400 });
  }
  if (!ALLOWED_TYPES.has(file.type)) {
    return NextResponse.json(
      { error: "فرمت فایل مجاز نیست. فقط JPG، PNG، WEBP یا GIF مجاز است." },
      { status: 400 },
    );
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    return NextResponse.json({ error: "حجم فایل نباید بیشتر از ۱۰ مگابایت باشد." }, { status: 400 });
  }

  const raw = Buffer.from(await file.arrayBuffer());
  // نسخه ۳.۱ — اعتبارسنجی «محتوای واقعی» فایل (بایت‌های جادویی) قبل از هر کاری.
  // ریشه‌ی باگ «لوگو با بک‌گراند سیاه» یک PNG با پسوند .jpg بود که با
  // Content-Type غلط سرو می‌شد. از الآن اگر نوع اعلام‌شده با محتوا نخواند،
  // فایل اصلاً ذخیره نمی‌شود — پس این کلاس از باگ نمی‌تواند وارد سایت شود.
  const sniffed = sniffImageType(raw);
  if (!sniffed) {
    return NextResponse.json(
      { error: "محتوای فایل یک تصویر شناخته‌شده نیست (JPG/PNG/WEBP/GIF لازم است)." },
      { status: 400 },
    );
  }
  if (sniffed.mime !== file.type) {
    return NextResponse.json(
      {
        error: `نوع اعلام‌شده‌ی فایل (${file.type || "نامشخص"}) با محتوای واقعی آن (${sniffed.mime}) نمی‌خواند. فایل را با پسوند/نوع درست ذخیره و دوباره آپلود کنید.`,
      },
      { status: 400 },
    );
  }
  // نسخه ۲.۵ — «purpose=card»: تصاویری که فقط در کارت‌ها (نمونه‌کار/وبلاگ)
  // نمایش داده می‌شوند با سقف ۹۶۰px و کیفیت ۷۸ ذخیره می‌شوند تا موبایل نسخه‌ی
  // سبک‌تر را لود کند. بدون این پارامتر، همان تبدیل کامل ۱۹۲۰px انجام می‌شود.
  const purpose = String(formData.get("purpose") ?? "").trim();
  const serviceImage = purpose === "service" ? await convertToServiceWebp(raw) : null;
  const converted = serviceImage ?? (purpose === "card" ? await convertToCardWebp(raw) : await convertToWebp(raw));
  if (!converted.ok) {
    return NextResponse.json({ error: converted.error }, { status: 400 });
  }

  const fileName = `${randomUUID()}.webp`;
  // بایت‌ها مستقیم در دیتابیس ذخیره می‌شوند؛ دیگر هیچ فایلی روی volume داکر
  // نوشته نمی‌شود تا بکاپ ZIP و مهاجرت سرور کامل باشد.
  const mediaRows: (typeof mediaFiles.$inferInsert)[] = [
    buildMediaRow({
      path: fileName,
      mimeType: "image/webp",
      data: converted.buffer,
      width: converted.width,
      height: converted.height,
    }),
  ];

  // نسخه‌های واکنش‌گرا با نام قطعی `<uuid>-<width>.webp` — همه در همان تراکنش.
  let srcSet = "";
  if (serviceImage?.ok && serviceImage.variants.length > 0) {
    const entries: string[] = [];
    for (const variant of serviceImage.variants) {
      const variantName = fileName.replace(/\.webp$/, `-${variant.width}.webp`);
      mediaRows.push(
        buildMediaRow({
          path: variantName,
          mimeType: "image/webp",
          data: variant.buffer,
          width: variant.width,
          height: variant.height,
        }),
      );
      entries.push(`/uploads/${variantName} ${variant.width}w`);
    }
    entries.push(`/uploads/${fileName} ${converted.width}w`);
    srcSet = entries.join(", ");
  }

  // تراکنش: فایل اصلی + نسخه‌ها + لاگ متادیتا. اگر هر کدام شکست بخورد،
  // هیچ ردیفی باقی نمی‌ماند و آپلود «موفق» اعلام نمی‌شود.
  try {
    await db.transaction(async (tx) => {
      await tx.insert(mediaFiles).values(mediaRows);
      await tx.insert(uploadedImages).values({
        id: randomUUID(),
        fileName,
        url: `/uploads/${fileName}`,
        originalName: file.name || "",
        originalType: file.type,
        originalSize: file.size,
        width: converted.width,
        height: converted.height,
        webpSize: converted.bytes,
        uploadedById: staff?.id ?? null,
      });
    });
  } catch (error) {
    console.error("[upload] ذخیره‌ی تصویر در دیتابیس ناموفق بود:", error);
    return NextResponse.json(
      { error: "ذخیره‌ی تصویر در دیتابیس ناموفق بود؛ دوباره تلاش کنید." },
      { status: 500 },
    );
  }

  const savedPercent = file.size > 0 ? Math.round((1 - converted.bytes / file.size) * 100) : 0;
  return NextResponse.json({
    url: `/uploads/${fileName}`,
    width: converted.width,
    height: converted.height,
    bytes: converted.bytes,
    savedPercent: Math.max(0, savedPercent),
    srcSet,
    variants: serviceImage?.ok ? serviceImage.variants.map((v) => ({ width: v.width, height: v.height })) : [],
  });
}
