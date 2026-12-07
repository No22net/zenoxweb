import { redirect } from "next/navigation";
import { requireSupportAgent } from "@/lib/auth";
import { listPipelineStages } from "@/lib/crm";
import { getSettings } from "@/lib/settings";
import { saveSupportTicketTemplateAction } from "@/app/actions/admin";
import FeedbackForm from "@/components/admin/FeedbackForm";
import ChatSettingsForm from "./ChatSettingsForm";
import CrmSettingsForm from "./CrmSettingsForm";
import NewStageForm from "./NewStageForm";
import StageRowActions from "./StageRowActions";

export const dynamic = "force-dynamic";

export const metadata = { title: "تنظیمات | پنل پشتیبانی" };

/**
 * تنظیمات پنل پشتیبانی (نسخه ۲.۰.۲ — انتقال از بخش‌های پراکنده طبق تصمیم مالک):
 *
 *  ۱) پشتیبانی آنلاین — کلید فعال/غیرفعال ویجت چت + پیام وضعیت (برای همه‌ی
 *     اعضای پنل: SUPPORT/ADMIN/OWNER).
 *  ۲) الگوی ایمیل تیکت — از /admin/settings به این‌جا منتقل شد.
 *  ۳) تنظیمات CRM — از /admin/crm/settings به این‌جا منتقل شد (فقط ADMIN/OWNER).
 *
 * مسیر قدیمی /admin/crm/settings به همین صفحه ریدایرکت می‌شود.
 */
export default async function SupportSettingsPage() {
  const user = await requireSupportAgent();
  if (user.role === "SUPPORT") redirect("/support");

  const [settings, stages] = await Promise.all([getSettings(), listPipelineStages(true)]);
  const isAdminLevel = user.role === "ADMIN" || user.role === "OWNER";

  return (
    <div className="space-y-6">
      <header>
        <p className="eyebrow">پنل پشتیبانی</p>
        <h1 className="display mt-1 text-2xl text-[var(--text-primary)]">تنظیمات</h1>
        <p className="mt-1 text-xs text-[var(--text-secondary)]">
          مدیریت پشتیبانی آنلاین، الگوی ایمیل تیکت‌ها و تنظیمات CRM — همه در یک‌جا.
        </p>
      </header>

      {/* --- ۱) پشتیبانی آنلاین --- */}
      <section className="glass card space-y-4 p-6">
        <div>
          <h2 className="text-sm font-bold text-[var(--text-primary)]">پشتیبانی آنلاین (چت)</h2>
          <p className="mt-1 text-[11px] leading-5 text-[var(--text-tertiary)]">
            کلید روشن/خاموش ویجت گفتگوی زنده‌ی سایت و پیام وضعیتی که بازدیدکننده در سربرگ ویجت می‌بیند.
          </p>
        </div>
        <ChatSettingsForm chatEnabled={settings.chatEnabled} chatStatusMessage={settings.chatStatusMessage} />
      </section>

      {/* --- ۲) الگوی ایمیل تیکت‌ها --- */}
      <section className="glass card space-y-4 p-6">
        <div>
          <h2 className="text-sm font-bold text-[var(--text-primary)]">الگوی ایمیل تیکت‌های پشتیبانی</h2>
          <p className="mt-1 text-[11px] leading-5 text-[var(--text-tertiary)]">
            وقتی مشتری تیکت می‌سازد، این متن به‌صورت ایمیل برایش ارسال می‌شود. متغیرها با مقادیر واقعی جایگزین می‌شوند.
          </p>
        </div>
        <FeedbackForm action={saveSupportTicketTemplateAction} label="ذخیره الگوی ایمیل تیکت" className="space-y-3">
          <textarea
            name="supportEmailTemplate"
            className="input min-h-40 font-mono text-xs"
            defaultValue={settings.supportEmailTemplate}
            placeholder={`سلام {customer_name}\nتیکت شماره {ticket_id} با موضوع "{subject}" ثبت شده است.\n...`}
          />
          <p className="text-[11px] text-[var(--text-tertiary)]">
            متغیرها: {"{customer_name}, {ticket_id}, {subject}, {message}, {support_phone}, {support_email}"}
          </p>
          <button type="submit" className="btn btn-primary">
            ذخیره الگو
          </button>
        </FeedbackForm>
      </section>

      {/* --- ۳) تنظیمات CRM (فقط ADMIN/OWNER) --- */}
      {isAdminLevel && (
        <>
          <section className="glass card p-6">
            <h2 className="text-sm font-bold text-[var(--text-primary)]">صف سرنخ‌های بی‌پاسخ (CRM)</h2>
            <p className="mt-1 text-[11px] leading-5 text-[var(--text-tertiary)]">
              بعد از چند روز بدون پیگیری، سرنخ در صف «بی‌پاسخ» پنل CRM ظاهر می‌شود.
            </p>
            <CrmSettingsForm currentDays={settings.crmUnresponsiveLeadDays} />
          </section>

          <section className="glass card p-6">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-sm font-bold text-[var(--text-primary)]">مراحل پایپ‌لاین فروش</h2>
                <p className="mt-1 text-[11px] leading-5 text-[var(--text-tertiary)]">
                  مراحل کانبان CRM — افزودن، فعال/غیرفعال‌کردن.
                </p>
              </div>
              <NewStageForm nextSortOrder={stages.length} />
            </div>
            <div className="mt-3 space-y-2">
              {stages.map((s) => (
                <div
                  key={s.id}
                  className={`flex items-center justify-between rounded-lg border px-3 py-2 text-xs ${
                    s.isActive ? "border-[var(--border-subtle-soft)]" : "border-[var(--border-subtle-soft)] opacity-50"
                  }`}
                >
                  <span className="font-bold text-[var(--text-primary)]">
                    {s.title} {s.isTerminal && <span className="text-[var(--text-tertiary)]">(پایانی)</span>}
                  </span>
                  {s.isActive && <StageRowActions stageId={s.id} isActive />}
                  {!s.isActive && (
                    <div className="flex items-center gap-2">
                      <span className="text-[var(--text-tertiary)]">غیرفعال</span>
                      <StageRowActions stageId={s.id} isActive={false} />
                    </div>
                  )}
                </div>
              ))}
            </div>
          </section>
        </>
      )}
    </div>
  );
}
