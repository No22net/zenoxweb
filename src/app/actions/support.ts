"use server";

import { revalidatePath } from "next/cache";
import { getCurrentUser } from "@/lib/auth";
import { hasAdminPermission } from "@/lib/permissions";
import { consumeOtp, isRateLimited, issueOtp } from "@/lib/otp";
import { auditLogInBackground } from "@/lib/audit";
import {
  createTicket,
  closeTicketPermanently,
  getTicket,
  replyToTicket,
} from "@/lib/support";

export type SupportActionState = { ok: boolean; message: string; ticketId?: string };

/**
 * تعریف واحد «عضو تیم پشتیبانی» (نسخه ۲.۰.۲ — رفع باگ دسترسی نقش SUPPORT):
 * OWNER همیشه، ADMIN فقط با دسترسی "support"، و نقش SUPPORT همیشه (کل کارِ
 * این نقش پشتیبانی است). تا پیش از این replyTicket/closeTicket فقط OWNER و
 * ADMIN را staff می‌دانستند و کارشناس SUPPORT عملاً نمی‌توانست به هیچ تیکتی
 * پاسخ دهد — باگ گزارش‌شده از پنل پشتیبانی.
 * این تابع باید تنها منبع حقیقت برای چک staff باشد (هم‌راستا با getTicket و
 * صفحات جزئیات تیکت).
 */
function isSupportStaff(user: {
  role: string;
  permissions?: unknown;
}): boolean {
  return (
    user.role === "OWNER" ||
    user.role === "SUPPORT" ||
    hasAdminPermission(user, "support")
  );
}

/**
 * ارسال کد تایید پیامکی پیش از ثبت تیکت — همان زیرساخت otp.ts که برای
 * تایید موبایل/فراموشی رمز استفاده می‌شود، این‌جا برای جلوگیری از ارسال
 * رگباری تیکت توسط یک حساب به کار می‌رود. isRateLimited همان محدودیت
 * «حداقل ۲ دقیقه فاصله + حداکثر ۵ بار در ساعت» را روی شماره‌ی موبایل کاربر
 * اعمال می‌کند، پس کسی نمی‌تواند با این فرم هم پیامک مزاحم برای خودش بسازد.
 */
export async function sendTicketOtpAction(
  _prev: SupportActionState,
  _formData: FormData,
): Promise<SupportActionState> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, message: "برای ثبت تیکت ابتدا وارد حساب شوید." };
  if (!user.phone) return { ok: false, message: "برای دریافت کد تایید، ابتدا شماره موبایل خود را در حساب کاربری ثبت کنید." };

  const limit = await isRateLimited(user.phone);
  if (limit.limited) return { ok: false, message: limit.message };

  try {
    await issueOtp(user.phone, "PHONE");
  } catch {
    return { ok: false, message: "ارسال کد تایید ناموفق بود. لطفاً بعداً دوباره تلاش کنید." };
  }
  return { ok: true, message: "کد تایید برای شماره موبایل شما پیامک شد." };
}

export async function createTicketAction(
  _prev: SupportActionState,
  formData: FormData,
): Promise<SupportActionState> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, message: "برای ثبت تیکت ابتدا وارد حساب شوید." };

  const subject = String(formData.get("subject") ?? "").trim();
  const message = String(formData.get("message") ?? "").trim();
  const priority = String(formData.get("priority") ?? "NORMAL").trim();
  const orderId = String(formData.get("orderId") ?? "").trim() || undefined;
  const otpCode = String(formData.get("otpCode") ?? "").trim();

  if (subject.length < 5) return { ok: false, message: "موضوع باید حداقل ۵ کاراکتر باشد." };
  if (message.length < 10) return { ok: false, message: "پیام باید حداقل ۱۰ کاراکتر باشد." };
  if (!user.phone) return { ok: false, message: "برای ثبت تیکت باید شماره موبایل ثبت‌شده داشته باشید." };
  if (!otpCode) return { ok: false, message: "لطفاً ابتدا کد تایید پیامک‌شده را دریافت و وارد کنید." };

  // مصرف واقعی کد تایید — همین‌جا (نه فقط با یک چک ظاهری در فرانت) تضمین
  // می‌کند که واقعاً نمی‌شود بدون کد معتبر، مستقیماً این server action را
  // صدا زد و رگباری تیکت ثبت کرد.
  const validCode = await consumeOtp(user.phone, otpCode);
  if (!validCode) return { ok: false, message: "کد تایید نامعتبر یا منقضی شده است." };

  const ticketId = await createTicket({
    customerId: user.id,
    orderId,
    subject,
    message,
    priority: priority as any,
  });

  revalidatePath("/account/tickets");
  return {
    ok: true,
    message: "تیکت شما با موفقیت ثبت شد.",
    ticketId,
  };
}

export async function replyTicketAction(
  _prev: SupportActionState,
  formData: FormData,
): Promise<SupportActionState> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, message: "وارد حساب شوید." };

  const ticketId = String(formData.get("ticketId") ?? "").trim();
  const message = String(formData.get("message") ?? "").trim();

  if (!ticketId || message.length < 3) {
    return { ok: false, message: "پیام نامعتبر است." };
  }

  // "isStaff" از تعریف واحد isSupportStaff می‌آید — یعنی OWNER، نقش SUPPORT،
  // یا ADMIN با دسترسی "support". (نسخه ۲.۰.۲: نقش SUPPORT اضافه شد.)
  const isStaff = isSupportStaff(user);
  if (user.role !== "CUSTOMER" && !isStaff) {
    return { ok: false, message: "دسترسی به بخش پشتیبانی ندارید." };
  }

  // پیش از ثبت پاسخ، مالکیت تیکت را تایید می‌کنیم (یا اینکه کاربر عضو تیم
  // پشتیبانی است). بدون این چک، هر مشتری لاگین‌شده می‌توانست با فرستادن
  // ticketId دلخواه، برای تیکت هر مشتری دیگری پاسخ ثبت کند — که هم پیام
  // مهاجم را در تیکت فرد دیگر می‌گذاشت و هم ایمیل اطلاع‌رسانی برای صاحب واقعی
  // تیکت ارسال می‌شد.
  const ticket = await getTicket(ticketId, user.id, isStaff);
  if (!ticket) return { ok: false, message: "تیکت یافت نشد یا دسترسی ندارید." };
  if (ticket.ticket.status === "CLOSED") {
    return { ok: false, message: "این تیکت برای همیشه بسته شده و امکان ارسال پیام جدید در آن نیست." };
  }

  await replyToTicket({
    ticketId,
    senderId: user.id,
    message,
    isStaff,
  });

  // لاگ فعالیت (نسخه ۲.۰.۳) — پاسخ کارشناس به تیکت ثبت می‌شود؛ پاسخ مشتری
  // جزو کار ادمین نیست و لاگ نمی‌شود.
  if (isStaff) {
    auditLogInBackground({
      actorId: user.id,
      actorName: user.name,
      action: "TICKET_REPLIED",
      entityType: "ticket",
      entityId: ticketId,
      details: { label: "پاسخ به تیکت", preview: message.slice(0, 120) },
    });
  }

  revalidatePath(`/account/tickets/${ticketId}`);
  if (isStaff) {
    revalidatePath("/admin/support");
    revalidatePath("/support/tickets");
    revalidatePath(`/support/tickets/${ticketId}`);
  }
  return { ok: true, message: "پاسخ شما ثبت شد." };
}

/**
 * پایان دائمی تیکت — جایگزین updateTicketStatusAction قبلی. هم عضو تیم
 * پشتیبانی (با دسترسی "support") و هم خودِ مشتری صاحب تیکت مجازند این را
 * بزنند؛ برخلاف select قبلی، این عملیات برگشت‌ناپذیر است.
 */
export async function closeTicketAction(
  _prev: SupportActionState,
  formData: FormData,
): Promise<SupportActionState> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, message: "وارد حساب شوید." };

  const ticketId = String(formData.get("ticketId") ?? "").trim();
  if (!ticketId) return { ok: false, message: "تیکت یافت نشد." };

  const isStaff = isSupportStaff(user);
  const ticket = await getTicket(ticketId, user.id, isStaff);
  if (!ticket) return { ok: false, message: "تیکت یافت نشد یا دسترسی ندارید." };
  if (ticket.ticket.status === "CLOSED") {
    return { ok: true, message: "این تیکت قبلاً بسته شده است." };
  }

  await closeTicketPermanently(ticketId, user.name, user.id);
  revalidatePath("/admin/support");
  revalidatePath("/support/tickets");
  revalidatePath(`/support/tickets/${ticketId}`);
  revalidatePath(`/account/tickets/${ticketId}`);
  revalidatePath("/account/tickets");
  return { ok: true, message: "تیکت برای همیشه بسته شد." };
}
