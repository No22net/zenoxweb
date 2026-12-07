import { listDealsByStage, listCustomers } from "@/lib/crm";
import { db } from "@/db";
import { templates, telegramBots, addonServices } from "@/db/schema";
import { eq } from "drizzle-orm";
import PipelineBoard from "@/components/panels/crm/PipelineBoard";
import NewDealForm from "@/components/panels/crm/NewDealForm";
import CrmTabs from "@/components/panels/CrmTabs";
import OpenCrmForm from "@/components/panels/crm/OpenCrmForm";

export const dynamic = "force-dynamic";

/** پایپ‌لاین فروش — نمای مشترک پنل ادمین و پنل پشتیبانی (نسخه ۲.۱ — تب‌های CRM). */
export default async function CrmPipelineView({ base }: { base: "/admin/crm" | "/support/crm" }) {
  const [{ deals, stages }, customers, templateRows, botRows, addonRows] = await Promise.all([
    listDealsByStage(),
    listCustomers(),
    db.select({ id: templates.id, title: templates.title }).from(templates).where(eq(templates.isActive, true)),
    db.select({ id: telegramBots.id, title: telegramBots.title }).from(telegramBots).where(eq(telegramBots.isActive, true)),
    db.select({ id: addonServices.id, title: addonServices.title, price: addonServices.price }).from(addonServices),
  ]);

  return (
    <div className="space-y-4">
      <CrmTabs base={base} active="pipeline" />
      <div className="glass card flex flex-wrap items-center justify-between gap-3 p-6">
        <div>
          <h1 className="text-xl font-black text-[var(--text-primary)]">پایپ‌لاین فروش</h1>
          <p className="mt-1 text-xs text-[var(--text-tertiary)]">معامله‌ها را با کشیدن بین ستون‌ها جابه‌جا کنید.</p>
        </div>
        <NewDealForm customers={customers} templates={templateRows} telegramBots={botRows} addonServices={addonRows} stages={stages} />
      </div>

      {/* خانه‌ی خالی با راهنمای اقدام — به‌جای کانبان بی‌صدا وقتی هنوز معامله‌ای نیست */}
      {deals.length === 0 && (
        <div className="glass card p-6 text-center">
          <p className="text-sm font-bold text-[var(--text-tertiary)]">هنوز معامله‌ای در پایپ‌لاین نیست.</p>
          <p className="mt-1 text-xs text-[var(--text-tertiary)]">
            معامله بسازید، بین مرحله‌ها جابه‌جا کنید و وقتی به «پرداخت شد» رسید، با یک کلیک به سفارش واقعی تبدیلش کنید.
          </p>
          <OpenCrmForm target="deal" label="ثبت اولین معامله" />
        </div>
      )}

      <PipelineBoard stages={stages} deals={deals} customers={customers} />
    </div>
  );
}
