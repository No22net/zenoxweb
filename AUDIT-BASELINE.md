# AUDIT-BASELINE — وضعیت پروژه پیش از ارتقای نسخه ۲

> این گزارش **وضعیت قبل از تغییرات** را ثبت می‌کند. هر عدد و هر ادعا در آن یا از
> خروجی واقعی یک دستور است یا صریحاً «بررسی‌نشده» علامت خورده است. مرجع تاریخچه
> فقط `CHANGELOG.md` است؛ این فایل تاریخچه نیست، «نقطه‌ی مبنا» است.

## ۱) نسخه

- نسخه‌ی نمایشی: **`v 4.0.0`** — طبق قانون طلایی، برابر `basename "$PWD"`.
- `package.json#version` = `3.4.0` (نسخه‌ی داخلی بسته، مطابق AGENTS.md مرجع نمایش نیست).
- `FALLBACK_SITE_VERSION` در `src/lib/version.ts` = `v 3.0.4` (فقط تور ایمنی اجرای بدون `.env`).
- زنجیره‌ی نمایش: `site_settings.site_version` → `NEXT_PUBLIC_SITE_VERSION` → fallback.

## ۲) استک و محیط

| مورد | مقدار واقعی |
|---|---|
| Next.js | `^16.4.3` (App Router، خروجی `standalone`) |
| React | `19.3.1` |
| TypeScript | `6.0.3` |
| Tailwind CSS | `4.3.5` (`@tailwindcss/postcss`) |
| ORM / دیتابیس | Drizzle ORM `0.45.4` + PostgreSQL (`pg` `8.23.1`) |
| احراز هویت | `next-auth` `5.0.0-beta.32` + OTP داخلی + Google OAuth + Zenox ID |
| تصویر | `sharp` `0.35.5` (تبدیل به WebP، حداکثر ۱۹۲۰px) |
| نمودار | `recharts` `3.10.1` (فقط پنل‌ها) |
| Node / npm در این بررسی | `v24.16.0` / `11.16.0` |
| اجرا | Docker (`node:24-alpine`) + 1Panel reverse proxy |

`npm audit` پس از `npm ci`: **۱۳ آسیب‌پذیری moderate** (گزارش‌شده، بدون `audit fix`؛
ارتقای اجباری وابستگی خارج از دامنه‌ی این فاز است).

## ۳) نقشه‌ی مسیرها (استخراج‌شده از `src/app`)

### عمومی — ۳۹ مسیر
`/`، `/services`، `/ideas`، `/ideas/[slug]`، `/ideas/category/[slug]`، `/blog`،
`/blog/[slug]`، `/blog/search`، `/platform`، `/consultation`، `/contact`، `/faq`،
`/privacy`، `/terms`، `/login`، `/register`، `/forgot-password`، `/verify`،
`/complete-phone`، `/auth/continue`، `/account` و ۱۱ زیرمسیر آن، `/cart`،
`/payment/*`، `/pay/[token]`، `/contract/[token]`، `/templates/[slug]`،
`/telegram-bots/[slug]`، `/deploy`، `/shop`.

> `/login`، `/register`، `/forgot-password`، `/cart`، `/verify`، `/complete-phone`،
> `/account/**`، `/payment/**`، `/pay/**`، `/contract/**` عمومی از نظر مسیر‌اند اما
> در `next.config.ts` هدر `X-Robots-Tag: noindex, nofollow` و در `robots.txt` بسته‌اند.

### پنل مدیریت — ۴۴ مسیر
`/admin` و زیرمسیرهای `orders`، `templates`، `telegram-bots`، `blog`، `categories`،
`homepage`، `addon-services`، `plans`، `users`، `sessions`، `servers`، `finance`،
`payments`، `analytics`، `marketing`، `notifications`، `connections`، `seo`،
`settings`، `crm`، `contracts`، `contact-messages`، `audit`، `backup`، `error-logs`،
`ai`، `loyalty`، `support`، `tasks`، `profile`، `templates/[id]/edit`، `blog/[id]`،
`blog/new`، `users/[id]`، `orders/[id]`، `contracts/[id]`، `contracts/new`.

### پنل پشتیبانی — ۲۳ مسیر
`/support` و زیرمسیرهای `tickets`، `chat`، `consultations`، `contracts`، `crm`،
`leaderboard`، `stats`، `activity`، `billing`، `settings`، `tasks`، `profile`.

### API — ۲۲ مسیر
`/api/auth/[...nextauth]`، `/api/me`، `/api/upload`، `/api/media/logo/[name]`،
`/api/brand/logo`، `/api/track`، `/api/chat/[threadId]/{messages,unread}`،
`/api/support/chat/[threadId]/reply`، `/api/customer-project-upload`،
`/api/payment/callback`، `/api/errors/report`، `/api/health`، `/api/indexnow`،
`/api/internal/revalidate-public`، `/api/admin/backup-restore`،
`/api/admin/deliverable-upload`، `/api/admin/inbox`، `/api/admin/notifications`،
`/api/admin/notifications/read`، `/api/admin/prefs`، `/api/admin/realtime`.

### روت‌های غیر API
`/robots.txt`، `/sitemap.xml`، `/sitemaps/[file]`، `/seo-file/[file]`،
`/uploads/[...path]`، `/zenox-site.json`، `/id/{authorize,logout,openid-configuration,token,userinfo}`.

## ۴) قابلیت‌هایی که باید حفظ شوند

1. **احراز هویت سه‌گانه:** رمز محلی + OTP پیامکی + Google OAuth؛ نقش‌های
   `OWNER`/`ADMIN`/`SUPPORT`/`CUSTOMER` و `permissions` قابل‌واگذاری.
2. **سفارش و پول:** پیش‌فاکتور، درگاه پرداخت، callback، قرارداد با امضا/تأیید،
   اقساط، فاکتور و گزارش مالی.
3. **پنل‌ها:** `/admin`، `/support`، `/account` با تمام زیربخش‌ها و کنترل دسترسی.
4. **محتوای DB-first:** هیرو، متن صفحات، خدمات پنج‌گانه، اکوسیستم، نمونه‌کارها،
   وبلاگ بلوکی، FAQ، آیکون‌ها، متای سئو و نقشه‌ی کلیدواژه.
5. **مدیا در دیتابیس:** `media_files` (`bytea`) + `putMediaFile`؛ سرو `/uploads/*`
   با ETag و LRU. فایل‌های `private/deliverables` در volume.
6. **سئو:** sitemap index چهارفایله، robots قابل‌ویرایش، ریدایرکت‌های دائمی،
   JSON-LD (Organization/WebSite/Service/Breadcrumb/FAQ/Article)، hreflang لازم نیست (fa-IR).
7. **کش و امنیت:** `unstableCacheHourSafe`، HTML مهمان در `src/proxy.ts`، CSP
   دوحالته، هدرهای امنیتی، rate limit، ثبت خطا و لاگ ممیزی.
8. **اطلاع‌رسانی:** SMS (چند Provider)، ایمیل، تلگرام، صف و لاگ تحویل.
9. **بک‌آپ/بازیابی:** ZIP کامل شامل `manifest.json`، دیتابیس، مدیا و تحویل‌ها.
10. **Zenox ID (SSO):** یک حساب برای سایت و پنل کنترل؛ بکلینک مستقل با OTP.

## ۵) نقص‌های تأییدشده پیش از تغییر (با شواهد)

### ۵.۱ دامنه‌ی بکلینک — بحرانی
- `curl https://zenoxbacklink.ir` → `Could not resolve host` (بدون DNS).
- `curl https://zbacklink.ir` → `200`, title = «دریافت بکلینک رایگان و لینک‌سازی | زنوکس بکلینک».
- صفحه‌ی زنده‌ی `/platform` چهار CTA به `https://zenoxbacklink.ir/signup` و
  `/how-it-works` داشت (هر دو مرده) — استخراج‌شده از HTML پروداکشن.
- دامنه‌ی مرده در ۸ نقطه hardcode/پیش‌فرض بود: `src/lib/ecosystem-urls.ts`،
  `src/lib/platform-content.ts`، `src/components/platform/PlatformBacklinkSpotlight.tsx`،
  `src/app/(site)/page.tsx`، `src/app/admin/settings/PlatformSection.tsx`،
  `docker-compose.yml`، `.env.example`، `README.md`.
- **نکته‌ی عملیاتی:** مقداری که در `.env` سرور ست شده باشد بر پیش‌فرض کد غالب است؛
  تا وقتی مالک `ZENOX_BACKLINK_URL` را عوض نکند، لینک‌های پروداکشن با مقدار قدیمی
  ساخته می‌شوند.

### ۵.۲ پیش‌انتخاب خدمت در فرم مشاوره
- `/services` لینک `/consultation?service=<id>` می‌ساخت، اما نه صفحه و نه فرم آن
  پارامتر را نمی‌خواندند؛ نتیجه: انتخاب خدمت بی‌اثر.
- گزینه‌ی «سئو» و «پشتیبانی» در `SERVICE_KIND_OPTIONS` نبود.

### ۵.۳ مسیرهای ۴۰۴/۳۰۸ (اندازه‌گیری زنده)
| مسیر | پاسخ |
|---|---|
| `/services/seo` | `404` |
| `/services/web-design` | `404` |
| `/services` | `200` |
| `/platform` | `200` |
| `/about` | `308 → /services` |
| `/pricing` | `308 → /faq` |
| `/plans` | `308 → /faq` |
| `/cart` | `308 → /consultation` |
| `/deploy` | `308 → /services` |
| `/shop` | `308 → /ideas` |

`/about` و `/pricing` عمداً در `src/lib/legacy-redirects.ts` هستند؛ تا این دو قاعده
حذف نشوند، صفحه‌ی واقعی در همان آدرس هرگز رندر نمی‌شود. حذف آن‌ها **پیش‌نیاز فاز ۱**
است.

### ۵.۴ سئوی محتوا
- صفحه‌ی خدمات یک صفحه‌ی آکاردئونی پنج‌خدمتی است؛ صفحه‌ی مستقل خدمت وجود ندارد.
- کاتالوگ متای صفحات (`SEO_PAGES`) فقط ۱۰ کلید دارد: `home`, `services`, `ideas`,
  `blog`, `faq`, `platform`, `consultation`, `contact`, `privacy`, `terms`.
  هر صفحه‌ی خدمت جدید نیازمند کلید تازه در `SeoPageKey`، `SEO_PAGES` و
  `SEO_PAGE_DEFAULTS` است.
- نقشه‌ی کلیدواژه (`seoKeywordMap`) و پنل `/admin/seo` از همان کاتالوگ تغذیه
  می‌شوند؛ بنابراین گسترش کاتالوگ خودکار در پنل دیده می‌شود.
- `/about` و `/pricing` هیچ محتوای هدفمندی ندارند (به صفحات دیگر ریدایرکت می‌شوند).

### ۵.۵ تناقض منبع متن
متن هیرو و بیشتر متن‌های صفحه‌ی اصلی در پروداکشن از `site_settings` می‌آید، نه از
کد. شاهد: H1 زنده‌ی `zenoxweb.ir` = «سایت حرفه‌ای کسب‌وکارت را آماده تحویل بگیر»
در حالی که پیش‌فرض کد «برند آنلاین تو، از ایده تا اجرا» است. پس **تغییر پیش‌فرض کد
روی سایت زنده اثر ندارد**؛ هر تغییر متن باید از پنل تأیید/اعمال شود.

### ۵.۶ هشدارهای موجود (قبل از تغییر)
- `eslint`: ۱ هشدار در `src/components/LogoutButton.tsx` (استفاده از
  `window.location.assign` برای مسیر داخلی). خطا نیست و در این فاز دست نخورد.
- `npm ci`: ۱۳ آسیب‌پذیری moderate + هشدار `allow-scripts` برای سه نسخه `esbuild`.

## ۶) تست‌های موجود و قابل‌اجرا

| دستور | نتیجه‌ی واقعی در این بررسی |
|---|---|
| `npm ci` | موفق (`exit 0`) |
| `npm run typecheck` | موفق، بدون خطا |
| `npm run lint` | موفق، ۱ هشدار از قبل موجود |
| `npm test` | **۱۰۴ تست / ۲۸ سوئیت، همه پاس** |
| `npm run build` | موفق (`exit 0`)، خروجی standalone |

پوشش تست فعلی: `seo-health`, `seo-check`, `seo-pages`, `revision-diff`,
اعلان‌رسانی (smsir/delivery-fetch/delivery)، بازاریابی (phone/sms-text).
هیچ تست E2E یا تست مسیر HTTP وجود ندارد؛ بررسی مسیرها دستی/با curl انجام می‌شود.

## ۷) ریسک‌های تغییر

1. **ریدایرکت‌های `next.config.ts` بر مسیرها اولویت دارند** — افزودن صفحه‌ی
   `/about` یا `/pricing` بدون حذف قاعده‌ی قبلی، صفحه را غیرقابل‌دسترس می‌کند.
2. **`searchParams` صفحه را dynamic می‌کند** — برای حفظ کش ISR صفحه‌ی مشاوره،
   پارامتر سمت کلاینت خوانده می‌شود.
3. **گسترش `SeoPageKey`** روی پنل سئو، sitemap و تست‌های متای صفحه اثر دارد؛
   تغییر باید افزایشی باشد و کلیدهای موجود دست‌نخورده بمانند.
4. **مهاجرت دیتابیس** فقط افزایشی و با `IF NOT EXISTS`؛ هیچ ستون/جدولی حذف نمی‌شود.
5. **مدیا** فقط از مسیر `putMediaFile`؛ `writeFile` در `public/uploads` ممنوع است.
6. **CSP و `src/proxy.ts`** نباید بدون بررسی تغییر کنند؛ صفحات عمومی کش‌شده نباید
   داده‌ی کاربر-محور بگیرند.
7. **متن زنده از DB** — هر بازنویسی متن باید با تأیید مالک و بدون بازنویسی کورکورانه
   ی مقدار فعلی باشد.

## ۸) نیازمند دسترسی یا تأیید مالک

| مورد | وضعیت |
|---|---|
| خروجی Search Console (صفحات/کوئری/۴۰۴ واقعی) | **در دسترس نیست** → «بررسی‌نشده» |
| دسترسی property گوگل آنالیتیکس (GA4 `G-9Q5YP8YF5V`) | **در دسترس نیست** → داده‌ی میدانی «بررسی‌نشده» |
| Core Web Vitals میدانی | **اندازه‌گیری نشده** |
| قیمت پایه/بازه‌ی واقعی خدمات | **دریافت نشده** → هیچ عددی منتشر نمی‌شود |
| نام/عکس/سابقه‌ی اعضای تیم | **تأیید نشده** → فقط حوزه‌ی تخصصی و روش کار |
| `ZENOX_BACKLINK_URL` روی سرور پروداکشن | باید توسط مالک ست شود |
| متن نهایی هیرو/درباره | باید در پنل تأیید شود (منبع نمایش DB است) |

## ۹) خارج از دامنه‌ی این ارتقا

- تغییر کد یا تنظیمات `zenoxctl.ir` و `zbacklink.ir` (پروژه‌های جدا).
- deploy / push / purge.
- هر ادعای Lighthouse یا CWV بدون اندازه‌گیری واقعی.
