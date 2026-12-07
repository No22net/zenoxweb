import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  diffSnapshots,
  restorableValues,
  snapshotOf,
  summarizeChanges,
  textOfValue,
} from "./revision-diff";

/**
 * تست قواعد نسخه‌برداری: چه چیزی در diff می‌آید، چه چیزی در لاگ نمی‌آید، و
 * بازگردانی فقط چه ستون‌هایی را می‌نویسد.
 *
 * اهمیت امنیتی: restorableValues تنها سد میان یک snapshot ذخیره‌شده و ستون‌های
 * حساس (نویسنده، ترتیب، وضعیت) است؛ اگر لیست سفید اشتباه شود، بازگردانی
 * می‌تواند چیزی را عوض کند که مالک انتظار ندارد.
 */

describe("snapshotOf", () => {
  it("تاریخ را ISO می‌کند و آرایه را دست‌نخورده نگه می‌دارد", () => {
    const snapshot = snapshotOf({
      title: "سایت رزومه",
      publishedAt: new Date("2026-03-01T10:00:00.000Z"),
      tags: ["رزومه", "سایت"],
    });
    assert.equal(snapshot.publishedAt, "2026-03-01T10:00:00.000Z");
    assert.deepEqual(snapshot.tags, ["رزومه", "سایت"]);
  });
});

describe("diffSnapshots", () => {
  it("تغییر فیلد محتوایی را با برچسب فارسی برمی‌گرداند", () => {
    const changes = diffSnapshots(
      { title: "عنوان قدیمی", updatedAt: "2026-01-01" },
      { title: "عنوان جدید", updatedAt: "2026-02-02" },
    );
    assert.deepEqual(changes, [
      { field: "title", label: "عنوان", before: "عنوان قدیمی", after: "عنوان جدید" },
    ]);
  });

  it("متادیتا و فیلدهای ناشناخته را نادیده می‌گیرد", () => {
    const changes = diffSnapshots(
      { id: "a", authorId: "u1", pointsAwardedAt: null, secretColumn: "x" },
      { id: "b", authorId: "u2", pointsAwardedAt: "2026-01-01", secretColumn: "y" },
    );
    assert.deepEqual(changes, []);
  });

  it("snapshot یکسان تغییری تولید نمی‌کند", () => {
    const snapshot = { title: "ثابت", tags: ["یک", "دو"] };
    assert.deepEqual(diffSnapshots(snapshot, { ...snapshot }), []);
  });

  it("مقادیر بلند را برای لاگ کوتاه می‌کند", () => {
    const changes = diffSnapshots({ content: "" }, { content: "ط".repeat(500) });
    assert.equal(changes.length, 1);
    assert.ok(changes[0].after.length <= 160);
    assert.ok(changes[0].after.endsWith("…"));
  });
});

describe("restorableValues", () => {
  it("فقط ستون‌های لیست سفید مقاله را برمی‌گرداند", () => {
    const values = restorableValues("blog_post", {
      title: "عنوان",
      slug: "slug",
      isPublished: true,
      publishedAt: "2026-04-01T00:00:00.000Z",
      // این‌ها نباید بازگردانی شوند:
      id: "hacked",
      authorId: "another-user",
      pointsAwardedAt: "2020-01-01",
      updatedAt: "2020-01-01",
      totalPrice: 999,
    });
    assert.equal(values.title, "عنوان");
    assert.equal(values.isPublished, true);
    assert.ok(values.publishedAt instanceof Date);
    assert.equal("id" in values, false);
    assert.equal("authorId" in values, false);
    assert.equal("pointsAwardedAt" in values, false);
    assert.equal("updatedAt" in values, false);
    assert.equal("totalPrice" in values, false);
  });

  it("تاریخ نامعتبر را null می‌کند (هرگز مقدار خراب در دیتابیس نمی‌نشیند)", () => {
    const values = restorableValues("portfolio", { supportEndDate: "not-a-date" });
    assert.equal(values.supportEndDate, null);
  });

  it("ستون‌های نمونه‌کار (ترتیب، فلگ‌ها، گالری) را نگه می‌دارد", () => {
    const values = restorableValues("portfolio", {
      sortOrder: 3,
      platform: true,
      ecosystem: false,
      gallery: [{ url: "/uploads/a.webp", caption: "توضیح" }],
      categoryId: "web",
    });
    assert.equal(values.sortOrder, 3);
    assert.equal(values.platform, true);
    assert.deepEqual(values.gallery, [{ url: "/uploads/a.webp", caption: "توضیح" }]);
    assert.equal(values.categoryId, "web");
  });
});

describe("textOfValue / summarizeChanges", () => {
  it("بولین و آرایه را خوانا نمایش می‌دهد", () => {
    assert.equal(textOfValue(true), "بله");
    assert.equal(textOfValue(false), "خیر");
    assert.equal(textOfValue(["a", "b"]), "a، b");
    assert.equal(textOfValue(null), "");
  });

  it("خلاصه‌ی تغییرات، برچسب فیلدها را به هم می‌چسباند", () => {
    const changes = diffSnapshots({ title: "قدیم", coverImage: "/a.webp" }, {
      title: "جدید",
      coverImage: "/b.webp",
    });
    assert.ok(summarizeChanges(changes).includes("عنوان"));
    assert.ok(summarizeChanges(changes).includes("تصویر کاور"));
    assert.equal(summarizeChanges([]), "بدون تغییر در فیلدهای محتوایی");
  });
});
