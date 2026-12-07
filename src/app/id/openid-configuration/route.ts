import { NextResponse } from "next/server";

import { openidConfiguration } from "@/lib/zenox-id";

export const dynamic = "force-dynamic";

/** GET /id/openid-configuration — کش عمومی کوتاه، بدون هیچ راز یا شناسهٔ کاربر. */
export function GET(): NextResponse {
  return NextResponse.json(openidConfiguration(), {
    headers: { "cache-control": "public, max-age=3600", "x-robots-tag": "noindex" },
  });
}
