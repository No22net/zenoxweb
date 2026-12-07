# syntax=docker/dockerfile:1
# ---------------------------------------------------------------------------
# ایمیج تولیدی ZeNOxWeb — خروجی «standalone» نکست
#
# زنجیره: deps (نصب قطعی وابستگی) → builder (next build) → runner (فقط فایل‌های لازم)
#
# چرا این فایل این‌طور چیده شده؟
# گزارش مالک: «آپدیت در قسمت ۹ گیر می‌کند». با شمارش لایه‌های BuildKit، گام نهم
# همان `RUN npm run build` است. سه علت واقعی که آن را به «گیر کردن» تبدیل می‌کرد:
#   ۱) npm install به‌جای npm ci: حل مجدد کل درخت وابستگی (کند و غیرقطعی).
#   ۲) بدون سقف heap: روی VPS کم‌رم، بیلد Turbopack به swap می‌افتد و ساعت‌ها
#      بی‌حرکت می‌ماند (نه شکست، نه پیشرفت).
#   ۳) بدون هیچ نشانه‌ای در لاگ: کاربر نمی‌فهمد کدام مرحله متوقف شده است.
# حالا: نصب قطعی با کش BuildKit، سقف heap قابل تنظیم (NODE_HEAP_MB)، CI=1 تا
# هیچ ابزاری منتظر ورودی نماند، و echo صریح ابتدا/پایان بیلد.
# ---------------------------------------------------------------------------

# ---------------------------------------------------------------------------
# مرحله ۱ — نصب وابستگی‌ها
# ---------------------------------------------------------------------------
# ایمیج پایه و رجیستری npm قابل تنظیم‌اند.
#
# چرا: روی سرورهایی که دسترسی‌شان به Docker Hub کند/محدود است، کشیدن همان
# لایه‌ی ۵۷MBای node:24-alpine می‌تواند ده دقیقه طول بکشد (لاگ واقعی: ۵۷۸s).
# با ARG می‌شود از یک آینه‌ی داخلی استفاده کرد بدون تغییر کد:
#   BASE_IMAGE=docker.arvancloud.ir/library/node:24-alpine
#
# درس واقعی سرور: آینه‌ی npm قابل‌اعتماد نیست.
# در لاگ سرور، `npm ci` از registry.npmmirror.com بعد از ۴۹۸ ثانیه با
# ECONNRESET روی «eslint» شکست، در حالی که همان لایه‌ی ایمیج پایه از
# docker.arvancloud.ir در ۰.۱ ثانیه آماده شد. نتیجه: آینه فقط برای *ایمیج
# پایه* پیش‌فرض است و npm به رجیستری رسمی برمی‌گردد؛ اگر آینه‌ی npm هم داده
# شود و بشکند، همین لایه خودکار با رجیستری رسمی دوباره تلاش می‌کند.
ARG BASE_IMAGE=node:24-alpine

FROM ${BASE_IMAGE} AS deps
WORKDIR /app
# فقط مانیفست‌ها کپی می‌شوند تا تغییر کد، لایه‌ی نصب را باطل نکند.
COPY package.json package-lock.json ./
# npm ci:
#  • دقیقاً همان نسخه‌های package-lock نصب می‌شوند (نتیجه‌ی تکرارپذیر)،
#  • سریع‌تر از npm install است چون درخت را دوباره حل نمی‌کند،
#  • هر ناهماهنگی lockfile را با خطای روشن اعلام می‌کند، نه نصب نیمه‌کاره.
# کش BuildKit برای ~/.npm بازسازی‌های بعدی را چند برابر سریع می‌کند.
# رجیستری npm: خالی = رجیستری رسمی npm (پیش‌فرض امن).
#
# مقادیر زیر با مستند رسمی npm 11 (همان نسخه‌ی داخل node:24-alpine) تطبیق داده
# شده‌اند؛ نام‌ها دقیقاً کلیدهای معتبر `npm config ls -l` هستند:
#   fetch-retries=5            پیش‌فرض ۲
#   fetch-retry-mintimeout=10000    پیش‌فرض ۱۰s (بدون تغییر)
#   fetch-retry-maxtimeout=60000    پیش‌فرض ۶۰s (بدون تغییر)
#   fetch-timeout=180000       پیش‌فرض ۳۰۰s — عمداً کوتاه‌تر، تا یک سوکت
#                              قفل‌شده ۱۵ دقیقه بیلد را نگه ندارد و retry
#                              زودتر شروع شود
#   maxsockets=8               پیش‌فرض ۱۵ — اتصال هم‌زمان کمتر روی خط ضعیف
#   --prefer-offline           متادیتای کش‌شده بدون staleness check خوانده
#                              می‌شود؛ برای npm ci بی‌خطر است چون نسخه و
#                              integrity از خود lockfile می‌آید
#
# این‌ها به‌صورت متغیر محیطی npm_config_* داده می‌شوند، نه `npm config set`:
# طبق مستند، اولویت CLI > env > project > user > global است، پس هیچ .npmrc ای
# (در پروژه/کاربر/گلوبال) نمی‌تواند این‌ها را خنثی کند و هیچ فایلی هم نوشته
# نمی‌شود که جای دیگری اثر بگذارد.
ARG NPM_REGISTRY=""
RUN --mount=type=cache,target=/root/.npm \
    set -eu; \
    export npm_config_fetch_retries=5 \
           npm_config_fetch_retry_mintimeout=10000 \
           npm_config_fetch_retry_maxtimeout=60000 \
           npm_config_fetch_timeout=180000 \
           npm_config_maxsockets=8; \
    REGISTRY="${NPM_REGISTRY:-https://registry.npmjs.org}"; \
    echo "[deps] npm registry = $REGISTRY"; \
    if npm ci --no-audit --no-fund --prefer-offline --registry="$REGISTRY"; then exit 0; fi; \
    if [ "$REGISTRY" = "https://registry.npmjs.org" ]; then \
      echo "[deps] نصب از رجیستری رسمی شکست خورد؛ شبکه/پروکسی سرور یا ناهماهنگی package-lock را ببینید."; \
      exit 1; \
    fi; \
    echo "[deps] آینه‌ی $REGISTRY جواب نداد؛ تلاش دوباره با رجیستری رسمی npm"; \
    npm ci --no-audit --no-fund --prefer-offline --registry=https://registry.npmjs.org
# نکته: کانتینر فقط برای build است؛ devDependencies (typescript/tailwind) لازم‌اند
# و در ایمیج نهایی کپی نمی‌شوند (runner فقط .next/standalone را می‌برد).

# ---------------------------------------------------------------------------
# مرحله ۲ — بیلد
# ---------------------------------------------------------------------------
FROM ${BASE_IMAGE} AS builder
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .
ENV NEXT_TELEMETRY_DISABLED=1
# CI=1: هیچ ابزاری (npm/next/inquirer) سراغ پرسش تعاملی نمی‌رود. دقیقاً همین
# حالت «منتظر ورودی» یکی از دلایل کلاسیک گیر کردن بیلد در CI است.
ENV CI=1
# سقف heap بیلد. پیش‌فرض Node روی سیستم‌های ۶۴بیتی بسیار بالاست و روی VPS
# کم‌رم باعث می‌شود کرنل پروسه را OOM کند یا در swap بخزد. با سقف صریح،
# بیلد یا سالم تمام می‌شود یا با پیام روشن «heap out of memory» می‌شکند.
# `deploy.sh` این مقدار را از روی رم+swap می‌گذارد (۱۵۳۶ تا ۸۱۹۲MB) و بر این
# پیش‌فرض مقدم است؛ ۴۰۹۶ فقط برای بیلد دستی روی سرور پررم مناسب است.
# روی سرور کم‌رم:  docker build --build-arg NODE_HEAP_MB=1536 .
ARG NODE_HEAP_MB=4096
ENV NODE_OPTIONS=--max-old-space-size=${NODE_HEAP_MB}
# صفحات عمومی در build ایستا prerender می‌شوند (کش ISR).
# برای اینکه prerender بدون دیتابیس سبز بماند، DATABASE_URL به یک placeholder
# غیرقابل‌اتصال اشاره می‌کند؛ کوئری‌های عمومی با fallback امن
# (src/lib/isr-cache.ts) و isBuildPhase در migrate/auth خطای اتصال را می‌بلعند.
# در runtime، docker-compose مقدار واقعی را تزریق می‌کند.
ENV DATABASE_URL=postgresql://build:build@127.0.0.1:5432/build_placeholder
# نسخه‌ی سایت از نام پوشه می‌آید (deploy.sh مقدارش را از basename $PWD می‌خواند).
# چون صفحات عمومی ایستا هستند و NEXT_PUBLIC_* در زمان build داخل باندل درج
# می‌شود، این مقدار باید build-arg باشد نه فقط متغیر runtime.
ARG NEXT_PUBLIC_SITE_VERSION=""
ENV NEXT_PUBLIC_SITE_VERSION=$NEXT_PUBLIC_SITE_VERSION
# `.env` با `.dockerignore` از build context حذف شده است؛ پس
# مقادیر NEXT_PUBLIC_* که باید داخل HTML ایستا بروند صریحاً build-arg می‌شوند:
#  - NEXT_PUBLIC_SITE_URL در sitemap/robots/metadata و og:url.
#  - NEXT_PUBLIC_GA_MEASUREMENT_ID داخل <Script> رندر می‌شود و با prerender
#    ایستا فقط در زمان build جا می‌افتد.
ARG NEXT_PUBLIC_SITE_URL="https://zenoxweb.ir"
ENV NEXT_PUBLIC_SITE_URL=$NEXT_PUBLIC_SITE_URL
ARG NEXT_PUBLIC_GA_MEASUREMENT_ID=""
ENV NEXT_PUBLIC_GA_MEASUREMENT_ID=$NEXT_PUBLIC_GA_MEASUREMENT_ID
# علامت‌های زمانی در لاگ: اگر روزی این لایه کند شد، دقیقاً معلوم است کجا.
RUN echo "[build] next build started (heap=${NODE_HEAP_MB}MB)" && \
    start=$(date +%s) && \
    npm run build && \
    echo "[build] next build finished in $(( $(date +%s) - start ))s"
# ---------------------------------------------------------------------------
# instrumentation در خروجی standalone جا نمی‌ماند.
#
# با `output: "standalone"` نکست فایل `.next/server/instrumentation.js` را
# کامپایل می‌کند ولی آن را داخل `.next/standalone` کپی نمی‌کند؛ در نتیجه در
# کانتینر نهایی register() صدا زده نمی‌شد و تازه‌سازی ISR، بک‌آپ خودکار،
# یادآوری‌های CRM، تسویه‌ی امتیاز تیم، بینش داشبورد، تجمیع آمار و پولینگ بات
# تلگرام بی‌صدا از کار می‌افتادند (روی `npm run start` محلی درست بود و همین
# مشکل را پنهان می‌کرد).
#
# همه‌ی chunkها کنار instrumentation کپی می‌شوند چون turbopack وابستگی‌ها را
# در runtime از داخل خودش حل می‌کند؛ کپی فقط chunk مستقیم کافی نبود و
# register() با MODULE_NOT_FOUND روی chunk دوم می‌افتاد. فایل‌های .map عمداً
# کپی نمی‌شوند (در runtime لازم نیستند).
# ---------------------------------------------------------------------------
RUN set -eu; \
    SRC=/app/.next/server; \
    DST=/app/.next/standalone/.next/server; \
    cp "$SRC/instrumentation.js" "$DST/instrumentation.js"; \
    find "$SRC/chunks" -maxdepth 1 -name '*.js' -exec cp {} "$DST/chunks/" \; ; \
    echo "[build] staged instrumentation.js + $(find "$SRC/chunks" -maxdepth 1 -name '*.js' | wc -l) chunks into standalone"

# ---------------------------------------------------------------------------
# مرحله ۳ — runtime
# ---------------------------------------------------------------------------
FROM ${BASE_IMAGE} AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
# کانتینر با کاربر غیرروت اجرا می‌شود (به‌جای root پیش‌فرض).
RUN addgroup -g 1001 -S nodejs && adduser -S nextjs -u 1001
# خروجی standalone: سرور مستقل Next.js + node_modules ضروری
COPY --from=builder --chown=nextjs:nodejs /app/.next/standalone ./
# فایل‌های استاتیک (JS/CSS بیلدشده) باید کنار سرور standalone باشند
COPY --from=builder --chown=nextjs:nodejs /app/.next/static ./.next/static
# پوشه‌ی public (شامل public/icons که با volume از سرور مپ می‌شود)
COPY --from=builder --chown=nextjs:nodejs /app/public ./public
# ---------------------------------------------------------------------------
# حذف فایل‌های تست از نسخه‌ی نهایی.
#
# چرا: `output: standalone` فقط وابستگی‌های واقعاً Import‌شده را کپی می‌کند،
# ولی بعضی بسته‌های انتقالی (sonic-boom و thread-stream از مسیر لاگ خود Next)
# پوشه‌ی test و ده‌ها فایل *.test.js را با خود می‌آورند. این‌ها در runtime هیچ
# مصرف‌کننده‌ای ندارند و فقط حجم و سطح حمله‌ی ایمیج را زیاد می‌کنند. فقط
# پوشه‌های test/tests/__tests__ و فایل‌های *.test|*.spec حذف می‌شوند؛ هیچ فایل
# اجرایی دیگری دست نمی‌خورد.
# ---------------------------------------------------------------------------
RUN set -eu; \
    find /app/node_modules -type d \( -name test -o -name tests -o -name __tests__ \) -prune -exec rm -rf {} + ; \
    find /app/node_modules -type f \( -name '*.test.js' -o -name '*.spec.js' -o -name '*.test.mjs' -o -name '*.spec.mjs' -o -name '*.test.cjs' -o -name '*.spec.cjs' \) -delete ; \
    echo "[runtime] test files pruned from node_modules"
# همان دلیل: package.json ای که Next در standalone می‌گذارد نسخه‌ی کامل پروژه
# است و اسکریپت `test` + devDependencies را با خود می‌آورد، در حالی که هیچ‌کدام
# در runtime وجود ندارند. حذفشان هیچ اثری روی اجرای server.js ندارد و فقط
# نسخه‌ی تحویلی را از هر رد و ارجاع تستی خالی می‌کند.
RUN set -eu; \
    node -e "const fs=require('fs');const p='/app/package.json';const j=JSON.parse(fs.readFileSync(p,'utf8'));if(j.scripts)delete j.scripts.test;delete j.devDependencies;fs.writeFileSync(p,JSON.stringify(j,null,2)+'\n');" && \
    echo "[runtime] package.json cleaned (no test script, no devDependencies)"
# پوشه‌های آپلود/تحویل که با volume پایدار نگه داشته می‌شوند
RUN mkdir -p /app/private/deliverables /app/public/uploads && \
    chown -R nextjs:nodejs /app/private /app/public/uploads
USER nextjs
EXPOSE 3000
ENV PORT=3000
ENV HOSTNAME=0.0.0.0
# در خروجی standalone، نقطه‌ی ورود server.js است (نه npm run start)
CMD ["node", "server.js"]
