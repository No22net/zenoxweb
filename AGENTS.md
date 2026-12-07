# راهنمای عامل هوش مصنوعی — ZeNOxWeb

## ۱) نسخه‌ی سایت = نام پوشه (قانون طلایی)

**نسخه‌ی نمایشی سایت دقیقاً برابر نام پوشه‌ی ریشه‌ی همین پروژه است.**

- قبل از شروع هر کار، نسخه را خودت از نام پوشه بخوان و در پاسخ/گزارش بنویس:

  ```bash
  pwd
  basename "$PWD"
  ```

  در ویندوز (Git Bash) هم همین دستور کار می‌کند. اگر در محیطی `basename` نبود،
  از Node استفاده کن: `node -e "console.log(require('path').basename(process.cwd()))"`.

- **هرگز از کاربر نپرس «نسخه‌ی سایت چنده؟»** و هرگز نسخه را دستی در کد، مستندات یا
  تنظیمات hardcode نکن. تغییر نام پوشه توسط مالک = bump نسخه.
- عدد `version` در `package.json` نسخه‌ی داخلی بسته است و ممکن است عقب‌تر باشد؛
  مرجع نمایش نسخه نیست.
- `FALLBACK_SITE_VERSION` در `src/lib/version.ts` فقط «تور ایمنی» برای اجرای بدون
  `.env` است؛ به آن به‌عنوان نسخه‌ی واقعی تکیه نکن.

### زنجیره‌ی فعلی نسخه (به همین ترتیب)

1. `site_settings.site_version` — اگر مالک در پنل تنظیمات دستی نوشته باشد، همان
   نمایش داده می‌شود (عمداً بالاتر از همه است).
2. `NEXT_PUBLIC_SITE_VERSION` — `deploy.sh` در هر استقرار `basename "$PWD"` را در
   `.env` می‌نویسد؛ همین مقدار در build داخل ایمیج داکر هم ست می‌شود.
3. `FALLBACK_SITE_VERSION` — فقط وقتی هیچ‌کدام بالا پر نباشد.

فایل‌های مرتبط: `src/lib/version.ts`، `src/components/Footer.tsx`،
`src/app/admin/settings/SiteVersionField.tsx`، `deploy.sh`، `Dockerfile`،
`docker-compose.yml`.

> نکته: داخل کانتینر داکر نام پوشه همیشه `/app` است؛ به همین دلیل نسخه در
> `deploy.sh` (روی هاست) خوانده و به‌عنوان build arg به ایمیج داده می‌شود. در
> runtime داخل کانتینر به نام پوشه تکیه نکن.

## ۲) شناسنامه‌ی پروژه

- **استک:** Next.js 16 (App Router) + TypeScript، PostgreSQL + Drizzle،
  Tailwind CSS v4، `sharp` برای تصاویر. بدون کتابخانه‌ی انیمیشن (موشن‌ها CSS-first).
- **زبان محتوا و کامنت‌ها:** فارسی. جهت سایت `rtl` است.
- **پنل‌ها:** `/admin` (مدیریت)، `/support` (پشتیبانی)، `/account` (مشتری).
  همه‌ی متن‌ها/تصاویر/تنظیماتِ قابل‌تغییر باید از دیتابیس خوانده شوند، نه hardcode.
- **دیتابیس:** مهاجرت خودکار در `src/lib/migrate.ts` (همه‌ی `ALTER TABLE`ها باید
  `IF NOT EXISTS` و افزایشی باشند). Schema در `src/db/schema.ts`.
- **مدیای آپلودی در دیتابیس:** هر فایل آپلودی پنل (تصویر، لوگو، آواتار، نماد
  اعتماد، کاور، PDF قرارداد) باید با `putMediaFile` در `media_files` (`bytea`)
  ذخیره شود؛ URLها همان `/uploads/...` می‌مانند. برای آپلود جدید `writeFile` در
  `public/uploads` ممنوع است. فقط فایل‌های ثابت `public/brand`، `public/icons` و
  فونت‌ها جزو release می‌مانند.
- **فایل‌های خصوصی تحویل:** `private/deliverables` در volume می‌مانند و در DB
  ذخیره نمی‌شوند؛ اما در بک‌آپ ZIP کامل هستند.
- **کش:** `getSettings()` و کوئری‌های عمومی با `unstableCacheHourSafe` کش ISR
  ساعتی دارند؛ بعد از هر تغییر ادمین `revalidatePath` لازم است. HTML عمومی برای
  مهمان در `src/proxy.ts` کش کوتاه دارد و نباید داده‌ی کاربر-محور داشته باشد.
- **Proxy (جانشین middleware):** از Next 16.4 فایل `src/middleware.ts` منسوخ شده
  و منطق کش/CSP/ریدایرکت در `src/proxy.ts` با تابع پیش‌فرض `proxy` است. فایل
  تازه‌ی `middleware.ts` نساز؛ Next هشدار منسوخ‌شدن می‌دهد.
- **تصاویر:** آپلودها با sharp به WebP (حداکثر ۱۹۲۰px، کارت‌ها ۹۶۰px) تبدیل
  می‌شوند. برای کاور/کارت از آدرس مستقیم `/uploads/...` استفاده کن (نه
  `/_next/image`) تا CDN و مرورگر یک‌بار کش کنند. `next/image` فقط جایی که
  واقعاً لازم است. سرو `/uploads/*` و لوگو DB-first است (ETag از sha256، 304،
  LRU با `MEDIA_CACHE_MB`)؛ fallback دیسک فقط برای فایل‌های legacy.
- **فایل‌های public:** Next آن‌ها را با `max-age=0` می‌فرستد؛ برای فایل‌های
  کم‌تغییر هدر کش در `next.config.ts` تعریف شده است.

## ۳) قواعدی که خراب‌کردنشان باگ‌های واقعی ساخته است

1. **هیچ والدی با `transform`/`filter`/`will-change: transform` نباید دور
   `StudioBuildIntro` باشد.** هر transform روی والد، `position: fixed` لایه‌ی
   موشن را به همان والد محدود می‌کند و انیمیشن را از viewport بیرون می‌اندازد.
   `RouteTransition` و `.pt-fade` عمداً فقط `opacity` انیمیت می‌کنند.
2. **گیت موشن ورودی باید inline و همراه HTML باشد** (داخل `StudioBuildIntro`).
   آن را به `theme-init.js` یا هر فایل کش‌شدنی دیگر برنگردان؛ نسخه‌ی کهنه‌ی کش
   شده موشن را کامل خاموش می‌کند.
3. **بوت‌استرپ تم فقط تم را مدیریت می‌کند** و باید قبل از اولین paint اجرا شود.
   از نسخه ۴.۰.۱ منبع واحد `THEME_INIT_SCRIPT` در `src/lib/inline-scripts.ts`
   است و inline در `<head>` می‌آید (بدون درخواست مسدودکننده)؛ هش آن در
   `src/lib/csp.ts` هست. `public/theme-init.js` فقط برای HTMLهای کش‌شده‌ی
   قدیمی می‌ماند و با `?v=` کش‌باست می‌شود — منطقش را با نسخه‌ی inline
   یکی نگه دار و با کش طولانی سرو نکن.
4. **تصاویر هیرو نباید remount شوند.** اسلایدها با `opacity` عوض می‌شوند تا
   مرورگر هر تصویر را فقط یک‌بار دانلود کند.
5. **HTML کش‌شده نباید به فایل hashed حذف‌شده ارجاع بدهد.** بعد از هر دیپلوی،
   Purge Cache برای `/` لازم است (در `README.md` توضیح داده شده).
6. **اعداد سایت فارسی‌اند**؛ از `toFa`/`toman` در `src/lib/format.ts` استفاده کن.
7. **بدون تأیید مالک deploy/push/purge نکن.**
8. **بک‌آپ/بازیابی:** بک‌آپ پیش‌فرض ZIP کامل است (`manifest.json`،
   `database.json` بدون بایت media، `media/...`، `private/deliverables/...`،
   `README.txt`). بعد از restore،    `clearMediaCache`، `clearBrandLogoCache`،
   `invalidateSettingsCache` و revalidate مسیرها را اجرا کن و
   `ensureSeed({ skipSettings: true })` بزن. جدول‌های زنده reserve می‌مانند.
   بازیابی `.json.gz` قدیمی هم باید حفظ شود.

## ۴) دستورهای متداول

```bash
npm ci             # نصب قطعی از lockfile (نه npm install)
npm run dev        # توسعه
npm run typecheck  # tsc --noEmit
npm run lint       # eslint .
npm run build      # ساخت پروداکشن (standalone)

./deploy.sh --check   # بررسی سلامت استقرار فعلی (بدون تغییر)
./deploy.sh           # آپدیت کامل روی سرور: ۸ گام شماره‌دار + بک‌آپ + تست دود
```

- **Node:** ۲۴ LTS (`.nvmrc` و ایمیج `node:24-alpine`). حداقل `>=22` در
  `package.json#engines`.
- **آپدیت فقط از مسیر داکر:** `npm run build`/`npm run start` روی هاست پروداکشن
  اجرا نمی‌شوند؛ `deploy.sh` قبلاً همین کار را می‌کرد و با کانتینر تضاد داشت.
- **«گیر کردن در گام ۱۱»:** عددی مثل `(11/20)` شماره‌ی **لایه‌ی BuildKit**
  است، نه گام اسکریپت، و بین نسخه‌ها جابه‌جا می‌شود؛ در Dockerfile فعلی
  `#11 = npm ci` و `#14 = npm run build`. اگر کاربر گفت گیر کرده، اول
  `backups/build-*.log` و سه خط آخرش را بخواه: لایه‌ی `sha256` = شبکه‌ی
  Docker Hub (`BASE_IMAGE`)، لایه‌ی npm = رجیستری (`NPM_REGISTRY`)،
  لایه‌ی `next build` = رم/swap. جدول کامل در بخش ۴ `DEPLOY.md`.

## ۵) قبل از تحویل

- `npm ci` سپس نوع‌ها، lint و build را اجرا کن و خطاها را رفع کن (نه suppress).
- تغییرات UI را در مرورگر با viewport موبایل و دسکتاپ ببین.
- تغییرات زیرساخت را با `docker compose --progress=plain build app` و
  `docker compose up -d` روی همین ماشین تست کن، نه فقط با `npm run build`.
  (`--progress` فلگ گلوبال compose است؛ `docker compose up ... --progress`
  با `unknown flag` رد می‌شود.)
- اگر درباره‌ی نسخه گزارش می‌دهی، همان `basename "$PWD"` را بنویس.

## ۶) مستندات — یک منبع برای هر موضوع

| فایل | فقط برای |
|---|---|
| `README.md` | معرفی، قابلیت‌ها، اجرای محلی، آموزش پنل، سئو/امنیت خلاصه |
| `DEPLOY.md` | استقرار، آپدیت، بک‌آپ، بازگشت، عیب‌یابی (از جمله کندی شبکه و شمارش لایه‌ها) |
| `SECURITY.md` | وضعیت و مدل امنیتی |
| `CHANGELOG.md` | تاریخچه‌ی همه‌ی نسخه‌ها (تنها فایل تاریخچه) |
| `AGENTS.md` | همین قواعد |

- نسخه‌ی هاردکد در هیچ مستندی ننویس (لااقل به شکل «نسخه ۳.۴.۰» یا `v2.2.0`).
- فایل تاریخچه/یادداشت انتشار جدید نساز؛ همه‌چیز در `CHANGELOG.md`.
- به فایلی ارجاع بده که وجود دارد؛ اگر حذف شد، ارجاع را هم همان‌جا اصلاح کن.
