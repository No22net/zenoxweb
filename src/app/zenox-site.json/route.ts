import { NextResponse } from "next/server";

import { getSettings } from "@/lib/settings";
import { getSiteVersion } from "@/lib/version";

export const dynamic = "force-dynamic";

/**
 * فایل کشف عمومی برای کنترل: نام، نسخه، استک و مسیر سلامت.
 *
 * هیچ شناسهٔ کاربر، راز یا آدرس داخلی این‌جا نیست؛ کنترل هنگام «افزودن سایت»
 * همین فایل را می‌خواند تا فرم را خودکار پر کند. اگر فایل نبود، همان دامنه
 * کافی است.
 */
export async function GET(): Promise<NextResponse> {
  let siteName = "زنوکس وب";
  let siteVersion = getSiteVersion();
  try {
    const settings = await getSettings();
    siteName = settings.siteName || siteName;
    siteVersion = getSiteVersion(settings.siteVersion);
  } catch {
    // دیتابیس در دسترس نیست — پاسخ کشف باید همیشه ۲۰۰ باشد.
  }
  return NextResponse.json(
    {
      name: siteName,
      version: siteVersion,
      stack: "nextjs",
      health: "/api/health",
      ecosystem: "zenox",
      updatedAt: new Date().toISOString(),
    },
    {
      headers: {
        "cache-control": "public, max-age=300, stale-while-revalidate=600",
        "content-type": "application/json; charset=utf-8",
      },
    },
  );
}
