/**
 * تطبیق قواعد robots.txt — این دور
 *
 * چرا این فایل؟ یک `Disallow: /id` در متن robots کافی بود تا کل `/ideas/*`
 * برای گوگل مسدود شود، بدون اینکه هیچ‌جای پنل هشدار بدهد. این ماژول همان
 * الگوریتم گوگل را پیاده می‌کند تا پنل سئو بتواند **قبل از انتشار** نشان دهد
 * هر آدرس مهم چه وضعیتی دارد و کدام قاعده برنده است.
 *
 * الگوریتم گوگل (مستندات رسمی):
 *  - گروه مربوط به user-agent انتخاب می‌شود؛ اگر گروه دقیقی نبود، `*`.
 *  - گروه دقیق جایگزین `*` می‌شود (قواعدشان ادغام نمی‌شود).
 *  - طولانی‌ترین الگوی منطبق برنده است (نه اولین خط).
 *  - در تساوی طول، Allow برنده است (کم‌محدودکننده‌تر).
 *  - `*` هر دنباله‌ای و `$` انتهای مسیر را می‌بندد.
 *
 * این ماژول کاملاً خالص است تا هم در پنل و هم در تست بدون دیتابیس اجرا شود.
 */

export type RobotsRule = {
  /** allow | disallow */
  type: "allow" | "disallow";
  /** الگوی خام، مثلاً `/ideas` یا `/cdn-cgi/` */
  pattern: string;
  /** طول الگوی بدون `$` — معیار اولویت گوگل */
  length: number;
  /** شماره‌ی خط در متن (۱-محور) برای نمایش در پنل */
  line: number;
};

export type RobotsMatch = {
  allowed: boolean;
  /** قاعده‌ی برنده؛ null یعنی هیچ قاعده‌ای منطبق نشد (پیش‌فرض: مجاز) */
  rule: RobotsRule | null;
};

export type RobotsAccessRow = {
  url: string;
  allowed: boolean;
  rule: RobotsRule | null;
  /** آیا این آدرس باید برای گوگل باز باشد؟ (برای هشدار پنل) */
  shouldBeAllowed: boolean;
};

type Group = {
  agents: string[];
  rules: RobotsRule[];
};

/** آدرس‌هایی که اگر مسدود شوند یعنی محتوای عمومی از دست رفته است. */
export const CRITICAL_PUBLIC_PATHS = [
  "/",
  "/services",
  "/services/web-design",
  "/services/seo",
  "/about",
  "/pricing",
  "/ideas",
  "/ideas/",
  "/blog",
  "/blog/",
  "/consultation",
  "/faq",
  "/contact",
  "/platform",
  "/api/brand/logo",
  "/api/media/",
] as const;

/** آدرس‌هایی که عمداً خصوصی‌اند؛ مسدود بودنشان درست است. */
export const EXPECTED_PRIVATE_PATHS = [
  "/admin",
  "/account",
  "/support/tickets",
  "/pay/example-token",
  "/contract/example-token",
  "/id/authorize",
] as const;

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * الگوی robots → RegExp.
 *  - `*` هر دنباله‌ای (حتی خالی)
 *  - `$` فقط در انتهای الگو، پایان مسیر را الزام می‌کند
 *  - در غیر این صورت مسیر فقط باید با الگو **شروع** شود
 */
export function robotsPatternToRegExp(pattern: string): RegExp {
  const anchored = pattern.endsWith("$");
  const body = anchored ? pattern.slice(0, -1) : pattern;
  const source = body.split("*").map(escapeRegExp).join(".*");
  return new RegExp(`^${source}${anchored ? "$" : ""}`);
}

/** طول الگو برای مقایسه — `$` و `*` هم مثل گوگل حساب می‌شوند. */
function patternLength(pattern: string): number {
  return pattern.length;
}

/**
 * پارس متن robots به گروه‌های user-agent.
 * خط ناشناخته بی‌صدا نادیده گرفته می‌شود (مثل خود گوگل).
 */
export function parseRobotsGroups(text: string): Group[] {
  const groups: Group[] = [];
  let current: Group | null = null;
  let lastWasAgent = false;

  const lines = (text ?? "").replace(/\r\n?/g, "\n").split("\n");
  lines.forEach((rawLine, index) => {
    const line = rawLine.split("#")[0].trim();
    if (!line) return;
    const colon = line.indexOf(":");
    if (colon < 0) return;
    const key = line.slice(0, colon).trim().toLowerCase();
    const value = line.slice(colon + 1).trim();
    if (!value) return;

    if (key === "user-agent") {
      // چند User-agent پشت‌سرهم یک گروه مشترک می‌سازند.
      if (!current || !lastWasAgent) {
        current = { agents: [], rules: [] };
        groups.push(current);
      }
      current.agents.push(value.toLowerCase());
      lastWasAgent = true;
      return;
    }

    lastWasAgent = false;
    if (key !== "allow" && key !== "disallow") return;
    if (!current) return;
    const pattern = value.startsWith("/") || value.startsWith("*") ? value : `/${value}`;
    current.rules.push({
      type: key,
      pattern,
      length: patternLength(pattern),
      line: index + 1,
    });
  });

  return groups;
}

/**
 * انتخاب گروه مؤثر برای یک user-agent (مثل گوگل: گروه دقیق جای `*` را می‌گیرد).
 * اگر هیچ گروه منطبق نبود، گروه خالی برگردانده می‌شود (همه‌چیز مجاز).
 */
export function selectRobotsGroup(groups: Group[], userAgent: string): Group {
  const token = userAgent.trim().toLowerCase();
  // گوگل گروه "دقیق‌ترین" توکن را انتخاب می‌کند، نه همه‌ی گروه‌های منطبق را
  // (مثلاً برای Googlebot-Image، گروه Googlebot-Image مقدم بر Googlebot است).
  let bestLength = 0;
  for (const group of groups) {
    for (const agent of group.agents) {
      if (agent === "*" || !token.includes(agent)) continue;
      bestLength = Math.max(bestLength, agent.length);
    }
  }
  if (bestLength > 0) {
    const exact = groups.filter((group) =>
      group.agents.some((agent) => agent !== "*" && token.includes(agent) && agent.length === bestLength),
    );
    return {
      agents: exact.flatMap((group) => group.agents),
      rules: exact.flatMap((group) => group.rules),
    };
  }
  const wildcard = groups.filter((group) => group.agents.includes("*"));
  return { agents: ["*"], rules: wildcard.flatMap((group) => group.rules) };
}

/** قاعده‌ی برنده برای یک مسیر (طولانی‌ترین؛ تساوی → Allow). */
export function matchRobotsPath(rules: readonly RobotsRule[], pathname: string): RobotsMatch {
  let best: RobotsRule | null = null;
  for (const rule of rules) {
    if (!robotsPatternToRegExp(rule.pattern).test(pathname)) continue;
    if (
      !best ||
      rule.length > best.length ||
      (rule.length === best.length && rule.type === "allow" && best.type === "disallow")
    ) {
      best = rule;
    }
  }
  if (!best) return { allowed: true, rule: null };
  return { allowed: best.type === "allow", rule: best };
}

/** آیا مسیر برای این user-agent مجاز است؟ */
export function isPathAllowed(
  text: string,
  pathname: string,
  userAgent = "Googlebot",
): RobotsMatch {
  return matchRobotsPath(selectRobotsGroup(parseRobotsGroups(text), userAgent).rules, pathname);
}

/**
 * گزارش دسترسی برای فهرست آدرس‌ها — مبنای کارت «تست دسترسی خزنده» در پنل سئو.
 * `shouldBeAllowed` از همان دو فهرست ثابت بالا می‌آید تا قضاوت یک‌جا باشد.
 */
export function auditRobotsText(text: string, paths: readonly string[] = CRITICAL_PUBLIC_PATHS): RobotsAccessRow[] {
  return paths.map((path) => {
    const match = isPathAllowed(text, path, "Googlebot");
    const shouldBeAllowed =
      CRITICAL_PUBLIC_PATHS.includes(path as (typeof CRITICAL_PUBLIC_PATHS)[number]) ||
      !EXPECTED_PRIVATE_PATHS.includes(path as (typeof EXPECTED_PRIVATE_PATHS)[number]);
    return { url: path, allowed: match.allowed, rule: match.rule, shouldBeAllowed };
  });
}
