# راهنمای استقرار و آپدیت ZeNOxWeb

نسخه‌ی نمایشی سایت = **نام پوشه‌ی پروژه** (`basename $PWD`). هیچ‌جا نسخه را دستی
ننویسید؛ `deploy.sh` خودش آن را در `.env` همگام می‌کند.

این بسته شامل **کد منبع** است، نه ایمیج آماده. روی سرور باید Docker و
Docker Compose v2 نصب باشد و ساخت از همین سورس انجام شود.

> اگر از نسخه‌های ۳.۰ تا ۳.۴ می‌آیید، هیچ کار دستی لازم نیست: نه مهاجرت دستی، نه
> تغییر `.env`، نه پاک‌کردن ولوم‌ها. ساختار دیتابیس هنگام بوت خودکار و
> idempotent ساخته می‌شود.

---

## ۱) پیش‌نیازها

| مورد | حداقل | چرا |
|---|---|---|
| Docker Engine | 24+ | بیلد BuildKit و `--progress=plain` |
| Docker Compose | v2 | `docker compose` (نه `docker-compose`) |
| RAM + swap | **۲GB مجموع** (پیشنهادی ۴GB+) | `next build` روی رم کمتر در swap گیر می‌کند؛ از ۸GB به بالا swap لازم نیست |
| فضای دیسک | ۵GB آزاد | ایمیج + کش بیلد + بک‌آپ‌های دیتابیس |

Node.js روی هاست **لازم نیست** (همه‌چیز داخل کانتینر است)؛ نسخه‌ی Node فقط برای
توسعه‌ی محلی ۲۴ است (`.nvmrc`).

اگر رم سرور ۱GB است، قبل از اولین بیلد swap بسازید:

```bash
sudo fallocate -l 2G /swapfile && sudo chmod 600 /swapfile
sudo mkswap /swapfile && sudo swapon /swapfile
echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab
```

اگر رم سرور ۸GB یا بیشتر است، swap لازم نیست: `deploy.sh` خودش سقف heap بیلد را
تا ۸GB بالا می‌برد و رم آزاد را به بیلد می‌دهد.

---

## ۲) نصب اولیه

```bash
cd /opt/zenox-web          # مسیر واقعی پروژه روی سرور
./deploy.sh
```

در نصب اولیه لازم نیست `.env` را دستی بسازید: اسکریپت آن را از `.env.example`
کپی می‌کند و `AUTH_SECRET` و `POSTGRES_PASSWORD` را با `openssl rand -hex 32`
پر می‌کند. بعد از این، **از `.env` نسخه‌ی پشتیبان بگیرید** — رمز دیتابیس داخل
همان ولوم ساخته می‌شود و گم‌شدنش یعنی از دست دادن دسترسی.

اگر داده‌ی `OWNER_*` یا `NEXT_PUBLIC_SITE_URL` می‌خواهید، همان اول در `.env`
بگذارید (بقیه اختیاری‌اند و در `.env.example` توضیح دارند).

> اگر `.env` نیست ولی ولوم `pgdata` از قبل هست، اسکریپت عمداً متوقف می‌شود:
> ساخت رمز تازه باعث می‌شود app به دیتابیس موجود وصل نشود.

اسکریپت خودش `.env` را بررسی می‌کند، ایمیج را می‌سازد، دیتابیس را بالا می‌آورد،
منتظر `healthy` می‌ماند و تست دود می‌گیرد. اگر راز ضعیف یا جای‌نگهدار باشد،
**قبل از هر تغییری** متوقف می‌شود. سقف heap مرحله‌ی build را هم خودکار از
روی مجموع رم و swap انتخاب می‌کند (۱۵۳۶ تا ۸۱۹۲MB)؛ روی سرور پررم دیگر لازم
نیست قبل از آپدیت `NODE_HEAP_MB` را دستی تنظیم کنید و swap هم فقط برای
سرورهای کم‌رم است.

> `.env.example` عمداً هیچ راز واقعی ندارد. اگر روزی همین ریپو را عمومی کردید،
> اول مطمئن شوید `.env` واقعی هرگز کامیت نشده است.

پس از بالا آمدن، در 1Panel → **وب‌سایت‌ها** → وب‌سایت جدید از نوع
**Reverse Proxy** با مقصد `http://127.0.0.1:3000` بسازید و از همان صفحه SSL
(Let's Encrypt) را فعال کنید. برای آپلود فایل حجیم، max body size پروکسی را
حداقل `20m` بگذارید.

### زنجیره‌ی اعتماد IP و دامنه‌های مجاز

بعد از ساخت Reverse Proxy، این دو متغیر `.env` را با توپولوژی واقعی هماهنگ
کنید. هر دو اختیاری‌اند (پیش‌فرض در `docker-compose.yml` هست)، ولی مقدار
اشتباه اولی سقف ورود/OTP را روی IP مشترک لبه حساب می‌کند و دومی می‌تواند
درخواست‌های same-origin را روی دامنه‌های دیگر ۴۰۳ کند:

| متغیر | پیش‌فرض | چه‌وقت عوض شود |
|---|---|---|
| `TRUSTED_PROXY` | `arvancloud` | CDN را حذف کردید → `nginx` · رفتید پشت کلادفلر → `cloudflare` · بدون هیچ پراکسی → `none` |
| `ALLOWED_ORIGIN_HOSTS` | خالی | دامنه‌ی دیگری (قدیمی/کوتاه) هم به همین سایت می‌رسد → با کاما بنویسید |

```bash
# وضعیت فعلی (ArvanCloud → 1Panel) همان پیش‌فرض است و نیازی به تغییر ندارد:
grep -E '^(TRUSTED_PROXY|ALLOWED_ORIGIN_HOSTS)=' .env

# دامنه‌ی اضافی: دامنه‌ی اصلی و نسخه‌ی www آن خودکار مجازند
sed -i 's|^# ALLOWED_ORIGIN_HOSTS=.*|ALLOWED_ORIGIN_HOSTS=old-domain.ir|' .env
```

هر دو متغیر runtime هستند؛ بعد از تغییر فقط `docker compose up -d` لازم است
(بیلد لازم نیست).

**تأیید عملی:** یک ورود انجام دهید و IP ثبت‌شده را در `/admin/sessions` ببینید.
اگر IP خودتان بود زنجیره درست است؛ اگر IP لبه (آروان) بود، `TRUSTED_PROXY` با
توپولوژی نمی‌خواند.

---

## ۳) آپدیت سایت (مسیر رسمی)

```bash
cd /opt/zenox-web
# کد جدید را جایگزین کنید؛ .env سرور دست‌نخورده می‌ماند
./deploy.sh
```

> **مهم:** اسکریپت را با `sh ./deploy.sh` اجرا نکنید. اگر هم اجرا کنید، خودش
> با bash دوباره اجرا می‌شود؛ ولی روش رسمی `./deploy.sh` (یا `bash ./deploy.sh`)
> است. اجرا با `sh` قبلاً خطاهای `[[: not found` و `Bad substitution` می‌داد و
> پایشگر بیلد بی‌صدا می‌مرد؛ در نتیجه بیلد سالم هم «گیرکرده» دیده می‌شد.
>
> مرحله‌ی `Running TypeScript` در بیلد Next روی سرور کم‌رم می‌تواند ۱ تا ۳ دقیقه
> طول بکشد. هر ۲۰ ثانیه خط `⏱ ...` چاپ می‌شود؛ اگر ۳ دقیقه هیچ بایت تازه‌ای در
> `backups/build-*.log` نیامد، طبق هشدار preflight رم/swap را بررسی کنید.

`deploy.sh` هشت گام شماره‌دار دارد و یا کامل سبز می‌شود یا با پیام روشن می‌شکند:

| گام | چه می‌کند |
|---|---|
| `[1/8]` | preflight: Docker، `.env`، قدرت رازها، دیسک، رم/swap |
| `[2/8]` | همگام‌سازی نسخه با نام پوشه |
| `[3/8]` | بک‌آپ دیتابیس در `backups/db-*.dump` (همه‌ی جدول‌ها، شامل `content_revisions`) |
| `[4/8]` | بیلد ایمیج با `--progress=plain`، پایش هر ۲۰s، timeout و لاگ در `backups/build-*.log` |
| `[5/8]` | بالا آوردن app (ولوم‌ها و دیتابیس دست‌نخورده) + انتظار healthy + بررسی وجود جدول `content_revisions` |
| `[6/8]` | تست دود: صفحات اصلی و `/ideas`، ۴۰۴ واقعی، ریدایرکت ۳۰۸، و ۲۰۰/۳۰۷ سالم برای `/admin/seo`، `/admin/audit`، `/admin/backup` |
| `[7/8]` | تازه‌سازی صفحات ایستا + گزارش به پنل کنترل (اگر از پنل trigger شده باشد) |
| `[8/8]` | خلاصه: نسخه، وضعیت، مسیر لاگ‌ها |

حالت‌های دیگر:

```bash
./deploy.sh --check        # فقط preflight + تست دود، بدون هیچ تغییری
./deploy.sh --no-build     # بالا آوردن ایمیج موجود
./deploy.sh --skip-backup  # بدون بک‌آپ (اجرای آزمایشی)
BUILD_TIMEOUT=3600 ./deploy.sh   # سقف بیلد بیشتر برای سرور کند
NODE_HEAP_MB=8192 ./deploy.sh    # اختیاری؛ مقدار دستی بر انتخاب خودکار مقدم است
```

> `--check` اگر یکی از مسیرهای تست دود ۲۰۰ نباشد با کد ۱ خارج می‌شود؛ برای
> استفاده در اسکریپت/CI امن است.

> **فقط از `./deploy.sh` استفاده کنید.** `docker compose up -d --build`
> preflight رم/swap، بک‌آپ، timeout، پایش زنده و تست دود را دور می‌زند؛ همان
> دستوری بود که بیلد را در مرحله‌ی `Running TypeScript` بی‌نهایت نشان می‌داد.

اگر خواستید بدون بک‌آپ و فقط برای تست، همان بیلد را با heap کنترل‌شده اجرا کنید:

```bash
# فقط برای عیب‌یابی؛ مسیر رسمی آپدیت ./deploy.sh است
NODE_HEAP_MB=8192 docker compose --progress=plain build app   # سرور پررم
# NODE_HEAP_MB=1536 docker compose --progress=plain build app # سرور کم‌رم
docker compose up -d --no-deps app
```

ایمیج پایه از قبل به آینه‌ی سریع تنظیم شده است (بخش ۴)؛ npm پیش‌فرض از
رجیستری رسمی می‌آید و نصب خودش retry/fallback دارد. برگشت ایمیج پایه به
Docker Hub:

```bash
BASE_IMAGE=node:24-alpine docker compose up -d --build
```

**هرگز برای آپدیت `docker compose down -v` اجرا نکنید** — ولوم دیتابیس و
فایل‌های آپلودی پاک می‌شوند.

دو نکته‌ی عملی که در آپدیت‌ها تکرار می‌شوند:

- **جدول‌های دیتابیس دستی ساخته نمی‌شوند.** مهاجرت‌های افزایشی
  (`src/lib/migrate.ts`) هنگام بالا آمدن اپ اجرا می‌شوند؛ جدول‌های تازه مثل
  `content_revisions` خودکار ساخته و ایندکس می‌شوند. گام `[5/8]` وجود همین
  جدول را چک می‌کند و اگر نبود هشدار می‌دهد.
- **۴۰۳ روی `docker/dockerfile:1`:** اگر بیلد با
  `unexpected status from HEAD request ... docker/dockerfile:1: 403 Forbidden`
  شکست خورد، مشکل دسترسی شبکه به Docker Hub برای همان `# syntax` است، نه کد.
  راه‌حل موقت: کپی `Dockerfile` بدون خط اول (`# syntax=docker/dockerfile:1`) و
  یک فایل override:

  ```bash
  tail -n +2 Dockerfile > Dockerfile.nosyntax
  printf 'services:\n  app:\n    build:\n      dockerfile: Dockerfile.nosyntax\n' > compose.nosyntax.yml
  docker compose -f docker-compose.yml -f compose.nosyntax.yml --progress=plain build app
  ```

  بعد از بیلد موفق هر دو فایل موقت را پاک کنید (`rm Dockerfile.nosyntax
  compose.nosyntax.yml`).

---

## ۴) عیب‌یابی: «آپدیت روی یک لایه گیر می‌کند»

### اول از همه: `(11/20)` عدد گام نیست

BuildKit در تیتر خود **تعداد لایه‌ها** را می‌شمارد، نه مرحله‌های اسکریپت.
در Dockerfile فعلی این نگاشت برقرار است:

| لایه | کار | اگر این‌جا متوقف شد |
|---|---|---|
| `#8`–`#9` | دانلود ایمیج پایه `node:24-alpine` | شبکه به Docker Hub کند → آینه (زیر) |
| `#11` | `npm ci` | رجیستری/شبکه‌ی npm قطع → retry خودکار؛ اگر `NPM_REGISTRY` ست شده باشد، fallback به رجیستری رسمی. اگر ادامه داشت شبکه/پروکسی را ببینید |
| `#14` | `npm run build` | رم/swap یا پردازنده |
| `#15` | کپی `instrumentation.js` | دیسک پر |

چرا این را می‌گوییم؟ در یک لاگ واقعی از سرور، کشیدن همان لایهٔ ۵۷MB ای
`node:24-alpine` **۵۷۸ ثانیه** و `npm ci` **۵۶۸ ثانیه** طول کشید (≈۱۰۰KB/s) و
بیلد «گیر کرده» به نظر می‌رسید، در حالی که فقط شبکه کند بود.

### ۱) اول ببینید بیلد زنده است یا نه

`./deploy.sh` از این نسخه هر ۲۰ ثانیه یک خط وضعیت چاپ می‌کند:

```
  ⏱ 420s · لاگ 5KB · 3s بی‌تغییر | #11 added 485 packages in 19s
  ! سه دقیقه بدون یک بایت تازه. اگر آخرین خط دانلود sha256 است، …
```

- **زمان بالا می‌رود و حجم لاگ هم تغییر می‌کند** → بیلد سالم است، فقط کند.
- **«بی‌تغییر» از ۱۸۰ ثانیه گذشت** → همان هشدار می‌آید و باید شبکه/رم را دید.

اگر دستی `docker compose up -d --build` زده‌اید، همان کار را با اسکریپت انجام
دهید؛ نسخه‌ی دستی هیچ پایشی ندارد.

### ۲) شبکه‌ی کند به Docker Hub (شایع‌ترین علت روی سرورهای ایران)

**این پروژه از قبل همین را انجام می‌دهد:** در `docker-compose.yml` پیش‌فرض
`BASE_IMAGE` روی آینه‌ی `docker.arvancloud.ir` است، پس دانلود ۵۷MB ایمیج پایه
بدون هیچ تنظیمی سریع است (لاگ واقعی: ۵۷۸s از Docker Hub → ۰.۱s از آینه).

> **آینه‌ی npm عمداً پیش‌فرض نیست.** در همان لاگ سرور، `npm ci` از
> `registry.npmmirror.com` بعد از ۴۹۸ ثانیه با `ECONNRESET` روی `eslint`
> شکست، در حالی که آینه‌ی داکر سالم بود. حالا npm از رجیستری رسمی می‌آید،
> نصب ۵ بار retry دارد و اگر آینه‌ی اختیاری‌ای بشکند، خودِ لایه با رجیستری
> رسمی دوباره تلاش می‌کند. اگر خودِ رجیستری رسمی هم شکست بخورد، لایه **فوراً**
> با پیام روشن می‌ایستد (به‌جای دوبار تلاش یکسان) تا شبکه/پروکسی را ببینید.
> برای آینه‌ی npm (در `.env`): `NPM_REGISTRY=https://mirror.example.com`.

اگر می‌خواهید آینه در سطح خود داکر باشد (برای ایمیج‌های
دیگر هم مفید است)، روی سرور با root:

```bash
sudo tee /etc/docker/daemon.json >/dev/null <<'EOF'
{
  "registry-mirrors": ["https://docker.arvancloud.ir"]
}
EOF
sudo systemctl restart docker
# تست: دانلود ایمیج پایه باید چند برابر سریع‌تر شود
time docker pull node:24-alpine
```

اگر از قبل `daemon.json` دارید، فقط کلید `registry-mirrors` را به آن اضافه
کنید (فایل را بازنویسی نکنید). بعد از ری‌استارت داکر، آپدیت‌های در جریان را
یک بار دیگر اجرا کنید.

**تغییر یا بازگشت (پروژه‌ای، بدون دست‌زدن به داکر):** `BASE_IMAGE` پیش‌فرض
`docker-compose.yml` است و اگر در `.env` ننوشته باشید هم اعمال می‌شود. برای
بازگشت به Docker Hub، در `.env` سرور بگذارید:

```bash
BASE_IMAGE=node:24-alpine
```

یا فقط برای همان یک اجرا:

```bash
BASE_IMAGE=node:24-alpine docker compose up -d --build
```

> آینه‌ها می‌توانند از دسترس خارج شوند؛ اگر یکی جواب نداد، همین خط بازگشت را
> بزنید. اگر خودتان آینه‌ی npm دادید و وسط نصب قطع شد، صریحاً رجیستری رسمی را
> بدهید: `NPM_REGISTRY=https://registry.npmjs.org docker compose up -d --build`.

### ۳) اگر شبکه‌ی سرور اصلاً قابل تعمیر نیست: بیلد روی سیستم خودتان

```bash
# روی سیستم محلی (اینترنت سریع)
docker compose build app
docker save zenoxweb-app:latest | gzip -1 | ssh root@SERVER "gunzip | docker load"
# روی سرور
cd ZeNOxWeb && docker compose up -d --no-deps app
```

نام ایمیج را با `docker images | grep app` ببینید. این روش برای سرورهایی که
دسترسی‌شان به Docker Hub خیلی کند/مسدود است، سریع‌ترین راه است.

### ۴) کمبود رم (وقتی لایه‌ی `npm run build` گیر می‌کند)

نشانه‌اش خروج با کد `137` یا سکوت طولانی در `#14` است:

```bash
free -m                      # مجموع Mem + Swap باید ≥ ۲۰۰۰ باشد (پیشنهاد: ۴GB+)
dmesg | grep -i "killed process"   # اگر node را دید، قطعاً OOM است
```

راه‌حل: `./deploy.sh` خودش heap را بر اساس رم+swap انتخاب می‌کند (تا ۸۱۹۲MB
روی سرور پررم). اگر سرور رم آزاد دارد، سقف بالاتری بدهید:
`NODE_HEAP_MB=8192 ./deploy.sh`. اگر رم کم است، swap (بخش ۱) را اضافه کنید.

> **تله‌ی سطر پین‌شده در `.env`:** اگر زمانی `NODE_HEAP_MB=3072` (یا هر عدد
> دیگری) را دستی در `.env` گذاشته‌اید، پاکش کنید. `./deploy.sh` مقدار خودکار
> را export می‌کند و بر `.env` مقدم است، ولی بیلد دستی با `docker compose`
> همان پین را می‌گیرد — کمتر از ظرفیت سرور یعنی بیلد کندتر، و بیشتر از
> رم+swap یعنی همان قفل‌شدن. `deploy.sh` در preflight هر دو حالت را هشدار
> می‌دهد. (نسخه‌های قدیمی `.env.example` این سطر را فعال داشتند؛ حالا کامنت
> است.) روی سرور پررم `NODE_HEAP_MB=8192 ./deploy.sh` هم مجاز است؛ روی سرور
> کم‌رم این کار حالت را بدتر می‌کند.

امضای دقیق این حالت: `Compiled successfully` چاپ می‌شود و بعد در
`Running TypeScript ...` دقیقه‌ها هیچ خط تازه‌ای نمی‌آید (بدون کد ۱۳۷).
`tsc` تک‌رشته‌ای است؛ وقتی heap بزرگ‌تر از رم واقعی باشد وارد swap-thrash
می‌شود و «قفل‌شده» به نظر می‌رسد، در حالی که فقط خیلی کند است. همین سناریو
وقتی پیش می‌آید که مستقیم `docker compose up -d --build` بزنید: آن مسیر
تشخیص خودکار رم/swap ندارد و از پیش‌فرض `NODE_HEAP_MB` داخل
`docker-compose.yml` (۴۰۹۶) استفاده می‌کند. پس یا مسیر رسمی را بروید،
یا برای همان یک اجرا سقف مناسب بدهید:

```bash
NODE_HEAP_MB=8192 docker compose up -d --build   # سرور پررم
NODE_HEAP_MB=1536 docker compose up -d --build   # سرور کم‌رم
```

### ۵) بقیهٔ کارها

1. **لاگ واقعی را ببینید** (بدون `--progress=plain` فقط یک spinner می‌بینید):

   ```bash
   docker compose --progress=plain build app 2>&1 | tee backups/build-manual.log
   tail -f backups/build-manual.log
   ```

2. **فضای دیسک / کش بیلد**:

   ```bash
   df -h .
   docker builder prune -f      # کش بیلد قدیمی
   docker image prune -f        # ایمیج‌های بی‌استفاده
   ```

3. **کش بیلد**: `npm ci` با `--mount=type=cache` اجرا می‌شود؛ بار دوم از کش
   خوانده می‌شود. اگر با `BASE_IMAGE`/`NPM_REGISTRY` بازی کردید، یک بار کش
   عوض می‌شود و بیلد بعدی دوباره سریع است.

4. اگر بیلد سالم شد ولی سرویس healthy نشد: `docker compose logs app --tail 100`
   — معمولاً `AUTH_SECRET` نامعتبر یا دیتابیس بالا نیامده.

---

## ۵) بازگشت به نسخه‌ی قبل

```bash
# کد نسخه‌ی قبلی را برگردانید، سپس:
docker compose build app && docker compose up -d --no-deps app
```

اگر دیتابیس هم باید برگردد (به‌ندرت لازم است، چون مهاجرت‌ها افزایشی‌اند):

```bash
docker compose exec -T postgres sh -c \
  'pg_restore -U "$POSTGRES_USER" -d "$POSTGRES_DB" --clean --if-exists' \
  < backups/db-YYYY-MM-DD-HHMMSS.dump
```

---

## ۶) بعد از هر استقرار، این‌ها را چک کنید

```bash
curl -s http://127.0.0.1:3000/api/health            # {"ok":true}
docker compose logs app | grep -E "ISR revalidate|backfill"
# انتظار: [boot] ISR revalidate: {"ok":true,...}
#        [analytics] backfill completed: N days aggregated
# اگر این دو خط نبود، instrumentation اجرا نشده — گزارش کنید.
```

لوگو باید با Content-Type واقعی سرو شود (نه JPEG برای PNG):

```bash
LOGO=$(curl -s http://127.0.0.1:3000/ | grep -o 'api/media/logo/[^"]*' | head -1 | cut -d/ -f4-)
curl -s -o /dev/null -D - "http://127.0.0.1:3000/api/media/logo/$LOGO" | grep -i content-type
```

بررسی سریع چشمی:

- **تم:** دکمه‌ی روشن/تاریک باید آیکون خورشید/ماه نشان بدهد (نه متن خام).
- **موشن:** `https://zenoxweb.ir/?motion=1` یک‌بار پخش می‌شود و در برگشت به خانه
  تکرار نمی‌شود؛ `?motion=0` خاموشش می‌کند.
- **پنل:** `/admin` — سایدبار و محتوا اسکرول مستقل دارند.

---

## ۷) چرخش رمز دیتابیس (اختیاری ولی توصیه‌شده)

رمز دیتابیس همراه ولوم `pgdata` ساخته می‌شود؛ عوض‌کردن فقط `.env` باعث می‌شود
app دیگر نتواند وصل شود. ترتیب درست:

```bash
NEW=$(openssl rand -hex 16)

# ۱) رمز نقش دیتابیس را داخل خود دیتابیس عوض کنید
docker compose exec -T postgres psql -U postgres -c \
  "ALTER ROLE postgres WITH PASSWORD '$NEW';"

# ۲) همان مقدار را در .env بگذارید
sed -i "s|^POSTGRES_PASSWORD=.*|POSTGRES_PASSWORD=$NEW|" .env

# ۳) app را دوباره بسازید/بالا بیاورید تا DATABASE_URL تازه را بگیرد
docker compose up -d --no-deps --force-recreate app
curl -s http://127.0.0.1:3000/api/health     # انتظار: {"ok":true}
```

> `deploy.sh` رمز ضعیف را فقط **هشدار** می‌دهد (نه توقف)، چون ديتابيس به بیرون
> expose نمی‌شود و بلاک کردن، آپدیت را بدون دلیل می‌شکند.

## ۸) اتصال «زنوکس کنترل»

پنل رسمی روی `https://zenoxctl.ir` است. تست سریع از خود سرور:

```bash
curl -s https://zenoxctl.ir/api/healthz        # {"ok":true,"database":"ok",...}
curl -s -o /dev/null -w '%{http_code}\n' https://zenoxctl.ir/api/sites   # 401
```

در `/admin/settings` → تب «زنوکس کنترل» → «تست اتصال»: نسخه/عنوان پنل، وضعیت
توکن CI و پشتیبانی روت خطا گزارش می‌شود. گزارش CI
(`scripts/zenox-report.mjs`) فقط وقتی ارسال می‌شود که استقرار از خود پنل
trigger شده باشد و هوک، `ZENOX_DEPLOY_REF` را ست کرده باشد.
---

## ۹) بک‌آپ و بازگردانی

سه لایه داریم و لایه‌ی اصلی برای انتقال سرور، **ZIP کامل پنل** است:

| لایه | چه چیزی | کجا |
|---|---|---|
| بک‌آپ استقرار | `pg_dump` کامل دیتابیس در گام `[3/8]` هر `./deploy.sh` (شامل `media_files` جدید؛ بدون فایل‌های تحویل) | `backups/db-*.dump` روی سرور |
| بک‌آپ کامل پنل | `database.json` بدون بایت media + `media/...` + `private/deliverables/...` + `manifest.json` + `README.txt` | ایمیل مالک (تا سقف) یا دانلود دستی |
| بک‌آپ قدیمی | فقط جدول‌ها + gzip با `?scope=db` | ایمیل یا دانلود دستی |

**مدیا در دیتابیس:** از این نسخه همه‌ی فایل‌های آپلودی پنل (تصویر، لوگو،
آواتار، نماد اعتماد، کاور، PDF قرارداد) در جدول `media_files` (`bytea`) هستند و
`/uploads/*` اول از DB سرو می‌شود. فایل‌های قدیمی volume در بوت با لاگ
`[media-import]` یک‌بار ایمپورت می‌شوند؛ دیسک حذف نمی‌شود، پس rollback امن است.

**فهرست جدول‌ها** از `information_schema` خوانده می‌شود، نه لیست هاردکد؛ جدول
آینده خودکار در بک‌آپ می‌آید. جدول‌های زنده (`user_sessions`, `otp_codes`,
`login_attempts`, `visit_beacons`, `sso_codes`, `sso_access_tokens`) در بازیابی
عمداً reserve می‌مانند.

### ساختار ZIP و سقف‌ها

```
manifest.json          # فرمت، زمان، تعداد/حجم، sha256 هر فایل، جدول‌ها
database.json          # همه‌ی جدول‌ها، بدون ستون data جدول media_files
media/<path>           # مسیر نسبی همان /uploads/<path>
private/deliverables/  # فایل‌های تحویل خصوصی
README.txt
```

- `BACKUP_MAX_TOTAL_MB` (پیش‌فرض ۵۱۲): سقف حجم کل بازشده؛ `BACKUP_MAX_UPLOAD_MB`
  (پیش‌فرض ۲۵۶): سقف فایل بازیابی. هر دو را با رم سرور تنظیم کنید.
- checksum هر ورودی قبل از نوشتن بررسی می‌شود؛ گارد ZIP-slip و zip-bomb هم فعال
  است (سقف ۱۰٬۰۰۰ ورودی).
- برای پروکسی معکوس، `client_max_body_size` را حداقل ۲۵۶MB بگذارید.

### رمزنگاری و ارسال

- با `BACKUP_ENCRYPTION_KEY` (حداقل ۳۲ کاراکتر) کل ZIP با AES-256-GCM رمز
  می‌شود و پسوند `.zip.enc` می‌گیرد. کلید داخل فایل نیست؛ آن را جدا از بک‌آپ و
  `.env` نگه دارید.
- بدون کلید، ارسال ایمیل/تلگرام بک‌آپ رمزنگاری‌نشده مسدود است مگر
  `ALLOW_UNENCRYPTED_BACKUPS=true`؛ دانلود دستی همیشه کار می‌کند.
- ZIP کامل تا `BACKUP_EMAIL_MAX_MB` (پیش‌فرض ۱۵MB) ارسال می‌شود. اگر بزرگ‌تر
  بود، فقط دیتابیس ارسال و وضعیت `SENT_PARTIAL` ثبت می‌شود؛ برای مهاجرت باید
  ZIP کامل را دستی دانلود کنید.
- **ربات تلگرام بک‌آپ:** توکن بات از پنل `/admin/backup` در دیتابیس ذخیره
  می‌شود (نه env). بات باید جدا از بات اطلاع‌رسانی سفارش باشد؛ یک توکن فقط یک
  حلقه‌ی `getUpdates` می‌پذیرد. سرور به خروجی HTTPS به `api.telegram.org`
  نیاز دارد و polling آن تک‌نمونه است (در docker compose یک replica). تغییر
  توکن از پنل بدون ری‌استارت اعمال می‌شود و اتصال‌های قبلی را باطل می‌کند.
- سقف ارسال تلگرام `BACKUP_TELEGRAM_MAX_MB` (پیش‌فرض ۵۰MB) است؛ برای فایل
  بزرگ‌تر فقط دیتابیس می‌رود. اگر Local Bot API Server دارید،
  `TELEGRAM_BOT_API_BASE` و سقف تا ۲۰۰۰MB را تنظیم کنید. کد تأیید هر عضو
  ۲۴ساعته/یک‌بارمصرف است و فقط چت خصوصی پذیرفته می‌شود.

### بازیابی

- فقط OWNER؛ فایل `.zip` یا `.zip.enc` در `/admin/backup` بارگذاری می‌شود و
  برای اجرا باید کلمه‌ی «بازگردانی» تایپ شود. برای ZIP، گزینه‌ی «بازگردانی
  تنظیمات سایت» پیش‌فرض روشن است.
- تراکنشی است: خطای وسط کار = rollback کامل. `media_files` در حالت full داخل
  همان تراکنش جایگزین می‌شود؛ فایل‌های تحویل بعد از commit نوشته می‌شوند.
- فایل‌های قدیمی `.json.gz` / `.json` / `.json.gz.enc` همچنان پذیرفته می‌شوند؛
  تنظیمات سایت حفظ می‌شود و media فعلی دست‌نخورده می‌ماند.
- بعد از بازیابی، نشست‌ها ممکن است بی‌اعتبار شوند؛ دوباره وارد شوید و
  خانه/لوگو/کاور/سفارش‌ها/`/api/health` را بررسی کنید.

### Runbook مهاجرت به سرور جدید

1. روی سرور فعلی نسخه‌ی جدید را بالا بیاورید و در `docker compose logs -f app`
   منتظر `[media-import]` بمانید (تا فایل‌های legacy به DB بروند).
2. از `/admin/backup` **ZIP کامل** را دانلود کنید؛ `.env` را داخل ZIP نگذارید.
3. `AUTH_SECRET`, `POSTGRES_PASSWORD`, `BACKUP_ENCRYPTION_KEY` و بقیه‌ی `.env`
   را جدا و امن منتقل کنید. کلید رمزنگاری را گم نکنید.
4. روی سرور جدید release را باز کنید، `.env` را بسازید و
   `docker compose up -d --build` را تا healthy اجرا کنید.
5. با OWNER وارد شوید → `/admin/backup` → ZIP را با تیک تنظیمات آپلود کنید.
6. داده‌ها را بررسی کنید، DNS/SSL را عوض کنید و کش CDN را برای `/` و
   `/uploads/*` purge کنید. سرور قدیمی را ۴۸ ساعت برای rollback روشن نگه دارید.

```bash
# بک‌آپ دستی سریع (همان کار گام ۳ اسکریپت؛ شامل media_files)
mkdir -p backups
stamp=$(date +%F-%H%M%S)
docker compose exec -T postgres sh -c 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc' \
  > "backups/db-${stamp}.dump"
```

---

## ۲۱. خطای ۴۰۳ Docker Hub هنگام build (فرانت‌اند BuildKit)

اگر build با این خطا متوقف شد:

```
#3 ERROR: unexpected status from HEAD request to
https://registry-1.docker.io/v2/docker/dockerfile/manifests/1: 403 Forbidden
```

مشکل از کد یا `BASE_IMAGE` نیست؛ BuildKit نمی‌تواند **ایمیج فرانت‌اند**
(`docker/dockerfile:1`) را از Docker Hub بگیرد. چون `BASE_IMAGE` پیش‌فرض از
آینه‌ی `docker.arvancloud.ir` می‌آید، فقط همین یک ایمیج جا مانده است. راه‌حل
بدون تغییر Dockerfile، override کردن فرانت‌اند با build-arg داخلی است:

```bash
docker compose --progress=plain build \
  --build-arg BUILDKIT_SYNTAX=docker.arvancloud.ir/docker/dockerfile:1 app
```

- اگر آینه‌ی دیگری دارید، همان مسیر را با `<mirror>/docker/dockerfile:1` بدهید.
- این arg فقط برای همان اجرا اعمال می‌شود و در فایل پروژه ذخیره نمی‌شود.
- برای بررسی دسترسی رجیستری، `docker pull hello-world` کافی است؛ اگر آن هم
  ۴۰۳ داد، مشکل شبکه/رجیستری است، نه پروژه.

> همین بررسی در ساخت نسخه‌ی فعلی روی ویندوز انجام شد: Docker Hub برای کل
> رجیستری ۴۰۳ می‌داد، هر دو ایمیج (پایه و فرانت‌اند) از آینه در دسترس بودند و
> build با override بالا موفق شد.
