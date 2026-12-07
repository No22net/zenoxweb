import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { analyzeSmsText, normalizeSmsText, validateSmsText } from "./sms-text";

describe("analyzeSmsText", () => {
  it("counts Persian text as UCS-2 with 70 chars per part", () => {
    const analysis = analyzeSmsText("س".repeat(70));
    assert.equal(analysis.encoding, "UCS2");
    assert.equal(analysis.parts, 1);
    assert.equal(analysis.characters, 70);
  });

  it("moves to 67-char parts when UCS-2 is longer than one part", () => {
    assert.equal(analyzeSmsText("س".repeat(71)).parts, 2);
    assert.equal(analyzeSmsText("س".repeat(134)).parts, 2);
    assert.equal(analyzeSmsText("س".repeat(135)).parts, 3);
  });

  it("counts Latin text as GSM-7 with 160/153 units", () => {
    assert.equal(analyzeSmsText("a".repeat(160)).encoding, "GSM7");
    assert.equal(analyzeSmsText("a".repeat(160)).parts, 1);
    assert.equal(analyzeSmsText("a".repeat(161)).parts, 2);
  });

  it("counts GSM-7 extension characters as two units", () => {
    const analysis = analyzeSmsText("€".repeat(80));
    assert.equal(analysis.units, 160);
    assert.equal(analysis.parts, 1);
    assert.equal(analyzeSmsText("€".repeat(81)).parts, 2);
  });

  it("reports remaining space in the current part", () => {
    assert.equal(analyzeSmsText("hello").remaining, 155);
  });
});

describe("normalizeSmsText", () => {
  it("normalizes CRLF, trailing spaces and repeated blank lines", () => {
    assert.equal(normalizeSmsText("a  \r\n\r\n\r\nb"), "a\n\nb");
  });

  it("removes bidi control characters but keeps ZWNJ", () => {
    const normalized = normalizeSmsText("\u200fمی\u200cخواهم\u202c");
    assert.equal(normalized, "می\u200cخواهم");
  });
});

describe("validateSmsText", () => {
  it("rejects empty text", () => {
    assert.match(validateSmsText("   ") ?? "", /خالی/);
  });

  it("accepts a normal campaign message", () => {
    assert.equal(validateSmsText("سلام، تخفیف ویژه فعال شد."), null);
  });

  it("rejects text longer than 400 characters", () => {
    assert.match(validateSmsText("س".repeat(401)) ?? "", /طولانی/);
  });
});
