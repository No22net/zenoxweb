# چک‌لیست امنیتی ZeNOxWeb

آخرین بازبینی: نسخه‌ی جاری پروژه (نسخه = نام پوشه؛ عمداً هاردکد نشده — `AGENTS.md`).

این فایل یک **چک‌لیست زنده** است: هر مورد یا «انجام‌شده» است (با محل کد) یا
«باقی‌مانده» با دلیل. هدفش این است که در هر بازبینی بدانیم کجا ایستاده‌ایم، نه
اینکه ادعای امنیت کامل کنیم. مرجع توصیفی وضعیت: `SECURITY.md`.

---

## ۱) احراز هویت و نشست

| کنترل | وضعیت | محل / توضیح |
|---|---|---|
| هش رمز با الگوریتم کند + salt یکتا | ✅ | `src/lib/auth.ts` — scrypt با `N=65536,r=8,p=1`، قالب نسخه‌دار، ارتقای خودکار هش قدیمی در ورود |
| سقف طول رمز (۵۰۴) | ✅ | `MAX_PASSWORD_LENGTH=200`؛ جلوگیری از هزینه‌ی CPU با ورودی غول |
| پیام یکسان و زمان پاسخ یکسان برای حساب ناموجود | ✅ | `verifyDummyPassword` + پیام مشترک در `loginAction` |
| rate-limit ورود بر اساس شناسه و IP | ✅ | `src/lib/login-security.ts` (۵/۱۵دقیقه برای شناسه، ۲۰/۱۵دقیقه برای IP) |
| کوکی نشست HttpOnly + SameSite=Lax + Secure در پروداکشن | ✅ | `src/lib/auth.ts` (`setSessionCookie`) و `src/auth.ts` (Auth.js) |
| امضای HMAC-SHA256 + مقایسه‌ی زمان‌ثابت | ✅ | `createToken` / `readToken` / `safeEqual` |
| سقف ۲ دستگاه + اخراج از پنل | ✅ | `src/lib/session-control.ts`؛ سشن OAuth هم از همین مسیر ثبت می‌شود |
| چرخش شناسه‌ی نشست در ورود | ✅ | ورود رمز: `setSessionCookie`؛ گوگل: `jwt` callback اگر `sub` عوض شود `jti` تازه می‌سازد (ضد Session Fixation) |
| ورود با گوگل (OAuth) | ✅ | `src/auth.ts` + `src/app/api/auth/[...nextauth]/route.ts` |
| کلیدهای گوگل از پنل (بدون SSH) | ✅ | `site_settings.google_client_id/secret` با اولویت بر `AUTH_GOOGLE_ID/SECRET`؛ پیکربندی تنبل Auth.js کلید مؤثر را در هر درخواست می‌خواند (`src/lib/google-oauth.ts`) |
| محرمانگی راز گوگل | ✅ | تب تنظیمات فقط برای `OWNER`؛ اکشن `saveGoogleAuthAction` با `requireOwner`؛ UI فقط `hasPanelSecret` می‌گیرد و راز در HTML/API/لاگ حسابرسی نمی‌آید |
| تأیید ایمیل گوگل (`email_verified`) | ✅ | callback `signIn`؛ false = رد ورود |
| اتصال خودکار به حسابِ دارای رمز ممنوع | ✅ | قاعده‌ی سخت‌گیرانه در `signIn`؛ پیام «اول با رمز وارد شوید» |
| اتصال فقط با کوکی intent امضاشده + تطابق ایمیل + سشن فعلی | ✅ | `src/lib/oauth-intent.ts`؛ توکن ۱۰ دقیقه‌ای، httpOnly |
| یکتایی حساب ارائه‌دهنده در سطح دیتابیس | ✅ | `UNIQUE(provider, provider_account_id)` در `oauth_accounts` |
| قطع اتصال با محافظت «آخرین راه ورود» | ✅ | `unlinkOAuthAccount` در `src/lib/oauth-users.ts` |
| تعیین رمز برای حساب فقط-گوگل | ✅ | `setPasswordForOAuthAction` با OTP موبایل تاییدشده |
| شماره‌ی اجباری برای ثبت سفارش | ✅ | حساب گوگل تا تکمیل شماره به `/complete-phone` می‌رود؛ `/verify` هم چک می‌کند |
| open redirect مسدود | ✅ | `safeInternalPath` در `src/app/actions/oauth.ts` + callback `redirect` در `src/auth.ts` |
| پایه‌ی URL و `redirect_uri` قفل‌شده | ✅ | `AUTH_URL` در `docker-compose.yml` از `NEXT_PUBLIC_SITE_URL`؛ در تست کانتینر `redirect_uri=https://zenoxweb.ir/api/auth/callback/google` (بدون آن `HOSTNAME=0.0.0.0` می‌شد) |
| نشت اطلاعات در خطای گوگل | ✅ | کد دلیل کوتاه (`google_link_required` و…)؛ پیام فارسی در `/login`، بدون بازتاب ورودی |
| **Zenox ID — کد یک‌بارمصرف** | ✅ | فقط `sha256(code)` ذخیره می‌شود، TTL ۶۰ ثانیه، مصرف اتمیک `UPDATE ... WHERE client_id AND redirect_uri AND used_at IS NULL`؛ کد کلاینت دیگر قابل‌سوزاندن نیست |
| **Zenox ID — PKCE** | ✅ | فقط `S256`؛ verifier با regex `A–Za–z0–9-._~` (۴۳–۱۲۸)؛ مقایسه‌ی زمان‌ثابت |
| **Zenox ID — nonce** | ✅ | فیلد اختیاری (حداکثر ۵۱۲ نویسه، بدون کاراکتر کنترلی) در `sso_codes.nonce` ذخیره و همان در claim `nonce` وارد `id_token` می‌شود |
| **Zenox ID — redirect_uri** | ✅ | تطابق دقیق رشته‌ای با `sso_clients.redirect_uris` (از env seed می‌شود)؛ `http` فقط localhost با opt-in صریح |
| **Zenox ID — احراز کلاینت** | ✅ | راز حداقل ۳۲ کاراکتر از env، `client_secret_basic` یا `post`، مقایسه‌ی زمان‌ثابت؛ ارسال هم‌زمان دو روش رد می‌شود |
| **Zenox ID — کلاینت غیرفعال** | ✅ | `resolveAccessToken` به `sso_clients.enabled` join می‌کند؛ خاموشی کلاینت تواکن‌های قبلی را هم باطل می‌کند |
| **Zenox ID — بازبینی مجدد کاربر** | ✅ | `isUserEligibleForClient` در `/id/token`: `is_active` + نقش مجاز، نه فقط زمان authorize |
| **Zenox ID — سقف بدنه/فیلد** | ✅ | `/id/token` و `/id/logout`: حداکثر ۸KB؛ طول `code`/`redirect_uri`/`code_verifier`/`sub` محدود |
| **Zenox ID — rate limit** | ✅ | authorize ۱۲۰/دقیقه، token ۶۰/دقیقه، userinfo ۳۰۰/دقیقه، logout ۳۰/دقیقه (بر IP) |
| **Zenox ID — no-store** | ✅ | header صریح روی همه‌ی پاسخ‌های `/id/*` (علاوه بر `NEVER_PUBLIC_PREFIXES` در `proxy.ts`) |
| **Zenox ID — حسابرسی** | ✅ | `sso_audit` برای issue/deny/bad_secret/bad_pkce/user_ineligible/logout؛ IP نرمال‌شده و رکوردهای قدیمی‌تر از ۹۰ روز پاک می‌شوند |
| CSRF روی Server Actions | ✅ | محافظت داخلی Next برای Server Actions + بررسی same-origin در endpointهای حساس |
| MFA برای مالک/ادمین | ⛔ باقی‌مانده | پیشنهاد: TOTP؛ جزئیات در «کارهای بعدی» |
| کوکی `__Host-` | ⛔ باقی‌مانده (آگاهانه) | در توسعه روی HTTP کوکی رد می‌شود؛ تغییر نام در آینده نیاز به خروج همه‌ی کاربران دارد |

## ۲) مجوزدهی (Authorization)

| کنترل | وضعیت | محل |
|---|---|---|
| گاردهای نقش/مجوز روی اکشن‌ها نه فقط UI | ✅ | `requireUser/requireStaff/requireOwner/requirePermission` |
| دانلود فایل سفارش فقط مالک سفارش یا ادمین با مجوز `orders` | ✅ | `src/app/(site)/account/orders/[id]/download/route.ts` |
| آپلود فایل تحویل فقط با مجوز `orders` | ✅ | `src/app/api/admin/deliverable-upload/route.ts` |
| آپلود تصویر فقط کارکنان | ✅ | `src/app/api/upload/route.ts` (`requireStaff`) |
| محافظت از حذف/غیرفعال‌سازی آخرین OWNER | ✅ | `src/lib/owner-guard.ts` |
| جداسازی داده‌ی مشتری در صفحات حساب | ✅ | همه‌ی کوئری‌ها با `customerId = user.id` |
| مجوز اتصال/قطع گوگل فقط برای صاحب نشست | ✅ | `getCurrentUser` در اکشن‌ها + intent token |
| پروفایل فقط برای صاحب نشست و بدون پذیرش id از فرم | ✅ (نسخه ۳.۷) | `src/app/actions/profile.ts` — `requireSupportAgent` + `eq(users.id, me.id)` |
| نویسنده‌ی مقاله فقط از حساب دارای مجوز `blog` | ✅ (نسخه ۳.۷) | `savePostAction` — فیلد متنی نویسنده حذف شد؛ `author_id` سمت سرور تعیین می‌شود |
| امتیاز انتشار مقاله بدون تکرار (idempotent) | ✅ (نسخه ۳.۷) | claim اتمیک `points_awarded_at IS NULL` + درج لاگ در همان تراکنش |

## ۳) تزریق و XSS

| کنترل | وضعیت | محل |
|---|---|---|
| کوئری‌ها با ORM پارامتری (drizzle) | ✅ | همه‌ی کوئری‌ها؛ هیچ SQL رشته‌ای با ورودی کاربر |
| اسکیپ خودکار React | ✅ | تمام متن‌های پویا با `{}` |
| متن بلند حقوقی بدون HTML خام | ✅ | `src/components/LegalBody.tsx` — بدون `dangerouslySetInnerHTML` |
| HTML سفارشی فقط مالک (لوگو/اینماد) | ⚠️ محدودیت شناخته‌شده | `logoHtml`/`enamadHtml` طبق تصمیم محصول؛ تنها OWNER می‌تواند ذخیره کند و در CSP سخت اجرا نمی‌شود |
| گرامر متن مقاله بدون HTML خام | ✅ | `src/components/blog/InlineText.tsx` (React element، بدون innerHTML) |
| بدون `eval` / `new Function` / `child_process` | ✅ | بازبینی grep — موردی یافت نشد |
| JSON-LD فقط از داده‌ی کنترل‌شده | ✅ | `JSON.stringify` روی تنظیمات/محتوای ادمین |

## ۴) فایل و آپلود

| کنترل | وضعیت | محل |
|---|---|---|
| اعتبارسنجی نوع واقعی (magic bytes) | ✅ | `src/lib/media.ts` + `/api/upload` |
| رد فایل وقتی MIME اعلامی با محتوا نمی‌خواند | ✅ | `/api/upload` |
| تبدیل به WebP و حذف EXIF | ✅ | `src/lib/image.ts` (sharp) |
| نام فایل تصادفی UUID | ✅ | `/api/upload` |
| سرو با Content-Type واقعی | ✅ | `src/app/uploads/[...path]/route.ts` + `/api/media/logo/[name]` |
| ضد path traversal در `/uploads` و لوگو | ✅ | الگوی نام امن؛ فقط یک/دو سگمنت |
| فایل تحویل خارج از `public/` | ✅ | `private/deliverables` + مسیر دانلود احراز‌هویت‌شده |
| سقف حجم آپلود تصویر | ✅ | ۱۰MB (`MAX_UPLOAD_BYTES`) |
| آواتار پروفایل فقط از `/uploads` محلی و بدون URL بیرونی | ✅ (نسخه ۳.۷) | `updateStaffProfileAction` + `safeUploadFileName`؛ سقف فرم ۵MB |
| سقف حجم فایل تحویل | ✅ | ۵۰۰MB (هدر + خود فایل) |
| سرو PDF قرارداد از مسیر عمومی با نام تصادفی | ✅ | توکن/نام غیرقابل‌حدس؛ صفحه‌ی قرارداد noindex |

## ۵) هدرها، CSP و کش

| کنترل | وضعیت | محل |
|---|---|---|
| HSTS (preload) + nosniff + X-Frame-Options + Referrer-Policy + Permissions-Policy | ✅ | `next.config.ts` |
| COOP + CORP same-site + X-Permitted-Cross-Domain-Policies | ✅ | `next.config.ts` |
| CSP دوحالته: nonce برای مسیرهای پویا، hash اسکریپت‌های خودمان | ✅ | `src/lib/csp.ts` + `src/proxy.ts` |
| مسیرهای ورود/OAuth هم در حالت سخت CSP | ✅ | `/auth`, `/complete-phone`, `/verify`, `/login`, `/register`, `/forgot-password` در `STRICT_CSP_PREFIXES` |
| HTML عمومی فقط برای مهمان کش می‌شود؛ کاربر لاگین‌شده no-store | ✅ | `src/proxy.ts` |
| `X-Robots-Tag: noindex` روی مسیرهای خصوصی | ✅ | `next.config.ts` (شامل login/register/verify/auth) |
| کش طولانی assets بدون هش با SWR | ✅ | `next.config.ts` |

## ۶) ورودی‌های عمومی و سوءاستفاده‌ی منابع

| کنترل | وضعیت | محل |
|---|---|---|
| rate-limit گزارش خطای کلاینت | ✅ | `src/app/api/errors/report/route.ts` — limiter مشترک ۳۰/دقیقه/IP (limiter اختصاصی و خواندن اولین XFF حذف شد) |
| زنجیره‌ی اعتماد IP | ✅ | `src/lib/rate-limit.ts` — `TRUSTED_PROXY` (`arvancloud` پیش‌فرض / `nginx` / `cloudflare` / `none`)، هدر `ar-real-ip` اولویت اول، آخرین XFF نه اولین، اعتبارسنجی شکل IP؛ مصرف‌کننده‌ها: ورود/OTP/SSO/آمار/گزارش خطا/نشست‌ها/حسابرسی SSO/تایید قرارداد |
| same-origin فقط با دامنه‌های پیکربندی‌شده | ✅ | `src/lib/request-guard.ts` — allowlist از `NEXT_PUBLIC_SITE_URL`/`AUTH_URL`/`ALLOWED_ORIGIN_HOSTS` + نسخه‌ی `www` هر دامنه + loopback؛ `Host`/`X-Forwarded-Host` حذف شد |
| سقف beacon و شناسه‌ی بازدیدکننده | ✅ | `src/app/api/track/route.ts` — الگوی `visitorId`، سقف ۲۰ beacon تازه/ساعت/IP، پاکسازی beaconهای قدیمی‌تر از ۲ روز |
| same-origin برای گزارش خطا | ✅ (نسخه ۳.۶) | همان فایل: مقایسه‌ی host با Origin/Referer |
| سقف ۱۶KB برای بدنه‌ی گزارش خطا | ✅ (نسخه ۳.۶) | همان فایل |
| OTP: کد تصادفی، ذخیره‌ی HMAC، انقضا، سقف تلاش، محدودیت ارسال | ✅ | `src/lib/otp.ts` |
| سقف ارسال OTP بر IP (۴۰/ساعت) در همه‌ی مسیرها | ✅ | `ipOtpQuotaOk` در `src/lib/otp.ts` + `checkRateLimit` |
| محدودیت ارسال OTP تکمیل موبایل | ✅ | `completePhoneAction`/`requestPhoneCompletionAction` |
| کال‌بک پرداخت: درگاه/مبلغ/شناسه از تراکنش، نه query | ✅ | `verifyPayment` در `src/lib/payment/index.ts`؛ فعال‌بودن درگاه چک می‌شود و تراکنش فقط با `tx`/`Authority`/`Token` منطبق انتخاب می‌شود (fallback «تنها تراکنش در انتظار» حذف شد) |
| اعتبارسنجی محتوای ZIP (امضای PK) | ✅ | `deliverable-upload` و `customer-project-upload` |
| فرار از تگ JSON-LD (XSS) | ✅ | `jsonLdHtml` در `src/lib/seo.ts` |
| پاک‌سازی HTML مالک (لوگو/اینماد) | ✅ | `src/lib/sanitize-html.ts` در Footer/Navbar/Admin layout |
| بک‌آپ رمزشده (AES-256-GCM) + عدم لو رفتن خطای خام | ✅ | `src/lib/backup-crypto.ts`، `backup-download/route.ts` |
| عدم ارسال شیء کامل `settings` به کامپوننت کلاینتی | ✅ | `src/app/admin/settings/page.tsx` فقط `logoHtml`/`enamadHtml` را به `EmbedHtmlSection` می‌دهد |
| فیلدهای فرم‌ها با اعتبارسنجی سمت سرور | ✅ | همه‌ی اکشن‌ها؛ ورودی نامعتبر = پیام فارسی، بدون ۵۰۰ |
| سقف بدنه‌ی Server Actions | ✅ | `bodySizeLimit: 10mb` (فقط فرم‌های عادی؛ آپلود از Route Handler) |
| endpoint داخلی تازه‌سازی ISR فقط با توکن | ✅ | `src/app/api/internal/revalidate-public/route.ts` — چک IP + هدر `x-internal-token` با HMAC مشتق‌شده از `AUTH_SECRET` (`src/lib/internal-revalidate-token.ts`)؛ `instrumentation.ts` و `deploy.sh` همان هدر را می‌فرستند |

## ۷) رازها و پیکربندی

| کنترل | وضعیت | محل |
|---|---|---|
| `AUTH_SECRET` الزامی در پروداکشن | ✅ | `src/lib/auth.ts` — نبود/ضعف = بالا نیامدن سرویس |
| `.env.example` بدون راز واقعی | ✅ | فقط `CHANGE_ME_*` |
| رد مقادیر جای‌نگهدار در استقرار | ✅ | `deploy.sh` |
| کلید گوگل: پنل با اولویت، env به‌عنوان fallback | ✅ | `site_settings.google_client_id/secret` (فقط OWNER) → `AUTH_GOOGLE_ID` / `AUTH_GOOGLE_SECRET`؛ راز هرگز به کلاینت/لاگ نمی‌رود |
| همگام‌سازی کلیدهای `.env` بدون کپی مقدار رازها | ✅ (نسخه ۳.۷) | فقط کلیدهای گم‌شده با مقدار خالی/پیش‌فرض غیرحساس؛ هیچ مقدار `.env` به `.env.example` منتقل نشد |
| `.env` و بک‌آپ‌ها از Git و Docker خارج‌اند | ✅ (نسخه ۳.۷) | `.dockerignore` (`.env*`) + `.gitignore` تازه (`.env*`، `backups/`، `public/uploads/`) |
| دسترسی دیتابیس فقط داخلی + کاربر غیرروت کانتینر | ✅ | `docker-compose.yml` / `Dockerfile` |
| زنجیره‌ی اعتماد پراکسی | ✅ | `TRUSTED_PROXY` در `docker-compose.yml` و `.env.example`؛ پیش‌فرض `arvancloud` مطابق توپولوژی ArvanCloud → 1Panel؛ مقدار اشتباه = سقف روی IP لبه‌ی CDN |
| لاگ نکردن رمز/توکن | ✅ | بازبینی: فقط پیام خطا و شناسه‌ی غیرحساس لاگ می‌شود |
| چرخش دوره‌ای رازها | ⛔ باقی‌مانده (عملیاتی) | پیشنهاد: تقویم چرخش + مستندسازی در `DEPLOY.md` |

## ۸) پایش، خطا و پاسخ‌گویی

| کنترل | وضعیت | محل |
|---|---|---|
| ثبت خطا با context و بدون نمایش stack به کاربر | ✅ | `src/lib/error-reporter.ts` + `error.tsx` |
| اعلان امنیتی تلگرام (ورود/تغییر رمز/اخراج سشن) | ✅ | `src/lib/security-alerts.ts` |
| لاگ حسابرسی عملیات ادمین | ✅ | `admin_audit_logs` — شامل `BLOG_PUBLISHED` و `STAFF_PROFILE_UPDATED` |
| هشدار ورود از IP/دستگاه تازه | ⛔ باقی‌مانده | نیاز به سابقه‌ی IP/دستگاه و مقایسه در ورود |
| مانیتورینگ آپتایم مستقل | ⛔ باقی‌مانده (عملیاتی) | پیشنهاد: سرویس پایش خارجی روی `/` و `/api/health` |

---

## کارهای بعدی (به ترتیب اثر)

1. **TOTP برای OWNER/ADMIN** — بزرگ‌ترین شکاف باقی‌مانده؛ حتی با رمز لو رفته، ورود پنل امن می‌ماند. پیاده‌سازی با `otplib` یا WebAuthn.
2. **هشدار ورود از دستگاه تازه** — مقایسه‌ی IP/UA با سشن‌های قبلی و ارسال هشدار (زیرساخت `security-alerts` آماده است).
3. **rate-limit توزیع‌شده** — شمارنده‌ی درون‌حافظه‌ای `/api/errors/report` با چند اینستنس دقیق نیست؛ در صورت scale، Redis یا جدول دیتابیس.
4. **CSP بدون `unsafe-inline` برای صفحات عمومی** — فقط اگر کش HTML عمومی کنار گذاشته شود (توضیح در `SECURITY.md`).
5. **`__Host-` برای کوکی نشست** — با خروج برنامه‌ریزی‌شده‌ی همه‌ی کاربران و فقط روی HTTPS.
6. **بررسی دوره‌ای وابستگی‌ها** — `npm audit --omit=dev` در هر انتشار (در `deploy.sh`/CI).
7. **تست بازیابی دوره‌ای بک‌آپ** — بک‌آپ رمزنگاری‌شده با `BACKUP_ENCRYPTION_KEY` آماده است؛ تست بازیابی روی محیط جدا لازم است.

> هر تغییر امنیتی جدید باید همین‌جا و در `CHANGELOG.md` ثبت شود؛ چک‌لیست بدون
> به‌روزرسانی، خودش یک ریسک است.
