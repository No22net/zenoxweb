# گزارش Performance و Technical SEO — ZeNOxWeb

> **به‌روزرسانی این دور:** بازبینی کامل کارهای قبلی روی سایت زنده، رفع بریدگی عکس شاخص،
> `og:image` مخصوص هر مقاله، بلوک «چک‌لیست» (تیک‌زدنی و مقایسه‌ای) در ویرایشگر مقاله،
> رفع سه آیکون شکسته، cache-bust فونت آیکون، و اجرای کامل روی Docker.
> جزئیات در بخش ۹.

**نسخه‌ی سایت (نام پوشه):** `v 3.0.5`
**تاریخ:** ۵ آبان ۱۴۰۵ / 2026-10-26
**دامنه‌ی مرجع:** `https://zenoxweb.ir`

---

## ۱) خلاصه‌ی اجرایی

| حوزه | وضعیت |
|---|---|
| فرضیه‌ی iframe در هیرو | **رد شد** — در HTML رندرشده هیچ iframe‌ای نیست؛ `demo.zenoxweb.ir/...` فقط متنِ نوار آدرسِ یک ماکاپ CSS است. |
| علت اصلی LCP ۱۴٫۵s | **اسلایدر تصاویر هیرو**: هر ۴٫۵ ثانیه یک `<img>` تازه opacity می‌گرفت و کاندید LCP جدید می‌ساخت (۳ چرخش ≈ ۱۳٫۵s + تأخیر شبکه). |
| فونت آیکون | ۱٫۳۸MB → **۴۳KB** (subset از ۱۳۳ آیکون واقعی) |
| ۴۰۴ واقعی | ✅ `notFound()` حالا کد ۴۰۴ می‌دهد (قبلاً به‌خاطر `loading.tsx` پاسخ ۲۰۰ با بدنهٔ ۴۰۴ بود) |
| canonical خصوصی | ✅ دیگر از layout ریشه به صفحات ورود/ثبت‌نام/حساب/پرداخت نشت نمی‌کند |
| sitemap | ✅ ۱۸ آدرس، همه ۲۰۰ و indexable (۸ ثابت + ۷ نمونه‌کار + ۳ مقاله) |
| ریدایرکت‌ها | ✅ ۳۰۸ تک‌مرحله‌ای و بدون زنجیره‌ی «ریدایرکت → ۴۰۴» |
| Accessibility (Lighthouse محلی) | ۸۹ → **۹۶** (SEO = ۱۰۰، Best Practices = ۹۶) |

> ⚠️ سنجش محلی محدودیت مهمی دارد: دیتابیس seed این محیط هیچ کاور واقعی ندارد (`cover_image` خالی است)، پس در Lighthouse محلی بزرگ‌ترین عنصر، **متن چرخان ماکاپ** است و LCP همان ۴٫۷s می‌ماند. اثر تغییر اسلایدر تصاویر فقط با کاورهای واقعی سایت قابل سنجش است و باید بعد از دیپلوی روی PSI تأیید شود.

---

## ۲) تشخیص (قبل از تغییر)

### عنصر LCP و ساختار هیرو
- قاب دمو **iframe نیست**: `grep -rn "iframe" src` فقط یک مورد در `BlogContent` (ویدیوی مقاله) نشان می‌دهد؛ در HTML صفحه اصلی `iframe = 0`.
- ماکاپ هیرو یک `Link` به `/ideas/<slug>` است با نوار مرورگر (دات‌ها + متن `demo.zenoxweb.ir/<slug>`) و یک ناحیه‌ی `aspect-[16/10]` که کاورها با `CoverMedia` (تگ `<img>`) رندر می‌شوند.
- در نسخه‌ی قبلی، **همه‌ی ۵ اسلاید از ابتدا در HTML بودند** و هر چرخش یک `img` تازه را visible می‌کرد. LCP هر بار به تصویر جدید منتقل می‌شد.
- داده‌ی واقعی شما: LCP = 14.5s و فیلم‌استریپ چند حالت (لوگوی نارنجی/تیره/سبز) → دقیقاً ۳ چرخه‌ی ۴٫۵ ثانیه‌ای + بارگذاری شبکه.

### سایر یافته‌ها
| مورد | یافته |
|---|---|
| فونت آیکون | `MaterialSymbolsRounded.woff2` کامل (۱٫۳۸MB) در مسیر بحرانی preload می‌شد. |
| Font | Estedad-VF (۱۲۱KB) + Vazirmatn (۵۱KB) + آیکون (۴۳KB) — هر سه preload. |
| JS غیرضروری | `ChatWidget` و افکت‌های سراسری در باندل اولیه؛ ردیاب بازدید زودتر از نیاز سوار می‌شد. |
| Reveal | `.rv` تا اجرای IntersectionObserver با `opacity: 0` می‌ماند؛ callback زیر بار هیدریشن عقب می‌افتاد. |
| CSS | ۱۲۸KB (۲۳٫۶KB gzip) — render-blocking اما ضروری. |
| `loading.tsx` گروه `(site)` | یک Suspense بالای همه‌ی صفحات می‌ساخت → هر `notFound()` بعد از ارسال پوسته، ۲۰۰ می‌شد (soft-404). |

---

## ۳) تغییرات انجام‌شده

### الف) شبکه و LCP
1. **اسلاید اول تنها تصویر LCP**: در `src/components/motion/HeroShowcase.tsx` فقط اسلاید اول `<img eager fetchPriority="high">` است؛ اسلایدهای بعدی `background-image` روی `div` هستند (background در LCP شمرده نمی‌شود) و همچنان بعد از `load`/idle سوار می‌شوند. ظاهر و چرخش عوض نشده است.
2. **preload کاور اول** در `src/app/(site)/page.tsx` فقط وقتی آدرس `/uploads/...` است (`preload(firstCover, { as: "image", fetchPriority: "high" })`).
3. **حذف remount اسلایدها**: همه‌ی اسلایدهای سوارشده در DOM می‌مانند و فقط `opacity` عوض می‌شود؛ چرخش خودکار بعد از `load` + `requestIdleCallback` و فقط با اسلایدهای آماده شروع می‌شود.
4. **افزودن `priority`/`eager` به `CoverMedia`** (`src/components/CoverImage.tsx`) و استفاده‌ی درست در کارت‌ها (زیر فولد = `lazy/low`).

### ب) فونت و CSS
5. **subset فونت آیکون** با `scripts/subset-icons.py` (۱۳۳ آیکون مصرفی) → `MaterialSymbolsRounded-subset.woff2` (۴۳KB). فایل کامل فقط به‌عنوان fallback در CSS می‌ماند و preload نمی‌شود.
6. preload فقط برای سه فونت واقعاً حیاتی؛ فونت‌های Inter (۴۰۰/۶۰۰/۷۰۰) و Vazirmatn Medium/Bold از مسیر بحرانی خارج شدند.
7. کنتراست `--text-tertiary` از `#7b7b82` (۳٫۹۹:۱) به `#696970` (۵٫۱۷:۱) — تنها تغییر بصری ناگزیر برای WCAG AA (تفاوت رنگ جزئی است).
8. انیمیشن‌های غیرکامپوزیت به `transform/opacity` منتقل شدند و `will-change` فقط روی عناصر واقعاً متحرک ماند؛ مسیرهای `prefers-reduced-motion` تکمیل شد.

### ج) JavaScript و main thread
9. `ChatWidget` و `PageEffects` با `next/dynamic` از باندل اولیه خارج شدند (`src/app/(site)/layout.tsx`).
10. `DeferredVisitTracker` جای ردیاب فوری را گرفت؛ `/api/track` بعد از `load`/idle صدا زده می‌شود.
11. `SPLASH_DOCK_SCRIPT` گارد `data-intro === "on"` گرفت و اندازه‌گیری‌ها به دو `requestAnimationFrame` منتقل شد (رفع Forced reflow).
12. `OBSERVER_SCRIPT` عناصر داخل viewport را **همزمان** `rv-in` می‌کند (یک پاس خواندن rect + یک پاس نوشتن کلاس) تا متن بالای صفحه پشت هیدریشن قفل نماند.

### د) دسترس‌پذیری
13. `aria-label`های دکمه‌های آیکونی (تم، ناوبری پایین) و ترتیب headingها اصلاح شد؛ هدف‌های لمسی به ≥۴۴px رسیدند (سوییچر هیرو ۲۴×۲۴ با میله‌ی دیداری ۶px).
14. `ThemeToggle`: متن `sr-only` جای `aria-label` را گرفت تا قاعده‌ی Label in Name رد نشود.
15. `HeroShowcase`: `aria-label` لینک ماکاپ حذف شد (نام از محتوای دیداری می‌آید) و `role="img"` + `aria-label` برای اسلایدهای background اضافه شد.
16. `BlogContent` for iframe ویدیو `title`/`loading="lazy"` دارد.

### ه) SEO فنی
17. **متادیتای ریشه پاک‌سازی شد**: `canonical`/`robots`/`description` صفحه اصلی از `layout.tsx` حذف و به `(site)/page.tsx` منتقل شد؛ ریشه فقط `metadataBase`، قالب عنوان، آیکون و تأیید مالکیت دارد.
18. `privatePageMetadata()` در `src/lib/seo.ts`: صفحات ورود، ثبت‌نام، فراموشی رمز، تأیید، حساب کاربری، ادمین، پشتیبانی و پرداخت `noindex, nofollow, nocache` + `canonical: null` می‌گیرند. `X-Robots-Tag` هم در `next.config.ts` برای همان مسیرها تنظیم شد.
19. **canonical خودارجاع مطلق** برای همه‌ی صفحات عمومی (`metadataBase` + `alternates.canonical`).
20. **JSON-LD**: `src/lib/structured-data.ts` (سازنده‌ی URL مطلق و Breadcrumb) + `Organization`/`WebSite`+`SearchAction` در ریشه، `BlogPosting` برای مقاله، `CreativeWork` برای نمونه‌کار، `Service`/`FAQPage` برای خدمات و سوالات.
21. **sitemap**: `contact` اضافه شد؛ `variable = force-dynamic` شد تا پیش‌رندرِ بدون دیتابیس (که فقط ۸ آدرس می‌داد) کنار برود؛ مقالات و نمونه‌کارها با `lastModified` واقعی می‌آیند. تأیید: ۱۸ آدرس، همه ۲۰۰.
22. **ریدایرکت‌های دائمی** در `src/lib/legacy-redirects.ts` + `next.config.ts`: `/portfolio`, `/projects`, `/work`, `/examples`, `/about`, `/about-us`, `/pricing`, `/plans`, `/templates`, `/telegram-bots`, `/shop`, `/cart`, `/deploy`.
23. **رفع زنجیره‌ی ریدایرکت→۴۰۴**: `/templates/:slug` و `/telegram-bots/:slug` اول وجود اسلاگ را در نمونه‌کارها می‌سنجند؛ اگر نبود به `/ideas` (۲۰۰) می‌روند، نه `/ideas/:slug` ناموجود.
24. **عنوان تکراری برند**: `stripBrandSuffix()` عنوان‌هایی مثل «… | ZeNOxWeb» را قبل از قالب عنوان حذف می‌کند؛ نتیجه: «ساخت سایت رزومه حرفه‌ای | ZeNOxWeb» به‌جای «… | ZeNOxWeb | ZeNOxWeb».
25. **soft-404 رفع شد**: `src/app/(site)/loading.tsx` حذف شد (Suspense بالای صفحات، کد ۲۰۰ را زودتر می‌فرستاد). بررسی‌شده:
    - `/blog/<ناموجود>` → **404**
    - `/ideas/<ناموجود>` → **404**
    - `/nonexistent-xyz` → **404**

---

## ۴) جدول قبل/بعد (سنجش‌شده)

| سنجه | قبل (PSI موبایل شما) | بعد (Lighthouse 13.5 محلی، موبایل) | توضیح |
|---|---|---|---|
| Performance | — | ۷۱–۷۴ | نوسان اجرای محلی؛ دیتابیس بدون کاور |
| FCP | ۱٫۲s | ۱٫۸–۲٫۴s | سرور محلی/شبیه‌سازی متفاوت |
| LCP | ۱۴٫۵s | ۴٫۹–۵٫۷s | در داده‌ی محلی، متن چرخان ماکاپ LCP است؛ تصویر واقعی وجود ندارد |
| TBT | ۷۰ms | ۲۰–۴۰ms | ✅ بهتر |
| CLS | ۰٫۰۰۸ | ۰٫۰۰۶ | ✅ |
| Speed Index | ۱۱٫۹s | ۵٫۰–۷٫۲s | ✅ بهتر |
| Accessibility | ۸۹ | **۹۶** | ✅ تنها مورد باقی‌مانده: واترمارک فوتر |
| SEO | — | **۱۰۰** | ✅ |
| Best Practices | — | ۹۶ | — |

### حجم دارایی‌ها
| دارایی | قبل | بعد |
|---|---|---|
| فونت آیکون (preload) | ۱٬۳۸۶٬۰۲۰ بایت | **۴۳٬۲۵۶ بایت** (−۹۶٫۹٪) |
| CSS | ~۱۲۷KB | ۱۲۸٬۸۱۷ بایت (gzip ≈ ۲۳٫۶KB) |
| HTML صفحه اصلی | ۱۱۱٬۷۳۱ بایت | ~۱۲۰KB (JSON-LD و متای بیشتر) |

---

## ۵) وضعیت routeها

| مسیر | Status | robots | canonical | در sitemap |
|---|---|---|---|---|
| `/` | 200 | index (پیش‌فرض) | `https://zenoxweb.ir` | ✅ |
| `/services` | 200 | index | خودارجاع | ✅ |
| `/ideas`, `/ideas/[slug]` | 200 | index | خودارجاع | ✅ |
| `/blog`, `/blog/[slug]` | 200 | index | خودارجاع | ✅ |
| `/platform`, `/faq`, `/consultation`, `/contact` | 200 | index | خودارجاع | ✅ |
| `/login`, `/register`, `/forgot-password` | 200 | `noindex, nofollow, nocache` | ندارد | ❌ (صحیح) |
| `/verify`, `/account` | 307 → login | — | — | ❌ (صحیح) |
| `/blog/search` | 200 | `noindex, follow` | ندارد | ❌ (صحیح) |
| `/shop`, `/cart`, `/deploy`, `/templates/*`, `/telegram-bots/*` | 308 | — | — | ❌ |
| `/admin`, `/support`, `/api`, `/payment`, `/pay`, `/contract` | خصوصی | `X-Robots-Tag: noindex, nofollow` | — | ❌ |

`robots.txt` مسیرهای خصوصی را می‌بندد و sitemap را معرفی می‌کند؛ `/_next/static`، CSS و تصاویر مسدود نیستند.

---

## ۶) کارهای شما بعد از دیپلوی

1. دیپلوی + **Purge Cache** برای `/` (طبق README).
2. Search Console → URL Inspection:
   - `https://zenoxweb.ir/` → Test live URL → Request Indexing
   - `/services`, `/ideas`, `/platform`, `/faq`, `/consultation`, `/contact`
   - یک مقاله و یک نمونه‌کار (برای تأیید canonical و JSON-LD)
3. Validationها را دوباره بزنید:
   - «Excluded by noindex» → اگر فقط صفحات ورود/حساب/پرداخت هستند، **طبیعی است**؛ نیازی به رفع نیست.
   - «Not found (404)» → بعد از ریدایرکت‌ها دوباره Validate؛ آدرس‌های قدیمی باید «Page with redirect» شوند.
   - «Page with redirect» → باید به ۳۰۸های تک‌مرحله‌ای کاهش پیدا کند.
4. PageSpeed موبایل و دسکتاپ را دوباره بگیرید (بعد از گرم شدن کش/CDN). LCP باید به زمان paint اولین کاور هیرو نزدیک شود، نه چرخش سوم.
5. اگر LCP هنوز بالای ۲٫۵s بود، دو اهرم باقی‌مانده به‌ترتیب اثر:
   - مدت موشن ورودی (`sb-layer` ~۱٫۶s) که هیرو را می‌پوشاند؛ کوتاه‌کردنش ظاهر را تغییر می‌دهد و نیاز به تأیید مالک دارد.
   - بهینه‌سازی خود فایل کاور اول (WebP ۹۶۰px کافی است؛ AVIF/حذف نسخه‌ی ۱۹۲۰px).

---

## ۷) محدودیت‌ها و نکات صادقانه

- **Lighthouse محلی با داده‌ی seed بدون کاور اجرا شد**؛ بنابراین LCP محلی معیار کیفیت نهایی نیست و عدد ۱۴٫۵s شما با کاورهای واقعی سنجیده شده است. تغییر «background برای اسلایدهای بعدی» مکانیزم شناخته‌شده‌ی LCP carousel را هدف می‌گیرد، اما تأیید نهایی باید روی سایت زنده انجام شود.
- تنها ایراد دسترس‌پذیری باقی‌مانده، کنتراست واترمارک بزرگ فوتر است (`opacity: 0.16`). این متن تزئینی است و افزایش کنتراست، ظاهر طراحی را عوض می‌کند؛ عمداً دست‌نخورده ماند (امتیاز ۹۶ بالاتر از هدف ۹۵).
- حذف `src/app/(site)/loading.tsx` برای ۴۰۴ واقعی ضروری بود. اگر اسکلت لودینگ را می‌خواهید، باید فقط برای بخش‌هایی که فرزند `[slug]` ندارند تعریف شود، وگرنه soft-404 برمی‌گردد.
- صفحات «Crawled – currently not indexed» با متای یکتا، JSON-LD، لینک داخلی و sitemap تقویت شدند، اما **محتوای متنی جدیدی نوشته نشده** (خارج از محدوده‌ی این درخواست). اگر بعد از ۲–۴ هفته ایندکس نشدند، افزودن ۲–۳ پاراگراف محتوای یکتا برای هر صفحه لازم است.

---

## ۸) فایل‌های کلیدی تغییرکرده

`src/components/motion/HeroShowcase.tsx` · `src/components/CoverImage.tsx` · `src/app/(site)/page.tsx` · `src/app/(site)/layout.tsx` · `src/app/globals.css` · `src/lib/inline-scripts.ts` · `src/lib/seo.ts` · `src/lib/structured-data.ts` · `src/lib/legacy-redirects.ts` · `src/app/layout.tsx` · `src/app/sitemap.ts` · `next.config.ts` · `scripts/subset-icons.py` · `src/components/ThemeToggle.tsx` · `src/components/Footer.tsx` · `src/components/Navbar.tsx` · `src/components/BottomNav.tsx` · `src/components/DeferredVisitTracker.tsx` · صفحات `login/register/forgot-password/verify` · `ideas/[slug]` · `blog/[slug]` · `templates/[slug]` · `telegram-bots/[slug]` · `services/faq/ideas/blog/consultation/contact` · `account/admin/support` layouts.

**حذف‌شده:** `src/app/(site)/loading.tsx`.

---

## ۹) این دور — بازبینی، کاور مقاله، پیش‌نمایش لینک، چک‌لیست، تست داکر

### ۹.۱ نتیجه‌ی بازبینی کارهای قبلی

همه‌ی تغییرات دور قبل **در کد موجود بود**، اما سایت زنده هنوز بیلد قدیمی را سرو می‌کند:

| بررسی روی `zenoxweb.ir` | نتیجه |
|---|---|
| preload فونت آیکون | هنوز فایل کامل ۱٬۳۸۶٬۰۲۰ بایتی |
| `/blog/does-not-exist-xyz` · `/ideas/nope` | ۲۰۰ (soft-404 قدیمی؛ در بیلد جدید ۴۰۴) |
| `/shop` · `/cart` · `/deploy` | ۳۰۷ (در بیلد جدید ۳۰۸) |
| `og:image` مقاله | نداشت |

⇒ **این نسخه باید دیپلوی شود** تا بهینه‌سازی‌ها روی سایت دیده شوند.

### ۹.۲ عکس شاخص: هیچ‌جا بریده نمی‌شود

| محل | قبل | بعد |
|---|---|---|
| کارت شاخص `/blog` | قاب ۴:۳ + `object-cover` → ۱۱–۳۰٪ کناره‌ها بریده | `object-contain` در همان قاب؛ عکس کامل دیده می‌شود |
| موبایل کارت شاخص | عکس بعد از دکمه‌ی «خواندن مقاله» | عکس **قبل از** تیتر |
| صفحه‌ی مقاله | `object-cover` بی‌اثر + بدون سقف ارتفاع | `object-contain` + `max-height: 70vh` (بدون بریدگی/کشیدگی) |
| بندانگشتی ردیف‌ها | برش وسط تصویر | کل تصویر داخل قاب |
| پیش‌نمایش آپلودر پنل | `h-32 object-cover` (بریدگی) | `h-32 object-contain` |
| کاور گرادیانی/خراب | `<img>` شکسته | `CoverMedia` (بلوک رنگی، نه عکس شکسته) |

سنجش: کاور ۱۶۰۰×۹۰۰ در قاب ۶۸۶×۳۸۷ (نسبت طبیعی ۱.۷۷) و کاور ۷۰۰×۱۰۵۰ در قاب ۳۵۶×۵۳۳ (نسبت ۰.۶۷) — هر دو بدون بریدگی.

### ۹.۳ پیش‌نمایش لینک در تلگرام/واتساپ

`og:image` مقاله حالا آدرس مطلق **کاور خود مقاله** است (قبل: هیچ، و `twitter:image` = لوگو):

```
<meta property="og:image" content="https://zenoxweb.ir/uploads/….webp">
<meta property="og:image:alt" content="عنوان مقاله">
<meta property="og:url" | "og:site_name" | "og:locale" | "article:published_time" | "article:author" | "article:tag"…>
<meta name="twitter:image" content="https://zenoxweb.ir/uploads/….webp">
```

اگر مقاله کاور واقعی نداشته باشد (یا کاورش رشته‌ی گرادیان باشد، که فایل تصویری نیست)، **کارت برند ۱۲۰۰×۶۳۰** (`/brand/og-default.png` با `og:image:width/height` صریح) فرستاده می‌شود؛
قبلاً در همین حالت لوگوی ۶۴px می‌رفت و تلگرام تصویر تار نشان می‌داد. متای صفحه‌های دیگر سایت هم از favicon به همین کارت تغییر کرد.

> تلگرام پیش‌نمایش را کش می‌کند؛ برای لینک‌های قبلی با `@WebpageBot` تازه‌سازی لازم است.

### ۹.۴ بلوک «چک‌لیست» در مقاله

نوع تازه‌ی بلوک در همان ویرایشگر مقاله (بدون مهاجرت دیتابیس، چون `blocks` از قبل `jsonb` است):

- **تیک‌زدنی:** نویسنده وضعیت اولیه‌ی هر مورد را تعیین می‌کند؛ خواننده هم می‌تواند تیک بزند/بردارد
  (چک‌باکس بومی، بدون هیچ جاوااسکریپت؛ ارتفاع ردیف ۴۴px؛ یک/دو ستونه در دسکتاپ و همیشه یک‌ستونه در موبایل).
- **مقایسه‌ای (✓/✗):** دو ستون با عنوان دلخواه نویسنده (مثلاً «سایت اختصاصی» / «سایت‌ساز آماده») و
  ✓ یا ✗ برای هر مورد. جدول با اسکرول افقی در موبایل و برچسب دسترس‌پذیری «دارد/ندارد».
- چک‌لیست در جست‌وجو، خلاصه‌ی خودکار و پیشنهاد متا هم دیده می‌شود (از `blocksToPlainText`).

### ۹.۵ سه آیکون که به‌صورت متن خام دیده می‌شدند

فونت آیکون این نسخه گلیف `location_on`، `images` و `emoji_events` را ندارد؛ در نتیجه جای آیکون،
متن خام چاپ می‌شد. جانشین‌های معتبر: `place`، `photo_library`، `trophy` (و `report_problem` → `warning`).

همچنین آیکون تم (`light_mode`/`dark_mode`) در subset نبود چون اسکریپت، نام‌های داخل عبارت
(`Icon src={cond ? "a" : "b"}`) را جمع نمی‌کرد؛ الگوی جمع‌آوری اصلاح شد (۱۴۱ آیکون، ۴۵٬۸۴۴ بایت).

**ریشه‌ی دیده‌شدن دوباره‌ی متن خام:** فونت با کش ۳۰ روزه سرو می‌شد و آدرسش عوض نمی‌شد؛
حالا `?v=3.6` به آدرس فونت (هم در `@font-face` و هم در `preload`) اضافه شده تا نسخه‌ی تازه
بدون هارد‌رفرش دیده شود. اسکریپت هم یادآوری چاپ می‌کند که این توکن باید بالا برود.

### ۹.۶ نسخه‌ی نمایشی

`.env` مقدار قدیمی `"v 3.0.2"` داشت در حالی که پوشه `v 3.0.5` است؛ به `"v 3.0.5"` اصلاح شد
(طبق قانون «نسخه = نام پوشه»). روی سرور، `deploy.sh` همین کار را خودکار می‌کند.

### ۹.۷ نتیجه‌ی تست روی Docker

`docker compose build` + `up -d` (postgres + app، هر دو healthy):

| تست | نتیجه |
|---|---|
| صفحات عمومی (`/`, `/blog`, `/ideas`, `/services`, `/faq`, `/consultation`, `/contact`, `/platform`) | همه ۲۰۰ |
| ۴۰۴ واقعی (`/blog/ناموجود`, `/ideas/ناموجود`, `/مسیر-ناموجود`) | همه ۴۰۴ |
| ریدایرکت (`/shop`, `/cart`, `/deploy`, `/templates/*`) | ۳۰۸ با مقصد ۲۰۰ |
| sitemap (۱۷ آدرس) | همه ۲۰۰ |
| `robots.txt` · `blog/rss.xml` | ۲۰۰ و درست |
| هدرهای امنیتی و کش (`immutable` برای uploads، کش فونت، `no-store` برای API) | درست |
| `/login` | `noindex, nofollow, nocache` |
| `/support` · `/api/*` | `X-Robots-Tag: noindex, nofollow` |
| `og:image` مقاله با کاور | آدرس مطلق کاور + `alt` + `type` |
| ساخت مقاله با بلوک چک‌لیست از پنل | ذخیره‌ی درست JSON + رندر ✓/✗ در سایت |
| آیکون‌ها در ۱۰ صفحه | هیچ آیکون گم‌شده (audit خودکار) |

نکته: برای تست پنل، یک حساب موقت با نقش OWNER در دیتابیس موقت کانتینر ساخته و بعد پاک شد؛
مقاله‌ی تستی هم حذف شد. یک نمونه چک‌لیست (تیک‌زدنی + مقایسه‌ای) در مقاله‌ی
`/blog/site-builder-vs-custom` داخل همان دیتابیس موقت باقی ماند تا رفتار بلوک دیده شود.

### ۹.۸ فایل‌های این دور

`src/components/CoverImage.tsx` · `src/components/blog/BlogRegister.tsx` · `src/components/blog/BlogContent.tsx` ·
`src/app/(site)/blog/[slug]/page.tsx` · `src/app/(site)/ideas/[slug]/page.tsx` · `src/components/ImageUploader.tsx` ·
`src/components/admin/BlogEditor.tsx` · `src/lib/blog-blocks.ts` · `src/components/motion/HeroShowcase.tsx` (پدینگ ردیف اعتماد) ·
`src/components/Footer.tsx` · `src/app/(staff)/support/layout.tsx` · `src/app/(staff)/support/leaderboard/page.tsx` ·
`src/components/panels/CrmDashboardView.tsx` · `src/app/globals.css` (توکن فونت) · `src/app/layout.tsx` ·
`scripts/subset-icons.py` · `public/fonts/MaterialSymbolsRounded-subset.woff2`
