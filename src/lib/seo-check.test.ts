import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { checkContentSeo, countWords, MIN_CONTENT_WORDS } from "./seo-check";

/**
 * تست قواعد «بررسی سئو پیش از انتشار».
 *
 * این قواعد همان چیزی است که دکمه‌ی پنل و گیت سروری هر دو به آن تکیه می‌کنند؛
 * اگر بی‌صدا عوض شوند، ممکن است همه‌چیز «قابل انتشار» شود یا انتشار سالم هم
 * بلاک شود. امتیازها از موتور seo-health می‌آیند (تست جدا دارند) و این‌جا فقط
 * قواعد محتوا و وضعیت blocked قفل می‌شود.
 */

const LONG_BODY = Array.from({ length: MIN_CONTENT_WORDS + 20 }, (_, i) => `کلمه${i % 9}`).join(" ");

type Input = Parameters<typeof checkContentSeo>[0];

function clean(overrides: Partial<Input> = {}): Input {
  return {
    kind: "post",
    id: "p1",
    title: "راهنمای طراحی سایت فروشگاهی برای رشد فروش",
    slug: "shop-guide",
    metaTitle: "راهنمای طراحی سایت فروشگاهی",
    metaDescription: "توضیح".repeat(30),
    description: "خلاصه".repeat(20),
    coverImage: "/uploads/cover.webp",
    tags: ["طراحی سایت", "فروشگاه"],
    categoryName: "",
    keywords: ["طراحی سایت"],
    bodyText: `${LONG_BODY} طراحی سایت`,
    ...overrides,
  };
}

describe("countWords", () => {
  it("کلمات را با فاصله‌های تکراری و خالی می‌شمارد", () => {
    assert.equal(countWords("  یک   دو سه "), 3);
    assert.equal(countWords(""), 0);
  });
});

describe("checkContentSeo — محتوای سالم", () => {
  it("امتیاز کامل می‌گیرد و بلاک نمی‌شود", () => {
    const verdict = checkContentSeo(clean());
    assert.equal(verdict.score, 100);
    assert.equal(verdict.grade, "ok");
    assert.equal(verdict.blocked, false);
    assert.deepEqual(verdict.errors, []);
    assert.equal(verdict.wordCount, MIN_CONTENT_WORDS + 22);
  });
});

describe("checkContentSeo — خطاهای مسدودکننده", () => {
  it("عنوان خالی خطا و بلاک می‌کند", () => {
    const verdict = checkContentSeo(clean({ title: "", metaTitle: "" }));
    assert.ok(verdict.errors.some((issue) => issue.code === "title-missing"));
    assert.equal(verdict.blocked, true);
  });

  it("توضیح خالی خطا و بلاک می‌کند", () => {
    const verdict = checkContentSeo(clean({ metaDescription: "", description: "" }));
    assert.ok(verdict.errors.some((issue) => issue.code === "description-missing"));
    assert.equal(verdict.blocked, true);
  });

  it("متن خالی محتوا خطاست", () => {
    const verdict = checkContentSeo(clean({ bodyText: "   " }));
    assert.ok(verdict.errors.some((issue) => issue.code === "content-empty"));
    assert.equal(verdict.blocked, true);
  });

  it("اسلاگ خالی خطاست", () => {
    const verdict = checkContentSeo(clean({ slug: "" }));
    assert.ok(verdict.errors.some((issue) => issue.code === "slug-missing"));
  });
});
