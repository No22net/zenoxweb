import { randomUUID } from "node:crypto";
import NextAuth, { type NextAuthConfig } from "next-auth";
import Google from "next-auth/providers/google";
import type { JWT } from "next-auth/jwt";

import { getGoogleOAuthCredentials, isGoogleLoginEnabled } from "@/lib/google-oauth";

import { createToken, getCurrentUser, readToken } from "@/lib/auth";
import { ensureCustomerForUser } from "@/lib/crm";
import { clearOAuthIntent, readOAuthIntent } from "@/lib/oauth-intent";
import {
  createOAuthUser,
  findOAuthLink,
  findUserByEmail,
  findUserById,
  linkOAuthAccount,
  touchOAuthLogin,
} from "@/lib/oauth-users";
import { notifyAdminsInBackground } from "@/lib/realtime";
import { registerSession } from "@/lib/session-control";

/**
 * Auth.js (NextAuth v5) — فقط برای «ورود با گوگل» — نسخه ۳.۶
 *
 * ── مهم‌ترین تصمیم معماری ─────────────────────────────────────────────────
 * سامانه‌ی نشست فعلی سایت (کوکی HMAC با قالب JWT، جدول user_sessions، سقف ۲
 * دستگاه، اخراج از پنل، getCurrentUser) حذف نشده است. Auth.js دقیقاً همان
 * کوکی و همان قالب توکن را **تولید می‌کند** (encode/decode پایین)، بنابراین:
 *   • همه‌ی گاردهای موجود (requireStaff/requireOwner/...) بدون تغییر کار می‌کنند.
 *   • سشن گوگل هم مثل ورود با رمز در «دستگاه‌های من» دیده و قابل اخراج است.
 *   • هیچ کاربر فعلی به‌خاطر این تغییر از حساب خارج نمی‌شود.
 * Auth.js فقط جریان OAuth (state/PKCE/تبادل کد گوگل) را مدیریت می‌کند؛ مالکیت
 * حساب، اتصال/قطع و تکمیل شماره موبایل در کد خودمان است.
 *
 * ── قواعد امنیتی ──────────────────────────────────────────────────────────
 *  ۱) ایمیل گوگل باید verified باشد (گوگل معمولاً email_verified=true می‌دهد).
 *  ۲) اتصال خودکار به حسابِ دارای رمز **ممنوع** است (جلوگیری از تصاحب حساب
 *     با ایمیلی که در ثبت‌نام سایت تایید نمی‌شود). کاربر باید اول با رمز وارد
 *     شود و از /account/security گوگل را وصل کند.
 *  ۳) «اتصال» فقط با کوکی intent امضاشده و فقط اگر ایمیل گوگل با ایمیل همان
 *     حساب یکی باشد انجام می‌شود.
 *  ۴) حساب غیرفعال هرگز وارد نمی‌شود.
 *  ۵) redirect فقط به همان دامنه/مسیرهای داخلی مجاز است (جلوگیری از open redirect).
 */

export const SESSION_COOKIE_NAME = "zenox_session";

const MAX_AGE_SECONDS = 30 * 24 * 60 * 60;type GoogleProfileShape = {
  email?: string;
  email_verified?: boolean;
  name?: string;
};

/** URL بازگشت به صفحه‌ی ورود با دلیل خطای مشخص (پیام فارسی در LoginForm). */
function loginError(reason: string): string {
  return `/login?error=google&reason=${encodeURIComponent(reason)}`;
}

const authConfig: NextAuthConfig = {
  // همان رازی که کوکی نشست فعلی با آن امضا می‌شود؛ استفاده از راز دوم باعث
  // می‌شد توکن گوگل با getCurrentUser قابل خواندن نباشد.
  secret: process.env.AUTH_SECRET || process.env.NEXTAUTH_SECRET,
  // سایت پشت reverse proxy (1Panel/nginx) اجرا می‌شود؛ بدون این گزینه
  // Auth.js هاست درخواست را نامعتبر می‌داند و callback را رد می‌کند.
  trustHost: true,
  session: { strategy: "jwt", maxAge: MAX_AGE_SECONDS },
  cookies: {
    // نام کوکی عیناً همان کوکی نشست فعلی است — نه یک کوکی دوم.
    sessionToken: {
      name: SESSION_COOKIE_NAME,
      options: {
        httpOnly: true,
        sameSite: "lax",
        path: "/",
        secure: process.env.NODE_ENV === "production",
        maxAge: MAX_AGE_SECONDS,
      },
    },
  },
  // provider در پیکربندی تنبل پایین (بر اساس کلیدهای پنل/env) پر می‌شود؛
  // ثبت بی‌قید با clientId خالی باعث می‌شد `/api/auth/providers` گوگل را
  // اعلام کند و مسیر ورودش خطا بدهد.
  providers: [],
  pages: { signIn: "/login", error: "/login" },
  jwt: {
    // قالب توکن و امضا دقیقاً همان چیزی است که lib/auth می‌خواند/می‌نویسد.
    encode: async ({ token }) => {
      const payload = token ?? {};
      const sub = typeof payload.sub === "string" ? payload.sub : "";
      if (!sub) throw new Error("OAuth session has no subject");
      const jti = typeof payload.jti === "string" && payload.jti ? payload.jti : randomUUID();
      return createToken({ sub, jti }, MAX_AGE_SECONDS / 86400);
    },
    decode: async ({ token }) => {
      if (!token) return null;
      const payload = readToken(token);
      return (payload as JWT | null) ?? null;
    },
  },
  callbacks: {
    async signIn({ user, account, profile }) {
      try {
        if (account?.provider !== "google") return false;
        const providerAccountId = String(account.providerAccountId ?? "");
        if (!providerAccountId) return loginError("google_failed");

        const p = (profile ?? {}) as GoogleProfileShape;
        const email = String(p.email ?? user.email ?? "").trim().toLowerCase();
        if (!email) return loginError("google_no_email");
        // گوگل برای حساب‌های Workspace و Gmail همیشه true می‌فرستد؛ false یعنی
        // ایمیل هنوز تایید نشده و نباید مبنای اتصال حساب شود.
        if (p.email_verified === false) return loginError("google_email_unverified");

        const displayName = String(p.name ?? user.name ?? "").trim();
        // گوگل برای حساب‌های معتبر true می‌فرستد؛ هر مقدار دیگری (false یا خام)
        // که به‌صراحتً false نباشد verified است.
        const emailVerified = (p.email_verified as boolean | undefined) !== false;

        // ── جریان «اتصال گوگل به حساب فعلی» ─────────────────────────────
        const intentUserId = await readOAuthIntent();
        if (intentUserId) {
          await clearOAuthIntent();
          const current = await getCurrentUser();
          if (!current || current.id !== intentUserId) return loginError("google_session_expired");
          if (current.email.trim().toLowerCase() !== email) return loginError("google_email_mismatch");

          const existingLink = await findOAuthLink("GOOGLE", providerAccountId);
          if (existingLink && existingLink.userId !== current.id) return loginError("google_already_linked");

          const linked = await linkOAuthAccount({
            userId: current.id,
            provider: "GOOGLE",
            providerAccountId,
            email,
          });
          if (!linked) return loginError("google_already_linked");

          user.id = current.id;
          user.name = current.name;
          user.email = current.email;
          return true;
        }

        // ── ورود عادی با گوگل ───────────────────────────────────────────
        // نمایش دکمه و اجازه‌ی ورود یک تنظیم‌اند؛ اگر مالک خاموشش کرده باشد،
        // حتی callback مستقیم هم نباید نشست بسازد. جریان «اتصال به حساب
        // فعلی» بالا برگشته است و تحت تأثیر این گارد نیست.
        if (!(await isGoogleLoginEnabled())) return loginError("google_disabled");

        const existingLink = await findOAuthLink("GOOGLE", providerAccountId);
        if (existingLink) {
          const linkedUser = await findUserById(existingLink.userId);
          if (!linkedUser || !linkedUser.isActive) return loginError("google_inactive");
          await touchOAuthLogin("GOOGLE", providerAccountId, email);
          user.id = linkedUser.id;
          user.name = linkedUser.name;
          user.email = linkedUser.email;
          return true;
        }

        const existingUser = await findUserByEmail(email);
        if (existingUser) {
          if (!existingUser.isActive) return loginError("google_inactive");
          // قاعده‌ی سخت‌گیرانه: حساب دارای رمز هرگز با Google خودکار قفل نمی‌شود.
          if (existingUser.passwordHash) return loginError("google_link_required");

          const linked = await linkOAuthAccount({
            userId: existingUser.id,
            provider: "GOOGLE",
            providerAccountId,
            email,
          });
          if (!linked) return loginError("google_already_linked");
          user.id = existingUser.id;
          user.name = existingUser.name;
          user.email = existingUser.email;
          return true;
        }

        // کاربر کاملاً تازه — ساخت حساب باشماره‌ی خالی، سپس /complete-phone
        const created = await createOAuthUser({
          name: displayName,
          email,
          provider: "GOOGLE",
          providerAccountId,
          emailVerified,
        });

        notifyAdminsInBackground({
          type: "new_user",
          title: `ثبت‌نام جدید با گوگل: ${created.name}`,
          body: `${created.email} — شماره موبایل در انتظار تکمیل`,
          link: `/admin/users`,
          refType: "user",
          refId: created.id,
        });
        try {
          await ensureCustomerForUser({ userId: created.id, name: created.name, phone: "", email: created.email });
        } catch (error) {
          console.error("[auth] crm profile for google user failed", error);
        }

        user.id = created.id;
        user.name = created.name;
        user.email = created.email;
        return true;
      } catch (error) {
        console.error("[auth] google signIn failed", error);
        return loginError("google_failed");
      }
    },

    async jwt({ token, user, account }) {
      if (account && user && typeof user.id === "string") {
        // سشن دستگاه فعلی را نگه دار اگر همین کاربر است (جریان «اتصال گوگل»)؛
        // در غیر این صورت یک سشن تازه ثبت کن تا سقف ۲ دستگاه هم برای ورود
        // گوگل اعمال شود و «دستگاه‌های من» دقیق بماند.
        const sameUser = token.sub === user.id && typeof token.jti === "string";
        if (!sameUser) {
          const sessionId = randomUUID();
          await registerSession(user.id, sessionId);
          token.jti = sessionId;
        }
        token.sub = user.id;
      }
      return token;
    },

    async session({ session, token }) {
      if (session.user) {
        session.user.id = String(token.sub ?? "");
        (session.user as unknown as { role?: string }).role =
          typeof token.role === "string" ? token.role : "CUSTOMER";
      }
      return session;
    },

    async redirect({ url, baseUrl }) {
      // فقط مسیرهای داخلی یا همان origin — جلوگیری از open redirect در
      // callbackUrl دستکاری‌شده. `//host` و بک‌اسلش/کاراکتر کنترلی رد می‌شوند
      // (بعضی مرورگرها بک‌اسلش را اسلش می‌کنند و مسیر را به دامنه‌ی دیگر می‌برند).
      if (url.startsWith("/") && !url.startsWith("//") && !url.includes("\\")) {
        if (!/[\u0000-\u001f\u007f]/.test(url)) return `${baseUrl}${url}`;
        return baseUrl;
      }
      try {
        const target = new URL(url);
        if (target.origin === baseUrl) return url;
      } catch {
        /* آدرس نامعتبر → baseUrl */
      }
      return baseUrl;
    },
  },
};

/**
 * پیکربندی تنبل (Lazy initialization) — نسخه ۳.۷
 *
 * چرا تنبل: کلیدهای گوگل حالا از پنل تنظیمات (دیتابیس) هم می‌آیند. اگر
 * providerها در سطح ماژول ساخته می‌شدند، اولین import برای تمام عمر پروسه
 * ثابت می‌ماند و تغییر پنل تا ری‌استارت اثر نمی‌کرد. با تابع پیکربندی،
 * Auth.js در هر درخواست کلید مؤثر را از `lib/google-oauth` می‌گیرد (کش
 * ۳۰ ثانیه‌ای + باطل‌سازی فوری در اکشن ذخیره).
 */
export const { handlers, auth, signIn, signOut } = NextAuth(async () => {
  const creds = await getGoogleOAuthCredentials();
  return {
    ...authConfig,
    providers: creds
      ? [
          Google({
            clientId: creds.clientId,
            clientSecret: creds.clientSecret,
            authorization: {
              params: {
                // انتخاب حساب: اگر کاربر چند حساب گوگل دارد، هر بار خودش انتخاب کند
                // (جلوگیری از ورود ناخواسته با حساب پیش‌فرض مرورگر).
                prompt: "select_account",
                access_type: "online",
              },
            },
          }),
        ]
      : [],
  };
});
