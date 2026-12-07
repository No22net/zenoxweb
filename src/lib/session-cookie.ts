import { cookies } from "next/headers";
import { readToken } from "@/lib/auth";

/**
 * نسخه ۲.۴ — خواندن شناسه‌ی سشن (jti) از کوکی جاری.
 * در auth.ts قرار نگرفت تا import چرخه‌ای با session-control نشود؛
 * readToken عمومی است و این فقط wrapper سروری کوکی است.
 */
export async function currentSessionId(): Promise<string | null> {
  try {
    const store = await cookies();
    const token = store.get("zenox_session")?.value;
    if (!token) return null;
    const payload = readToken(token);
    const jti = payload?.jti;
    return typeof jti === "string" ? jti : null;
  } catch {
    return null;
  }
}
