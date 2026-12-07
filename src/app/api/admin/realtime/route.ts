import type pg from "pg";
import { Client } from "pg";

import { getCurrentUser } from "@/lib/auth";
import { ADMIN_EVENTS_CHANNEL } from "@/lib/realtime";

export const dynamic = "force-dynamic";
// فقط Node runtime — ماژول pg در Edge کار نمی‌کند.
export const runtime = "nodejs";

/**
 * Endpoint متمرکز SSE برای Realtime پنل ادمین (فاز ۱).
 *
 * نکات سازگاری:
 * - Cloudflare/پراکسی‌ها پاسخ streaming را بافر می‌کنند؛ هدر
 *   X-Accel-Buffering: no و no-transform این را خنثی می‌کند.
 * - heartbeat هر ۲۵ ثانیه (کمتر از timeout رایج ۶۰ ثانیه‌ی پراکسی‌ها) اتصال
 *   را زنده نگه می‌دارد و مرورگر هم قطع‌شدن را زود تشخیص می‌دهد.
 * - EventSource مرورگر خودش reconnect می‌کند؛ در سمت سرور هم اگر کلاینت
 *   LISTEN قطع شود، تلاش مجدد با backoff انجام می‌شود.
 */

// در dev هات‌ریلود ماژول‌ها globalThis پاک می‌شود؛ کلاینت LISTEN و شمارنده‌ی
// اتصال‌ها را کش می‌کنیم تا هر ریلود اتصال جدید به دیتابیس نسازد.
const globalForRealtime = globalThis as typeof globalThis & {
  __zenoxListPgClient?: pg.Client;
  __zenoxListRefcount?: number;
  __zenoxListBackoff?: number;
};

async function getOrCreateListClient(): Promise<pg.Client> {
  const g = globalForRealtime;
  const existing = g.__zenoxListPgClient;
  // اگر کلاینت قبلی با خطا از سرویس خارج شده باشد، در on("error") از global
  // پاک شده و این‌جا کلاینت تازه ساخته می‌شود.
  if (existing) return existing;

  // کلاینت LISTEN جدا از pool اصلی است تا هیچ‌گاه کانکشن درخواست‌های عادی را
  // اشغال نکند (روی ۴ گیگ رم ناچیز — یک کانکشن تک برای همه‌ی ادمین‌ها مشترک است).
  const client = new Client({ connectionString: process.env.DATABASE_URL });
  client.on("error", () => {
    // خطای اتصال این‌جا مدیریت نمی‌شود؛ حلقه‌ی keepalive در connect-with-retry
    // مسئول reconnect است. فقط مطمئن می‌شویم کلاینت قدیمی کنار گذاشته شود.
    if (g.__zenoxListPgClient === client) {
      g.__zenoxListPgClient = undefined;
    }
  });
  await client.connect();
  await client.query(`LISTEN ${ADMIN_EVENTS_CHANNEL}`);
  g.__zenoxListPgClient = client;
  return client;
}

function waitForNotification(client: pg.Client, timeoutMs: number): Promise<pg.Notification | null> {
  return new Promise((resolve) => {
    const onNotification = (msg: pg.Notification) => {
      cleanup();
      resolve(msg);
    };
    const timer = setTimeout(() => {
      cleanup();
      resolve(null);
    }, timeoutMs);
    function cleanup() {
      clearTimeout(timer);
      client.removeListener("notification", onNotification);
    }
    client.on("notification", onNotification);
  });
}

export async function GET(request: Request) {
  const user = await getCurrentUser();
  // نسخه ۲.۰.۳ — نقش SUPPORT هم اعلان زنده می‌گیرد (پنل پشتیبانی هم واقعی‌
  //  شده است؛ تصمیم مالک: بخش پشتیبانی کاملاً متصل به CRM/تسک‌ها).
  if (!user || (user.role !== "ADMIN" && user.role !== "OWNER" && user.role !== "SUPPORT")) {
    return new Response("Forbidden", { status: 403 });
  }

  const encoder = new TextEncoder();
  let closed = false;
  let heartbeatTimer: ReturnType<typeof setInterval> | null = null;
  let listenerLoop = true;

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (event: string, data: unknown) => {
        if (closed) return;
        try {
          controller.enqueue(
            encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`),
          );
        } catch {
          // کنترلر بسته شده — بی‌اهمیت
        }
      };

      // رویداد اولیه: کلاینت با موفقیت وصل شد
      send("connected", { at: new Date().toISOString(), userId: user.id });

      // --- حلقه‌ی گیرنده‌ی NOTIFY با reconnect داخلی ---
      (async () => {
        while (listenerLoop && !closed) {
          try {
            const client = await getOrCreateListClient();
            while (listenerLoop && !closed) {
              const notification = await waitForNotification(client, 20_000);
              if (!notification) continue; // timeout → دوباره منتظر می‌مانیم
              if (closed || !listenerLoop) break;
              let payload: unknown = notification.payload;
              try {
                payload = JSON.parse(notification.payload ?? "{}");
              } catch {
                // payload غیر JSON — همان رشته خام فرستاده می‌شود
              }
              send("event", payload);
            }
          } catch {
            // اتصال LISTEN قطع شده — پس از backoff کوتاه دوباره تلاش می‌کنیم.
            if (!listenerLoop || closed) break;
            await new Promise((r) => setTimeout(r, 2000));
          }
        }
      })();

      // --- heartbeat هر ۲۵ ثانیه ---
      heartbeatTimer = setInterval(() => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(`: hb ${Date.now()}\n\n`));
        } catch {
          /* بسته — بی‌اهمیت */
        }
      }, 25_000);

      // --- تمیزکاری هنگام قطع کلاینت ---
      // ReadableStream API استاندارد cancel() در همه‌ی runtimeها هنگام قطع
      // کلاینت فراخوانی نمی‌شود؛ به همین دلیل signal درخواست را هم گوش می‌دهیم
      // (Next.js هنگام disconnect مرورگر، request.signal را abort می‌کند).
      const onAbort = () => {
        closed = true;
        listenerLoop = false;
        if (heartbeatTimer) clearInterval(heartbeatTimer);
        try {
          controller.close();
        } catch {
          /* قبلا بسته شده — بی‌اهمیت */
        }
      };
      if (request.signal.aborted) onAbort();
      else request.signal.addEventListener("abort", onAbort, { once: true });
    },
    cancel() {
      closed = true;
      listenerLoop = false;
      if (heartbeatTimer) clearInterval(heartbeatTimer);
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-store, no-transform, must-revalidate",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
