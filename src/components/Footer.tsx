import Link from "next/link";
import type { Settings } from "@/lib/settings";
import { parseSocials, resolveIcon, socialIconFor } from "@/lib/settings";
import { toFa } from "@/lib/format";
import { getSiteVersion } from "@/lib/version";
import { resolveLogoSrc } from "@/lib/media";
import { prepareSealHtml, sanitizeOwnerHtml } from "@/lib/sanitize-html";
import Icon from "@/components/Icon";

/**
 * فوتر ادیتوریال — وردمارک درشت، ستون‌های لینک با خطوط مویی عمودی، اطلاعات
 * تماس و نماد اعتماد مثل قبل از settings می‌آیند (هیچ داده‌ای حذف نشده).
 *
 * نکته‌ی کارایی (فاز ۲.۰.۳): پوشش Reveal دور کل فوتر حذف شد — فوتر آخرین
 * المان هر صفحه است و نباید نمایشش به هیدریشن motion و ورودش به viewport
 * گره بخورد (با اینترنت کند، فوتر تا هیدریشن نامرئی می‌ماند و همیشه پایین
 * صفحه است یعنی عملاً هیچ‌وقت انیمیشن ورودش دیده نمی‌شود).
 */
export default function Footer({ settings }: { settings: Settings }) {
  // نسخه ۲.۹.۲ — فقط شبکه‌هایی که در تنظیمات تیک خورده‌اند و لینک دارند.
  const socials = parseSocials(settings.socials).filter((s) => s.enabled && s.url);
  const whatsapp = settings.whatsappNumber?.replace(/\D/g, "");
  // نسخه ۲.۹.۲ — کانال‌های پشتیبانی تلگرام/اینستاگرام از تنظیمات می‌آیند:
  // اگر در پنل تیک خورده و لینک داشته باشند استفاده می‌شوند، وگرنه برای
  // تلگرام به فیلد قدیمی telegramId برمی‌گردیم تا رفتار قبلی از بین نرود.
  const socialByKey = (key: string) => socials.find((s) => s.key === key);
  const telegramUrl = socialByKey("telegram")?.url
    || (settings.telegramId ? `https://t.me/${settings.telegramId.replace("@", "")}` : "");
  const instagramUrl = socialByKey("instagram")?.url || "";
  // نسخه ۲.۱۰ — نسخه‌ی نمایشی از پنل تنظیمات می‌آید (دستی)؛ اگر آن‌جا خالی
  // باشد، همان نسخه‌ی خودکار نام پوشه نمایش داده می‌شود تا هرگز خالی نماند.
  const siteVersion = getSiteVersion(settings.siteVersion);

  // نسخه ۲.۸.۶ — اینستاگرام و لینکدین در دسکتاپ به‌صورت دو دکمه‌ی عمودیِ
  // روی‌هم (stacked) و کمی درشت‌تر از چیپ‌های بقیه‌ی شبکه‌ها نمایش داده می‌شوند.
  //
  // چرا آیکون واقعی و نه فونت آیکون؟ Material Symbols برای این دو شبکه فقط
  // آیکون‌های عمومی دارد (`photo_camera` و `work`) که هیچ شباهتی به لوگوی
  // واقعی ندارند؛ لوگوی برند SVG استاندارد و سبک است (حدود ۲KB). مزیت دوم
  // این است که از فونت ۱.۳ مگابایتی آیکون کم می‌شود و ظاهر برند واقعی است.
  //
  // چرا `md:` و نه همه‌جا؟ در موبایل همین دو شبکه داخل ردیف چیپ‌های معمولی
  // می‌مانند (نسخه‌ی قبلی رفتار) و دکمه‌های درشت فقط در دسکتاپ نشان داده
  // می‌شوند. در هر breakpoint دقیقاً یک نسخه از هر لینک در DOM هست — نسخه‌ی
  // موبایل `md:hidden` و نسخه‌ی دسکتاپ `hidden md:flex` — پس لینک تکراری
  // برای صفحه‌خوان یا سئو ساخته نمی‌شود.
  const brandSocials = socials.filter((s) => s.key === "instagram" || s.key === "linkedin");
  const otherSocials = socials.filter((s) => s.key !== "instagram" && s.key !== "linkedin");
  const BRAND_ICON: Record<string, string> = {
    instagram: "/social/instagram.svg",
    linkedin: "/social/linkedin.svg",
  };

  /**
   * نسخه ۳.۳ — آیا کد HTML اینماد خودش تصویر دارد؟
   *
   * کد رسمی enamad.ir معمولاً یک <a><img></a> است؛ همان را داخل قاب
   * اندازه‌ثابت می‌گذاریم. ولی اگر مالک فقط تگ <script> را چسبانده باشد،
   * اسکریپت تزریق‌شده با innerHTML اجرا نمی‌شود و در قاب کوچک فقط یک
   * مستطیل خالی می‌ماند؛ در آن حالت کد را عیناً (و به‌صورت بلوکی) رندر
   * می‌کنیم تا رفتار قبلی حفظ شود و چیزی از تنظیمات مالک پنهان نماند.
   */
  // نسخه ۳.۲.۲ — پاک‌سازی حداقلی HTML خام مالک (حذف script/on*) پیش از
  // رندر با dangerouslySetInnerHTML؛ توضیح در lib/sanitize-html.ts.
  const safeLogoHtml = sanitizeOwnerHtml(settings.logoHtml);
  // کد رسمی اینماد ممکن است اسکریپت داشته باشد؛ برای همین فقط تگ‌های
  // جاسازی/صفات خطرناک حذف می‌شوند، نه خود اسکریپت (فیلد فقط با OWNER ذخیره
  // می‌شود — توضیح در lib/sanitize-html.ts).
  const safeEnamadHtml = sanitizeOwnerHtml(settings.enamadHtml, { allowScripts: true });
  const enamadHtmlHasImage = /<img\b/i.test(safeEnamadHtml);
  // نسخه ۴.۰.۱ — کد خام اینماد اغلب لینک بی‌نام، تصویر بدون width/height و
  // بدون lazy دارد؛ Lighthouse به همین دلیل link-name / unsized-images /
  // Browser-error را fail می‌کرد. توضیح کامل در lib/sanitize-html.ts.
  const accessibleEnamadHtml = prepareSealHtml(safeEnamadHtml);

  return (
    <footer className="mt-24 px-4 pb-28 sm:pb-0">
      {/* pb-28 در موبایل: فوتر هم باید فضای کافی بالای نوار پایین ثابت
          (BottomNav) داشته باشد تا آخرین بخش فوتر زیرش گم نشود. */}
      <div className="mx-auto max-w-6xl">
        {/* وردمارک درشت — امضای ادیتوریال فوتر.
            نسخه ۳.۱ — `data-parallax` روی خود متن: با اسکرول کمی آرام‌تر از
            صفحه حرکت می‌کند (عمق ملایم ادیتوریال). کلاس parallax-layer فقط
            پس از اجرای اسکریپت اعمال می‌شود و در reduced-motion/موبایل هیچ
            اثری ندارد. */}
        <div className="border-y py-8" aria-hidden>
          {/* نسخه ۳.۱.۰ — وردمارک در تم روشن محو‌تر از آن بود که دیده شود:
              ۷٪ مشکی روی پس‌زمینه‌ی کرم تقریباً هم‌رنگ خودش می‌شد (کنتراست
              ~1.05) و مالک              گزارش داد «بالای فوتر در وایت‌مود دیده نمی‌شود».
              حالا در تم روشن ۱۶٪ و در تم تاریک ۱۰٪ است — همان حس واترمارک،
              ولی در هر دو تم قابل دیدن. */}
          <p
            data-parallax="14"
            data-watermark={settings.siteName}
            suppressHydrationWarning
            className="footer-watermark parallax-layer display select-none text-center text-[16vw] leading-none text-[var(--text-primary)] opacity-[0.16] dark:opacity-[0.10] sm:text-[11vw]"
          />
        </div>

        <div className="grid gap-10 py-12 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
          <div className="space-y-4 md:border-l md:border-[var(--border-subtle)] md:pl-6">
            <div className="flex items-center gap-2.5">
              {safeLogoHtml ? (
                // کد HTML لوگو (فقط مالک می‌تواند ذخیره‌اش کند) — اولویت اول
                <span className="flex items-center" dangerouslySetInnerHTML={{ __html: safeLogoHtml }} />
              ) : settings.logoUrl ? (
                // لوگوی آپلودی — در تم تاریک نسخه‌ی دارک (اگر تنظیم شده باشد).
                // مسیر از resolveLogoSrc رد می‌شود تا همیشه با Content-Type
                // واقعی سرو شود (رفع باگ «با کس سیاه لوگو» — نسخه ۳.۱).
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={resolveLogoSrc(settings.logoUrl, 128)}
                  alt={settings.siteName}
                  width={32}
                  height={32}
                  className={`rounded object-contain ${settings.logoDarkUrl ? "dark:hidden" : ""}`}
                />
              ) : (
                // لوگوی پیش‌فرض تم روشن — PNG شفاف و سالم (نیازی به روت امن ندارد)
                // eslint-disable-next-line @next/next/no-img-element
                <img src="/brand/logo-indigo-64.png" alt={settings.siteName} width={32} height={32} className="dark:hidden" />
              )}
              {!safeLogoHtml && settings.logoUrl && settings.logoDarkUrl && (
                // لوگوی اختصاصی تم تاریک (فاز ۲.۰.۱)
                // eslint-disable-next-line @next/next/no-img-element
                <img src={resolveLogoSrc(settings.logoDarkUrl, 128)} alt={settings.siteName} aria-hidden="true" width={32} height={32} className="hidden rounded object-contain dark:block" />
              )}
              {!safeLogoHtml && !settings.logoUrl && (
                // لوگوی پیش‌فرض برند در تم تاریک — نسخه‌ی کاغذی.
                // (نسخه ۳.۱ — بلوک تکراری قبلی که همین دو تصویر را دو بار رندر
                //  می‌کرد حذف شد: ۴ <img> برای ۲ جایگاه، خلاف مستندسازی خودش.)
                // eslint-disable-next-line @next/next/no-img-element
                <img src="/brand/logo-paper-64.png" alt={settings.siteName} width={32} height={32} className="hidden dark:block" />
              )}
              <span className="display text-base">{settings.siteName}</span>
            </div>
            {/* نسخه ۲.۱۰ — معرفی کوتاه فوتر از تنظیمات سایت (تب «متن‌های
                صفحات») قابل‌ویرایش است؛ خالی = همان متن پیش‌فرض طراحی. */}
            <p className="text-sm leading-7 text-[var(--text-secondary)]">
              {settings.footerNote?.trim() ||
                "طراحی و ساخت سایت‌های آماده و اختصاصی با Next.js؛ از رزومه شخصی تا فروشگاه‌های بزرگ."}
            </p>
          </div>

          <nav aria-label="دسترسی سریع">
            {/* نسخه ۳.۵ — h2 به‌جای h4: ترتیب عنوان‌ها در صفحاتی که آخرین تیترشان h2
                است نباید یک‌باره به h4 بپرد (heading-order در لایت‌هاوس).
                ظاهر با همان کلاس eyebrow عیناً حفظ شده است. */}
            <h2 className="eyebrow mb-4">دسترسی سریع</h2>
            <ul className="space-y-2.5 text-sm">
              <li><Link href="/ideas" className="u-link text-[var(--text-secondary)] hover:text-[var(--text-primary)]">نمونه‌کارها و ایده‌ها</Link></li>
              <li><Link href="/services" className="u-link text-[var(--text-secondary)] hover:text-[var(--text-primary)]">خدمات زنوکس</Link></li>
              {/* نسخه ۴.۰.۰ — مسیرهای تازهٔ خدمات و اعتماد */}
              <li><Link href="/services/web-design" className="u-link text-[var(--text-secondary)] hover:text-[var(--text-primary)]">طراحی سایت</Link></li>
              <li><Link href="/services/seo" className="u-link text-[var(--text-secondary)] hover:text-[var(--text-primary)]">سئو و رشد ارگانیک</Link></li>
              <li><Link href="/services/support" className="u-link text-[var(--text-secondary)] hover:text-[var(--text-primary)]">پشتیبانی سایت</Link></li>
              <li><Link href="/about" className="u-link text-[var(--text-secondary)] hover:text-[var(--text-primary)]">درباره و روش کار</Link></li>
              <li><Link href="/pricing" className="u-link text-[var(--text-secondary)] hover:text-[var(--text-primary)]">عوامل قیمت</Link></li>
              {/* نسخه ۲.۹.۱ — زنوکس اکوسیستم: معرفی ابزارهای داخلی تیم */}
              <li><Link href="/platform" className="u-link text-[var(--text-secondary)] hover:text-[var(--text-primary)]">زنوکس اکوسیستم</Link></li>
              <li><Link href="/faq" className="u-link text-[var(--text-secondary)] hover:text-[var(--text-primary)]">سوالات متداول</Link></li>
              <li><Link href="/contact" className="u-link text-[var(--text-secondary)] hover:text-[var(--text-primary)]">تماس با ما</Link></li>
              <li><Link href="/blog" className="u-link text-[var(--text-secondary)] hover:text-[var(--text-primary)]">وبلاگ</Link></li>
              {/* نسخه ۳.۶ — صفحات حقوقی (لازم برای ورود با گوگل و اعتماد مشتری) */}
              <li><Link href="/privacy" className="u-link text-[var(--text-secondary)] hover:text-[var(--text-primary)]">حریم خصوصی</Link></li>
              <li><Link href="/terms" className="u-link text-[var(--text-secondary)] hover:text-[var(--text-primary)]">قوانین و شرایط</Link></li>
              <li><Link href="/account" className="u-link text-[var(--text-secondary)] hover:text-[var(--text-primary)]">پنل کاربری</Link></li>
              <li><Link href="/consultation" className="u-link text-[var(--text-secondary)] hover:text-[var(--text-primary)]">مشاوره آنلاین</Link></li>
            </ul>
          </nav>

          <div>
            <h2 className="eyebrow mb-4">پشتیبانی</h2>
            <div className="flex flex-col items-start gap-3 text-sm">
              {telegramUrl && (
                <a
                  className="arrow-link"
                  href={telegramUrl}
                  target="_blank"
                  rel="noreferrer"
                >
                  <Icon src={resolveIcon(settings, "ui_telegram")} size={16} />
                  تلگرام پشتیبانی
                </a>
              )}
              {/* نسخه ۲.۹.۲ — اینستا پشتیبانی؛ فقط وقتی در تنظیمات تیک خورده و
                  لینک داشته باشد نمایش داده می‌شود. */}
              {instagramUrl && (
                <a
                  className="arrow-link"
                  href={instagramUrl}
                  target="_blank"
                  rel="noreferrer"
                >
                  <span className="material-symbols text-base" aria-hidden>
                    photo_camera
                  </span>
                  اینستا پشتیبانی
                </a>
              )}
              {whatsapp && (
                <a
                  className="arrow-link"
                  href={`https://wa.me/${whatsapp}`}
                  target="_blank"
                  rel="noreferrer"
                >
                  <Icon src={resolveIcon(settings, "ui_whatsapp")} size={16} />
                  واتساپ پشتیبانی
                </a>
              )}
              {/* نسخه ۲.۹.۲ — شماره، ایمیل و آدرس طبق تصمیم مالک در همین ستون
                  پشتیبانی می‌مانند (ستون جداگانه‌ی «تماس با ما» حذف شد). */}
              {settings.address && (
                <a
                  className="arrow-link"
                  href={`https://nshn.ir/?q=${encodeURIComponent(settings.address)}`}
                  target="_blank"
                  rel="noreferrer"
                >
                  <Icon src="place" size={16} />
                  نقشه آدرس
                </a>
              )}
              {settings.address && (
                <p className="text-xs leading-6 text-[var(--text-secondary)]">{settings.address}</p>
              )}
              {settings.supportPhone && (
                <p className="text-xs text-[var(--text-secondary)]">{settings.supportPhone}</p>
              )}
              {settings.supportEmail && (
                <p className="text-xs text-[var(--text-secondary)]">{settings.supportEmail}</p>
              )}
            </div>
          </div>

          {/* نسخه ۲.۹.۱ — شبکه‌های اجتماعی به‌عنوان ستون مستقل (قبلاً فقط چیپ‌های
              کوچک زیر نماد اعتماد بودند و در نمایش موبایل گم می‌شدند). */}
          <div>
            <h2 className="eyebrow mb-4">شبکه‌های اجتماعی</h2>
            {/* ۲.۸.۶ — چیپ موبایل برای اینستاگرام/لینکدین (چیپ همیشگی قبلی) */}
            {brandSocials.length > 0 && (
              <ul className="flex flex-wrap gap-2 md:hidden">
                {brandSocials.map((s) => (
                  <li key={s.key}>
                    <a
                      href={s.url}
                      target="_blank"
                      rel="noreferrer"
                      title={s.label}
                      aria-label={s.label}
                      className="flex items-center gap-2 rounded-lg border border-[var(--border-subtle)] px-2.5 py-1.5 text-xs font-medium text-[var(--text-secondary)] transition hover:border-[var(--text-primary)] hover:text-[var(--text-primary)]"
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={BRAND_ICON[s.key]} alt={s.label} width={16} height={16} className="h-4 w-4" aria-hidden />
                      {s.label}
                    </a>
                  </li>
                ))}
              </ul>
            )}

            {/* ۲.۸.۶ — دسکتاپ: دو دکمه‌ی عمودی روی هم، کمی درشت‌تر از چیپ‌ها
                (آیکون ۲۰px به‌جای ۱۶px و padding/text یک پله بزرگ‌تر). */}
            {brandSocials.length > 0 && (
              <ul className="hidden flex-col items-start gap-2.5 md:flex">
                {brandSocials.map((s) => (
                  <li key={s.key}>
                    <a
                      href={s.url}
                      target="_blank"
                      rel="noreferrer"
                      title={s.label}
                      aria-label={s.label}
                      className="group flex w-full items-center gap-2.5 rounded-lg border border-[var(--border-subtle)] px-3.5 py-2 text-sm font-medium text-[var(--text-secondary)] transition hover:-translate-y-px hover:border-[var(--text-primary)] hover:text-[var(--text-primary)]"
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={BRAND_ICON[s.key]} alt={s.label} width={20} height={20} className="h-5 w-5 shrink-0" aria-hidden />
                      {s.label}
                    </a>
                  </li>
                ))}
              </ul>
            )}

            {otherSocials.length > 0 && (
              <ul className="flex flex-wrap gap-2">
                {otherSocials.map((s) => {
                  const icon = socialIconFor(s.key);
                  return (
                    <li key={s.key}>
                      <a
                        href={s.url}
                        target="_blank"
                        rel="noreferrer"
                        title={s.label}
                        aria-label={s.label}
                        className="flex items-center gap-2 rounded-lg border border-[var(--border-subtle)] px-2.5 py-1.5 text-xs font-medium text-[var(--text-secondary)] transition hover:border-[var(--text-primary)] hover:text-[var(--text-primary)]"
                      >
                        {icon ? (
                          <span className="material-symbols text-base text-[var(--brand)]" aria-hidden>
                            {icon}
                          </span>
                        ) : (
                          // شبکه‌های سفارشیِ قدیمی که در کاتالوگ نیستند: حرف اول
                          // نام به‌جای آیکون (بدون ریسک آیکونِ ناموجود در فونت).
                          <span
                            className="flex h-4 w-4 items-center justify-center rounded bg-[var(--brand-soft)] text-[10px] font-bold text-[var(--brand)]"
                            aria-hidden
                          >
                            {s.label.trim().charAt(0)}
                          </span>
                        )}
                        {s.label}
                      </a>
                    </li>
                  );
                })}
              </ul>
            )}

            {socials.length === 0 && <p className="text-xs text-[var(--text-tertiary)]">به‌زودی</p>}
          </div>

          <div className="min-w-0">
            {/* نسخه ۲.۲.۰ — اینماد: اگر سِیل تنظیم نشده باشد باکس placeholder
                حذف شد (سایت‌های بدون اینماد دیگر باکس خالی «محل نماد» نمی‌بینند)؛
                وقتی تنظیم شده باشد رندر تمیز با قاب مناسب برند انجام می‌شود. */}
            {/* نسخه ۲.۹.۲ — تیتر و جای نماد اعتماد همیشه دیده می‌شود (قبلاً وقتی
                ایماد تنظیم نشده بود کل ستون ناپدید می‌شد و مالک فکر می‌کرد فوتر
                خراب است). اگر چیزی تنظیم نشده باشد، قاب خالیِ راهنما نشان داده
                می‌شود تا جایش در فوتر مشخص باشد. */}
            <div className="mb-4">
              {/* تیتر عمداً داخل یک بلوک پیچیده شده است. `.eyebrow` خودش
                  inline-flex است؛ وقتی فرزند بعدی هم inline-block بود (قاب
                  قدیمی اینماد)، هر دو در یک line box می‌نشستند و در ستون
                  باریک موبایل، جعبه‌ی مهر بالای همین تیتر می‌افتاد — همان
                  باگ «عکس اینماد روی نوشته‌ی نماد اعتماد می‌نشیند». */}
              <h2 className="eyebrow">نماد اعتماد</h2>
            </div>
            {safeEnamadHtml && enamadHtmlHasImage ? (
              // کد HTML رسمی اینماد (تصویر + لینک) — رندر خام عمداً حفظ شده،
              // اما داخل قابی با اندازه‌ی ثابت: هر width/height داخلی کد
              // enamad.ir با CSS مهار می‌شود و چیدمان فوتر را به‌هم نمی‌زند.
              <div className="mb-3 block w-fit max-w-full overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-raised)] p-1.5">
                <div
                  className="grid h-[136px] w-[125px] place-items-center [&_a]:flex [&_a]:h-full [&_a]:w-full [&_a]:items-center [&_a]:justify-center [&_img]:block [&_img]:h-auto [&_img]:max-h-full [&_img]:w-auto [&_img]:max-w-full [&_img]:object-contain"
                  dangerouslySetInnerHTML={{ __html: accessibleEnamadHtml }}
                />
              </div>
            ) : safeEnamadHtml ? (
              // فقط اسکریپت/استایل (بدون img): قاب اندازه‌ثابت آن را خالی نشان
              // می‌داد، پس همان کد به‌صورت بلوکی و در جریان عادی فوتر می‌آید.
              <div
                className="mb-3 block max-w-full overflow-hidden rounded-xl bg-[var(--bg-raised)] p-2 [&_img]:h-auto [&_img]:max-w-full"
                dangerouslySetInnerHTML={{ __html: accessibleEnamadHtml }}
              />
            ) : settings.enamadImage ? (
              <div className="mb-3 block w-fit max-w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-raised)] p-1.5">
                <a
                  href={settings.enamadLink || "#"}
                  target="_blank"
                  rel="noreferrer"
                  className="grid h-[136px] w-[125px] place-items-center"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={settings.enamadImage}
                    alt="نماد اعتماد الکترونیکی"
                    className="block h-auto max-h-full w-auto max-w-full object-contain"
                  />
                </a>
              </div>
            ) : (
              <div className="flex min-h-20 items-center justify-center rounded-xl border border-dashed border-[var(--border-subtle)] bg-[var(--bg-raised)] px-3 py-2 text-center text-[11px] leading-5 text-[var(--text-tertiary)]">
                کد یا تصویر نماد اعتماد اینماد
                <br />
                از پنل تنظیمات وارد کنید
              </div>
            )}
          </div>
        </div>

        <div className="flex flex-col items-center justify-between gap-2 border-t py-5 text-xs text-[var(--text-tertiary)] sm:flex-row">
          <p>
            © {toFa(new Date().getFullYear())} {settings.siteName} — تمامی حقوق محفوظ است.
          </p>
          {/* نسخه ۲.۱۰ — نسخه با فاصله‌ی بیشتر و به‌شکل یک قرص جدا از وردمارک
              نمایش داده می‌شود: خط مویی جداکننده + فاصله‌ی گپ، تا نسخه به
              چشم بیاید و به وردمارک «ZeNOxWeb.ir» نچسبد. */}
          <div className="flex items-center gap-3">
            <span className="font-mono text-[11px] tracking-widest">ZeNOxWeb.ir</span>
            <span aria-hidden className="h-3.5 w-px shrink-0 bg-[var(--border-subtle)]" />
            <span className="rounded-full border border-[var(--border-subtle)] bg-[var(--glass-soft-bg)] px-2.5 py-1 text-[10px] font-bold tracking-normal text-[var(--text-secondary)]">
              {siteVersion}
            </span>
          </div>
        </div>
      </div>
    </footer>
  );
}
