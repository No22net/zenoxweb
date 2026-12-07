import { eq } from "drizzle-orm";
import { db } from "@/db";
import { contractInstallments, contracts, notificationLogs, siteSettings, users } from "@/db/schema";
import { newId } from "@/lib/auth";
import { faDate, toman } from "@/lib/format";
import { htmlTemplate } from "@/lib/email";
import { SETTINGS_ID } from "@/lib/settings";
import { getEmailProvider, getSmsProviderFor } from "@/lib/notifications/registry";
import { notifyAdminsInBackground } from "@/lib/realtime";

/**
 * نسخه ۲.۹ — اطلاع‌رسانی قرارداد و اقساط.
 *
 * جدا از src/lib/notifications نگه داشته شده چون آن ماژول کاملاً «سفارش-محور»
 * است (loadOrderContext اجباراً order + user + template می‌خواهد) و بخش زیادی
 * از رویدادهای قراردادی (تایید مشتری، سررسید قسط، پرداخت جزئی) هیچ سفارشی
 * در کار نیست. این ماژول همان الگوی لاگ را دارد: هر ارسال در notification_logs
 * ثبت می‌شود و **هیچ‌وقت throw نمی‌کند** — شکست پیامک نباید پرداخت یا ثبت
 * قرارداد را بشکند.
 */

export type ContractEvent =
  | "CONTRACT_CREATED"
  | "CONTRACT_APPROVED"
  | "INSTALLMENT_PAID"
  | "INSTALLMENT_DUE_REMINDER"
  | "CONTRACT_FULLY_PAID"
  | "ORDER_STARTED";

async function log(entry: {
  channel: "SMS" | "EMAIL";
  provider: string;
  event: ContractEvent;
  recipient: string;
  subject?: string;
  body: string;
  ok: boolean;
  error?: string;
}): Promise<void> {
  try {
    await db.insert(notificationLogs).values({
      id: newId(),
      channel: entry.channel,
      provider: entry.provider,
      event: entry.event,
      recipient: entry.recipient,
      subject: entry.subject ?? "",
      body: entry.body,
      status: entry.ok ? "SENT" : "FAILED",
      errorMessage: entry.error,
      attempts: 1,
      sentAt: entry.ok ? new Date() : undefined,
    });
  } catch (error) {
    console.error("contract-notify: log failed", error);
  }
}

export async function sendSms(options: {
  to: string;
  text: string;
  event: ContractEvent;
}): Promise<boolean> {
  const to = options.to.trim();
  if (!to) return false;
  try {
    const provider = await getSmsProviderFor("ORDER");
    if (!provider) {
      await log({
        channel: "SMS",
        provider: "NONE",
        event: options.event,
        recipient: to,
        body: options.text,
        ok: false,
        error: "هیچ سرویس پیامکی پیکربندی نشده است.",
      });
      return false;
    }
    const result = await provider.send({ to, text: options.text });
    await log({
      channel: "SMS",
      provider: provider.key,
      event: options.event,
      recipient: to,
      body: options.text,
      ok: result.success,
      error: result.error,
    });
    return result.success;
  } catch (error) {
    console.error("contract-notify: sms failed", error);
    return false;
  }
}

export async function sendEmail(options: {
  to: string;
  subject: string;
  body: string;
  event: ContractEvent;
}): Promise<boolean> {
  const to = options.to.trim();
  if (!to) return false;
  try {
    const provider = await getEmailProvider();
    if (!provider) return false;
    const html = htmlTemplate(options.body);
    const result = await provider.send({ to, subject: options.subject, html });
    await log({
      channel: "EMAIL",
      provider: provider.key,
      event: options.event,
      recipient: to,
      subject: options.subject,
      body: options.body,
      ok: result.success,
      error: result.error,
    });
    return result.success;
  } catch (error) {
    console.error("contract-notify: email failed", error);
    return false;
  }
}

/** لینک عمومی قرارداد (تایید مشتری) و لینک پرداخت یک قسط/فاکتور. */
export function contractUrl(token: string, baseUrl: string): string {
  return `${baseUrl.replace(/\/$/, "")}/contract/${token}`;
}

export function payUrl(token: string, baseUrl: string): string {
  return `${baseUrl.replace(/\/$/, "")}/pay/${token}`;
}

async function adminAlert(title: string, body: string, link: string, refId: string): Promise<void> {
  notifyAdminsInBackground({
    type: "invoice_paid",
    title,
    body,
    link,
    refType: "contract",
    refId,
  });
}

/**
 * اطلاع‌رسانی مالک — پیامک به شماره‌ی «اطلاع‌رسانی سفارش‌ها» (تنظیمات) به‌علاوه
 * اعلان داخلی پنل. اگر شماره تنظیم نشده باشد فقط اعلان پنل ثبت می‌شود.
 *
 * سیاست (نسخه ۲.۸.۷): مالک برای ثبت هر قرارداد و هر پرداختی پیامک می‌گیرد؛
 * مشتری قرارداد/لینک و پرداخت موفق را (همان بالا) می‌گیرد.
 */
async function notifyOwner(params: {
  event: ContractEvent;
  title: string;
  body: string;
  link: string;
  refId: string;
  sms: string;
}): Promise<void> {
  try {
    const rows = await db
      .select()
      .from(siteSettings)
      .where(eq(siteSettings.id, SETTINGS_ID))
      .limit(1);
    const adminPhone = rows[0]?.orderNotifyPhone?.trim();
    if (adminPhone) {
      await sendSms({ to: adminPhone, text: params.sms, event: params.event });
    }
  } catch (error) {
    console.error("contract-notify: owner sms failed", error);
  }
  await adminAlert(params.title, params.body, params.link, params.refId);
}

/**
 * پیامک/ایمیل «قرارداد ثبت شد» به مشتری — شامل لینک تایید و لینک پرداخت.
 * اگر مشتری حساب کاربری تازه ساخته باشد، جمله‌ی جداگانه‌ای هم دارد.
 */
export async function notifyContractCreated(params: {
  contractId: string;
  baseUrl: string;
  isNewAccount?: boolean;
  tempPassword?: string;
}): Promise<void> {
  const rows = await db
    .select({ contract: contracts, user: users })
    .from(contracts)
    .leftJoin(users, eq(contracts.userId, users.id))
    .where(eq(contracts.id, params.contractId))
    .limit(1);
  const row = rows[0];
  if (!row) return;
  const c = row.contract;
  const phone = c.customerPhone || row.user?.phone || "";
  const name = c.customerName || row.user?.name || "مشتری گرامی";

  const link = contractUrl(c.token, params.baseUrl);
  const sms = [
    `قرارداد «${c.title}»${c.contractNo ? ` (${c.contractNo})` : ""} برای شما ثبت شد.`,
    `مبلغ کل: ${toman(c.amount)}`,
    `برای مشاهده و تایید: ${link}`,
    params.isNewAccount
      ? "برای ورود به حساب کاربری‌تان از شماره موبایل استفاده کنید و رمز را از منوی «فراموشی رمز» دریافت کنید."
      : "",
  ]
    .filter(Boolean)
    .join(String.fromCharCode(10));

  const emailBody = `<h1>قرارداد شما ثبت شد</h1><p>سلام ${name} عزیز،</p>
    <p>قرارداد <b>${c.title}</b>${c.contractNo ? ` با شماره <b>${c.contractNo}</b>` : ""} به مبلغ <b>${toman(c.amount)}</b> ثبت شد.</p>
    <p><a class="btn" href="${link}">مشاهده و تایید قرارداد</a></p>
    <p>پس از تایید، لینک پرداخت اقساط از همین درگاه برایتان ارسال می‌شود.</p>`;

  await Promise.all([
    sendSms({ to: phone, text: sms, event: "CONTRACT_CREATED" }),
    sendEmail({ to: row.user?.email ?? "", subject: `قرارداد ${c.contractNo || c.title} ثبت شد | ZeNOxWeb`, body: emailBody, event: "CONTRACT_CREATED" }),
  ]);

  // مالک: پیامک «قرارداد جدید ثبت شد» + اعلان داخلی
  await notifyOwner({
    event: "CONTRACT_CREATED",
    title: `قرارداد جدید: ${c.customerName}`,
    body: `${c.contractNo || ""} — ${toman(c.amount)} — ${phone}`,
    link: "/admin/contracts",
    refId: c.id,
    sms: `📝 قرارداد جدید ثبت شد.\nمشتری: ${c.customerName}\nمبلغ: ${toman(c.amount)}${c.contractNo ? `\nشماره: ${c.contractNo}` : ""}`,
  });
}/**
 * پرداخت یک قسط — پیامک + ایمیل به مشتری، اعلان داخلی به ادمین.
 * `full` یعنی با این پرداخت کل قرارداد تسویه شده است.
 */
export async function notifyInstallmentPaid(params: {
  contractId: string;
  installmentId: string;
  amount: number;
  refId?: string | null;
  full?: boolean;
  orderStarted?: boolean;
}): Promise<void> {
  const rows = await db
    .select({ contract: contracts, installment: contractInstallments, user: users })
    .from(contracts)
    .innerJoin(contractInstallments, eq(contractInstallments.contractId, contracts.id))
    .leftJoin(users, eq(contracts.userId, users.id))
    .where(eq(contracts.id, params.contractId))
    .limit(50);
  const contract = rows.find((r) => r.contract.id === params.contractId)?.contract;
  const inst = rows.find((r) => r.installment.id === params.installmentId)?.installment;
  const user = rows.find((r) => r.user)?.user;
  if (!contract || !inst) return;

  const phone = contract.customerPhone || user?.phone || "";
  const name = contract.customerName || user?.name || "مشتری گرامی";
  const remaining = Math.max(0, contract.amount - contract.paidAmount);

  const head = `پرداخت ${inst.title || `قسط ${inst.seq}`} قرارداد ${contract.contractNo || contract.title} به مبلغ ${toman(params.amount)} تایید شد.`;
  const sms = params.full
    ? `${head} قرارداد شما تسویه کامل شد. 🎉`
    : `${head} باقی‌مانده: ${toman(remaining)}.` + (params.orderStarted ? " پروژه شما وارد مرحله اجرا شد." : "");

  const emailBody = `<h1>پرداخت تایید شد</h1><p>سلام ${name} عزیز،</p>
    <p>${head}</p>
    ${params.refId ? `<p>کد رهگیری: <b>${params.refId}</b></p>` : ""}
    ${params.full ? `<p class="success">✅ قرارداد شما <b>تسویه کامل</b> شد.</p>` : `<p>باقی‌مانده قرارداد: <b>${toman(remaining)}</b></p>`}
    ${params.orderStarted ? `<p>پروژه شما وارد مرحله اجرا شد و تیم ما کار را آغاز کرده است.</p>` : ""}`;

  await Promise.all([
    sendSms({ to: phone, text: sms, event: "INSTALLMENT_PAID" }),
    sendEmail({
      to: user?.email ?? "",
      subject: `پرداخت قرارداد تایید شد | ZeNOxWeb`,
      body: emailBody,
      event: "INSTALLMENT_PAID",
    }),
  ]);

  // مالک: پیامک «پرداخت دریافت شد» + اعلان داخلی (برای هر پرداخت، دستی یا آنلاین)
  await notifyOwner({
    event: "INSTALLMENT_PAID",
    title: `پرداخت قسط: ${contract.customerName}`,
    body: `${inst.title || `قسط ${inst.seq}`} — ${toman(params.amount)}${params.full ? " — تسویه کامل ✅" : ""}`,
    link: "/admin/finance",
    refId: contract.id,
    sms: `💰 پرداخت دریافت شد.\nمشتری: ${contract.customerName}\nمبلغ: ${toman(params.amount)}\n${inst.title || `قسط ${inst.seq}`}${params.full ? "\n✅ تسویه کامل قرارداد" : ""}`,
  });
}

/** یادآوری سررسید قسط — به مشتری پیامک/ایمیل و به مالک تلگرام/اعلان داخلی. */
export async function notifyInstallmentDue(params: {
  contractId: string;
  installmentId: string;
  daysLeft: number;
}): Promise<void> {
  const rows = await db
    .select({ contract: contracts, installment: contractInstallments, user: users })
    .from(contracts)
    .innerJoin(contractInstallments, eq(contractInstallments.contractId, contracts.id))
    .leftJoin(users, eq(contracts.userId, users.id))
    .where(eq(contracts.id, params.contractId))
    .limit(50);
  const contract = rows.find((r) => r.contract.id === params.contractId)?.contract;
  const inst = rows.find((r) => r.installment.id === params.installmentId)?.installment;
  const user = rows.find((r) => r.user)?.user;
  if (!contract || !inst || !inst.dueDate) return;

  const phone = contract.customerPhone || user?.phone || "";
  const name = contract.customerName || user?.name || "مشتری گرامی";
  const when = params.daysLeft <= 0 ? "امروز" : params.daysLeft === 1 ? "فردا" : `${params.daysLeft} روز دیگر`;
  const link = payUrl(inst.id, process.env.NEXT_PUBLIC_SITE_URL ?? "");

  const sms = `یادآوری قسط ${inst.title || `شماره ${inst.seq}`} قرارداد ${contract.contractNo || contract.title}: ${when} سررسید دارد (مبلغ ${toman(inst.amount)}، تاریخ ${faDate(inst.dueDate)}). پرداخت: ${link}`;
  const emailBody = `<h1>یادآوری سررسید قسط</h1><p>سلام ${name} عزیز،</p>
    <p>${when} سررسید <b>${inst.title || `قسط ${inst.seq}`}</b> قرارداد ${contract.contractNo || contract.title} فرا می‌رسد.</p>
    <p>مبلغ: <b>${toman(inst.amount)}</b> — تاریخ: <b>${faDate(inst.dueDate)}</b></p>
    <p><a class="btn" href="${link}">پرداخت آنلاین</a></p>`;

  await Promise.all([
    sendSms({ to: phone, text: sms, event: "INSTALLMENT_DUE_REMINDER" }),
    sendEmail({ to: user?.email ?? "", subject: `یادآوری سررسید قسط | ZeNOxWeb`, body: emailBody, event: "INSTALLMENT_DUE_REMINDER" }),
  ]);

  // شماره اطلاع‌رسانی داخلی مالک — اگر تنظیم نشده باشد فقط اعلان پنل ثبت می‌شود
  try {
    const settingsRows = await db.select().from(siteSettings).where(eq(siteSettings.id, SETTINGS_ID)).limit(1);
    const adminPhone = settingsRows[0]?.orderNotifyPhone?.trim();
    if (adminPhone) {
      await sendSms({
        to: adminPhone,
        text: `⏰ سررسید قسط: ${contract.customerName} — ${inst.title || `قسط ${inst.seq}`} — ${toman(inst.amount)} — ${faDate(inst.dueDate)}`,
        event: "INSTALLMENT_DUE_REMINDER",
      });
    }
  } catch (error) {
    console.error("contract-notify: admin reminder failed", error);
  }

  await adminAlert(
    `سررسید قسط نزدیک: ${contract.customerName}`,
    `${inst.title || `قسط ${inst.seq}`} — ${toman(inst.amount)} — ${faDate(inst.dueDate)}`,
    "/admin/contracts",
    contract.id,
  );
}
