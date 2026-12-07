/**
 * بلوک‌های ماژولار توضیحات نمونه‌کار — ماژول خالص (بدون React و بدون دیتابیس).
 *
 * چرا؟ تا امروز `portfolio_items.description` یک رشته‌ی ساده بود و در صفحه‌ی
 * نمونه‌کار هر خطش یک پاراگراف می‌شد؛ یعنی نه تیتر پررنگ می‌شد ساخت، نه لیست
 * و نه نقل‌قول. حالا توضیحات یک آرایه از بلوک است:
 *
 *   تیتر • متن • لیست • نقل‌قول
 *
 * سه مصرف‌کننده از همین یک منبع تغذیه می‌شوند تا رفتار سه‌جا از هم جدا نشود:
 *  ۱) اکشن سرور (اعتبارسنجی/ذخیره) — `parsePortfolioBlocks`
 *  ۲) ادیتور پنل (پیش‌نمایش زنده) — `blocksFromDescription` برای مهاجرت نرم
 *  ۳) صفحه‌ی عمومی `/ideas/[slug]` — `PortfolioBlocks`
 *
 * سازگاری با گذشته: نمونه‌کارهای قدیمی `blocks` خالی دارند و همان رندر
 * خط‌به‌خط قبلی برایشان اجرا می‌شود؛ در اولین ویرایش، متن قدیمی به بلوک متن
 * تبدیل و نمایش داده می‌شود. `description` همیشه به‌عنوان متن ساده‌ی مشتق‌شده
 * (`portfolioBlocksText`) نگه داشته می‌شود تا متای سئو، متاساز هوشمند،
 * پیش‌بررسی سئو و داده‌ی ساخت‌یافته بدون تغییر کار کنند.
 */

export type PortfolioBlock =
  | { id: string; type: "heading"; text: string; level: 2 | 3 }
  | { id: string; type: "text"; text: string }
  | { id: string; type: "list"; style: "bullet" | "number"; items: string[] }
  | { id: string; type: "quote"; text: string; source: string };

/** سقف تعداد بلوک — یک توضیح نمونه‌کار واقعاً به بیشتر از این نمی‌رسد. */
export const PORTFOLIO_BLOCKS_MAX = 30;

const MAX_BODY = 4000;
const MAX_HEADING = 160;
const MAX_LIST_ITEMS = 12;
const MAX_LIST_ITEM = 300;
const MAX_SOURCE = 120;
const MAX_ID = 64;

function clean(value: unknown, max: number): string {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

/**
 * پارسر مقاوم: هر ورودی خراب (null، رشته‌ی نامعتبر، آبجکت ناشناخته) آرایه‌ی
 * خالی یا آرایه‌ی تمیزشده برمی‌گرداند و هرگز throw نمی‌کند. بلوکِ خالی حذف
 * می‌شود تا ذخیره‌ی ادیتور بدون متن، صفحه را با فاصله‌های خالی پر نکند.
 */
export function parsePortfolioBlocks(value: unknown): PortfolioBlock[] {
  let raw: unknown = value;
  if (typeof raw === "string") {
    try {
      raw = JSON.parse(raw);
    } catch {
      return [];
    }
  }
  if (!Array.isArray(raw)) return [];

  const blocks: PortfolioBlock[] = [];
  const seenIds = new Set<string>();

  for (const entry of raw) {
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) continue;
    const row = entry as Record<string, unknown>;

    // شناسه فقط برای key ری‌اکت است؛ مقدار تکراری/نامعتبر با شناسه‌ی امن
    // جایگزین می‌شود تا رندر دو بلوک با یک key خراب نشود.
    const rawId = clean(row.id, MAX_ID);
    let id = rawId || `pb-${blocks.length + 1}`;
    if (seenIds.has(id)) {
      let suffix = 2;
      while (seenIds.has(`${id}-${suffix}`)) suffix += 1;
      id = `${id}-${suffix}`;
    }

    if (row.type === "heading") {
      const text = clean(row.text, MAX_HEADING);
      if (!text) continue;
      seenIds.add(id);
      blocks.push({ id, type: "heading", text, level: row.level === 3 ? 3 : 2 });
    } else if (row.type === "text") {
      const text = clean(row.text, MAX_BODY);
      if (!text) continue;
      seenIds.add(id);
      blocks.push({ id, type: "text", text });
    } else if (row.type === "list") {
      const items = Array.isArray(row.items)
        ? row.items
            .map((item) => clean(item, MAX_LIST_ITEM))
            .filter(Boolean)
            .slice(0, MAX_LIST_ITEMS)
        : [];
      if (items.length === 0) continue;
      seenIds.add(id);
      blocks.push({
        id,
        type: "list",
        style: row.style === "number" ? "number" : "bullet",
        items,
      });
    } else if (row.type === "quote") {
      const text = clean(row.text, MAX_BODY);
      if (!text) continue;
      seenIds.add(id);
      blocks.push({ id, type: "quote", text, source: clean(row.source, MAX_SOURCE) });
    }

    if (blocks.length >= PORTFOLIO_BLOCKS_MAX) break;
  }

  return blocks;
}

/**
 * متن ساده‌ی مشتق‌شده از بلوک‌ها — همان چیزی که در `description` ذخیره می‌شود.
 * عمداً بدون علامت‌های تزئینی (بولت/دیزاین) است تا در متای سئو و جست‌وجوی
 * داخلی متن تمیز بماند.
 */
export function portfolioBlocksText(blocks: readonly PortfolioBlock[]): string {
  return blocks
    .map((block) => {
      if (block.type === "list") return block.items.join("\n");
      if (block.type === "quote") {
        return block.source ? `${block.text}\n${block.source}` : block.text;
      }
      return block.text;
    })
    .join("\n\n")
    .trim();
}

/**
 * تبدیل متن قدیمی (هر خط یک پاراگراف) به بلوک متن — فقط برای شروع ویرایش.
 * هیچ‌جا داده‌ی دیتابیس را به‌صورت خودکار بازنویسی نمی‌کند.
 */
export function blocksFromDescription(description: string): PortfolioBlock[] {
  return description
    .split(/\n+/)
    .map((line) => line.trim())
    .filter(Boolean)
    .slice(0, PORTFOLIO_BLOCKS_MAX)
    .map((text, index) => ({
      id: `pb-seed-${index + 1}`,
      type: "text" as const,
      text: text.slice(0, MAX_BODY),
    }));
}
