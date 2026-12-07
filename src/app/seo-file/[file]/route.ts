import { notFound } from "next/navigation";

import {
  LEGACY_INDEXNOW_KEY,
  contentTypeForSeoFile,
  normalizeIndexNowKey,
  parseVerificationFiles,
} from "@/lib/seo-config";
import { getSettings } from "@/lib/settings";

/**
 * سرو فایل‌های ریشه‌ای تأیید مالکیت — نسخه ۳.۳
 *
 * چرا route handler و نه نوشتن در `public/`؟
 *  - در داکر، `public` داخل ایمیج کپی می‌شود و فایل‌هایی که در زمان اجرا
 *    نوشته شوند بعد از هر استقرار از بین می‌روند؛ منبع حقیقت باید دیتابیس باشد.
 *  - content-type درست (`text/html` برای فایل گوگل، `application/xml` برای
 *    BingSiteAuth.xml) با پسوند تعیین می‌شود؛ وگرنه مرورگر/خزنده فایل را
 *    دانلود می‌کند و تأیید شکست می‌خورد.
 *
 * این مسیر فقط از طریق rewriteهای `next.config.ts` در دسترس است:
 *   /<key>.txt  →  /seo-file/<key>
 *   /<name>.html|xml → /seo-file/<name>
 * هر نام دیگری ۴۰۴ می‌گیرد. نام‌ها قبلاً در seo-config.ts اعتبارسنجی شده‌اند.
 */
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function textResponse(body: string, contentType: string) {
  return new Response(body, {
    status: 200,
    headers: {
      "Content-Type": contentType,
      // کش کوتاه: تغییر کلید/فایل باید سریع دیده شود، ولی خزنده هم پشت
      // صف دیتابیس نماند.
      "Cache-Control": "public, max-age=300, stale-while-revalidate=600",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

export async function GET(_request: Request, { params }: { params: Promise<{ file: string }> }) {
  const { file } = await params;
  const name = decodeURIComponent(file ?? "").trim();
  // دفاع لایه‌ای: rewrite فقط یک segment می‌دهد، ولی نام را دوباره بررسی می‌کنیم.
  if (!name || name.includes("/") || name.includes("\\") || name.includes("..")) notFound();

  const settings = await getSettings().catch(() => null);
  if (!settings) notFound();

  const keys = new Set(
    [normalizeIndexNowKey(settings.indexNowKey), LEGACY_INDEXNOW_KEY].filter(Boolean),
  );
  // در rewrite، Next پارامتر `:file` را بدون پسوند می‌فرستد؛ پس هم نام کامل
  // (`<key>.txt`) و هم نام بدون پسوند را می‌پذیریم تا هر دو مسیر کار کند.
  for (const key of keys) {
    if (name === `${key}.txt` || name === key) {
      return textResponse(key, "text/plain; charset=utf-8");
    }
  }

  const normalized = name.toLowerCase();
  const baseName = normalized.replace(/\.(txt|html|xml)$/i, "");
  const match = parseVerificationFiles(settings.seoVerificationFiles).find((item) => {
    const fileName = item.name.toLowerCase();
    return (
      fileName === normalized ||
      fileName.replace(/\.(txt|html|xml)$/i, "") === baseName
    );
  });
  if (!match) notFound();

  return textResponse(match.content, contentTypeForSeoFile(match.name));
}
