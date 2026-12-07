import { NextResponse } from "next/server";

import { rateLimit, tooMany } from "@/lib/rate-limit";
import { resolveAccessToken } from "@/lib/zenox-id";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /id/userinfo — فقط با Bearer؛ پاسخ هرگز کش نمی‌شود. */
export async function GET(request: Request): Promise<NextResponse> {
  const limited = rateLimit(request, "sso-userinfo", 300);
  if (!limited.ok) return tooMany(limited);

  const header = request.headers.get("authorization") ?? "";
  if (!header.toLowerCase().startsWith("bearer ")) {
    return NextResponse.json(
      { error: "invalid_token" },
      { status: 401, headers: { "www-authenticate": "Bearer", "cache-control": "no-store" } },
    );
  }
  const token = header.slice(7).trim();
  const claims = await resolveAccessToken(token).catch(() => null);
  if (!claims || !claims.isActive || claims.role !== "CUSTOMER") {
    return NextResponse.json(
      { error: "invalid_token" },
      { status: 401, headers: { "www-authenticate": "Bearer", "cache-control": "no-store" } },
    );
  }

  return NextResponse.json(
    {
      sub: claims.userId,
      email: claims.email,
      email_verified: claims.emailVerified,
      name: claims.name,
      phone_number: claims.phone ?? "",
      role: claims.role,
    },
    { headers: { "cache-control": "no-store", pragma: "no-cache" } },
  );
}
