import Link from "next/link";
import { redirect } from "next/navigation";
import type { ControlIntegration } from "@/db/schema";
import { saveHeroCtaAction, saveSettingsAction } from "@/app/actions/admin";
import { getCurrentUser } from "@/lib/auth";
import { hasAdminPermission, type AdminPermission } from "@/lib/permissions";
import FeedbackForm from "@/components/admin/FeedbackForm";
import { getSettings, parseBlocks, parseComparisonTable, parseFaqItems, parseIconOverrides, parseSocials, resolveCheckIcon, resolveCrossIcon, SOCIAL_CATALOG } from "@/lib/settings";
import ComparisonTableEditor from "@/components/ComparisonTableEditor";
import FaqEditor from "@/components/FaqEditor";
import IconSettingsEditor from "@/components/IconSettingsEditor";
import ImageUploader from "@/components/ImageUploader";
import Icon from "@/components/Icon";
import LogoInstantSection from "@/components/admin/LogoInstantSection";
import StudioSettingsSection from "@/components/StudioSettingsSection";
import EmbedHtmlSection from "./EmbedHtmlSection";
import ZenoxControlSection from "./ZenoxControlSection";
import AppearanceSection from "./AppearanceSection";
import PageCopySection from "./PageCopySection";
import PlatformSection from "./PlatformSection";
import ServicesSection, { PartnerLogosSection } from "./ServicesSection";
import ServicePagesSection from "./ServicePagesSection";
import AboutPricingSection, { resolveAboutPricing } from "./AboutPricingSection";
import { parseServicePages } from "@/lib/service-pages";
import { parsePartnerLogos, parseServicesContent } from "@/lib/services-content";
import { parsePlatformContent } from "@/lib/platform-content";
// نسخه ۲.۱۰ — فیلد دستی «نسخه‌ی سایت» + پیش‌نمایش فوتر
import SiteVersionField from "./SiteVersionField";
// نسخه ۳.۷ — کلیدهای ورود با گوگل (تب فقط مالک)
import GoogleAuthSection from "./GoogleAuthSection";
import { getGoogleOAuthState } from "@/lib/google-oauth";
import { SITE_URL_FALLBACK } from "@/lib/site-url";
import { getSiteVersion } from "@/lib/version";
import BlockEditor from "../homepage/BlockEditor";

export const dynamic = "force-dynamic";

/**
 * تنظیمات سایت — نسخه ۲.۰.۲: همه‌ی بخش‌ها به تب‌های مرتب گروه‌بندی شدند
 * (قبلاً همه پشت‌سرهم در یک صفحه‌ی خیلی طولانی بودند):
 *
 *  - عمومی: نام سایت، هیرو، اطلاعات تماس، اینماد، شبکه‌ها، قرارداد، قیمت دیپلوی
 *  - صفحه اصلی: صفحه‌ساز + تیکر هیرو + معرفی خدمات + جدول مقایسه + FAQ
 *  - سئو: به بخش مستقل /admin/seo منتقل شد (نسخه ۳.۳) — لینک قدیمی
 *    `?tab=seo` به همان‌جا ریدایرکت می‌شود تا بوکمارک‌ها نشکنند.
 *  - کدهای HTML: اینماد اسکریپتی + لوگوی HTML (فقط مالک)
 *  - آیکون‌ها: بازتعریف آیکون‌های ثابت سایت
 *
 * نکته: الگوی ایمیل تیکت‌های پشتیبانی از این صفحه به پنل پشتیبانی
 * (/support/settings) منتقل شد — همان‌جایی که جریان کاری‌ش است.
 * اکشن‌ها و دسترسی‌ها بدون تغییر مانده‌اند؛ فقط UI گروه‌بندی شده است.
 * تب فعال از querystring (?tab=) می‌آید تا با رفرش حفظ شود.
 */

type SearchParams = Promise<{ tab?: string }>;

type SettingsTab = {
  key: string;
  label: string;
  icon: string;
  /** دسترسی لازم برای دیدن و ذخیره‌ی همین تب — هم‌راستا با گارد اکشن‌هایش */
  permission?: AdminPermission | AdminPermission[];
  /** بخش‌هایی که فقط مالک می‌بیند (کلیدهای گوگل، کنترل، HTML) */
  ownerOnly?: boolean;
};

/**
 * فهرست تب‌ها با همان دسترسی‌ای که اکشن ذخیره‌ی هر تب در سمت سرور می‌خواهد.
 * قبلاً فهرست تب‌ها دستی و جدا از گاردها بود؛ نتیجه‌اش این بود که ادمینِ
 * فقط `homepage` تب‌های `settings` را می‌دید و ذخیره‌اش FORBIDDEN می‌شد، یا
 * تب «صفحات خدمات» را باز می‌کرد و محتوای خالی می‌گرفت.
 */
const TABS: SettingsTab[] = [
  { key: "general", label: "عمومی", icon: "tune", permission: "settings" },
  // تب صفحه اصلی دو بخش دارد: ادیتور بلوک‌ها (homepage) و بخش‌های متنی (settings)
  { key: "homepage", label: "صفحه اصلی", icon: "home", permission: ["homepage", "settings"] },
  // نسخه ۲.۱۰ — دو تب تازه: رنگ برند و متن‌های صفحات عمومی
  { key: "appearance", label: "ظاهر و برندینگ", icon: "palette", permission: "settings" },
  { key: "copy", label: "متن‌های صفحات", icon: "edit_note", permission: "settings" },
  // نسخه ۳.۳ — بنر و متن‌های صفحه‌ی زنوکس اکوسیستم
  { key: "platform", label: "زنوکس اکوسیستم", icon: "hub", permission: "settings" },
  // نسخه ۳.۳.۱ — متن/تصویر خدمات و لوگوی همکاران
  { key: "services", label: "خدمات و همکاران", icon: "handshake", permission: "settings" },
  // این دور — متن بدنه‌ی «درباره» و «تعرفه» از پنل (قبلاً در JSX هاردکد بود)
  { key: "about-pricing", label: "درباره و تعرفه", icon: "description", permission: "settings" },
  // نسخه ۴.۰.۰ — متن صفحات تخصصی خدمات (طراحی سایت، سئو، لوگو، بنر، اتوماسیون، پشتیبانی)
  { key: "service-pages", label: "صفحات خدمات", icon: "layers", permission: "settings" },
  // نسخه ۲.۷ — مرکز مدیریت اتصال به پنل کنترل زنوکس (فقط مالک)
  { key: "zenox-control", label: "زنوکس کنترل", icon: "monitor_heart", ownerOnly: true },
  // نسخه ۳.۷ — کلیدهای ورود با گوگل (فقط مالک؛ راز است)
  { key: "google", label: "ورود با گوگل", icon: "person", ownerOnly: true },
  { key: "html", label: "کدهای HTML", icon: "code", ownerOnly: true },
  { key: "icons", label: "آیکون‌ها", icon: "interests", permission: "settings" },
];

export default async function AdminSettingsPage({ searchParams }: { searchParams: SearchParams }) {
  const me = await getCurrentUser();
  // صفحه‌ی تنظیمات ویرایشگر صفحه‌ی اصلی را هم درون خودش دارد (ادغام
  // بخش‌های جدا به یک‌جا)، پس به‌ازای ادمینی که فقط دسترسی homepage دارد هم
  // باز است؛ اکشن ذخیره‌ی هر بخش به‌صورت مستقل دسترسی خودش را در سمت سرور
  // چک می‌کند.
  if (!me || (!hasAdminPermission(me, "settings") && !hasAdminPermission(me, "homepage"))) redirect("/admin");
  const settings = await getSettings();
  const socials = parseSocials(settings.socials);
  const comparisonTable = parseComparisonTable(settings.comparisonTable);
  const iconOverrides = parseIconOverrides(settings.iconOverrides);
  const faqItems = parseFaqItems(settings.faqItems);
  // نسخه ۳.۳ — متن‌های صفحه‌ی اکوسیستم؛ پارسر مقاوم، خالی = پیش‌فرض طراحی
  const platformContent = parsePlatformContent(settings.platformContent);
  const servicesContent = parseServicesContent(settings.servicesContent);
  // نسخه ۴.۰.۰ — محتوای صفحات تخصصی خدمات
  const servicePagesContent = parseServicePages(settings.servicePages);
  const partnerLogos = parsePartnerLogos(settings.partnerLogos);
  const { about: aboutContent, pricing: pricingContent } = resolveAboutPricing(settings);
  const canEditHomepage = hasAdminPermission(me, "homepage");
  const canEditSettings = hasAdminPermission(me, "settings");
  const isOwner = me.role === "OWNER";
  // وضعیت کلیدهای گوگل فقط برای مالک خوانده می‌شود؛ راز هرگز به UI نمی‌آید.
  const googleAuth = isOwner ? await getGoogleOAuthState() : null;
  // آدرس پایه برای ساخت Redirect URI؛ همان آدرسی که در استقرار واقعی
  // callback گوگل است (AUTH_URL در compose) و در نبودش دامنه‌ی سایت.
  const authBaseUrl = (process.env.AUTH_URL?.trim() || SITE_URL_FALLBACK).replace(/\/+$/, "");

  const { tab: tabParam } = await searchParams;
  // نسخه ۳.۳ — سئو بخش مستقل خودش را دارد؛ بوکمارک/لینک قدیمی تب سئو
  // بی‌صدا به همان‌جا می‌رود.
  if (tabParam === "seo") redirect("/admin/seo");
  const availableTabs = TABS.filter((t) => {
    if (t.ownerOnly) return isOwner;
    if (!t.permission) return true;
    const list = Array.isArray(t.permission) ? t.permission : [t.permission];
    return list.some((permission) => hasAdminPermission(me, permission));
  });
  // تب پیش‌فرض = اولین تبی که کاربر واقعاً به آن دسترسی دارد؛ قبلاً همیشه
  // «عمومی» بود و ادمینِ فقط-صفحه-اصلی وارد فرمی می‌شد که ذخیره‌اش رد می‌شد.
  const tab = availableTabs.find((t) => t.key === tabParam)?.key ?? availableTabs[0]?.key ?? "general";

  return (
    // `@container`: ستون‌های فرم‌ها به عرض همین ناحیه پاسخ می‌دهند، نه عرض
    // viewport. در پنل، سایدبار ۲۴۰px از عرض کم می‌کند و در ۱۰۲۴–۱۲۸۰px
    // عرض واقعی محتوا کم‌تر از حدی است که `md:` فرض می‌کرد؛ نتیجه‌اش ستون‌های
    // تنگ و برچسب‌های شکسته بود.
    <div className="@container space-y-4">
      <div className="glass card p-6">
        <h1 className="text-xl font-black text-[var(--text-primary)]">تنظیمات عمومی سایت</h1>
        <p className="mt-1 text-xs text-[var(--text-secondary)]">
          همه‌ی تنظیمات سایت، گروه‌بندی‌شده در تب‌ها — ذخیره‌ی هر بخش بلافاصله روی سایت اعمال می‌شود.
        </p>
        <div className="mt-4 flex flex-wrap gap-2">
          {availableTabs.map((t) => (
            <Link
              key={t.key}
              href={`/admin/settings?tab=${t.key}`}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                tab === t.key
                  ? "brand-gradient text-[var(--text-invert)]"
                  : "bg-[var(--glass-soft-bg)] text-[var(--text-secondary)] hover:bg-[var(--surface-hover)]"
              }`}
            >
              <Icon src={t.icon} size={15} />
              {t.label}
            </Link>
          ))}
        </div>
      </div>

      {/* ============================ تب عمومی ============================ */}
      {tab === "general" && (
        <>
          <LogoInstantSection logoUrl={settings.logoUrl} logoDarkUrl={settings.logoDarkUrl} />

          <FeedbackForm action={saveSettingsAction} label="ذخیره تنظیمات" className="space-y-4">
            {/* کارت ۱ — هویت برند و نسخه (این دور: تب عمومی به کارت‌های موضوعی شکسته شد) */}
            <div className="glass card grid gap-4 p-6 @4xl:grid-cols-2">
              <h2 className="text-sm font-bold text-[var(--text-primary)] @4xl:col-span-2">هویت برند و نسخه</h2>
            <div>
              <label className="label">نام سایت</label>
              <input name="siteName" className="input" defaultValue={settings.siteName} />
            </div>
            {/* نسخه ۲.۱۰ — نسخه را مالک دستی می‌نویسد و در فوتر همان دیده
                می‌شود؛ «خودکار» = همان نسخه‌ی نام پوشه در زمان استقرار. */}
            <SiteVersionField value={settings.siteVersion ?? ""} fallback={getSiteVersion()} />
            {/* این بلوک خودش داخل یک ستون از گریدِ کارت است؛ دو ستونه‌کردن دوباره‌اش
                در هر عرضی فیلدها را تنگ می‌کرد — عمداً همیشه یک‌ستونه است. */}
            <div className="grid grid-cols-1 gap-3">
              <div>
                <label className="label">نام آیکون تیک (اختیاری)</label>
                <div className="flex items-center gap-2">
                  <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-[var(--glass-soft-bg)] text-emerald-600">
                    <Icon src={resolveCheckIcon(settings)} size={20} />
                  </span>
                  <input
                    name="checkIconUrl"
                    className="input"
                    dir="ltr"
                    defaultValue={settings.checkIconUrl}
                    placeholder="check_circle"
                  />
                </div>
              </div>
              <div>
                <label className="label">نام آیکون ضربدر (اختیاری)</label>
                <div className="flex items-center gap-2">
                  <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-[var(--glass-soft-bg)] text-rose-600">
                    <Icon src={resolveCrossIcon(settings)} size={20} />
                  </span>
                  <input
                    name="crossIconUrl"
                    className="input"
                    dir="ltr"
                    defaultValue={settings.crossIconUrl}
                    placeholder="cancel"
                  />
                </div>
              </div>
              <p className="text-[11px] text-[var(--text-tertiary)]">
                نام یک آیکون از{" "}
                <a href="https://fonts.google.com/icons" target="_blank" rel="noreferrer" className="font-bold text-[var(--brand)] underline">
                  fonts.google.com/icons
                </a>{" "}
                — مثلاً <code dir="ltr">check_circle</code>. برای بازتعریف بقیه‌ی آیکون‌های سایت، تب «آیکون‌ها» را ببینید.
              </p>
            </div>
            </div>

            {/* کارت ۲ — هیرو صفحه اصلی (متن دکمه/لینک در تب «صفحه اصلی» است) */}
            <div className="glass card grid gap-4 p-6 @4xl:grid-cols-2">
              <h2 className="text-sm font-bold text-[var(--text-primary)] @4xl:col-span-2">هیرو صفحه اصلی</h2>
            <div className="@4xl:col-span-2">
              <label className="label">تیتر هیرو</label>
              <input name="heroTitle" className="input" defaultValue={settings.heroTitle} />
            </div>
            <div className="@4xl:col-span-2">
              <label className="label">زیرتیتر هیرو</label>
              <textarea name="heroSubtitle" className="input min-h-20" defaultValue={settings.heroSubtitle} />
            </div>
            </div>

            {/* کارت ۳ — راه‌های ارتباطی */}
            <div className="glass card grid gap-4 p-6 @4xl:grid-cols-2">
              <h2 className="text-sm font-bold text-[var(--text-primary)] @4xl:col-span-2">راه‌های ارتباطی</h2>
            <div>
              <label className="label">آیدی تلگرام پشتیبانی</label>
              <input name="telegramId" className="input" defaultValue={settings.telegramId} placeholder="zenoxweb" />
            </div>
            <div>
              <label className="label">شماره واتساپ (با کد کشور)</label>
              <input name="whatsappNumber" className="input" defaultValue={settings.whatsappNumber} placeholder="989120000000" />
            </div>
            <div>
              <label className="label">ایمیل پشتیبانی</label>
              <input name="supportEmail" className="input" defaultValue={settings.supportEmail} />
            </div>
            <div>
              <label className="label">تلفن پشتیبانی</label>
              <input name="supportPhone" className="input" defaultValue={settings.supportPhone} />
            </div>
            <div>
              <label className="label">شماره موبایل اطلاع‌رسانی سفارش پرداخت‌شده</label>
              <input
                name="orderNotifyPhone"
                className="input"
                dir="ltr"
                defaultValue={settings.orderNotifyPhone}
                placeholder="09121234567"
              />
              <p className="mt-1 text-[11px] text-[var(--text-tertiary)]">
                با پرداخت موفق هر سفارش، یک پیامک کوتاه به این شماره ارسال می‌شود. خالی بگذارید تا ارسال نشود.
              </p>
            </div>
            <div>
              <label className="label">آدرس</label>
              <input name="address" className="input" defaultValue={settings.address} />
            </div>
            </div>

            {/* کارت ۴ — اعتماد، شبکه‌های اجتماعی و قرارداد */}
            <div className="glass card grid gap-4 p-6 @4xl:grid-cols-2">
              <h2 className="text-sm font-bold text-[var(--text-primary)] @4xl:col-span-2">اعتماد، شبکه‌های اجتماعی و قرارداد</h2>
            <div>
              <ImageUploader name="enamadImage" label="تصویر نماد اعتماد الکترونیکی (اینماد)" defaultValue={settings.enamadImage} />
            </div>
            <div>
              <label className="label">لینک اینماد (صفحه اعتبارسنجی)</label>
              <input name="enamadLink" className="input" defaultValue={settings.enamadLink} />
            </div>
            {/* نسخه ۲.۹.۲ — به‌جای textarea، هر شبکه چک‌باکس + فیلد لینک خودش
                را دارد؛ فقط تیک‌خورده‌ها در فوتر سایت نمایش داده می‌شوند. */}
            <div className="@4xl:col-span-2">
              <label className="label">شبکه‌های اجتماعی</label>
              <p className="mb-2 text-[11px] text-[var(--text-tertiary)]">
                هر شبکه‌ای که تیک بخورد و لینک داشته باشد، با آیکون خودش در فوتر سایت نمایش داده می‌شود.
              </p>
              <div className="grid gap-2 @3xl:grid-cols-2">
                {SOCIAL_CATALOG.map((c) => {
                  const saved = socials.find((s) => s.key === c.key);
                  return (
                    <div key={c.key} className="rounded-lg border border-[var(--border-subtle)] p-2.5">
                      <label className="flex cursor-pointer items-center gap-2 text-sm font-medium">
                        <input
                          type="checkbox"
                          name={`social_on_${c.key}`}
                          value="1"
                          defaultChecked={saved?.enabled ?? false}
                        />
                        <span className="material-symbols text-base text-[var(--brand)]" aria-hidden>
                          {c.icon}
                        </span>
                        {c.label}
                      </label>
                      <input
                        name={`social_url_${c.key}`}
                        className="input mt-2 text-xs"
                        dir="ltr"
                        placeholder={c.placeholder}
                        defaultValue={saved?.url ?? ""}
                      />
                    </div>
                  );
                })}
              </div>
            </div>
            <div className="@4xl:col-span-2">
              <label className="label">متن قرارداد سفارش</label>
              <textarea
                name="contractText"
                className="input min-h-48 text-xs leading-6"
                defaultValue={settings.contractText}
              />
              <p className="mt-1 text-[11px] text-[var(--text-tertiary)]">
                این متن قبل از پرداخت، در صفحه‌ی جزئیات سفارش به مشتری نمایش داده می‌شود و مشتری باید
                صراحتاً تیک تایید آن را بزند تا دکمه‌ی پرداخت فعال شود. متن نمونه‌ی فعلی صرفاً یک الگوی
                عمومی است — پیشنهاد می‌شود قبل از استفاده‌ی واقعی توسط یک وکیل بازبینی شود.
              </p>
            </div>
            </div>
            <div className="@4xl:col-span-2">
              <button type="submit" className="btn btn-primary">
                ذخیره تنظیمات
              </button>
            </div>
          </FeedbackForm>
        </>
      )}

      {/* ========================== تب صفحه اصلی ========================== */}
      {tab === "homepage" && (
        <>
          {canEditHomepage && (
            <div className="space-y-4">
              <div className="glass card p-6">
                <h2 className="text-sm font-bold text-[var(--text-primary)]">صفحه‌ساز صفحه اصلی</h2>
                <p className="mt-1 text-[11px] leading-5 text-[var(--text-tertiary)]">
                  ترتیب، نمایش و محتوای هر بخش از صفحه اصلی را بدون تغییر کد ویرایش کنید؛ ذخیره بلافاصله روی سایت اعمال می‌شود.
                </p>
              </div>
              <BlockEditor initial={parseBlocks(settings.homepageBlocks)} />
            </div>
          )}

          {canEditSettings ? (
            <>
              {/* این دور — دکمه‌ی هیرو: قبلاً در پنل ذخیره می‌شد ولی صفحه‌ی
                  اصلی مقدار ثابت را رندر می‌کرد (تنظیم مرده). */}
              <FeedbackForm
                action={saveHeroCtaAction}
                label="ذخیره دکمه هیرو"
                className="glass card grid gap-4 p-6 @4xl:grid-cols-2"
              >
                <div className="@4xl:col-span-2">
                  <h2 className="text-sm font-bold text-[var(--text-primary)]">دکمه‌ی اصلی هیرو</h2>
                  <p className="mt-1 text-[11px] leading-6 text-[var(--text-tertiary)]">
                    متن و لینک دکمه‌ی کنار هیرو. خالی = «مشاوره رایگان» و /consultation.
                  </p>
                </div>
                <div>
                  <label className="label">متن دکمه</label>
                  <input
                    name="heroCtaText"
                    className="input"
                    defaultValue={settings.heroCtaText}
                  />
                </div>
                <div>
                  <label className="label">لینک دکمه</label>
                  <input
                    name="heroCtaLink"
                    className="input"
                    dir="ltr"
                    defaultValue={settings.heroCtaLink}
                  />
                </div>
                <div className="@4xl:col-span-2">
                  <button type="submit" className="btn btn-primary">
                    ذخیره دکمه هیرو
                  </button>
                </div>
              </FeedbackForm>

              <StudioSettingsSection
                smsLoginEnabled={settings.smsLoginEnabled}
                marqueeItems={settings.marqueeItems ?? []}
                servicesIntro={settings.servicesIntro}
              />

              <ComparisonTableEditor table={comparisonTable} />
              <FaqEditor items={faqItems} />
            </>
          ) : (
            <div className="glass card p-6 text-xs leading-7 text-[var(--text-tertiary)]">
              بخش‌های استودیو، جدول مقایسه و پرسش‌های متداول فقط با دسترسی «تنظیمات سایت»
              قابل ویرایش‌اند. برای ویرایش آن‌ها از مالک بخواهید دسترسی settings را بدهد؛
              ادیتور بلوک‌های صفحه اصلی همین بالا در دسترس شماست.
            </div>
          )}
        </>
      )}

      {/* ================= تب خدمات و همکاران (۳.۳.۱) ================= */}
      {tab === "services" && canEditSettings && (
        <div className="space-y-4">
          <ServicesSection services={servicesContent} mode="full" />
          <PartnerLogosSection logos={partnerLogos} />
        </div>
      )}

      {/* ================= تب صفحات خدمات (۴.۰.۰) ================= */}
      {tab === "service-pages" && canEditSettings && (
        <ServicePagesSection pages={servicePagesContent} />
      )}

      {/* ====================== تب ظاهر و برندینگ (۲.۱۰) ====================== */}
      {tab === "appearance" && (
        <AppearanceSection brandColor={settings.brandColor} brandColorDark={settings.brandColorDark} />
      )}

      {/* ====================== تب متن‌های صفحات (۲.۱۰) ====================== */}
      {tab === "copy" && <PageCopySection settings={settings} />}

      {/* ============== تب درباره و تعرفه (این دور — DB-first) ============== */}
      {tab === "about-pricing" && canEditSettings && (
        <AboutPricingSection about={aboutContent} pricing={pricingContent} />
      )}

      {/* ====================== تب زنوکس اکوسیستم ====================== */}
      {tab === "platform" && (
        <PlatformSection
          bannerDesktop={settings.platformBannerDesktop}
          bannerMobile={settings.platformBannerMobile}
          bannerAlt={settings.platformBannerAlt}
          bannerHref={settings.platformBannerHref}
          content={platformContent}
        />
      )}


      {/* ==================== تب زنوکس کنترل (مالک) ==================== */}
      {tab === "zenox-control" && isOwner && (
        <ZenoxControlSection cfg={(settings.controlIntegration as ControlIntegration | null) ?? null} />
      )}

      {/* ================= تب ورود با گوگل (مالک) ================= */}
      {tab === "google" && isOwner && googleAuth && (
        <GoogleAuthSection
          state={googleAuth}
          redirectUri={`${authBaseUrl}/api/auth/callback/google`}
        />
      )}

      {/* ======================= تب کدهای HTML (مالک) ======================= */}
      {/* نسخه ۳.۲.۲ — فقط دو فیلد لازم پاس داده می‌شود، نه کل شیء settings:
          این کامپوننت کلاینتی است و پاس دادن شیء کامل، توکن‌های آموت/SMTP و
          کلیدهای درگاه را در RSC payload به مرورگر می‌فرستاد. */}
      {tab === "html" && isOwner && (
        <EmbedHtmlSection
          settings={{ logoHtml: settings.logoHtml, enamadHtml: settings.enamadHtml }}
        />
      )}

      {/* ========================== تب آیکون‌ها ========================== */}
      {tab === "icons" && <IconSettingsEditor overrides={iconOverrides} />}
    </div>
  );
}
