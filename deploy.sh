#!/usr/bin/env bash
# ---------------------------------------------------------------------------
# deploy.sh — تنها مسیر رسمی آپدیت/استقرار ZeNOxWeb (داکر)
#
# نسخه ۳.۵ — بازنویسی کامل. چرا؟
#  • نسخه‌ی قبلی روی هاست `npm install && npm run build && npm run start`
#    اجرا می‌کرد؛ یعنی یک مسیر موازی با Docker که هم RAM سرور را می‌خورد، هم
#    با کانتینر در حال اجرا تضاد داشت و هم می‌توانست ساعت‌ها «گیر» کند.
#  • هیچ مرحله‌ای شماره، timeout و لاگ نداشت؛ کاربر نمی‌دانست کجا متوقف شده.
#  • هیچ preflight‌ای نبود: راز ضعیف، دیسک پر و رم کم فقط وسط کار معلوم می‌شد.
#
# اکنون هر گام شماره دارد و یا کامل سبز می‌شود یا با پیام روشن می‌شکند:
#   [1/8] preflight      [5/8] بالا آوردن app
#   [2/8] نسخه           [6/8] تست دود (smoke)
#   [3/8] بک‌آپ دیتابیس  [7/8] revalidate + گزارش پنل
#   [4/8] بیلد ایمیج     [8/8] خلاصه
#
# استفاده:
#   ./deploy.sh                 # آپدیت کامل (بیلد + ری‌استارت app)
#   ./deploy.sh --check         # فقط preflight و تست دود، بدون هیچ تغییری
#   ./deploy.sh --no-build      # بدون بیلد (فقط بالا آوردن ایمیج موجود)
#   ./deploy.sh --skip-backup   # بدون بک‌آپ (مثلاً در اجرای آزمایشی)
# متغیرها:
#   APP_PORT=3000  BUILD_TIMEOUT=1800  HEALTH_TIMEOUT=120  BUILD_HEARTBEAT=20
#   NODE_HEAP_MB  (اختیاری) — اگر ندهید، از روی مجموع رم و swap انتخاب می‌شود:
#                  ۱۵۳۶ تا ۸۱۹۲MB. روی سرور پررم دستی تنظیم نکنید.
#
# «گیر کردن در گام ۱۱» چیست؟ در خروجی BuildKit شماره‌ی هر لایه خودکار است و
# بین اجراها جابه‌جا می‌شود؛ آخرین لایه‌ی مرحله‌ی builder همان
# `RUN ... npm run build` است و معمولاً شماره‌ی ۹ تا ۱۲ می‌گیرد. پس عدد گام
# معیار نیست؛ از نسخه‌ی فعلی هر ۲۰ ثانیه یک خط وضعیت (زمان سپری‌شده، حجم لاگ،
# آخرین خط واقعی لاگ) چاپ می‌شود تا معلوم شود بیلد زنده است یا واقعاً خوابیده.
# ---------------------------------------------------------------------------
# اگر اسکریپت با `sh ./deploy.sh` اجرا شود (مثل بعضی سرورها که /bin/sh آن‌ها
# dash است)، sh امکانات bash را ندارد: `[[ ... =~ ... ]]` خطای `[[: not found`
# می‌دهد و پایشگر بیلد در گام ۴ با `Bad substitution` بی‌صدا می‌میرد؛ در نتیجه
# بیلد سالم هم «گیرکرده» دیده می‌شود. قبل از هر دستور bash-only، خودمان را با
# bash دوباره اجرا می‌کنیم تا هم روش `./deploy.sh` و هم `sh ./deploy.sh` کار کند.
if [ -z "${BASH_VERSION:-}" ]; then
  case "$0" in
    sh|dash|-sh)
      echo "deploy.sh must be run as ./deploy.sh or bash ./deploy.sh" >&2
      exit 1
      ;;
  esac
  if command -v bash >/dev/null 2>&1; then
    echo "deploy.sh needs bash; re-executing with bash..." >&2
    exec bash "$0" "$@"
  fi
  echo "deploy.sh needs bash, but bash was not found. Run: bash ./deploy.sh" >&2
  exit 1
fi

set -euo pipefail

cd "$(dirname "$0")"

APP_PORT="${APP_PORT:-3000}"
HEALTH_URL="http://127.0.0.1:${APP_PORT}/api/health"
BASE_URL="http://127.0.0.1:${APP_PORT}"
BUILD_TIMEOUT="${BUILD_TIMEOUT:-1800}"   # ۳۰ دقیقه سقف بیلد
HEALTH_TIMEOUT="${HEALTH_TIMEOUT:-120}"  # ۲ دقیقه انتظار healthy
BUILD_HEARTBEAT="${BUILD_HEARTBEAT:-20}" # فاصله‌ی خطوط وضعیت بیلد (ثانیه)
LOG_DIR="backups"
BUILD_LOG="${LOG_DIR}/build-$(date +%Y%m%d-%H%M%S).log"

MODE="update"
SKIP_BACKUP=0
for arg in "$@"; do
  case "$arg" in
    --check) MODE="check" ;;
    --no-build) MODE="no-build" ;;
    --skip-backup) SKIP_BACKUP=1 ;;
    -h|--help) sed -n '2,32p' "$0" | sed 's/^# \{0,1\}//'; exit 0 ;;
    *) echo "گزینه‌ی ناشناخته: $arg (راهنما: ./deploy.sh --help)" >&2; exit 2 ;;
  esac
done

say()  { printf '\n\033[1;36m==> %s\033[0m\n' "$*"; }
ok()   { printf '\033[1;32m  ✓ %s\033[0m\n' "$*"; }
warn() { printf '\033[1;33m  ! %s\033[0m\n' "$*"; }
die()  { printf '\n\033[1;31m✗ %s\033[0m\n' "$*" >&2; exit 1; }

has() { command -v "$1" >/dev/null 2>&1; }
env_val() { grep -E "^${1}=" .env 2>/dev/null | head -1 | cut -d= -f2- | tr -d '\r'; }

# اجرای دستور با سقف زمان، اگر timeout نصب باشد (روی Git Bash ویندوز ممکن است نباشد)
with_timeout() {
  local secs="$1"; shift
  if has timeout; then timeout "$secs" "$@"; else "$@"; fi
}

# ---------------------------------------------------------------------------
say "[1/8] بررسی پیش‌نیازها"
# ---------------------------------------------------------------------------
has docker || die "Docker نصب نیست. روی سرور: https://docs.docker.com/engine/install/"
docker compose version >/dev/null 2>&1 || die "docker compose (v2) در دسترس نیست."
# نسخه ۳.۵.۱ — نصب یک‌دستوره: در نصب اولیه (بدون ولوم دیتابیس) اگر .env نبود،
# از .env.example ساخته می‌شود و دو راز واقعی با رندوم پر می‌شود تا کاربر
# مجبور نباشد قبل از `docker compose up -d --build` کار دستی کند.
gen_secret() {
  if has openssl; then openssl rand -hex 32
  else node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"; fi
}
if [ ! -f .env ]; then
  if docker volume ls --format '{{.Name}}' 2>/dev/null | grep -qE '(^|_)pgdata$'; then
    die "فایل .env نیست، ولی ولوم دیتابیس (pgdata) از قبل وجود دارد.
  رمز فعلی دیتابیس را نمی‌دانیم و ساخت رمز تازه باعث می‌شود app به داده‌های
  موجود وصل نشود. .env را از بک‌آپ برگردانید؛ یا اگر داده‌ای لازم نیست:
     docker compose down -v && ./deploy.sh"
  fi
  [ -f .env.example ] || die "نه .env هست و نه .env.example؛ نمی‌توان تنظیمات را ساخت."
  cp .env.example .env
  db_pass="$(gen_secret)"
  auth_secret="$(gen_secret)"
  sed -i "s|^POSTGRES_PASSWORD=.*|POSTGRES_PASSWORD=$db_pass|" .env
  sed -i "s|^AUTH_SECRET=.*|AUTH_SECRET=$auth_secret|" .env
  ok ".env از .env.example ساخته شد (رمز دیتابیس و AUTH_SECRET تصادفی)"
  warn "این دو راز فقط یک‌بار ساخته می‌شوند؛ از .env نسخه‌ی پشتیبان بگیرید."
fi

for key in AUTH_SECRET POSTGRES_PASSWORD; do
  val="$(env_val "$key")"
  [ -n "$val" ] || die "$key در .env خالی است؛ استقرار متوقف شد."
done
auth_secret="$(env_val AUTH_SECRET)"
pg_pass="$(env_val POSTGRES_PASSWORD)"
case "$auth_secret" in
  *CHANGE_ME*|change-me*|*placeholder*|*dev-secret*) die "AUTH_SECRET مقدار نمونه دارد. یک راز واقعی بگذارید: openssl rand -hex 32" ;;
esac
[ "${#auth_secret}" -ge 32 ] || die "AUTH_SECRET فقط ${#auth_secret} کاراکتر است (حداقل ۳۲). مثال: openssl rand -hex 32"
# نسخه ۳.۲.۲ — اگر مقدار فعلی دقیقاً همان رازی باشد که در .env.example و
# بسته‌ی قبلی منتشر شده، هر کسی می‌تواند کوکی سشن جعل کند و OTP را آفلاین
# بشمارد. مقایسه با هش انجام می‌شود تا خود راز دوباره در سورس نوشته نشود.
compromised_auth_secret_sha256="7d70d779d456ee1e989a927aceb373144106aa1b19be8716ce5ba70817e732f4"
if [ "$(printf %s "$auth_secret" | sha256sum | cut -d' ' -f1)" = "$compromised_auth_secret_sha256" ]; then
  die "AUTH_SECRET همان راز منتشرشده در .env.example/بسته‌ی قبلی است. قبل از استقرار آن را بچرخانید: openssl rand -hex 32"
fi
ok "AUTH_SECRET قابل قبول است (${#auth_secret} کاراکتر)"

# رمز دیتابیس: خالی بودن باعث توقف می‌شود، ولی رمز ضعیف فقط هشدار می‌دهد.
# چرا بلاک نمی‌کند؟ چون این رمز همراه ولوم pgdata ساخته شده است؛ عوض‌کردن
# فقط .env باعث می‌شود کانتینر app دیگر به دیتابیس وصل نشود و آپدیت بشکند.
# روش درست چرخش رمز در DEPLOY.md آمده است.
case "$pg_pass" in
  postgres|password|changeme|CHANGE_ME*|123456|admin)
    warn "POSTGRES_PASSWORD ضعیف/پیش‌فرض است. دیتابیس به بیرون expose نیست، ولی
     بهتر است بچرخانید (روش امن در DEPLOY.md → «چرخش رمز دیتابیس»)."
    ;;
  *) ok "POSTGRES_PASSWORD تنظیم شده است" ;;
esac

# فضای دیسک (فقط اگر df کاربردی باشد — در Git Bash ویندوز معنی درستی ندارد)
if has df; then
  free_kb="$(df -Pk . 2>/dev/null | awk 'NR==2 {print $4}' || true)"
  if [[ "${free_kb:-}" =~ ^[0-9]+$ ]] && [ "$free_kb" -lt 5242880 ]; then
    die "فضای دیسک کمتر از ۵GB است (${free_kb}KB). قبل از آپدیت لاگ‌ها/ایمیج‌های قدیمی را پاک کنید:
     docker image prune -f && docker builder prune -f"
  fi
fi

# رم و swap — روی لینوکس
if has free; then
  mem_mb="$(free -m | awk '/^Mem:/ {print $2}')"
  swap_mb="$(free -m | awk '/^Swap:/ {print $2}')"
  total_mb=$(( ${mem_mb:-0} + ${swap_mb:-0} ))
  if [ "$total_mb" -lt 4096 ]; then
    warn "مجموع رم و swap فقط ${total_mb}MB است. مرحله‌ی TypeScript در بیلد Next
     می‌تواند روی این مقدار به swap بیفتد. اگر ممکن است ۲GB swap اضافه کنید:
       sudo fallocate -l 2G /swapfile && sudo chmod 600 /swapfile && sudo mkswap /swapfile && sudo swapon /swapfile"
  else
    ok "حافظه: ${mem_mb}MB رم + ${swap_mb}MB swap"
  fi

  # انتخاب خودکار سقف heap مرحله‌ی build.
  #
  # روی سرور کم‌رم، heap بیشتر از RAM فقط swap-thrash می‌سازد (خطای واقعی:
  # NODE_HEAP_MB=3072 روی VPS کم‌رم، بیلد را در «Running TypeScript» ساعت‌ها
  # بی‌حرکت نگه می‌داشت). روی سرور پررم برعکس است: سقفِ کم، بیلد را بیهوده
  # کند می‌کند. پس سقف با رم بالا می‌رود و هیچ‌وقت از «رم+swap منهای ۱GB»
  # (سهم سیستم) بیشتر نمی‌شود تا حتی روی سرور کوچک هم OOM نسازیم.
  # مقدار دستیِ NODE_HEAP_MB همیشه اولویت دارد.
  if [ -z "${NODE_HEAP_MB:-}" ]; then
    if [ "$total_mb" -lt 4096 ]; then
      heap=1536
    elif [ "$total_mb" -lt 8192 ]; then
      heap=2048
    elif [ "$total_mb" -lt 16384 ]; then
      heap=4096
    elif [ "$total_mb" -lt 32768 ]; then
      heap=6144
    else
      heap=8192
    fi
    safe_cap=$(( total_mb - 1024 ))
    [ "$safe_cap" -lt 1024 ] && safe_cap=1024
    [ "$heap" -gt "$safe_cap" ] && heap="$safe_cap"
    NODE_HEAP_MB="$heap"
    export NODE_HEAP_MB
    ok "heap بیلد: ${NODE_HEAP_MB}MB (خودکار برای ${total_mb}MB رم+swap)"
  else
    export NODE_HEAP_MB
    ok "heap بیلد: ${NODE_HEAP_MB}MB (دستی)"
  fi

  # روی سرور پررم، swap دیگر پیش‌نیاز آپدیت نیست.
  if [ "$total_mb" -ge 8192 ]; then
    ok "حافظه برای بیلد کافی است — نیازی به swap نیست"
  fi

  # تله‌ی سطر پین‌شده در .env: مقدار NODE_HEAP_MB داخل .env روی پیش‌فرض
  # compose و حتی انتخاب خودکار بالا مقدم است — ولی فقط وقتی با
  # `docker compose` دستی بیلد بگیرید (deploy.sh خودش .env را source نمی‌کند
  # و مقدار exportشده‌ی shell را مقدم می‌داند). اگر پین از سقف امن بیشتر
  # باشد، همان قفل‌شدن روی Running TypeScript تکرار می‌شود.
  pinned_heap="$(grep -E '^[[:space:]]*NODE_HEAP_MB=' .env 2>/dev/null | tail -1 | cut -d= -f2- | cut -d'#' -f1 | tr -d " '\"")"
  # تله‌ی معکوس: .env.example قدیمی این سطر را با ۳۰۷۲ فعال داشت. روی سرور پررم
  # همان پین کم، بیلد را بیهوده کند می‌کند. ./deploy.sh با مقدار خودکارش برنده
  # است، ولی بیلد دستی با docker compose همان پین را می‌گیرد.
  if [ "$total_mb" -ge 8192 ] && [[ "${pinned_heap:-}" =~ ^[0-9]+$ ]] && [[ "${heap:-}" =~ ^[0-9]+$ ]] && [ "$pinned_heap" -lt "$heap" ]; then
    warn "در .env مقدار NODE_HEAP_MB=${pinned_heap} پین شده که از ظرفیت این سرور
     (${heap}MB) کمتر است. ./deploy.sh خودش از مقدار خودکار استفاده می‌کند، ولی
     بیلد دستی با docker compose همان پین را می‌گیرد. اگر رم آزاد دارید، آن سطر
     را از .env پاک کنید تا انتخاب خودکار روی همه‌ی مسیرها اعمال شود."
  fi
  if [[ "${pinned_heap:-}" =~ ^[0-9]+$ ]] && [ "$pinned_heap" -gt $(( total_mb - 1024 )) ]; then
    warn "در .env مقدار NODE_HEAP_MB=${pinned_heap} پین شده که از سقف امن این سرور
     (${total_mb}MB رم+swap منهای ۱GB برای سیستم ≈ $(( total_mb - 1024 ))MB) بیشتر است.
     این مقدار در بیلد دستی (docker compose ...) اعمال می‌شود و همان قفل‌شدن
     روی Running TypeScript را برمی‌گرداند. آن سطر را از .env پاک کنید تا
     انتخاب خودکار اعمال شود — مگر اینکه دقیقاً بدانید چه می‌کنید."
  fi
fi
ok "Docker: $(docker --version | cut -d, -f1)"

if [ "$MODE" = "check" ]; then
  say "[check] تست دود روی استقرار فعلی"
  check_fail=0
  for path in /api/health / /blog /services /ideas /robots.txt /sitemap.xml; do
    code="$(curl -s -o /dev/null -w '%{http_code}' --max-time 10 "${BASE_URL}${path}" 2>/dev/null || true)"
    [ -n "$code" ] || code="000"
    if [ "$code" = "200" ]; then
      ok "$path → 200"
    else
      warn "$path → $code"
      check_fail=1
    fi
  done
  if [ "$check_fail" -ne 0 ]; then
    echo "  وضعیت ناسالم است — قبل از آپدیت docker compose ps و docker compose logs app را ببینید." >&2
    exit 1
  fi
  echo; echo "حالت --check تمام شد (هیچ تغییری اعمال نشد)."
  exit 0
fi

# ---------------------------------------------------------------------------
say "[2/8] همگام‌سازی نسخه با نام پوشه"
# ---------------------------------------------------------------------------
SITE_VERSION="$(basename "$PWD")"
current_version="$(env_val NEXT_PUBLIC_SITE_VERSION)"
if [ "$current_version" != "$SITE_VERSION" ]; then
  echo "  '$current_version' → '$SITE_VERSION'"
  safe_version="$(printf '%s' "$SITE_VERSION" | sed -e 's/[&|]/\\&/g')"
  if grep -q '^NEXT_PUBLIC_SITE_VERSION=' .env; then
    sed -i "s|^NEXT_PUBLIC_SITE_VERSION=.*|NEXT_PUBLIC_SITE_VERSION=$safe_version|" .env
  else
    printf '\nNEXT_PUBLIC_SITE_VERSION=%s\n' "$safe_version" >> .env
  fi
else
  echo "  نسخه از قبل همگام است: $SITE_VERSION"
fi
ok "نسخه: $SITE_VERSION"

# گزارش CI به پنل کنترل — فقط وقتی استقرار از خود پنل trigger شده باشد.
# پنل در POST /api/report رکورد را با همین ref پیدا می‌کند؛ ref ساختگی محلی
# هیچ رکوردی ندارد و گزارش همیشه ۴۰۰ می‌گرفت (باگ نسخه ۳.۲).
DEPLOY_REF="${ZENOX_DEPLOY_REF:-}"
report() { # $1=success|failed  $2=message
  if [ -n "$DEPLOY_REF" ] && [ -f scripts/zenox-report.mjs ]; then
    node scripts/zenox-report.mjs "$DEPLOY_REF" "$1" "$2" || true
  fi
}
if [ -n "$DEPLOY_REF" ]; then ok "ref استقرار از پنل: $DEPLOY_REF"; else echo "  استقرار دستی — گزارشی به پنل ارسال نمی‌شود"; fi

# ---------------------------------------------------------------------------
say "[3/8] بک‌آپ دیتابیس"
# ---------------------------------------------------------------------------
mkdir -p "$LOG_DIR"
if [ "$SKIP_BACKUP" = "1" ]; then
  warn "با --skip-backup رد شد"
elif docker compose ps --status running --services 2>/dev/null | grep -qx postgres; then
  backup_file="${LOG_DIR}/db-$(date +%F-%H%M%S).dump"
  if docker compose exec -T postgres sh -c 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc' > "$backup_file" 2>"${LOG_DIR}/backup-error.log"; then
    ok "بک‌آپ: $backup_file ($(du -h "$backup_file" | cut -f1)) — همه‌ی جدول‌ها، شامل content_revisions"
  else
    warn "بک‌آپ گرفته نشد (جزئیات: ${LOG_DIR}/backup-error.log) — ادامه می‌دهیم چون دیتابیس ممکن است هنوز بالا نیامده باشد"
    rm -f "$backup_file"
  fi
else
  echo "  postgres در حال اجرا نیست (نصب اولیه یا توقف موقت) — بک‌آپ لازم نیست"
fi

# ---------------------------------------------------------------------------
say "[4/8] بیلد ایمیج app  (لاگ: $BUILD_LOG)"
# ---------------------------------------------------------------------------
if [ "$MODE" = "no-build" ]; then
  warn "با --no-build رد شد"
else
  echo "  شروع بیلد — خروجی کامل در $BUILD_LOG ذخیره می‌شود."
  echo "  توجه: عددی مثل «(11/20)» در BuildKit شماره‌ی لایه است، نه گام اسکریپت."
  echo "  هر ${BUILD_HEARTBEAT}s یک خط وضعیت چاپ می‌شود (زمان، لاگ، آخرین خط)."
  echo "  ایمیج پایه از آینه (docker.arvancloud.ir) می‌آید؛ npm از رجیستری رسمی است."
  echo "  heap مرحله‌ی build: ${NODE_HEAP_MB:-پیش‌فرض Dockerfile}MB (قابل تغییر با NODE_HEAP_MB)"
  echo "  بازگشت ایمیج پایه به Docker Hub:  BASE_IMAGE=node:24-alpine ./deploy.sh"

  # ---------------------------------------------------------------
  # پایش زنده‌ی بیلد — بدون این، «گیر کردن» و «کند بودن شبکه» از هم
  # قابل‌تشخیص نیستند. خطوط وضعیت به stderr می‌روند تا لاگ بیلد تمیز بماند.
  # ---------------------------------------------------------------
  build_started=$(date +%s)
  (
    last_size=-1
    last_change=$build_started
    warned=0
    while :; do
      sleep "$BUILD_HEARTBEAT" 2>/dev/null || exit 0
      [ -f "$BUILD_LOG" ] || continue
      size=$(wc -c <"$BUILD_LOG" 2>/dev/null || echo 0)
      size=${size// /}
      now=$(date +%s)
      if [ "$size" != "$last_size" ]; then last_size=$size; last_change=$now; fi
      quiet=$(( now - last_change ))
      elapsed=$(( now - build_started ))
      last=$(grep -vE '^[[:space:]]*$' "$BUILD_LOG" 2>/dev/null | tail -1 | tr -d '\r' | cut -c1-96)
      printf '\033[2m  ⏱ %ss · لاگ %sKB · %ss بی‌تغییر | %s\033[0m\n' \
        "$elapsed" "$(( size / 1024 ))" "$quiet" "${last:-…}" >&2
      if [ "$quiet" -ge 180 ] && [ "$warned" -eq 0 ]; then
        warned=1
        printf '\033[1;33m  ! سه دقیقه بدون یک بایت تازه. اگر آخرین خط دانلود sha256 است، شبکه به Docker Hub کند/قطعه‌شده → BASE_IMAGE را به آینه بدهید؛ اگر npm است → شبکه/پروکسی (نصب خودش retry دارد و اگر آینه ست شده باشد، به رجیستری رسمی fallback می‌کند). (DEPLOY.md بخش ۴)\033[0m\n' >&2
      fi
    done
  ) &
  watcher_pid=$!

  set +e
  DOCKER_BUILDKIT=1 with_timeout "$BUILD_TIMEOUT" \
    docker compose --progress=plain build app 2>&1 | tee "$BUILD_LOG"
  build_status=${PIPESTATUS[0]}
  set -e

  kill "$watcher_pid" 2>/dev/null || true
  wait "$watcher_pid" 2>/dev/null || true
  echo "  بیلد در $(( $(date +%s) - build_started ))s تمام شد (کد $build_status)"
  if [ "$build_status" -eq 124 ]; then
    report failed "build timeout after ${BUILD_TIMEOUT}s"
    die "بیلد از سقف ${BUILD_TIMEOUT} ثانیه گذشت. لاگ: $BUILD_LOG
  آخرین خطوط لاگ:
$(tail -12 "$BUILD_LOG")
  اگر لایه‌ی node:24-alpine یا npm ci بود، مشکل «شبکه» است نه رم:
     BASE_IMAGE=node:24-alpine ./deploy.sh   (ایمیج پایه از Docker Hub)
     یا آینه‌ی دیگری: BASE_IMAGE=<mirror>/library/node:24-alpine ./deploy.sh
     npm پیش‌فرض از رجیستری رسمی می‌آید و خودش retry/fallback دارد؛ اگر آینه‌ی
     npm دادید و قطع شد: NPM_REGISTRY=https://registry.npmjs.org ./deploy.sh
  اگر آخرین خط مربوط به next build بود: روی سرور پررم heap را بالاتر ببرید
  (NODE_HEAP_MB=8192 ./deploy.sh)، روی سرور کم‌رم swap اضافه کنید، یا
  BUILD_TIMEOUT=3600 ./deploy.sh را اجرا کنید (DEPLOY.md بخش ۴)."
  fi
  if [ "$build_status" -ne 0 ]; then
    report failed "docker build failed (exit ${build_status})"
    if [ "$build_status" -eq 137 ]; then
      die "بیلد با کد ۱۳۷ (OOM) کشته شد — حافظه کافی نیست.
  اگر سرور رم آزاد دارد:  NODE_HEAP_MB=8192 ./deploy.sh
  اگر رم کم است: NODE_HEAP_MB=1536 ./deploy.sh یا swap اضافه کنید (DEPLOY.md بخش ۱).
  لاگ: $BUILD_LOG"
    fi
    die "بیلد شکست خورد (exit ${build_status}). ۴۰ خط آخر لاگ:
$(tail -40 "$BUILD_LOG")"
  fi
  ok "ایمیج ساخته شد"
fi

# ---------------------------------------------------------------------------
say "[5/8] بالا آوردن app (بدون دست‌زدن به دیتابیس و ولوم‌ها)"
# ---------------------------------------------------------------------------
if docker compose ps --status running --services 2>/dev/null | grep -qx postgres; then
  # آپدیت: postgres و ولوم‌ها (pgdata/uploads/deliverables) دست‌نخورده می‌مانند.
  docker compose up -d --no-deps app
else
  # نصب اولیه یا توقف کامل: دیتابیس هم باید بالا بیاید (depends_on: healthy).
  echo "  postgres در حال اجرا نیست → هر دو سرویس بالا می‌آیند"
  docker compose up -d
fi
ok "کانتینر جدید بالا آمد"

say "  انتظار برای healthy (حداکثر ${HEALTH_TIMEOUT}s)"
deadline=$(( $(date +%s) + HEALTH_TIMEOUT ))
healthy=0
while [ "$(date +%s)" -lt "$deadline" ]; do
  if curl -fsS --max-time 5 "$HEALTH_URL" >/dev/null 2>&1; then healthy=1; break; fi
  sleep 2
done
if [ "$healthy" -ne 1 ]; then
  docker compose logs app --tail 60 || true
  report failed "health check timeout"
  die "سرویس در ${HEALTH_TIMEOUT} ثانیه healthy نشد. لاگ بالا را ببینید.
  اگر خطای اتصال دیتابیس بود: docker compose ps و docker compose logs postgres را چک کنید."
fi
ok "سرویس سالم است"

# مهاجرت افزایشی هنگام استارت اپ اجرا می‌شود؛ این‌جا فقط مطمئن می‌شویم جدول
# نسخه‌های محتوا واقعاً ساخته شده است (هشدار، نه توقف استقرار).
revisions_table="$(docker compose exec -T postgres psql -U "${POSTGRES_USER:-postgres}" -d "${POSTGRES_DB:-zenoxweb}" -tAc "select to_regclass('public.content_revisions');" 2>/dev/null | tr -d '[:space:]')"
if [ "$revisions_table" = "content_revisions" ]; then
  ok "مهاجرت: جدول content_revisions موجود است"
else
  warn "جدول content_revisions ساخته نشده — لاگ app را برای خطای مهاجرت ببینید (docker compose logs app --tail 80)"
fi

# ---------------------------------------------------------------------------
say "[6/8] تست دود"
# ---------------------------------------------------------------------------
fail=0
for path in /api/health / /blog /services /ideas /robots.txt /sitemap.xml; do
  code="$(curl -s -o /dev/null -w '%{http_code}' --max-time 10 "${BASE_URL}${path}" || echo 000)"
  if [ "$code" = "200" ]; then ok "$path → 200"; else warn "$path → $code"; fail=1; fi
done
# صفحات ادمین بدون نشست باید ریدایرکت (۳۰۷/۳۰۸) بدهند؛ ۵۰۰ یعنی رندر/گارد
# صفحه شکسته است و استقرار نباید سبز شود.
for path in /admin/seo /admin/audit /admin/backup; do
  code="$(curl -s -o /dev/null -w '%{http_code}' --max-time 10 "${BASE_URL}${path}" || echo 000)"
  case "$code" in
    200|307|308) ok "$path → $code" ;;
    *) warn "$path → $code (انتظار ۲۰۰/۳۰۷)"; fail=1 ;;
  esac
done
# آدرس ناموجود باید ۴۰۴ واقعی بدهد، نه ۲۰۰ (soft-404 به سئو آسیب می‌زند).
code="$(curl -s -o /dev/null -w '%{http_code}' --max-time 10 "${BASE_URL}/blog/__missing__" || echo 000)"
if [ "$code" = "404" ]; then ok "404 واقعی برای آدرس ناموجود"; else warn "/blog/__missing__ → $code (انتظار ۴۰۴)"; fail=1; fi
# ریدایرکت دائمی باید ۳۰۸ باشد (نه ۳۰۷).
code="$(curl -s -o /dev/null -w '%{http_code}' --max-time 10 "${BASE_URL}/shop" || echo 000)"
if [ "$code" = "308" ]; then ok "/shop → 308"; else warn "/shop → $code (انتظار ۳۰۸)"; fail=1; fi

# ---------------------------------------------------------------------------
say "[7/8] تازه‌سازی صفحات ایستا و گزارش"
# ---------------------------------------------------------------------------
# توکن از AUTH_SECRET داخل همان کانتینر مشتق می‌شود؛ بدون توکن، endpoint
# حتی از IP داخلی هم ۴۰۱ می‌دهد (جلوگیری از جعل X-Forwarded-For).
docker compose exec -T app node -e "const c=require('crypto');const t=c.createHmac('sha256',process.env.AUTH_SECRET||'').update('zenoxweb:internal-revalidate:v1').digest('hex');fetch('http://127.0.0.1:3000/api/internal/revalidate-public',{method:'POST',headers:{'x-internal-token':t}}).then(r=>r.json()).then(j=>console.log('revalidate:',JSON.stringify(j))).catch(e=>console.log('revalidate skipped:',e.message))" 2>/dev/null || warn "revalidate اجرا نشد (بعد از بیلد اول ممکن است روت آماده نباشد)"
# IndexNow — بهترین‌تلاش؛ اگر کلید/شبکه/سرویس در دسترس نبود، استقرار متوقف نمی‌شود.
# همان توکن HMAC داخلی استفاده می‌شود تا روت برای عموم باز نشود.
docker compose exec -T app node -e "const c=require('crypto');const t=c.createHmac('sha256',process.env.AUTH_SECRET||'').update('zenoxweb:internal-revalidate:v1').digest('hex');fetch('http://127.0.0.1:3000/api/indexnow',{method:'POST',headers:{'x-internal-token':t}}).then(r=>r.json()).then(j=>console.log('indexnow:',JSON.stringify(j))).catch(e=>console.log('indexnow skipped:',e.message))" 2>/dev/null || warn "IndexNow اجرا نشد (روت/شبکه در دسترس نبود)"
if [ "$fail" -eq 0 ]; then
  report success "build ok, smoke ok"
else
  report failed "build ok but smoke had failures"
fi

# ---------------------------------------------------------------------------
say "[8/8] خلاصه"
# ---------------------------------------------------------------------------
echo "  نسخه:        $SITE_VERSION"
echo "  وضعیت:       $([ "$fail" -eq 0 ] && echo 'سالم ✓' || echo 'با هشدار — به خروجی گام ۶ نگاه کنید')"
echo "  لاگ بیلد:    $BUILD_LOG"
echo "  سرویس‌ها:    docker compose ps"
echo "  لاگ اپ:      docker compose logs -f app"

if [ "$fail" -ne 0 ]; then
  exit 1
fi
