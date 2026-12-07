import {
  saveControlIntegrationAction,
  testControlConnectionAction,
  registerSiteInControlAction,
  saveDeployHookAction,
  triggerDeployAction,
  syncBridgeNowAction,
} from "@/app/actions/zenox-control";
import type { ControlIntegration } from "@/db/schema";
import FeedbackForm from "@/components/admin/FeedbackForm";
import { faDateTime } from "@/lib/format";

/**
 * مرکز مدیریت «زنوکس کنترل» — نسخه ۳.۲ (تب تنظیمات، فقط مالک)
 *
 * اتصال همین سایت به پنل کنترل زنوکس (zenoxctl.ir) طبق اسکیل
 * control-panel-integration:
 *  - فرم اتصال: آدرس پنل + توکن CI + کلید فوروارد خطاهای بحرانی
 *  - تست اتصال: /api/healthz + /api/branding + اعتبارسنجی توکن (بدون اثر جانبی)
 *  - ثبت سایت در پنل: ورود اپراتور (فقط در حافظه) → POST /api/sites →
 *    check-now → generateToken (توکن بلافاصله ذخیره می‌شود)
 *  - کارت وضعیت: آخرین پروب و آخرین فوروارد خطا
 * بعد از ثبت، خطاهای بحرانی سایت خودکار به POST /api/report پنل می‌روند
 * و پنل هشدار تلگرامی می‌دهد.
 */

export default function ZenoxControlSection({ cfg }: { cfg: ControlIntegration | null }) {
  const hasToken = Boolean(cfg?.ciToken);
  const registered = Boolean(cfg?.siteId);
  const hasHook = Boolean(cfg?.deployHookUrl);

  return (
    <div className="space-y-4">
      <div className="glass card p-6">
        <h2 className="text-sm font-bold text-[var(--text-primary)]">زنوکس کنترل — مرکز مدیریت زیرساخت</h2>
        <p className="mt-1 text-[11px] leading-5 text-[var(--text-tertiary)]">
          اتصال این سایت به پنل کنترل زنوکس (zenoxctl.ir): پایش دوره‌ای دسترس‌پذیری + فوروارد
          خطاهای بحرانی به پنل تا هشدار تلگرامی بدهد. پنل از داخل با درخواست HTTP واقعی probe می‌کند و
          روی این سایت هیچ نصب یا agent ای لازم نیست.
        </p>
        {/* نسخه ۳.۲ — نتایج تشخیصی تست اتصال: معلوم شود کدام لایه سالم است */}
        {cfg?.lastProbe && (
          <div className="mt-2 flex flex-wrap gap-1.5 text-[10px] font-bold">
            <span className={`rounded-full px-2 py-0.5 ${cfg.lastProbe.ok ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300" : "bg-rose-100 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300"}`}>
              {cfg.lastProbe.title ?? "پنل"}
              {cfg.lastProbe.version ? ` v${cfg.lastProbe.version}` : ""}
            </span>
            <span className={`rounded-full px-2 py-0.5 ${cfg.lastProbe.databaseOk === false ? "bg-rose-100 text-rose-700" : "bg-[var(--surface-2)] text-[var(--text-secondary)]"}`}>
              دیتابیس پنل: {cfg.lastProbe.databaseOk === false ? "قطع" : cfg.lastProbe.databaseOk === true ? "سالم" : "نامشخص"}
            </span>
            <span className={`rounded-full px-2 py-0.5 ${cfg.lastProbe.tokenOk === false ? "bg-rose-100 text-rose-700" : "bg-[var(--surface-2)] text-[var(--text-secondary)]"}`}>
              توکن CI: {cfg.lastProbe.tokenOk === true ? "معتبر" : cfg.lastProbe.tokenOk === false ? "نامعتبر" : "ثبت نشده"}
            </span>
            <span className={`rounded-full px-2 py-0.5 ${cfg.lastProbe.errorIngest === false ? "bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300" : "bg-[var(--surface-2)] text-[var(--text-secondary)]"}`}>
              دریافت خطای اپ: {cfg.lastProbe.errorIngest === true ? "پشتیبانی می‌شود" : cfg.lastProbe.errorIngest === false ? "این نسخه پنل ندارد" : "نامشخص"}
            </span>
          </div>
        )}
        {registered && (
          <div className="mt-3 flex flex-wrap items-center gap-2 text-[11px]">
            <span className="rounded-full bg-emerald-100 px-2.5 py-1 font-bold text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
              ثبت‌شده در پنل: {cfg?.siteName} (شناسه {cfg?.siteId.slice(0, 12)}…)
            </span>
            <span className="rounded-full bg-[var(--surface-2)] px-2.5 py-1 text-[var(--text-secondary)]">
              گروه {cfg?.group} · پایش هر {cfg?.group === "core" ? "۶۰" : cfg?.group === "test" ? "۳۰۰" : "۱۲۰"} ثانیه
            </span>
            {/* نسخه ۲.۸ — وضعیت حلقه‌ی استقرار */}
            <span
              className={`rounded-full px-2.5 py-1 font-bold ${
                hasHook ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300" : "bg-[var(--surface-2)] text-[var(--text-tertiary)]"
              }`}
            >
              {hasHook ? "هوک استقرار ثبت شده" : "هوک استقرار ثبت نشده"}
            </span>
          </div>
        )}
      </div>

      {/* ---------- فرم اتصال: آدرس پنل + توکن CI + کلید فوروارد ---------- */}
      <FeedbackForm action={saveControlIntegrationAction} label="ذخیره اتصال" className="glass card grid gap-4 p-6 @4xl:grid-cols-2">
        <div>
          <label className="label">آدرس پایه پنل کنترل</label>
          <input
            name="panelUrl"
            className="input"
            dir="ltr"
            defaultValue={cfg?.panelUrl ?? "https://zenoxctl.ir"}
            placeholder="https://zenoxctl.ir"
          />
        </div>
        <div>
          <label className="label">توکن CI پنل (zen_…)</label>
          <input
            name="ciToken"
            className="input"
            dir="ltr"
            defaultValue=""
            placeholder={hasToken ? "ذخیره شده — برای تغییر مقدار جدید وارد کنید" : "zen_xxxxxxxx"}
            autoComplete="off"
          />
          <p className="mt-1 text-[11px] text-[var(--text-tertiary)]">
            توکن فقط یک‌بار از پنل نمایش داده می‌شود (اسکیل: sha-256 سمت پنل ذخیره می‌شود). مقدار فعلی
            خالی نمایش داده می‌شود تا توکن در صفحه لو نرود — خالی گذاشتن یعنی حفظ مقدار قبلی.
          </p>
        </div>
        <div className="@4xl:col-span-2">
          <label className="flex items-center gap-2 text-xs font-bold text-[var(--text-primary)]">
            <input
              type="checkbox"
              name="forwardCritical"
              defaultChecked={cfg?.forwardCritical ?? true}
            />
            فوروارد خطاهای بحرانی به پنل (POST /api/errors/report — هشدار تلگرامی مالک)
          </label>
          <p className="mt-1 text-[11px] leading-5 text-[var(--text-tertiary)]">
            فقط خطاهای CRITICAL (کرش رندر، دیتابیس، پرداخت) فوروارد می‌شوند؛ هر نوع خطا حداکثر هر ۲
            دقیقه یک‌بار تا اسپم پنل نشود. خطاهای عادی فقط در «لاگ خطاها» همین سایت می‌مانند.
            <br />
            <span className="font-bold text-amber-600 dark:text-amber-300">
              توجه: این روت از پنل v1.0.4 به بعد پشتیبانی می‌شود؛ اگر پنل قدیمی‌تر باشد خطاها فقط در
              لاگ همین سایت می‌مانند و وضعیت «پشتیبانی نمی‌شود» در کارت بالا نشان داده می‌شود.
            </span>
          </p>
        </div>
        <div className="@4xl:col-span-2">
          <button type="submit" className="btn btn-primary">
            ذخیره اتصال
          </button>
        </div>
      </FeedbackForm>

      {/* ---------- پل هویت مشتری (نسخه ۳.۴) ---------- */}
      <FeedbackForm
        action={saveControlIntegrationAction}
        label="ذخیره پل هویت"
        className="glass card grid gap-4 p-6 @4xl:grid-cols-2"
      >
        <div className="@4xl:col-span-2">
          <h3 className="text-sm font-bold text-[var(--text-primary)]">پل هویت مشتری — ورود یکپارچه</h3>
          <p className="mt-1 text-[11px] leading-6 text-[var(--text-tertiary)]">
            با تحویل هر سفارش، مشتری و دامنه‌های تحویل‌شده با امضای HMAC به پنل کنترل می‌روند و
            پروندهٔ مشتری و حساب پورتال ساخته می‌شود. دکمهٔ «پنل پایش سایت» در حساب مشتری هم با یک
            کد یک‌بارمصرف او را وارد پنل می‌کند؛ هیچ رمزی بین دو سیستم رد و بدل نمی‌شود. رازها را از
            کارت «اتصال Zenox Web» در پنل کنترل بگیرید (هر کدام فقط یک بار نمایش داده می‌شوند).
          </p>
        </div>
        <div className="@4xl:col-span-2">
          <label className="flex items-center gap-2 text-xs font-bold text-[var(--text-primary)]">
            <input type="checkbox" name="bridgeEnabled" defaultChecked={cfg?.bridgeEnabled !== false} />
            پل هویت فعال باشد (صف همگام‌سازی و دکمهٔ ورود مشتری)
          </label>
        </div>
        <div>
          <label className="label">راز provisioning (znxp_…)</label>
          <input
            name="bridgeProvisionSecret"
            className="input"
            dir="ltr"
            autoComplete="off"
            defaultValue=""
            placeholder={cfg?.bridgeProvisionSecret ? "ذخیره شده — برای تغییر مقدار جدید وارد کنید" : "znxp_…"}
          />
        </div>
        <div>
          <label className="label">راز ورود یکپارچه (znxh_…)</label>
          <input
            name="bridgeHandoffSecret"
            className="input"
            dir="ltr"
            autoComplete="off"
            defaultValue=""
            placeholder={cfg?.bridgeHandoffSecret ? "ذخیره شده — برای تغییر مقدار جدید وارد کنید" : "znxh_…"}
          />
        </div>
        <div className="@4xl:col-span-2 flex flex-wrap items-center gap-2">
          <button type="submit" className="btn btn-primary">
            ذخیره پل هویت
          </button>
          <span className="text-[11px] text-[var(--text-tertiary)]">
            خالی گذاشتن هر راز یعنی حفظ مقدار قبلی.
          </span>
        </div>
      </FeedbackForm>

      <FeedbackForm
        action={syncBridgeNowAction}
        label="همگام‌سازی مشتریان"
        className="glass card flex flex-wrap items-center justify-between gap-3 p-6"
      >
        <div>
          <h3 className="text-sm font-bold text-[var(--text-primary)]">همگام‌سازی همهٔ مشتریان تحویل‌شده</h3>
          <p className="mt-1 text-[11px] leading-5 text-[var(--text-tertiary)]">
            همهٔ مشتریانی که حداقل یک سفارش DELIVERED دارند در صف قرار می‌گیرند و همین حالا
            ارسال می‌شوند؛ ردیف‌های ناموفق با backoff دوباره تلاش می‌شوند.
          </p>
        </div>
        <button type="submit" className="btn btn-ghost">
          همگام‌سازی الآن
        </button>
      </FeedbackForm>

      {/* ---------- تست اتصال (healthz + branding + توکن) ---------- */}
      <FeedbackForm
        action={testControlConnectionAction}
        label="تست اتصال به پنل"
        className="glass card grid gap-4 p-6 @3xl:grid-cols-[1fr_auto]"
      >
        <div>
          <h3 className="text-sm font-bold text-[var(--text-primary)]">تست اتصال</h3>
          <p className="mt-1 text-[11px] leading-5 text-[var(--text-tertiary)]">
            GET /api/healthz و /api/branding (سلامت و نسخه) + اعتبارسنجی توکن CI با یک درخواست
            بی‌اثر به /api/report — بدون نشست و بدون نوشتن هیچ رکوردی در پنل.
          </p>
          <input
            name="panelUrl"
            className="input mt-3"
            dir="ltr"
            defaultValue={cfg?.panelUrl ?? "https://zenoxctl.ir"}
            placeholder="https://zenoxctl.ir"
          />
          {cfg?.lastProbe && (
            <p className={`mt-2 text-[11px] font-bold ${cfg.lastProbe.ok ? "text-emerald-600" : "text-rose-600"}`}>
              آخرین تست: {cfg.lastProbe.ok ? "موفق" : "ناموفق"}
              {cfg.lastProbe.latencyMs ? ` (${cfg.lastProbe.latencyMs}ms)` : ""}
              {cfg.lastProbe.error ? ` — ${cfg.lastProbe.error}` : ""} · {faDateTime(cfg.lastProbe.at)}
            </p>
          )}
          {cfg?.lastForward && (
            <p className={`mt-1 text-[11px] font-bold ${cfg.lastForward.ok ? "text-emerald-600" : "text-rose-600"}`}>
              آخرین فوروارد خطا: {cfg.lastForward.ok ? "پذیرفته شد" : "ناموفق"}
              {cfg.lastForward.error ? ` — ${cfg.lastForward.error}` : ""} · {faDateTime(cfg.lastForward.at)}
            </p>
          )}
        </div>
        <button type="submit" className="btn btn-ghost">
          تست اتصال
        </button>
      </FeedbackForm>

      {/* ---------- ثبت سایت در پنل (پلی‌بوک اسکیل) ---------- */}
      <FeedbackForm action={registerSiteInControlAction} label="ثبت سایت در پنل کنترل" className="glass card grid gap-4 p-6 @4xl:grid-cols-2">
        <div className="@4xl:col-span-2">
          <h3 className="text-sm font-bold text-[var(--text-primary)]">
            {registered ? "ثبت مجدد سایت در پنل (سایت جدید می‌سازد)" : "ثبت این سایت در ناوگان پنل"}
          </h3>
          <p className="mt-1 text-[11px] leading-5 text-[var(--text-tertiary)]">
            ترتیب اجرا طبق اسکیل: ورود اپراتور → ثبت سایت (Next.js، گروه web، پایش هر ۱۲۰ ثانیه) →
            پروب اولیه check-now (تا سبز نشود ادامه نمی‌دهیم) → ساخت توکن CI و ذخیره‌ی خودکار آن.
            ایمیل/رمز اپراتور فقط در همین لحظه استفاده و هرگز ذخیره نمی‌شود.
          </p>
        </div>
        <div>
          <label className="label">ایمیل اپراتور پنل</label>
          <input name="panelEmail" className="input" dir="ltr" autoComplete="off" />
        </div>
        <div>
          <label className="label">رمز اپراتور پنل</label>
          <input name="panelPassword" type="password" className="input" dir="ltr" autoComplete="new-password" />
        </div>
        <div>
          <label className="label">مخزن (repo — اختیاری، مثلا zenoxweb/zenoxweb)</label>
          <input name="repo" className="input" dir="ltr" placeholder="owner/repo" />
        </div>
        <div>
          <label className="label">شاخه</label>
          <input name="branch" className="input" dir="ltr" defaultValue="main" />
        </div>
        <div>
          <label className="label">گروه ناوگان</label>
          <select name="group" className="input" defaultValue={cfg?.group ?? "web"}>
            <option value="core">core — پایش هر ۶۰ ثانیه (بحرانی)</option>
            <option value="web">web — پایش هر ۱۲۰ ثانیه (پیشنهادی)</option>
            <option value="test">test — پایش هر ۳۰۰ ثانیه</option>
          </select>
        </div>
        <div>
          <label className="label">نام سایت در پنل (اختیاری)</label>
          <input name="siteName" className="input" placeholder="zenoxweb.ir" />
        </div>
        <div className="@4xl:col-span-2">
          <button type="submit" className="btn btn-primary">
            {registered ? "ثبت مجدد در پنل" : "ثبت سایت در پنل کنترل"}
          </button>
        </div>
      </FeedbackForm>

      {/* ---------- هوک استقرار + تریگر (نسخه ۲.۸، گام ۴ اسکیل) ---------- */}
      <FeedbackForm
        action={saveDeployHookAction}
        label="ذخیره هوک استقرار"
        className="glass card grid gap-4 p-6 @4xl:grid-cols-2"
      >
        <div className="@4xl:col-span-2">
          <h3 className="text-sm font-bold text-[var(--text-primary)]">حلقه‌ی استقرار</h3>
          <p className="mt-1 text-[11px] leading-5 text-[var(--text-tertiary)]">
            یک webhook URL که پنل با POST فراخوانی می‌کند تا استقرار را آغاز کند و بعد health-check بگیرد.
            قاعده‌ی پنل: نشانی باید <span className="font-mono" dir="ltr">https</span> باشد. برای ثبت در پنل، ایمیل و رمز
            اپراتور لازم است (فقط در همین لحظه استفاده و هرگز ذخیره می‌شوند).
          </p>
        </div>
        <div className="@4xl:col-span-2">
          <label className="label">نشانی وب‌هوک استقرار</label>
          <input
            name="deployHookUrl"
            className="input"
            dir="ltr"
            defaultValue={cfg?.deployHookUrl ?? ""}
            placeholder="https://example.com/hooks/deploy"
            autoComplete="off"
          />
          <p className="mt-1 text-[11px] text-[var(--text-tertiary)]">
            {hasHook
              ? "هوک فعلی ثبت شده است. خالی گذاشتن و ذخیره = پاک کردن آن."
              : "هنوز هوکی ثبت نشده — بدون آن دکمه‌ی «استقرار» کار نمی‌کند."}
          </p>
        </div>
        <div>
          <label className="label">آدرس پایه پنل (اختیاری)</label>
          <input name="panelUrl" className="input" dir="ltr" defaultValue={cfg?.panelUrl ?? ""} />
        </div>
        <div className="grid gap-4 @3xl:grid-cols-2">
          <div>
            <label className="label">ایمیل اپراتور پنل</label>
            <input name="panelEmail" className="input" dir="ltr" autoComplete="off" />
          </div>
          <div>
            <label className="label">رمز اپراتور پنل</label>
            <input name="panelPassword" type="password" className="input" dir="ltr" autoComplete="new-password" />
          </div>
        </div>
        <div className="@4xl:col-span-2">
          <button type="submit" className="btn btn-primary" disabled={!registered}>
            {hasHook ? "به‌روزرسانی هوک در پنل" : "ثبت هوک در پنل"}
          </button>
          {!registered && (
            <p className="mt-2 text-[11px] text-[var(--text-tertiary)]">
              ابتدا سایت را در پنل ثبت کنید (siteId لازم است).
            </p>
          )}
        </div>
      </FeedbackForm>

      {/* تریگر استقرار — دکمه‌ی جدا تا اپراتور آگاهانه استقرار را آغاز کند */}
      <FeedbackForm
        action={triggerDeployAction}
        label="آغاز استقرار"
        className="glass card flex flex-wrap items-center justify-between gap-3 p-6"
      >
        <div>
          <h3 className="text-sm font-bold text-[var(--text-primary)]">استقرار از پنل کنترل</h3>
          <p className="mt-1 text-[11px] leading-5 text-[var(--text-tertiary)]">
            پنل هوک را POST می‌کند و بعد با ۴ تلاش (۵/۱۵/۳۰/۶۰ ثانیه) سلامت سایت را می‌سنجد؛ اولین موفق =
            <span className="font-mono" dir="ltr"> verified</span>. این عملیات تا ~۹۰ ثانیه طول می‌کشد.
          </p>
          {cfg?.lastDeploy && (
            <p
              className={`mt-2 text-[11px] font-bold ${cfg.lastDeploy.ok ? "text-emerald-600" : "text-rose-600"}`}
            >
              آخرین استقرار: {cfg.lastDeploy.ok ? "هوک پذیرفت" : "ناموفق"}
              {cfg.lastDeploy.status ? ` (${cfg.lastDeploy.status})` : ""}
              {cfg.lastDeploy.ref ? ` · ref ${cfg.lastDeploy.ref}` : ""}
              {cfg.lastDeploy.error ? ` — ${cfg.lastDeploy.error}` : ""} · {faDateTime(cfg.lastDeploy.at)}
            </p>
          )}
        </div>
        <div className="flex flex-col gap-2">
          <button type="submit" className="btn btn-primary" disabled={!hasHook}>
            {hasHook ? "آغاز استقرار" : "ابتدا هوک را ثبت کنید"}
          </button>
          {!hasHook && (
            <span className="text-[11px] text-[var(--text-tertiary)]">
              بدون هوک، پنل مقصدی برای POST ندارد.
            </span>
          )}
        </div>
      </FeedbackForm>

      {/* ---------- قواعد اسکیل (یادآوری مالک) ---------- */}
      <div className="glass card p-6 text-[11px] leading-6 text-[var(--text-tertiary)]">
        <p className="font-bold text-[var(--text-secondary)]">قواعد مهم این ادغام (طبق اسکیل):</p>
        <ul className="mt-2 list-inside list-disc space-y-1">
          <li>اگر پروب اولیه سبز نشد، اول Cloudflare/فایروال سایت مقصد را رفع کنید — probe سمت پنل است، نه سمت این سایت.</li>
          <li>توکن CI فقط یک‌بار نمایش داده می‌شود؛ این‌جا بلافاصله ذخیره می‌شود و در git نمی‌رود.</li>
          <li>گم شدن توکن = ساخت توکن جدید از پنل کنترل و جایگزینی در فرم بالا (rotate).</li>
          <li>هشدار قطعی/ریکاوری از طریق بات تلگرام پنل می‌آید — اشتراک incidents را در پنل فعال کنید.</li>
          <li>ردپای اقدامات در پنل: GET /api/audit (site.create / secret.generate / deploy.trigger / report).</li>
          <li>هوک استقرار باید https باشد؛ پنل با JSON POST می‌زند و تا ۲۰ ثانیه منتظر پاسخ می‌ماند.</li>
          <li>
            گزارش موفقیت/شکست استقرار فقط با <span className="font-mono" dir="ltr">ref</span> واقعیِ همان استقرار معنا دارد:
            پنل هنگام اجرای هوک، <span className="font-mono" dir="ltr">ref</span> را می‌فرستد و همان باید در پایان به
            <span className="font-mono" dir="ltr"> POST /api/report</span> برگردد. استقرار دستی (که پنل آن را شروع نکرده)
            رکوردی در پنل ندارد و گزارش نمی‌شود — اسکریپت <span className="font-mono" dir="ltr">scripts/zenox-report.mjs</span>
            این حالت را تشخیص می‌دهد و بی‌صدا رد می‌شود.
          </li>
        </ul>
      </div>
    </div>
  );
}
