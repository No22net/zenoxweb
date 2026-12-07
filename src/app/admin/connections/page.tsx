import { redirect } from "next/navigation";
import { getCurrentUser, requireOwner } from "@/lib/auth";
import {
  getAiConfig,
  getAmootConfig,
  getImapConfig,
  getKavenegarConfig,
  getMelipayamakConfig,
  getSmtpConfig,
  getSmsIrConfig,
} from "@/lib/integrations";
import { describeSmsRouting } from "@/lib/notifications/registry";
import { SMS_PROVIDER_KEYS, SMS_PROVIDER_LABELS } from "@/lib/notifications/types";
import FeedbackForm from "@/components/admin/FeedbackForm";
import SmsTestPanel from "@/components/admin/SmsTestPanel";
import EmailDnsChecker from "./EmailDnsChecker";
import { saveConnectionAction, saveSmsRoutingAction } from "@/app/actions/connections";

export const dynamic = "force-dynamic";

/**
 * مرکز اتصالات و API (نسخه ۲.۲.۰) — همه‌ی کلیدهای سرویس‌های خارجی در یک
 * صفحه. تا پیش از این هر کلید در یک صفحه‌ی جدا بود (پیامک در اطلاع‌رسانی،
 * درگاه در مالی، هوش مصنوعی فقط در .env) و عوض کردنشان SSH و rebuild می‌خواست.
 * کلید ذخیره‌شده در دیتابیس مقدم بر env است؛ حذف رکورد = بازگشت به env.
 */

const fieldCls =
  "w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-raised)] px-3 py-2 text-sm text-[var(--text-primary)] outline-none transition focus:border-[var(--text-primary)]";
const labelCls = "mb-1.5 block text-xs font-bold text-[var(--text-secondary)]";
// نسخه ۲.۴ — رفع رنگ دکمه: قبلاً bg-[var(--text-primary)] با text-[var(--bg)]
// بود؛ اما متغیر --bg وجود ندارد (درستش --bg-base است) و متن دکمه نامرئی
// می‌شد. حالا دکمه‌ی برند استاندارد پنل استفاده می‌شود که در هر دو تم روشن
// و تاریک کنتراست درست دارد.
const btnCls =
  "mt-4 inline-flex items-center justify-center gap-1.5 rounded-lg bg-[var(--brand)] px-4 py-2 text-xs font-bold text-white transition hover:opacity-90 dark:text-[var(--text-invert)]";

function StatusPill({ ok }: { ok: boolean }) {
  return (
    <span
      className={`rounded-full px-3 py-1 text-[11px] font-bold ${
        ok
          ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300"
          : "bg-[var(--glass-soft-bg)] text-[var(--text-secondary)]"
      }`}
    >
      {ok ? "فعال" : "غیرفعال"}
    </span>
  );
}

function ServiceCard({
  title,
  desc,
  ok,
  children,
}: {
  title: string;
  desc: string;
  ok: boolean;
  children: React.ReactNode;
}) {
  return (
    <section className="glass card space-y-3 p-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-bold text-[var(--text-primary)]">{title}</h2>
          <p className="mt-1 text-xs leading-6 text-[var(--text-secondary)]">{desc}</p>
        </div>
        <StatusPill ok={ok} />
      </div>
      {children}
    </section>
  );
}

export default async function AdminConnectionsPage() {
  const me = await getCurrentUser();
  if (!me || me.role !== "OWNER") redirect("/admin");
  await requireOwner();

  const [marketingRouting, orderRouting, otpRouting] = await Promise.all([
    describeSmsRouting("MARKETING"),
    describeSmsRouting("ORDER"),
    describeSmsRouting("OTP"),
  ]);

  const [smtp, imap, smsir, kavenegar, meli, amoot, ai] = await Promise.all([
    getSmtpConfig(),
    getImapConfig(),
    getSmsIrConfig(),
    getKavenegarConfig(),
    getMelipayamakConfig(),
    getAmootConfig(),
    getAiConfig(),
  ]);

  return (
    <div className="space-y-4">
      <div className="glass card p-6">
        <h1 className="text-xl font-black text-[var(--text-primary)]">مرکز اتصالات و API</h1>
        <p className="mt-1 text-xs leading-6 text-[var(--text-secondary)]">
          همه‌ی کلیدها و توکن‌های سرویس‌های خارجی سایت یک‌جا. هر کلیدی که اینجا ذخیره شود از دیتابیس
          خوانده می‌شود و دیگر نیازی به ویرایش .env و rebuild نیست؛ اگر رکوردی حذف شود، به‌صورت
          خودکار به مقدار .env برمی‌گردیم (سازگاری با دیپلوی‌های فعلی).
        </p>
      </div>

      {/* ------------------------------ ایمیل ------------------------------ */}
      <div className="grid gap-4 @4xl:grid-cols-2">
        <ServiceCard
          title="ارسال ایمیل (SMTP)"
          desc="سرور ارسال ایمیل — تایید سفارش، تیکت، کد ورود و اطلاع‌رسانی‌ها. host الزامی است؛ user/pass فقط برای رله‌های خارجی."
          ok={Boolean(smtp)}
        >
          <FeedbackForm action={saveConnectionAction} label="ذخیره SMTP">
            <input type="hidden" name="service" value="SMTP" />
            <div className="grid gap-3 @2xl:grid-cols-2">
              <div>
                <label className={labelCls}>سرور SMTP (host)</label>
                <input name="host" defaultValue={smtp?.host ?? ""} className={fieldCls} placeholder="mail.zenoxweb.ir" required />
              </div>
              <div>
                <label className={labelCls}>پورت</label>
                <input name="port" type="number" defaultValue={smtp?.port ?? 25} className={fieldCls} />
              </div>
              <div>
                <label className={labelCls}>نام کاربری (اختیاری)</label>
                <input name="user" defaultValue={smtp?.user ?? ""} className={fieldCls} autoComplete="off" />
              </div>
              <div>
                <label className={labelCls}>رمز عبور (اختیاری)</label>
                <input name="pass" type="password" defaultValue={smtp?.pass ?? ""} className={fieldCls} autoComplete="new-password" />
              </div>
              <div className="@2xl:col-span-2">
                <label className={labelCls}>آدرس فرستنده (from)</label>
                <input name="from" type="email" defaultValue={smtp?.from ?? ""} className={fieldCls} placeholder="support@zenoxweb.ir" />
              </div>
              <label className="flex items-center gap-2 text-xs text-[var(--text-secondary)] @2xl:col-span-2">
                <input type="checkbox" name="strictTls" defaultChecked={smtp?.strictTls ?? false} />
                بررسی سخت‌گیرانه گواهی TLS (برای سرویس‌های ایمیل عمومی مثل Gmail)
              </label>
            </div>
            <button type="submit" className={btnCls}>ذخیره و تست اتصال</button>
          </FeedbackForm>
        </ServiceCard>

        <ServiceCard
          title="صندوق ورودی (IMAP)"
          desc="خواندن ایمیل‌های دریافتی info@… — نیازمند صندوق واقعی روی سرور یا سرویس ایمیل‌هاستینگ. بعد از ذخیره، از صفحه اطلاع‌رسانی قابل بررسی است."
          ok={Boolean(imap)}
        >
          <FeedbackForm action={saveConnectionAction} label="ذخیره IMAP">
            <input type="hidden" name="service" value="IMAP" />
            <div className="grid gap-3 @2xl:grid-cols-2">
              <div>
                <label className={labelCls}>سرور IMAP (host)</label>
                <input name="host" defaultValue={imap?.host ?? ""} className={fieldCls} placeholder="mail.zenoxweb.ir" required />
              </div>
              <div>
                <label className={labelCls}>پورت</label>
                <input name="port" type="number" defaultValue={imap?.port ?? 993} className={fieldCls} />
              </div>
              <div>
                <label className={labelCls}>نام کاربری (آدرس ایمیل)</label>
                <input name="user" defaultValue={imap?.user ?? ""} className={fieldCls} autoComplete="off" required />
              </div>
              <div>
                <label className={labelCls}>رمز عبور</label>
                <input name="pass" type="password" defaultValue={imap?.pass ?? ""} className={fieldCls} autoComplete="new-password" required />
              </div>
              <label className="flex items-center gap-2 text-xs text-[var(--text-secondary)] @2xl:col-span-2">
                <input type="checkbox" name="secure" defaultChecked={imap?.secure ?? true} />
                اتصال TLS مستقیم (پورت 993) — برای پورت 143 تیک را بردارید
              </label>
            </div>
            <button type="submit" className={btnCls}>ذخیره</button>
          </FeedbackForm>
        </ServiceCard>
      </div>

      {/* ------------------------------ پیامک ------------------------------ */}
      <div className="grid gap-4 @4xl:grid-cols-2">
        <ServiceCard
          title="SMS.ir (پیامک)"
          desc="SMS.ir — متن آزاد (bulk) فقط روی «خط اختصاصی/تبلیغاتی» مجاز است؛ خط خدماتی باید از قالب تاییدشده‌ی Verify استفاده کند. کلید API را از پنل SMS.ir → برنامه‌نویسان بگیرید."
          ok={Boolean(smsir)}
        >
          <FeedbackForm action={saveConnectionAction} label="ذخیره SMS.ir">
            <input type="hidden" name="service" value="SMSIR" />
            <div className="space-y-4">
              <div className="grid gap-3 @2xl:grid-cols-2">
                <div>
                  <label className={labelCls}>کلید API (عمومی)</label>
                  <input name="apiKey" defaultValue={smsir?.apiKey ?? ""} className={fieldCls} autoComplete="off" required />
                </div>
                <div>
                  <label className={labelCls}>شماره خط سرویس</label>
                  <input
                    name="lineNumber"
                    defaultValue={smsir?.lineNumber ?? ""}
                    className={fieldCls}
                    inputMode="numeric"
                    pattern="[0-9]*"
                    dir="ltr"
                    placeholder="30007732000000"
                    required
                  />
                </div>
              </div>

              <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--glass-soft-bg)] p-3">
                <p className="text-xs font-bold text-[var(--text-primary)]">OTP با قالب Verify (اختیاری)</p>
                <p className="mt-1 text-[11px] leading-5 text-[var(--text-secondary)]">
                  اگر در SMS.ir قالب وریفای ساخته‌اید، Template ID و نام پارامتر کد را وارد کنید. خالی بودن
                  Template ID یعنی OTP با همان پیامک متنی عمومی ارسال شود.
                </p>
                <div className="mt-3 grid gap-3 @2xl:grid-cols-3">
                  <div>
                    <label className={labelCls}>Template ID</label>
                    <input
                      name="otpTemplateId"
                      defaultValue={smsir?.otpTemplateId ?? ""}
                      className={fieldCls}
                      inputMode="numeric"
                      pattern="[0-9]*"
                      dir="ltr"
                      placeholder="123456"
                    />
                  </div>
                  <div>
                    <label className={labelCls}>نام پارامتر کد</label>
                    <input
                      name="otpParameterName"
                      defaultValue={smsir?.otpParameterName ?? "Code"}
                      className={fieldCls}
                      dir="ltr"
                      placeholder="Code"
                    />
                  </div>
                  <div>
                    <label className={labelCls}>کلید API وریفای (اختیاری)</label>
                    <input
                      name="otpApiKey"
                      defaultValue={smsir?.otpApiKey ?? ""}
                      className={fieldCls}
                      autoComplete="off"
                    />
                  </div>
                </div>
              </div>

              <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--glass-soft-bg)] p-3">
                <p className="text-xs font-bold text-[var(--text-primary)]">خط تبلیغاتی جداگانه (اختیاری)</p>
                <p className="mt-1 text-[11px] leading-5 text-[var(--text-secondary)]">
                  برای کمپین‌های تبلیغاتی می‌توانید خط/کلید جدا بدهید؛ اگر خالی باشد از خط و کلید عمومی استفاده
                  می‌شود.
                </p>
                <div className="mt-3 grid gap-3 @2xl:grid-cols-2">
                  <div>
                    <label className={labelCls}>شماره خط تبلیغات</label>
                    <input
                      name="marketingLineNumber"
                      defaultValue={smsir?.marketingLineNumber ?? ""}
                      className={fieldCls}
                      inputMode="numeric"
                      pattern="[0-9]*"
                      dir="ltr"
                      placeholder="30007732000000"
                    />
                  </div>
                  <div>
                    <label className={labelCls}>کلید API تبلیغات (اختیاری)</label>
                    <input
                      name="marketingApiKey"
                      defaultValue={smsir?.marketingApiKey ?? ""}
                      className={fieldCls}
                      autoComplete="off"
                    />
                  </div>
                </div>
              </div>
            </div>
            <button type="submit" className={btnCls}>ذخیره و تست اتصال</button>
          </FeedbackForm>
        </ServiceCard>

        <ServiceCard
          title="مسیریابی پیامک و ارسال آزمایشی"
          desc="مشخص کنید هر هدف پیامکی از کدام سرویس ارسال شود. «خودکار» یعنی اولویت پیش‌فرض (SMS.ir → آموت → کاوه‌نگار → ملی‌پیامک)؛ انتخاب دستی هیچ‌وقت بی‌صدا به سرویس دیگری سوییچ نمی‌شود."
          ok={marketingRouting.ok && orderRouting.ok && otpRouting.ok}
        >
          <FeedbackForm action={saveSmsRoutingAction} label="ذخیره مسیریابی پیامک">
            <div className="grid gap-3 @2xl:grid-cols-3">
              {[
                { name: "marketing", label: "پیامک تبلیغاتی", routing: marketingRouting },
                { name: "order", label: "اطلاع‌رسانی سفارش", routing: orderRouting },
                { name: "otp", label: "کد تایید (OTP)", routing: otpRouting },
              ].map((item) => (
                <div key={item.name}>
                  <label className={labelCls}>{item.label}</label>
                  <select name={item.name} defaultValue={item.routing.selection} className={fieldCls}>
                    <option value="">خودکار</option>
                    {SMS_PROVIDER_KEYS.map((key) => (
                      <option key={key} value={key}>
                        {SMS_PROVIDER_LABELS[key]}
                      </option>
                    ))}
                  </select>
                  <p
                    className={`mt-1 text-[11px] leading-5 ${
                      item.routing.ok ? "text-[var(--text-tertiary)]" : "text-rose-600"
                    }`}
                  >
                    {item.routing.ok ? `فعال: ${item.routing.providerLabel}` : item.routing.reason}
                  </p>
                </div>
              ))}
            </div>
            <button type="submit" className={btnCls}>
              ذخیره مسیریابی
            </button>
          </FeedbackForm>

          <SmsTestPanel />
        </ServiceCard>

        <ServiceCard
          title="آموت (پیامک)"
          desc="سرویس پیامک جایگزین — اگر SMS.ir تنظیم نشده باشد، ارسال از این‌جا انجام می‌شود. توکن از پنل آموت گرفته می‌شود."
          ok={Boolean(amoot)}
        >
          <FeedbackForm action={saveConnectionAction} label="ذخیره آموت">
            <input type="hidden" name="service" value="AMOOT" />
            <div className="space-y-3">
              <div>
                <label className={labelCls}>توکن API</label>
                <input name="token" defaultValue={amoot?.token ?? ""} className={fieldCls} autoComplete="off" required />
              </div>
              <div>
                <label className={labelCls}>شماره خط (پیش‌فرض: Public)</label>
                <input name="line" defaultValue={amoot?.line ?? "Public"} className={fieldCls} />
              </div>
            </div>
            <button type="submit" className={btnCls}>ذخیره و تست اتصال</button>
          </FeedbackForm>
        </ServiceCard>

        <ServiceCard
          title="کاوه‌نگار (پیامک)"
          desc="جایگزین بعدی — اگر SMS.ir و آموت تنظیم نشده باشند، ارسال از این‌جا انجام می‌شود."
          ok={Boolean(kavenegar)}
        >
          <FeedbackForm action={saveConnectionAction} label="ذخیره کاوه‌نگار">
            <input type="hidden" name="service" value="KAVENEGAR" />
            <div className="space-y-3">
              <div>
                <label className={labelCls}>کلید API</label>
                <input name="apiKey" defaultValue={kavenegar?.apiKey ?? ""} className={fieldCls} autoComplete="off" required />
              </div>
              <div>
                <label className={labelCls}>شماره خط فرستنده (اختیاری)</label>
                <input name="sender" defaultValue={kavenegar?.sender ?? ""} className={fieldCls} />
              </div>
            </div>
            <button type="submit" className={btnCls}>ذخیره و تست اتصال</button>
          </FeedbackForm>
        </ServiceCard>

        <ServiceCard
          title="ملی‌پیامک (پیامک)"
          desc="جایگزین بعدی — اگر سرویس‌های بالاتر تنظیم نشده باشند. نام کاربری، رمز و شماره خط از پنل ملی‌پیامک."
          ok={Boolean(meli)}
        >
          <FeedbackForm action={saveConnectionAction} label="ذخیره ملی‌پیامک">
            <input type="hidden" name="service" value="MELIPAYAMAK" />
            <div className="space-y-3">
              <div>
                <label className={labelCls}>نام کاربری</label>
                <input name="username" defaultValue={meli?.username ?? ""} className={fieldCls} autoComplete="off" required />
              </div>
              <div>
                <label className={labelCls}>رمز عبور</label>
                <input name="password" type="password" defaultValue={meli?.password ?? ""} className={fieldCls} autoComplete="new-password" required />
              </div>
              <div>
                <label className={labelCls}>شماره خط فرستنده</label>
                <input name="sender" defaultValue={meli?.sender ?? ""} className={fieldCls} />
              </div>
            </div>
            <button type="submit" className={btnCls}>ذخیره و تست اتصال</button>
          </FeedbackForm>
        </ServiceCard>
      </div>

      {/* --------------------------- هوش مصنوعی --------------------------- */}
      <ServiceCard
        title="هوش مصنوعی (z.ai و Qwen و Google)"
        desc="کلیدهای استخر هوش مصنوعی — دستیار هوشمند و آنالیزها. چند کلید را با کاما جدا کنید؛ failover خودکار بین سرویس‌ها انجام می‌شود. کلید Google را از aistudio.google.com/apikey بگیرید."
        ok={Boolean(ai)}
      >
        <FeedbackForm action={saveConnectionAction} label="ذخیره کلیدهای هوش مصنوعی">
          <input type="hidden" name="service" value="AI" />
          <div className="grid gap-3 @2xl:grid-cols-3">
            <div>
              <label className={labelCls}>کلیدهای z.ai (با کاما)</label>
              <input name="zaiKeys" defaultValue={ai?.zaiKeys ?? ""} className={fieldCls} autoComplete="off" />
            </div>
            <div>
              <label className={labelCls}>کلیدهای Qwen/DashScope (با کاما)</label>
              <input name="qwenKeys" defaultValue={ai?.qwenKeys ?? ""} className={fieldCls} autoComplete="off" />
            </div>
            <div>
              <label className={labelCls}>کلیدهای Google Gemini (با کاما)</label>
              <input name="googleKeys" defaultValue={ai?.googleKeys ?? ""} className={fieldCls} autoComplete="off" />
            </div>
          </div>
          <button type="submit" className={btnCls}>ذخیره و تست اتصال</button>
        </FeedbackForm>
      </ServiceCard>

      {/* ----------------------- چک سلامت DNS ایمیل ----------------------- */}
      <EmailDnsChecker />
    </div>
  );
}
