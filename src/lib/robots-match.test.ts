import assert from "node:assert/strict";
import test from "node:test";

import {
  auditRobotsText,
  isPathAllowed,
  matchRobotsPath,
  parseRobotsGroups,
  robotsPatternToRegExp,
  selectRobotsGroup,
  type RobotsRule,
} from "./robots-match";

const rule = (type: "allow" | "disallow", pattern: string, line = 1): RobotsRule => ({
  type,
  pattern,
  length: pattern.length,
  line,
});

test("الگوی ساده پیشوندی است", () => {
  assert.equal(robotsPatternToRegExp("/admin").test("/admin/orders"), true);
  assert.equal(robotsPatternToRegExp("/admin").test("/administrator"), true);
  assert.equal(robotsPatternToRegExp("/admin/").test("/admin/orders"), true);
});

test("ستاره و دلار", () => {
  assert.equal(robotsPatternToRegExp("/*.pdf$").test("/files/a.pdf"), true);
  assert.equal(robotsPatternToRegExp("/*.pdf$").test("/files/a.pdf?x=1"), false);
  assert.equal(robotsPatternToRegExp("/shop*").test("/shop?cat=shop"), true);
});

test("طولانی‌ترین الگو برنده است — همان باگ /id و /ideas", () => {
  const rules = [rule("disallow", "/id", 1), rule("allow", "/ideas", 2)];
  assert.equal(matchRobotsPath(rules, "/ideas/no22").allowed, true);
  assert.equal(matchRobotsPath(rules, "/id/authorize").allowed, false);
});

test("تساوی طول → Allow برنده است", () => {
  const rules = [rule("disallow", "/blog/"), rule("allow", "/blog/")];
  assert.equal(matchRobotsPath(rules, "/blog/post").allowed, true);
});

test("پارس گروه‌ها: چند user-agent پشت‌سرهم یک گروه‌اند", () => {
  const groups = parseRobotsGroups(`
User-agent: GPTBot
User-agent: ClaudeBot
Disallow: /

User-agent: *
Allow: /
Disallow: /admin
`);
  assert.equal(groups.length, 2);
  assert.deepEqual(groups[0].agents, ["gptbot", "claudebot"]);
  assert.equal(groups[0].rules.length, 1);
});

test("گروه دقیق جایگزین * می‌شود (نه ادغام)", () => {
  const text = `
User-agent: *
Allow: /
Disallow: /private

User-agent: Googlebot
Disallow: /blog
`;
  const groups = parseRobotsGroups(text);
  const google = selectRobotsGroup(groups, "Googlebot");
  assert.equal(matchRobotsPath(google.rules, "/private/x").allowed, true);
  assert.equal(matchRobotsPath(google.rules, "/blog/x").allowed, false);
  const bing = selectRobotsGroup(groups, "Bingbot");
  assert.equal(matchRobotsPath(bing.rules, "/private/x").allowed, false);
});

test("robots واقعی سایت: /ideas باز و /id بسته", () => {
  const text = `
User-agent: *
Allow: /
Disallow: /id
Allow: /ideas
Disallow: /admin
`;
  assert.equal(isPathAllowed(text, "/ideas/no22").allowed, true);
  assert.equal(isPathAllowed(text, "/id/authorize").allowed, false);
  assert.equal(isPathAllowed(text, "/admin/users").allowed, false);
});

test("robots ناامن: Disallow /id بدون Allow /ideas", () => {
  const text = "User-agent: *\nDisallow: /\nDisallow: /id\n";
  assert.equal(isPathAllowed(text, "/ideas/no22").allowed, false);
  const rows = auditRobotsText(text, ["/ideas", "/ideas/no22", "/"]);
  assert.deepEqual(
    rows.map((row) => row.allowed),
    [false, false, false],
  );
  assert.equal(rows[1].rule?.pattern, "/id");
});

test("گزارش پنل: قاعده‌ی برنده و انتظار عمومی بودن", () => {
  const rows = auditRobotsText("User-agent: *\nAllow: /\nDisallow: /cdn-cgi/\n", [
    "/ideas",
    "/cdn-cgi/l/email-protection",
  ]);
  assert.equal(rows[0].allowed, true);
  assert.equal(rows[0].shouldBeAllowed, true);
  assert.equal(rows[1].allowed, false);
  assert.equal(rows[1].shouldBeAllowed, true);
});

test("متن خالی → همه‌چیز مجاز", () => {
  assert.equal(isPathAllowed("", "/ideas/no22").allowed, true);
});
