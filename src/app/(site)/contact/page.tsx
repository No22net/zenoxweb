import type { Metadata } from "next";
import CopyPageHeader from "@/components/CopyPageHeader";
import { Reveal } from "@/components/motion/primitives";
import Icon from "@/components/Icon";
import ContactForm from "./ContactForm";
import { getSettings, resolveIcon } from "@/lib/settings";
import { buildPageMetadata, jsonLdHtml } from "@/lib/seo";
import { breadcrumbJsonLd } from "@/lib/structured-data";

// نسخه ۲.۶ — ایستا: تنظیمات کش ISR ساعتی دارد؛ تغییر ادمین فوری اعمال می‌شود.

// نسخه ۳.۲ — متادیتا از تب سئوی پنل تنظیمات (override صفحه) می‌آید.
export async function generateMetadata(): Promise<Metadata> {
  return buildPageMetadata("contact", await getSettings());
}

/**
 * صفحه تماس نوین (نسخه ۲.۲.۰):
 *  - بالای فرم، کارت‌های تماس سریع (تلگرام/واتساپ/تلفن/ایمیل) از تنظیمات سایت
 *  - حذف کامل واژه‌ی «اینماد» از متن‌ها (فرم عمومی تماس است، نه فرم اینماد)
 */
export default async function ContactPage() {
  const settings = await getSettings();
  const whatsapp = settings.whatsappNumber?.replace(/\D/g, "");

  const quickChannels = [
    settings.telegramId && {
      href: `https://t.me/${settings.telegramId.replace("@", "")}`,
      icon: resolveIcon(settings, "ui_telegram"),
      label: "تلگرام",
      value: settings.telegramId,
    },
    whatsapp && {
      href: `https://wa.me/${whatsapp}`,
      icon: resolveIcon(settings, "ui_whatsapp"),
      label: "واتساپ",
      value: settings.whatsappNumber,
    },
    settings.supportPhone && {
      href: `tel:${settings.supportPhone.replace(/\s/g, "")}`,
      icon: "call",
      label: "تلفن",
      value: settings.supportPhone,
    },
    settings.supportEmail && {
      href: `mailto:${settings.supportEmail}`,
      icon: "mail",
      label: "ایمیل",
      value: settings.supportEmail,
    },
  ].filter(Boolean) as { href: string; icon: string; label: string; value: string }[];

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
              { name: "تماس با ما", path: "/contact" },
            ]),
          ),
        }}
      />
      {/* نسخه ۲.۱۰ — متن سربرگ از پنل تنظیمات قابل‌ویرایش است */}
      <CopyPageHeader settings={settings} page="contact" />

      {quickChannels.length > 0 && (
        <Reveal>
          <div className="grid gap-3 sm:grid-cols-2">
            {quickChannels.map((c) => (
              <a
                key={c.label}
                href={c.href}
                target={c.href.startsWith("http") ? "_blank" : undefined}
                rel="noreferrer"
                className="glass card hover-lift flex items-center gap-3 p-4"
              >
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[var(--brand-soft)] text-[var(--brand)]">
                  <Icon src={c.icon} size={20} />
                </span>
                <span className="min-w-0">
                  <span className="block text-xs font-bold text-[var(--text-primary)]">{c.label}</span>
                  <span dir="ltr" className="block truncate text-xs text-[var(--text-secondary)]">
                    {c.value}
                  </span>
                </span>
              </a>
            ))}
          </div>
        </Reveal>
      )}

      <Reveal>
        <ContactForm />
      </Reveal>
    </div>
  );
}
