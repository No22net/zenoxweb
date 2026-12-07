"use server";

import { headers } from "next/headers";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { contracts } from "@/db/schema";
import { notifyAdminsInBackground } from "@/lib/realtime";
import { clientIpFromHeaders } from "@/lib/rate-limit";

const normalizePhone = (p: string) => p.replace(/\s|-/g, "").trim();

export type ApproveContractState = { ok: boolean; message: string };

/** تایید قرارداد توسط مشتری (عمومی — با توکن). رکورد تایید ثبت می‌شود. */
export async function approveContractAction(
  _prev: ApproveContractState,
  formData: FormData,
): Promise<ApproveContractState> {
  const token = String(formData.get("token") ?? "");
  const name = String(formData.get("approvedName") ?? "").trim();
  const phone = normalizePhone(String(formData.get("approvedPhone") ?? ""));

  if (!token) return { ok: false, message: "لینک نامعتبر است." };
  if (name.length < 3) return { ok: false, message: "نام و نام خانوادگی را کامل وارد کنید." };
  if (!/^09\d{9}$/.test(phone)) return { ok: false, message: "شماره موبایل معتبر نیست." };

  const rows = await db.select().from(contracts).where(eq(contracts.token, token)).limit(1);
  const contract = rows[0];
  if (!contract) return { ok: false, message: "قرارداد یافت نشد." };
  if (contract.status === "APPROVED") return { ok: true, message: "این قرارداد قبلاً تایید شده است." };

  const hdrs = await headers();
  // IP تایید قرارداد باید IP کلاینت باشد، نه اولین XFF قابل جعل یا IP لبه‌ی CDN.
  const ip = clientIpFromHeaders(hdrs);

  await db
    .update(contracts)
    .set({
      status: "APPROVED",
      approvedName: name,
      approvedPhone: phone,
      approvedAt: new Date(),
      approvedIp: ip,
    })
    .where(eq(contracts.id, contract.id));

  notifyAdminsInBackground({
    type: "contract_approved",
    title: `قرارداد تایید شد: ${contract.customerName}`,
    body: `${name} — ${phone}`,
    link: "/admin/contracts",
    refType: "contract",
    refId: contract.id,
  });

  return { ok: true, message: "قرارداد تایید شد. به‌زودی تیم ما با شما هماهنگ می‌کند. ✅" };
}
