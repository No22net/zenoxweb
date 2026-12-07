import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { dedupeBy, normalizeIranianMobile, toLatinDigits } from "./phone";

/**
 * تست‌های نرمال‌سازی — چون یک باگ در این لایه یعنی گیرنده‌ی تکراری، پیامک به
 * شماره‌ی نامعتبر یا حذف اشتباهی یک مشتری واقعی.
 */
describe("normalizeIranianMobile", () => {
  const valid: Record<string, string> = {
    "09121234567": "09121234567",
    "0912 123 4567": "09121234567",
    "0912-123-4567": "09121234567",
    "9121234567": "09121234567",
    "+989121234567": "09121234567",
    "00989121234567": "09121234567",
    "989121234567": "09121234567",
    "۰۹۱۲۱۲۳۴۵۶۷": "09121234567",
    "٠٩١٢١٢٣٤٥٦٧": "09121234567",
    "(0912) 123-4567": "09121234567",
  };

  for (const [input, expected] of Object.entries(valid)) {
    it(`normalizes ${input}`, () => {
      assert.equal(normalizeIranianMobile(input), expected);
    });
  }

  const invalid = ["", "   ", "0912", "1234567890", "0812123456", "091212345678", "not-a-phone", null, undefined];
  for (const input of invalid) {
    it(`rejects ${String(input)}`, () => {
      assert.equal(normalizeIranianMobile(input), null);
    });
  }
});

describe("toLatinDigits", () => {
  it("converts Persian and Arabic digits but keeps other characters", () => {
    assert.equal(toLatinDigits("۰۹۱۲ abc ٠٩١٢"), "0912 abc 0912");
  });
});

describe("dedupeBy", () => {
  it("keeps the first occurrence and preserves order", () => {
    const rows = [
      { id: "1", phone: "0912" },
      { id: "2", phone: "0913" },
      { id: "3", phone: "0912" },
    ];
    assert.deepEqual(
      dedupeBy(rows, (row) => row.phone).map((row) => row.id),
      ["1", "2"],
    );
  });
});
