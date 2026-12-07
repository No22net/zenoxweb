import assert from "node:assert/strict";
import test from "node:test";

import { matchesAnyPathPrefix, matchesPathPrefix } from "./route-prefix";

test("/id با /ideas منطبق نمی‌شود", () => {
  assert.equal(matchesPathPrefix("/ideas", "/id"), false);
  assert.equal(matchesPathPrefix("/ideas/elyas-archviz-logo", "/id"), false);
  assert.equal(matchesPathPrefix("/ideas/category/لوگو", "/id"), false);
});

test("/id با خودش و زیرمسیرهایش منطبق می‌شود", () => {
  assert.equal(matchesPathPrefix("/id", "/id"), true);
  assert.equal(matchesPathPrefix("/id/authorize", "/id"), true);
  assert.equal(matchesPathPrefix("/id/token", "/id/"), true);
});

test("اسلش پایانی پیشوند و مرز کلمه", () => {
  assert.equal(matchesPathPrefix("/api/me", "/api/"), true);
  assert.equal(matchesPathPrefix("/api", "/api/"), true);
  assert.equal(matchesPathPrefix("/apis", "/api"), false);
  assert.equal(matchesPathPrefix("/sitemaps/pages.xml", "/sitemaps/"), true);
  assert.equal(matchesPathPrefix("/robots.txt", "/sitemaps/"), false);
});

test("ریشه همه‌چیز را می‌گیرد", () => {
  assert.equal(matchesPathPrefix("/", "/"), true);
  assert.equal(matchesPathPrefix("/ideas", "/"), true);
});

test("matchesAnyPathPrefix برای فهرست‌ها", () => {
  assert.equal(matchesAnyPathPrefix("/ideas/no22", ["/id", "/api/"]), false);
  assert.equal(matchesAnyPathPrefix("/api/me", ["/id", "/api/"]), true);
});
