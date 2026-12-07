/**
 * پل هویت Zenox Web ↔ Zenox Control (نسخه ۳.۴)
 *
 * دو جهت، دو راز، یک قرارداد:
 *  - `provision` — وقتی سفارشی تحویل می‌شود، مشتری و دامنه‌های تحویل‌شده با
 *    امضای HMAC به پنل کنترل می‌روند. هر ارسال در `control_sync_events` صف
 *    می‌شود تا قطعی شبکه باعث گم‌شدن هویت مشتری نشود.
 *  - `handoff` — دکمهٔ «پنل پایش» یک کد یک‌بارمصرف از پنل می‌گیرد و مرورگر را
 *    به آدرس برگشتی می‌فرستد؛ هیچ رمزی بین دو سیستم جابه‌جا نمی‌شود.
 *
 * تمام توابع این ماژول «بهترین تلاش» هستند و هیچ‌وقت خطای شبکه را به مسیر
 * اصلی (تغییر وضعیت سفارش یا رندر حساب) پرتاب نمی‌کنند.
 */

import { createHash, createHmac, randomBytes, randomUUID } from "node:crypto";
import { and, eq } from "drizzle-orm";

import { db, pool } from "@/db";
import { orders, siteSettings, users } from "@/db/schema";
import { SETTINGS_ID } from "@/lib/settings";
import { ensureSchema } from "@/lib/migrate";
import { canonicalPanelUrl } from "@/lib/zenox-control";
import { fetchWithTimeout } from "@/lib/http";

const PATH_PROVISION = "/api/integrations/zenox-web/provision";
const PATH_HANDOFF = "/api/integrations/zenox-web/handoff";
const MAX_ATTEMPTS = 8;

type BridgeConfig = {
  panelUrl: string;
  provisionSecret: string;
  handoffSecret: string;
};

export type BridgeProvisionPayload = {
  event: "customer.upsert" | "customer.archive";
  customer: {
    id: string;
    email: string;
    name: string;
    phone: string;
    status: "active" | "archived";
  };
  sites: {
    host: string;
    name: string;
    orderId: string;
    deliveredAt: string | null;
  }[];
  occurredAt: string;
};

export async function readBridgeConfig(): Promise<BridgeConfig | null> {
  try {
    await ensureSchema();
    const rows = await db
      .select({ controlIntegration: siteSettings.controlIntegration })
      .from(siteSettings)
      .where(eq(siteSettings.id, SETTINGS_ID))
      .limit(1);
    const cfg = rows[0]?.controlIntegration;
    if (!cfg || cfg.bridgeEnabled === false) return null;
    if (!cfg.bridgeProvisionSecret || !cfg.bridgeHandoffSecret) return null;
    return {
      panelUrl: canonicalPanelUrl(cfg.panelUrl),
      provisionSecret: cfg.bridgeProvisionSecret,
      handoffSecret: cfg.bridgeHandoffSecret,
    };
  } catch {
    return null;
  }
}function normalizeHost(value: string): string {
  const raw = value.trim();
  if (!raw) return "";
  try {
    return new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`)
      .hostname.toLowerCase()
      .replace(/\.$/, "")
      .replace(/^www\./, "");
  } catch {
    return "";
  }
}

/** می‌سازد، نه ارسال؛ تا صف همیشه تازه‌ترین وضعیت سفارش‌ها را بفرستد. */
export async function buildProvisionPayload(
  userId: string,
  event: "customer.upsert" | "customer.archive",
): Promise<BridgeProvisionPayload | null> {
  const userRows = await db
    .select({
      id: users.id,
      name: users.name,
      email: users.email,
      phone: users.phone,
      isActive: users.isActive,
    })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);
  const user = userRows[0];
  if (!user) return null;

  const delivered = await db
    .select({
      id: orders.id,
      domain: orders.domain,
      deliveredAt: orders.deliveredAt,
    })
    .from(orders)
    .where(and(eq(orders.customerId, userId), eq(orders.status, "DELIVERED")));

  const seen = new Set<string>();
  const sites: BridgeProvisionPayload["sites"] = [];
  for (const order of delivered) {
    const host = normalizeHost(order.domain ?? "");
    if (!host || seen.has(host)) continue;
    seen.add(host);
    sites.push({
      host,
      name: host,
      orderId: order.id,
      deliveredAt: order.deliveredAt?.toISOString() ?? null,
    });
  }

  return {
    event,
    customer: {
      id: user.id,
      email: user.email,
      name: user.name,
      phone: user.phone ?? "",
      status: user.isActive ? "active" : "archived",
    },
    sites,
    occurredAt: new Date().toISOString(),
  };
}

function signature(secret: string, timestamp: string, nonce: string, body: string): string {
  return createHmac("sha256", secret).update(`${timestamp}.${nonce}.${body}`).digest("hex");
}

async function postSigned(
  config: BridgeConfig,
  path: string,
  secret: string,
  payload: unknown,
  eventId: string,
): Promise<{ ok: boolean; status: number; data: Record<string, unknown> | null; error: string | null }> {
  const body = JSON.stringify(payload);
  const timestamp = String(Math.floor(Date.now() / 1000));
  const nonce = randomBytes(16).toString("hex");
  try {
    const response = await fetchWithTimeout(`${config.panelUrl}${path}`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-zenox-timestamp": timestamp,
        "x-zenox-nonce": nonce,
        "x-zenox-signature": signature(secret, timestamp, nonce, body),
        "x-zenox-event-id": eventId.slice(0, 150),
      },
      body,
      timeoutMs: 20_000,
    });
    let data: Record<string, unknown> | null = null;
    try {
      data = (await response.json()) as Record<string, unknown>;
    } catch {
      data = null;
    }
    return {
      ok: response.ok,
      status: response.status,
      data,
      error: response.ok ? null : String(data?.error ?? `HTTP ${response.status}`),
    };
  } catch (error) {
    return {
      ok: false,
      status: 0,
      data: null,
      error: error instanceof Error ? error.message : "fetch failed",
    };
  }
}

/**
 * یک رویداد را در صف می‌گذارد. کلید idempotency از دادهٔ واقعی ساخته می‌شود،
 * نه از زمان: تحویل دوبارهٔ همان سفارش رکورد جدید نمی‌سازد، ولی اضافه‌شدن
 * یک دامنه یا تغییر وضعیت، کلید تازه می‌دهد.
 */
export async function enqueueCustomerSync(
  userId: string,
  event: "customer.upsert" | "customer.archive" = "customer.upsert",
): Promise<void> {
  try {
    await ensureSchema();
    const payload = await buildProvisionPayload(userId, event);
    if (!payload) return;
    const key = createHash("sha256")
      .update(
        JSON.stringify({
          userId,
          event,
          status: payload.customer.status,
          sites: payload.sites.map((site) => site.host).sort(),
        }),
      )
      .digest("hex")
      .slice(0, 48);
    await pool.query(
      `insert into control_sync_events (id, user_id, event, idempotency_key)
       values ($1, $2, $3, $4)
       on conflict (idempotency_key) do update set
         next_attempt_at = now(),
         status = case when control_sync_events.status = 'failed' then 'pending'
                       else control_sync_events.status end`,
      [randomUUID(), userId, event, `${event}:${key}`],
    );
  } catch (error) {
    console.error(
      "[control-bridge] enqueue failed:",
      error instanceof Error ? error.message : error,
    );
  }
}

/** ارسال ردیف‌های سررسیده؛ هر شکست با backoff نمایی دوباره تلاش می‌شود. */
export async function processSyncQueue(limit = 10): Promise<{ sent: number; failed: number }> {
  let config: BridgeConfig | null = null;
  try {
    config = await readBridgeConfig();
    if (!config) return { sent: 0, failed: 0 };
  } catch {
    return { sent: 0, failed: 0 };
  }

  let sent = 0;
  let failed = 0;
  try {
    const due = await pool.query<{
      id: string;
      user_id: string;
      event: "customer.upsert" | "customer.archive";
      attempts: number;
    }>(
      `select id, user_id, event, attempts
         from control_sync_events
        where status in ('pending', 'failed')
          and next_attempt_at <= now()
        order by created_at asc
        limit $1`,
      [Math.min(Math.max(limit, 1), 50)],
    );

    for (const row of due.rows) {
      const payload = await buildProvisionPayload(row.user_id, row.event);
      if (!payload) {
        await pool.query(
          "update control_sync_events set status = 'failed', last_error = $2 where id = $1",
          [row.id, "customer not found"],
        );
        failed += 1;
        continue;
      }

      const result = await postSigned(
        config,
        PATH_PROVISION,
        config.provisionSecret,
        payload,
        `${row.id}:${row.attempts}`,
      );

      // 409 «replay» یعنی همین بدنه قبلاً اعمال شده — موفق حساب می‌شود.
      if (result.ok || (result.status === 409 && result.data?.code === "replay")) {
        await pool.query(
          "update control_sync_events set status = 'sent', sent_at = now(), last_error = null where id = $1",
          [row.id],
        );
        sent += 1;
        continue;
      }

      const attempts = row.attempts + 1;
      const exhausted = attempts >= MAX_ATTEMPTS;
      const retryMinutes = Math.min(2 ** attempts, 60);
      await pool.query(
        `update control_sync_events
            set status = $2,
                attempts = $3,
                last_error = $4,
                next_attempt_at = now() + ($5 || ' minutes')::interval
          where id = $1`,
        [
          row.id,
          exhausted ? "failed" : "pending",
          attempts,
          result.error ?? "unknown error",
          exhausted ? 1440 : retryMinutes,
        ],
      );
      failed += 1;
    }
  } catch (error) {
    console.error(
      "[control-bridge] queue failed:",
      error instanceof Error ? error.message : error,
    );
  }
  return { sent, failed };
}

/** دکمهٔ «همگام‌سازی همه» در تنظیمات: همهٔ مشتریان دارای سفارش تحویل‌شده. */
export async function syncAllDeliveredCustomers(): Promise<{ queued: number }> {
  try {
    await ensureSchema();
    const rows = await pool.query<{ customer_id: string }>(
      `select distinct customer_id from orders where status = 'DELIVERED'`,
    );
    for (const row of rows.rows) {
      await enqueueCustomerSync(row.customer_id, "customer.upsert");
    }
    await processSyncQueue(50);
    return { queued: rows.rows.length };
  } catch {
    return { queued: 0 };
  }
}

/**
 * کد ورود یک‌بارمصرف از پنل کنترل می‌گیرد. خروجی همان URLی است که مرورگر
 * مشتری باید به آن برود؛ کد در پنل ۹۰ ثانیه اعتبار دارد.
 */
export async function createPortalHandoffUrl(userId: string): Promise<string | null> {
  try {
    const config = await readBridgeConfig();
    if (!config) return null;
    const userRows = await db
      .select({ id: users.id, email: users.email })
      .from(users)
      .where(eq(users.id, userId))
      .limit(1);
    const user = userRows[0];
    if (!user) return null;

    const result = await postSigned(
      config,
      PATH_HANDOFF,
      config.handoffSecret,
      { externalId: user.id, email: user.email },
      `handoff:${user.id}:${Date.now()}`,
    );
    if (!result.ok) {
      console.error("[control-bridge] handoff failed:", result.error);
      return null;
    }
    // Build the browser URL from our own configured panel origin. The panel's
    // `url` field is informational; using it directly would trust whatever
    // origin the remote response names.
    const path =
      typeof result.data?.path === "string"
        ? result.data.path
        : (() => {
            try {
              const parsed = new URL(String(result.data?.url ?? ""));
              return `${parsed.pathname}${parsed.search}`;
            } catch {
              return "";
            }
          })();
    if (!path.startsWith("/api/portal/sso/callback?")) return null;
    return `${config.panelUrl}${path}`;
  } catch {
    return null;
  }
}
