import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  SEO_PAGE_DEFAULTS,
  mergePageKeywordsIntoTargets,
  parseSeoPages,
  type SeoKeywordTarget,
} from "./seo-pages";

/**
 * تست همگام‌سازی «متای صفحات» با «نقشه‌ی کلمات».
 *
 * باگ واقعی: فرم نقشه یک <form> تودرتو داشت و فیلد JSON ارسال نمی‌شد؛ جدا از
 * آن، کلیدواژه‌های دستی متای صفحات در نقشه ثبت نمی‌شدند. این تست قفل می‌کند
 * که ذخیره‌ی متا، عبارت‌های تازه را با صفحه/نیت درست اضافه کند و ردیف‌های
 * موجود را دست‌نخورده نگه دارد.
 */

function target(overrides: Partial<SeoKeywordTarget> = {}): SeoKeywordTarget {
  return {
    id: "old-target",
    query: "طراحی سایت",
    page: "services",
    intent: "commercial",
    priority: "high",
    notes: "یادداشت قبلی",
    ...overrides,
  };
}

describe("SEO_PAGE_DEFAULTS", () => {
  it("برند فارسی و عبارت‌های هدف را در متای پیش‌فرض دارد", () => {
    assert.match(SEO_PAGE_DEFAULTS.home.title, /زنوکس وب/);
    assert.match(SEO_PAGE_DEFAULTS.home.description, /طراحی وبسایت/);
    assert.match(SEO_PAGE_DEFAULTS.services.title, /طراحی وبسایت اختصاصی/);
    assert.match(SEO_PAGE_DEFAULTS.services.description, /زنوکس وب/);
  });

  it("هیچ متای پیش‌فرضی برند انگلیسی قدیمی را تکرار نمی‌کند", () => {
    for (const page of Object.values(SEO_PAGE_DEFAULTS)) {
      assert.doesNotMatch(page.title, /ZeNOxWeb/i);
      assert.doesNotMatch(page.description, /ZeNOxWeb/i);
    }
  });

  it("عنوان پیش‌فرض صفحه اصلی از بودجه‌ی ۶۰ کاراکتری عبور نمی‌کند", () => {
    assert.ok(SEO_PAGE_DEFAULTS.home.title.length <= 60);
  });
});

describe("mergePageKeywordsIntoTargets", () => {
  it("عبارت تازه‌ی متای صفحه را با نیت/اولویت همان صفحه اضافه می‌کند", () => {
    const pages = parseSeoPages({
      services: { keywords: ["طراحی سایت اختصاصی"] },
    });
    const merged = mergePageKeywordsIntoTargets(pages, []);
    assert.equal(merged.length, 1);
    assert.equal(merged[0].query, "طراحی سایت اختصاصی");
    assert.equal(merged[0].page, "services");
    assert.equal(merged[0].intent, "commercial");
    assert.equal(merged[0].priority, "high");
  });

  it("ردیف موجود را حفظ می‌کند و تکراری همان صفحه را دوباره اضافه نمی‌کند", () => {
    const pages = parseSeoPages({
      services: { keywords: ["  طراحی   سایت  ", "طراحی سایت", "لوگو"] },
    });
    const merged = mergePageKeywordsIntoTargets(pages, [target({ query: "طراحی سایت" })]);
    assert.equal(merged.length, 2);
    assert.equal(merged[0].id, "old-target");
    assert.equal(merged[0].notes, "یادداشت قبلی");
    assert.equal(merged[1].query, "لوگو");
    assert.equal(merged[1].page, "services");
  });

  it("همان عبارت در صفحه‌ی دیگر تکراری حساب نمی‌شود", () => {
    const pages = parseSeoPages({
      blog: { keywords: ["طراحی سایت"] },
    });
    const merged = mergePageKeywordsIntoTargets(pages, [target()]);
    assert.equal(merged.length, 2);
    assert.equal(merged[1].page, "blog");
    assert.equal(merged[1].intent, "informational");
  });

  it("صفحه‌ی بدون کلیدواژه هیچ ردیفی اضافه نمی‌کند", () => {
    const merged = mergePageKeywordsIntoTargets({}, [target()]);
    assert.deepEqual(merged, [target()]);
  });
});
