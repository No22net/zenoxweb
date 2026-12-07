import type { Metadata } from "next";
import { getSettings, resolveIcon } from "@/lib/settings";
import { buildPageMetadata, jsonLdHtml } from "@/lib/seo";
import { breadcrumbJsonLd } from "@/lib/structured-data";
import Icon from "@/components/Icon";
import CopyPageHeader from "@/components/CopyPageHeader";
import { Reveal } from "@/components/motion/primitives";
import ConsultationForm from "./ConsultationForm";

// نسخه ۲.۶ — ایستا: تنظیمات کش ISR ساعتی دارد؛ تغییر ادمین فوری اعمال می‌شود.

// نسخه ۳.۲ — متادیتا از تب سئوی پنل تنظیمات (override صفحه) می‌آید.
export async function generateMetadata(): Promise<Metadata> {
  return buildPageMetadata("consultation", await getSettings());
}

export default async function ConsultationPage() {
  const settings = await getSettings();
  const telegram = settings.telegramId ? `https://t.me/${settings.telegramId.replace("@", "")}` : null;
  const whatsapp = settings.whatsappNumber?.replace(/\D/g, "") ? `https://wa.me/${settings.whatsappNumber.replace(/\D/g, "")}` : null;

  return (
    <div className="mx-auto max-w-2xl space-y-8">
      {/* نسخه ۳.۵ — مسیر صفحه در نتایج گوگل */}
      <script
        type="application/ld+json"
        suppressHydrationWarning
        dangerouslySetInnerHTML={{
          __html: jsonLdHtml(
            breadcrumbJsonLd([
              { name: "خانه", path: "/" },
              { name: "مشاوره", path: "/consultation" },
            ]),
          ),
        }}
      />
      {/* نسخه ۲.۱۰ — متن سربرگ از پنل تنظیمات قابل‌ویرایش است */}
      <CopyPageHeader settings={settings} page="consultation" />

      <Reveal>
        <ConsultationForm />
      </Reveal>

      {(telegram || whatsapp) && (
        <Reveal delay={0.1} className="space-y-3">
          <p className="text-center text-xs text-[var(--text-tertiary)]">یا از طریق پیام‌رسان‌ها:</p>
          <div className="flex justify-center gap-3">
            {telegram && (
              <a href={telegram} target="_blank" rel="noreferrer" className="btn btn-ghost">
                <Icon src={resolveIcon(settings, "ui_telegram")} size={16} />
                تلگرام
              </a>
            )}
            {whatsapp && (
              <a href={whatsapp} target="_blank" rel="noreferrer" className="btn btn-ghost">
                <Icon src={resolveIcon(settings, "ui_whatsapp")} size={16} />
                واتساپ
              </a>
            )}
          </div>
        </Reveal>
      )}
    </div>
  );
}
