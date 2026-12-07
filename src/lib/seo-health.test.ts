import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  auditSeoRows,
  effectiveMetaDescription,
  effectiveMetaTitle,
  isGradientImage,
  type SeoAuditRow,
} from "./seo-health";

/**
 * تست موتور گزارش سلامت سئو.
 *
 * چرا این تست‌ها؟ قواعد امتیازدهی و تشخیص تکراری‌ها تنها منطقی هستند که
 * «توصیه‌ی سئو» تولید می‌کنند؛ اگر بی‌صدا تغییر کنند، پنل عدد اشتباه نشان
 * می‌دهد و مالک دنبال مشکلی می‌رود که وجود ندارد. این فایل قواعد را قفل
 * می‌کند: وزن خطا/هشدار/نکته، آستانه‌ی سالم/نیاز به بهبود/مشکل‌دار، و
 * رفتار فیلدهای خالی.
 *
 * اجرا: `npm test` — تست‌رانر خود Node است و `tsx` فقط TypeScript را اجرا
 * می‌کند؛ به همین دلیل هیچ وابستگی تازه‌ای به پروژه اضافه نشده است.
 */

/** ردیف «تمیز» — هیچ ایرادی ندارد؛ هر تست فقط همان فیلد موردنظرش را عوض می‌کند. */
function cleanRow(overrides: Partial<SeoAuditRow> = {}): SeoAuditRow {
  return {
    id: "row-1",
    kind: "portfolio",
    title: "طراحی سایت رزومه برای پزشکان",
    slug: "resume-doctors",
    path: "/ideas/resume-doctors",
    editHref: "/admin/templates?edit=row-1",
    metaTitle: "",
    metaDescription: "",
    // ۱۰۰ کاراکتر — دقیقاً روی مرز «کوتاه بودن» و «کافی بودن».
    description: "توضیح".repeat(20),
    coverImage: "/uploads/resume-doctors.webp",
    tags: ["طراحی سایت رزومه", "سایت شخصی"],
    categoryName: "سایت رزومه",
    updatedAt: new Date("2026-01-01T00:00:00Z"),
    ...overrides,
  };
}

function codesFor(row: SeoAuditRow): string[] {
  return auditSeoRows([row]).items[0].issues.map((issue) => issue.code);
}

describe("effectiveMetaTitle / effectiveMetaDescription", () => {
  it("عنوان اختصاصی را بر عنوان آیتم مقدم می‌داند", () => {
    assert.equal(effectiveMetaTitle({ title: "عنوان آیتم", metaTitle: "عنوان متا" }), "عنوان متا");
  });

  it("وقتی عنوان اختصاصی خالی است به عنوان آیتم برمی‌گردد", () => {
    assert.equal(effectiveMetaTitle({ title: "عنوان آیتم", metaTitle: "   " }), "عنوان آیتم");
  });

  it("توضیح اختصاصی را بر خلاصه مقدم می‌داند و فاصله‌های تکراری را جمع می‌کند", () => {
    assert.equal(
      effectiveMetaDescription({ metaDescription: "توضیح   متا", description: "خلاصه" }),
      "توضیح متا",
    );
    assert.equal(effectiveMetaDescription({ metaDescription: "", description: "خلاصه" }), "خلاصه");
  });

  it("مقدار فقط-فاصله هم «خالی» حساب می‌شود، نه عنوان خالی", () => {
    assert.equal(effectiveMetaTitle({ title: "عنوان آیتم", metaTitle: " \t " }), "عنوان آیتم");
    assert.equal(
      effectiveMetaDescription({ metaDescription: "  ", description: "خلاصه" }),
      "خلاصه",
    );
  });
});

describe("isGradientImage", () => {
  it("گرادیان CSS را تشخیص می‌دهد", () => {
    assert.equal(isGradientImage("linear-gradient(135deg,#c7d2fe,#a5f3fc)"), true);
    assert.equal(isGradientImage("radial-gradient(circle, #fff, #000)"), true);
  });

  it("آدرس تصویر واقعی را گرادیان نمی‌داند", () => {
    assert.equal(isGradientImage("/uploads/cover.webp"), false);
    assert.equal(isGradientImage(""), false);
  });
});

describe("auditSeoRows — آیتم سالم", () => {
  it("آیتم بدون ایراد امتیاز کامل و درجه‌ی سالم می‌گیرد", () => {
    const { items } = auditSeoRows([cleanRow()]);
    assert.deepEqual(items[0].issues, []);
    assert.equal(items[0].score, 100);
    assert.equal(items[0].grade, "ok");
  });

  it("ورودی خالی هیچ خطا/هشداری تولید نمی‌کند و میانگین صفر است", () => {
    const { items, summary } = auditSeoRows([]);
    assert.deepEqual(items, []);
    assert.equal(summary.total, 0);
    assert.equal(summary.clean, 0);
    assert.equal(summary.improve, 0);
    assert.equal(summary.bad, 0);
    assert.equal(summary.errors, 0);
    assert.equal(summary.warnings, 0);
    assert.equal(summary.notes, 0);
    assert.equal(summary.averageScore, 0);
  });
});

describe("auditSeoRows — عنوان و توضیح", () => {
  it("عنوان خالی خطاست و توضیح خالی هم خطا", () => {
    const codes = codesFor(cleanRow({ title: "", description: "" }));
    assert.ok(codes.includes("title-missing"));
    assert.ok(codes.includes("description-missing"));
  });

  it("عنوان بلندتر از ۶۰ کاراکتر هشدار می‌گیرد", () => {
    assert.ok(codesFor(cleanRow({ title: "ط".repeat(61) })).includes("title-long"));
  });

  it("عنوان کوتاه‌تر از ۲۰ کاراکتر هشدار می‌گیرد", () => {
    assert.ok(codesFor(cleanRow({ title: "سایت رزومه" })).includes("title-short"));
  });

  it("توضیح کوتاه‌تر از ۱۰۰ و بلندتر از ۱۶۰ کاراکتر هشدار دارد", () => {
    assert.ok(codesFor(cleanRow({ description: "توضیح کوتاه" })).includes("description-short"));
    assert.ok(codesFor(cleanRow({ description: "ط".repeat(161) })).includes("description-long"));
  });

  it("نکته‌ی «متای اختصاصی ندارد» فقط برای مقاله است، نه نمونه‌کار", () => {
    const postCodes = codesFor(cleanRow({ kind: "post", metaTitle: "", metaDescription: "" }));
    assert.ok(postCodes.includes("title-default"));
    assert.ok(postCodes.includes("description-default"));

    const portfolioCodes = codesFor(cleanRow({ kind: "portfolio" }));
    assert.ok(!portfolioCodes.includes("title-default"));
    assert.ok(!portfolioCodes.includes("description-default"));
  });
});

describe("auditSeoRows — تشخیص محتوای تکراری", () => {
  it("عنوان یکسان در دو آیتم برای هر دو هشدار تکراری می‌دهد", () => {
    const { items } = auditSeoRows([
      cleanRow({ id: "a", slug: "a" }),
      cleanRow({ id: "b", slug: "b", path: "/ideas/b" }),
    ]);
    for (const item of items) {
      const codes = item.issues.map((issue) => issue.code);
      assert.ok(codes.includes("title-duplicate"));
      // هر دو ردیف توضیح یکسان هم دارند → دو هشدار: ۱۰۰ − ۱۸ = ۸۲
      assert.ok(codes.includes("description-duplicate"));
      assert.equal(item.score, 82);
    }
  });

  it("عنوان‌های متفاوت هشدار تکراری نمی‌گیرند", () => {
    const { items } = auditSeoRows([
      cleanRow({ id: "a", slug: "a", title: "طراحی سایت رزومه برای پزشکان" }),
      cleanRow({ id: "b", slug: "b", title: "طراحی فروشگاه اینترنتی پوشاک" }),
    ]);
    for (const item of items) {
      assert.ok(!item.issues.map((issue) => issue.code).includes("title-duplicate"));
    }
  });

  it("توضیح متای یکسان هم تشخیص داده می‌شود", () => {
    const { items } = auditSeoRows([
      cleanRow({ id: "a", slug: "a" }),
      cleanRow({ id: "b", slug: "b", title: "عنوان دوم متفاوت برای تست" }),
    ]);
    for (const item of items) {
      assert.ok(item.issues.map((issue) => issue.code).includes("description-duplicate"));
    }
  });

  it("عنوان‌های کوتاه/خالی وارد مقایسه‌ی تکراری نمی‌شوند", () => {
    const { items } = auditSeoRows([
      cleanRow({ id: "a", slug: "a", title: "" }),
      cleanRow({ id: "b", slug: "b", title: "" }),
    ]);
    for (const item of items) {
      assert.ok(!item.issues.map((issue) => issue.code).includes("title-duplicate"));
    }
  });
});

describe("auditSeoRows — کاور، تگ، دسته و آدرس", () => {
  it("کاور خالی هشدار و کاور گرادیان نکته می‌گیرد", () => {
    assert.ok(codesFor(cleanRow({ coverImage: "" })).includes("cover-missing"));
    assert.ok(codesFor(cleanRow({ coverImage: "linear-gradient(#fff,#000)" })).includes("cover-gradient"));
  });

  it("نبود تگ هشدار، یک تگ نکته و تگ تکراری نکته می‌گیرد", () => {
    assert.ok(codesFor(cleanRow({ tags: [] })).includes("tags-missing"));
    assert.ok(codesFor(cleanRow({ tags: ["سایت رزومه"] })).includes("tags-few"));
    assert.ok(codesFor(cleanRow({ tags: ["سایت رزومه", "سایت  رزومه"] })).includes("tags-duplicate"));
  });

  it("نمونه‌کار بی‌دسته هشدار می‌گیرد ولی مقاله‌ی بی‌دسته نه", () => {
    assert.ok(codesFor(cleanRow({ categoryName: "" })).includes("category-missing"));
    assert.ok(!codesFor(cleanRow({ kind: "post", categoryName: "" })).includes("category-missing"));
  });

  it("اسلاگ خالی خطاست", () => {
    assert.ok(codesFor(cleanRow({ slug: "" })).includes("slug-missing"));
  });
});

describe("auditSeoRows — امتیاز و خلاصه", () => {
  it("آیتم کاملاً خالی امتیاز کف را می‌گیرد و در دسته‌ی مشکل‌دار است", () => {
    const { items } = auditSeoRows([
      cleanRow({
        title: "",
        slug: "",
        description: "",
        coverImage: "",
        tags: [],
        categoryName: "",
      }),
    ]);
    assert.equal(items[0].score, 7);
    assert.equal(items[0].grade, "bad");
    assert.equal(items[0].issues.filter((issue) => issue.severity === "error").length, 3);
  });

  it("امتیاز هرگز منفی نمی‌شود", () => {
    const { items } = auditSeoRows([
      cleanRow({
        title: "",
        slug: "",
        description: "",
        coverImage: "",
        tags: [],
        categoryName: "",
        kind: "post",
      }),
    ]);
    assert.ok(items[0].score >= 0);
  });

  it("خلاصه، شمارش هر فیلد را یک‌بار برای هر آیتم حساب می‌کند", () => {
    const { summary } = auditSeoRows([
      cleanRow({ title: "", description: "", coverImage: "", tags: [], categoryName: "", slug: "" }),
      cleanRow({ id: "b", slug: "b", path: "/ideas/b", coverImage: "" }),
    ]);
    assert.equal(summary.total, 2);
    assert.deepEqual(summary.byField, {
      title: 1,
      description: 1,
      cover: 2,
      tags: 1,
      category: 1,
      slug: 1,
    });
    assert.deepEqual(summary.byKind, { portfolio: 2, post: 0 });
    // آیتم اول «مشکل‌دار» (۷) و دومی فقط یک هشدار کاور (۹۱) → «سالم».
    assert.equal(summary.bad, 1);
    assert.equal(summary.clean, 1);
    assert.equal(summary.improve, 0);
    assert.equal(summary.problemPortfolio, 1);
    assert.equal(summary.problemPost, 0);
    assert.equal(summary.averageScore, Math.round((7 + 91) / 2));
  });

  it("درجه‌ی آیتم‌ها با آستانه‌ی ۸۵ و ۶۰ هم‌خوان است", () => {
    const { items } = auditSeoRows([
      // ۱۰۰ → سالم
      cleanRow({ id: "ok", slug: "ok", title: "طراحی سایت رزومه برای وکلا" }),
      // ۱۰۰ − ۹ (کاور) − ۳ (تک‌تگ) − ۲۲ (توضیح خالی) = ۶۶ → نیاز به بهبود
      cleanRow({
        id: "improve",
        slug: "improve",
        title: "طراحی سایت شرکتی برای هلدینگ",
        coverImage: "",
        tags: ["تک"],
        description: "",
      }),
      // ۱۰۰ − ۲۲ (عنوان) − ۲۲ (توضیح) = ۵۶ → مشکل‌دار
      cleanRow({ id: "bad", slug: "bad", title: "", description: "" }),
    ]);
    const byId = Object.fromEntries(items.map((item) => [item.id, item]));
    assert.equal(byId.ok.score, 100);
    assert.equal(byId.ok.grade, "ok");
    assert.equal(byId.improve.score, 66);
    assert.equal(byId.improve.grade, "improve");
    assert.equal(byId.bad.score, 56);
    assert.equal(byId.bad.grade, "bad");
  });
});
