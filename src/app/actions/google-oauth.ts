"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { db } from "@/db";
import { siteSettings } from "@/db/schema";
import { requireOwner } from "@/lib/auth";
import { auditLog } from "@/lib/audit";
import {
  getGoogleOAuthCredentials,
  invalidateGoogleOAuthCache,
  isValidGoogleClientId,
  isValidGoogleClientSecret,
  normalizeGoogleClientId,
  normalizeGoogleClientSecret,
} from "@/lib/google-oauth";
import { SETTINGS_ID } from "@/lib/settings";

/**
 * ذخیره‌ی کلیدهای ورود با گوگل از پنل ادمین — نسخه ۳.۷
 *
 * چرا فقط مالک: این دو مقدار به جریان OAuth و در نتیجه به ورود همه‌ی حساب‌های
 * گوگل وصل‌اند؛ اجازه‌ی تغییرشان به ادمینِ محدود یعنی امکان هدایت ورود به یک
 * اپ گوگل دیگر. تب مربوطه هم فقط برای OWNER رندر می‌شود و این گارد سمت سرور
 * مستقل از UI است (اکشن را می‌توان با درخواست ساختگی هم صدا زد).
 *
 * قرارداد خروجی: `{ ok, message }` — FeedbackForm همین را به toast تبدیل
 * می‌کند و فرم هنگام خطا داده‌ی واردشده را از دست نمی‌دهد.
 */
export type GoogleAuthActionState = { ok: boolean; message: string };

function revalidateAuthSurfaces() {
  for (const path of ["/admin/settings", "/login", "/register", "/account/security"]) {
    revalidatePath(path);
  }
}

export async function saveGoogleAuthAction(formData: FormData): Promise<GoogleAuthActionState> {
  const me = await requireOwner();

  // نمایش دکمه مستقل از کلیدهاست: چک‌باکس بدون تیک ارسال نمی‌شود، پس فقط
  // مقدار "1" روشن است. این مقدار حتی وقتی کلیدها پاک می‌شوند حفظ می‌شود.
  const loginEnabled = formData.get("googleLoginEnabled") === "1";

  // «حذف» عمداً یک تیک صریح است، نه فیلد خالی: خالی‌بودن فیلد راز در فرم
  // یعنی «مقدار قبلی را نگه دار»، وگرنه هر ذخیره‌ی ناقص راز را پاک می‌کرد.
  if (formData.get("googleClear") === "1") {
    await db
      .update(siteSettings)
      .set({
        googleClientId: "",
        googleClientSecret: "",
        googleLoginEnabled: loginEnabled,
        updatedAt: new Date(),
      })
      .where(eq(siteSettings.id, SETTINGS_ID));
    invalidateGoogleOAuthCache();
    revalidateAuthSurfaces();
    await auditLog({
      actorId: me.id,
      actorName: me.name,
      action: "GOOGLE_OAUTH_UPDATED",
      entityType: "settings",
      entityId: SETTINGS_ID,
      details: { cleared: true, loginEnabled },
    });
    const fallback = await getGoogleOAuthCredentials();
    return {
      ok: true,
      message: fallback
        ? loginEnabled
          ? "کلیدهای پنل حذف شد؛ ورود با گوگل از متغیرهای محیطی فعال می‌ماند."
          : "کلیدهای پنل حذف شد؛ نمایش دکمه هنوز خاموش است."
        : "کلیدهای گوگل حذف شد؛ ورود با گوگل غیرفعال است.",
    };
  }

  const clientId = normalizeGoogleClientId(formData.get("googleClientId"));
  const secretInput = normalizeGoogleClientSecret(formData.get("googleClientSecret"));

  if (!clientId && !secretInput) {
    return { ok: false, message: "برای فعال‌سازی، Client ID و Client Secret را وارد کنید." };
  }
  if (!isValidGoogleClientId(clientId)) {
    return {
      ok: false,
      message: "Client ID معتبر نیست؛ باید به‌صورت …apps.googleusercontent.com باشد.",
    };
  }

  const existing = await db
    .select({ clientSecret: siteSettings.googleClientSecret })
    .from(siteSettings)
    .where(eq(siteSettings.id, SETTINGS_ID))
    .limit(1);
  const clientSecret = secretInput || existing[0]?.clientSecret?.trim() || "";

  if (!clientSecret) {
    return {
      ok: false,
      message: "Client Secret لازم است؛ آن را از Google Cloud Console کپی و اینجا وارد کنید.",
    };
  }
  if (!isValidGoogleClientSecret(clientSecret)) {
    return { ok: false, message: "Client Secret معتبر نیست؛ فاصله یا کاراکتر غیرمجاز دارد." };
  }

  await db
    .update(siteSettings)
    .set({
      googleClientId: clientId,
      googleClientSecret: clientSecret,
      googleLoginEnabled: loginEnabled,
      updatedAt: new Date(),
    })
    .where(eq(siteSettings.id, SETTINGS_ID));

  // کلید مؤثر باید همین حالا در همان پروسه عوض شود، نه بعد از انقضای کش.
  invalidateGoogleOAuthCache();
  revalidateAuthSurfaces();
  await auditLog({
    actorId: me.id,
    actorName: me.name,
    action: "GOOGLE_OAUTH_UPDATED",
    entityType: "settings",
    entityId: SETTINGS_ID,
    // راز هرگز در لاگ حسابرسی نمی‌آید — فقط اینکه ذخیره شد.
    details: { cleared: false, secretUpdated: Boolean(secretInput), loginEnabled },
  });

  return {
    ok: true,
    message: loginEnabled
      ? "کلیدهای گوگل ذخیره شد؛ دکمه‌ی ورود با گوگل همین حالا فعال است."
      : "کلیدهای گوگل ذخیره شد، ولی نمایش دکمه خاموش است؛ هر وقت خواستید تیک «نمایش» را بزنید.",
  };
}
