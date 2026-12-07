/**
 * استخر هوش مصنوعی چند-Provider (نسخه ۲.۴ — تصمیم مالک):
 *
 * سه سرویس پشتیبانی می‌شود — دو اولی با پروتکل استاندارد OpenAI و گوگل با
 * سازگاری OpenAI خودش (endpoint مجزا ولی همان شکل درخواست/پاسخ):
 *
 *  ۱) z.ai (GLM-5.3):
 *     ZAI_API_KEY / ZAI_API_KEYS (چند کلید با کاما)
 *     مدل‌ها: glm-5.3 (قوی) → glm-5.3-flash (سریع)
 *
 *  ۲) Qwen / Alibaba DashScope:
 *     QWEN_API_KEY / QWEN_API_KEYS (چند کلید با کاما)
 *     مدل‌ها: qwen-plus (قوی) → qwen-flash / qwen-turbo (سریع)
 *     Endpoint بین‌المللی: https://dashscope-intl.aliyuncs.com/compatible-mode/v1
 *     (برای ریجن چین: QWEN_BASE_URL=https://dashscope.aliyuncs.com/compatible-mode/v1)
 *
 *  ۳) Google (Gemini) — جدید در نسخه ۲.۴:
 *     GOOGLE_API_KEY / GOOGLE_API_KEYS (چند کلید با کاما — هر کلید از
 *     AI Studio یک پروژه دارد و سقف رایگان مستقل)
 *     Endpoint سازگار با OpenAI: https://generativelanguage.googleapis.com/v1beta/openai
 *     مدل‌ها: gemini-2.5-flash (سریع/ارزان) → gemini-2.5-pro (قوی)
 *
 * رفتار Failover (تصمیم مالک):
 *   حلقه‌ی Providerها (z.ai → Qwen → Google) → حلقه‌ی کلیدهای همان Provider →
 *   حلقه‌ی مدل‌ها (قوی → سریع). هر کلیدی که سهمیه‌اش تمام شود (429/quota) یا
 *   نامعتبر باشد (401) کنار گذاشته می‌شود و درخواست به ترکیب بعدی می‌رود — هیچ
 *   درخواستی به‌خاطر اتمام سهمیه شکست نمی‌خورد مگر همه‌چیز تمام شده باشد.
 *
 * مانیتورینگ: مصرف توکن هر کلید در حافظه شمرده و از getStatus() خوانده می‌شود
 * (صفحه /admin/ai). سهمیه‌ها نیمه‌شب UTC (۰۳:۳۰ تهران) فرض ریست‌اند.
 */

export type ProviderKey = "zai" | "qwen" | "google";

export type AiMessage = { role: "system" | "user" | "assistant"; content: string };

export type AiResult =
  | {
      ok: true;
      content: string;
      promptTokens: number;
      completionTokens: number;
      durationMs: number;
      /** کلید/مدلی که واقعا پاسخ داده (برای نمایش در پنل) */
      usedProvider: ProviderKey;
      usedKeyIndex: number;
      usedModel: string;
    }
  | { ok: false; error: string };

const ENDPOINTS: Record<ProviderKey, string> = {
  // ZAI_BASE_URL: بین‌المللی api.z.ai یا چینی open.bigmodel.cn — کلید مالک
  // روی bigmodel.cn (Zhipu چین) کار می‌کند (تست شده: glm-4.5-flash → 200 OK)،
  // پس پیش‌فرض هوشمند: اگر env ست نشده باشد bigmodel.cn امتحان می‌شود.
  zai: process.env.ZAI_BASE_URL?.trim() || "https://open.bigmodel.cn/api/paas/v4",
  qwen: process.env.QWEN_BASE_URL?.trim() || "https://dashscope-intl.aliyuncs.com/compatible-mode/v1",
  // Google Gemini — endpoint رسمی سازگار با OpenAI (chat/completions دارد)
  google: process.env.GOOGLE_BASE_URL?.trim() || "https://generativelanguage.googleapis.com/v1beta/openai",
};

/** مدل‌های هر Provider — ترتیب = اولویت (اولین = پیش‌فرض). */
const MODELS: Record<ProviderKey, string[]> = {
  // ترتیب بر اساس تست واقعی کلید مالک (تاریخ تست): glm-4.7-flash فعلاً
  // پاسخ 200 می‌دهد (۳ بار متوالی)؛ glm-5.3/5.3-flash پکیج‌شان هنوز به کلید
  // وصل نیست (429/1113) — به‌محض فعال‌شدن پکیج، خودکار به آن‌ها سوییچ نمی‌کنیم
  // چون 429 کلید را قفل می‌کند؛ برای اولویت دادن به 5.3 کافی است مالک
  // AI_ZAI_MODELS را در .env ست کند (مثلا "glm-5.3-flash,glm-4.7-flash").
  zai: ["glm-4.7-flash", "glm-4.5-flash", "glm-5.3-flash", "glm-5.3"],
  qwen: ["qwen-flash", "qwen-plus", "qwen-turbo"],
  // Gemini: flash سریع/ارزان است و برای چک‌های دوره‌ای کافی؛ pro فقط وقتی
  // flash پاسخ نداد امتحان می‌شود.
  google: ["gemini-2.5-flash", "gemini-2.5-pro"],
};

/** override اختیاری ترتیب مدل‌ها از env — AI_ZAI_MODELS=glm-5.3-flash,glm-4.7-flash */
function modelsFor(provider: ProviderKey): string[] {
  if (provider === "zai") {
    const raw = process.env.AI_ZAI_MODELS?.trim();
    if (raw) {
      const list = raw.split(",").map((s) => s.trim()).filter(Boolean);
      if (list.length > 0) return list;
    }
  }
  return MODELS[provider];
}

// ------------------- خواندن کلیدها (مرکز اتصالات → env) ----------------------
//
// نسخه ۲.۲.۰: کلیدها می‌توانند از دیتابیس (جدول integration_configs، صفحه
// /admin/connections) بیایند. چون این ماژول sync است و دیتابیس async، از یک
// کش کوتاه (۱۰ ثانیه) استفاده می‌کنیم تا در هر درخواست یک کوئری اضافه
// نزنیم؛ بعد از ذخیره در پنل، حداکثر ۱۰ ثانیه بعد کلید جدید اعمال می‌شود.

function readKeys(primary?: string, fallback?: string): string[] {
  const raw = primary?.trim() || fallback?.trim() || "";
  return raw
    .split(",")
    .map((k) => k.trim())
    .filter(Boolean);
}

const globalForAiConfig = globalThis as typeof globalThis & {
  __zenoxAiDbConfig?: { keys: { zai: string[]; qwen: string[]; google: string[] } | null; fetchedAt: number };
};
const AI_DB_CONFIG_TTL_MS = 10_000;

/** کش کوتاه کلیدهای دیتابیس — null یعنی در دیتابیس چیزی ثبت نشده. */
async function dbKeys(): Promise<{ zai: string[]; qwen: string[]; google: string[] } | null> {
  const cached = globalForAiConfig.__zenoxAiDbConfig;
  if (cached && Date.now() - cached.fetchedAt < AI_DB_CONFIG_TTL_MS) return cached.keys;
  try {
    const { getAiConfig } = await import("@/lib/integrations");
    const cfg = await getAiConfig();
    // اگر هیچ رکورد AI در دیتابیس نباشد، getAiConfig خودش env را می‌خواند؛
    // برای اینکه env دوبار جمع نشود، اینجا فقط حالت «رکورد دیتابیس» را می‌خواهیم.
    let keys: { zai: string[]; qwen: string[]; google: string[] } | null = null;
    if (cfg) {
      // تشخیص: اگر مقدارها با env یکسان‌اند، بازهم مشکلی نیست — همان استفاده می‌شود.
      keys = { zai: readKeys(cfg.zaiKeys), qwen: readKeys(cfg.qwenKeys), google: readKeys(cfg.googleKeys) };
    }
    globalForAiConfig.__zenoxAiDbConfig = { keys, fetchedAt: Date.now() };
    return keys;
  } catch {
    return null;
  }
}

async function keysForAsync(provider: ProviderKey): Promise<string[]> {
  const db = await dbKeys();
  const dbList = db ? (provider === "zai" ? db.zai : provider === "qwen" ? db.qwen : db.google) : [];
  if (db && dbList.length > 0) return dbList;
  if (provider === "zai") {
    return readKeys(process.env.ZAI_API_KEYS, process.env.ZAI_API_KEY);
  }
  if (provider === "qwen") {
    return readKeys(process.env.QWEN_API_KEYS, process.env.QWEN_API_KEY);
  }
  return readKeys(process.env.GOOGLE_API_KEYS, process.env.GOOGLE_API_KEY);
}

function keysFor(provider: ProviderKey): string[] {
  if (provider === "zai") {
    return readKeys(process.env.ZAI_API_KEYS, process.env.ZAI_API_KEY);
  }
  if (provider === "qwen") {
    return readKeys(process.env.QWEN_API_KEYS, process.env.QWEN_API_KEY);
  }
  return readKeys(process.env.GOOGLE_API_KEYS, process.env.GOOGLE_API_KEY);
}

/** آیا حداقل یک Provider کلید دارد؟ (sync — فقط env؛ برای گاردهای سریع) */
export function isAiConfigured(): boolean {
  return keysFor("zai").length > 0 || keysFor("qwen").length > 0;
}

/** ترتیب Providerها برای failover — قابل تغییر با AI_PROVIDER_ORDER=zai,qwen,google */
function providerOrder(): ProviderKey[] {
  const raw = process.env.AI_PROVIDER_ORDER?.trim().toLowerCase();
  if (raw) {
    const list = raw
      .split(",")
      .map((s) => s.trim())
      .filter((s): s is ProviderKey => s === "zai" || s === "qwen" || s === "google");
    if (list.length > 0) return list;
  }
  return ["zai", "qwen", "google"];
}

// ------------------- وضعیت هر کلید (حافظه‌ی پروسه) ---------------------------

type KeyState = {
  usedTokens: number;
  requestCount: number;
  /** اگر true، این کلید سهمیه‌اش پر شده و تا ریست روزانه کنار گذاشته شده */
  quotaExhausted: boolean;
  exhaustedAt: Date | null;
  /** نقطه‌ی UTC که سهمیه‌ها فرض ریست دارند (00:00 UTC فردا) */
  quotaResetsAt: Date;
  lastError: string | null;
  /** خطای ۴۰۱ = کلید نامعتبر است؛ دیگر امتحان نمی‌شود */
  invalid: boolean;
};

function nextUtcMidnight(): Date {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1, 0, 0, 0, 0));
}

const globalForAi = globalThis as typeof globalThis & {
  __zenoxAiKeyStates?: Map<string, KeyState>;
};
const keyStates: Map<string, KeyState> = globalForAi.__zenoxAiKeyStates ?? new Map();
globalForAi.__zenoxAiKeyStates = keyStates;

function stateFor(provider: ProviderKey, index: number): KeyState {
  const key = `${provider}:${index}`;
  let st = keyStates.get(key);
  const resetsAt = nextUtcMidnight();
  if (!st || st.quotaResetsAt.getTime() !== resetsAt.getTime()) {
    // روز جدید (UTC) — شمارنده‌ها صفر شوند
    st = { usedTokens: 0, requestCount: 0, quotaExhausted: false, exhaustedAt: null, quotaResetsAt: resetsAt, lastError: null, invalid: false };
    keyStates.set(key, st);
  }
  return st;
}

// ------------------- مانیتورینگ (صفحه /admin/ai) -----------------------------

export type AiKeyStatus = {
  provider: ProviderKey;
  index: number;
  /** ماسک‌شده — فقط ۸ کاراکتر اول */
  masked: string;
  usedTokens: number;
  requestCount: number;
  quotaExhausted: boolean;
  invalid: boolean;
  lastError: string | null;
  quotaResetsAt: string;
};

export function getStatus(): { configured: boolean; providers: { key: ProviderKey; keyCount: number; keys: AiKeyStatus[] }[] } {
  const providers = providerOrder().map((key) => {
    const keys = keysFor(key);
    return {
      key,
      keyCount: keys.length,
      keys: keys.map((k, i) => {
        const st = stateFor(key, i);
        return {
          provider: key,
          index: i + 1,
          masked: k.length > 10 ? `${k.slice(0, 6)}••••${k.slice(-4)}` : "••••",
          usedTokens: st.usedTokens,
          requestCount: st.requestCount,
          quotaExhausted: st.quotaExhausted,
          invalid: st.invalid,
          lastError: st.lastError,
          quotaResetsAt: st.quotaResetsAt.toISOString(),
        };
      }),
    };
  });
  return { configured: providers.some((p) => p.keyCount > 0), providers };
}

/**
 * نسخه‌ی async با خواندن کلیدها از مرکز اتصالات (دیتابیس → env). برای صفحات
 * ادمین که RSC هستند و می‌توانند await کنند.
 */
export async function getStatusAsync(): Promise<{ configured: boolean; providers: { key: ProviderKey; keyCount: number; keys: AiKeyStatus[] }[] }> {
  const providers = await Promise.all(
    providerOrder().map(async (key) => {
      const keys = await keysForAsync(key);
      return {
        key,
        keyCount: keys.length,
        keys: keys.map((k, i) => {
          const st = stateFor(key, i);
          return {
            provider: key,
            index: i + 1,
            masked: k.length > 10 ? `${k.slice(0, 6)}••••${k.slice(-4)}` : "••••",
            usedTokens: st.usedTokens,
            requestCount: st.requestCount,
            quotaExhausted: st.quotaExhausted,
            invalid: st.invalid,
            lastError: st.lastError,
            quotaResetsAt: st.quotaResetsAt.toISOString(),
          };
        }),
      };
    }),
  );
  return { configured: providers.some((p) => p.keyCount > 0), providers };
}

/** سازگاری با کد قبلی — شکل قدیمی getZaiStatus (حالا مرکز اتصالات را هم می‌بیند). */
export async function getZaiStatus() {
  return getStatusAsync();
}

// ------------------- تشخیص خطا ----------------------------------------------

function isQuotaError(status: number, body: string): boolean {
  if (status === 429) {
    // کد 1305 = «شلوغی موقت» — نه اتمام سهمیه؛ نباید کلید قفل شود
    if (body.includes("1305") || body.includes("访问量过大") || body.includes("overloaded")) return false;
    return true;
  }
  const b = body.toLowerCase();
  return (
    status === 403 &&
    (b.includes("quota") || b.includes("exhaust") || b.includes("limit") || b.includes("余额") || b.includes("balance"))
  );
}

// ------------------- درخواست تک‌کلید -----------------------------------------

async function callWithKey(params: {
  provider: ProviderKey;
  key: string;
  keyIndex: number;
  model: string;
  messages: AiMessage[];
  temperature?: number;
  maxTokens?: number;
  timeoutMs?: number;
}): Promise<AiResult> {
  const started = Date.now();
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), params.timeoutMs ?? 60_000);

  try {
    const res = await fetch(`${ENDPOINTS[params.provider]}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${params.key}`,
        "Accept-Language": "en-US,en",
      },
      body: JSON.stringify({
        model: params.model,
        messages: params.messages,
        temperature: params.temperature ?? 0.6,
        max_tokens: params.maxTokens ?? 1024,
        stream: false,
      }),
      signal: controller.signal,
    });

    if (!res.ok) {
      const text = await res.text().catch(() => "");
      const st = stateFor(params.provider, params.keyIndex);
      st.lastError = `HTTP ${res.status}: ${text.slice(0, 200)}`;
      if (res.status === 401) st.invalid = true;
      if (isQuotaError(res.status, text)) {
        st.quotaExhausted = true;
        st.exhaustedAt = new Date();
      }
      return { ok: false, error: `HTTP ${res.status} از ${params.provider}/${params.model}: ${text.slice(0, 300)}` };
    }

    const data = (await res.json()) as {
      choices?: { message?: { content?: string } }[];
      usage?: { prompt_tokens?: number; completion_tokens?: number };
    };
    const content = data.choices?.[0]?.message?.content ?? "";
    // توجه: glm-4.5-flash گاهی با max_tokens کم همه توکن‌ها را در reasoning
    // می‌گذارد و content خالی برمی‌گردد — این را جدا از «پاسخ خالی واقعی»
    // هندل می‌کنیم تا کلید اشتباهی کنار گذاشته نشود.
    if (!content) {
      return { ok: false, error: "پاسخ خالی از سرویس هوش مصنوعی دریافت شد (احتمالا max_tokens کم است)." };
    }

    // ثبت مصرف در وضعیت کلید
    const st = stateFor(params.provider, params.keyIndex);
    st.usedTokens += (data.usage?.prompt_tokens ?? 0) + (data.usage?.completion_tokens ?? 0);
    st.requestCount += 1;
    st.lastError = null;

    return {
      ok: true,
      content,
      promptTokens: data.usage?.prompt_tokens ?? 0,
      completionTokens: data.usage?.completion_tokens ?? 0,
      durationMs: Date.now() - started,
      usedProvider: params.provider,
      usedKeyIndex: params.keyIndex,
      usedModel: params.model,
    };
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    stateFor(params.provider, params.keyIndex).lastError = msg.slice(0, 200);
    return {
      ok: false,
      error: msg.includes("abort") ? "زمان انتظار پاسخ سرویس هوش مصنوعی تمام شد." : `خطا در ارتباط با ${params.provider}: ${msg}`,
    };
  } finally {
    clearTimeout(timeout);
  }
}

// ------------------- نقطه‌ی ورود عمومی ---------------------------------------

/**
 * یک chat completion با failover کامل:
 *   حلقه‌ی Providerها (z.ai → qwen یا برعکس) → حلقه‌ی کلیدها → حلقه‌ی مدل‌ها.
 *
 * requestedModel اختیاری است؛ اگر مشخص باشد فقط همان مدل امتحان می‌شود (مثلا
 * «glm-5.3-flash»)، وگرنه همه‌ی مدل‌های هر Provider به ترتیب اولویت.
 */
export async function chatCompletion(params: {
  messages: AiMessage[];
  model?: string;
  temperature?: number;
  maxTokens?: number;
  timeoutMs?: number;
}): Promise<AiResult> {
  const order = providerOrder();
  const available: ProviderKey[] = [];
  for (const p of order) {
    if ((await keysForAsync(p)).length > 0) available.push(p);
  }
  if (available.length === 0) {
    return { ok: false, error: "هیچ کلید هوش مصنوعی تنظیم نشده است (مرکز اتصالات یا ZAI_API_KEYS/QWEN_API_KEYS/GOOGLE_API_KEYS)." };
  }
  let lastError = "هیچ کلید فعالی در استخر باقی نمانده است.";

  for (const provider of available) {
    const keys = await keysForAsync(provider);
    // اگر کاربر مدل با نام کامل خواسته، همان مدل؛ وگرنه همه مدل‌های Provider
    const models =
      params.model && MODELS[provider].includes(params.model)
        ? [params.model]
        : params.model
          ? [params.model]
          : modelsFor(provider);

    for (let ki = 0; ki < keys.length; ki++) {
      const st = stateFor(provider, ki);
      if (st.invalid || st.quotaExhausted) continue;

      for (const model of models) {
        const result = await callWithKey({ ...params, model, provider, key: keys[ki], keyIndex: ki });
        if (result.ok) return result;
        lastError = result.error;
        // اگر این کلید سهمیه‌اش تمام شد، مدل‌های بعدیِ همان کلید بی‌فایده‌اند
        if (stateFor(provider, ki).quotaExhausted || stateFor(provider, ki).invalid) break;
      }
    }
  }

  return { ok: false, error: lastError };
}
