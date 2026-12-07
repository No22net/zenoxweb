import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  BACKUP_TELEGRAM_CODE_TTL_MS,
  backupTelegramCodeExpiry,
  generateBackupTelegramCode,
  hashBackupTelegramCode,
  looksLikeBackupTelegramCode,
  normalizeBackupTelegramCode,
} from "./backup-telegram-code";

describe("generateBackupTelegramCode", () => {
  it("uses the documented ZXB-XXXXX-XXXXX shape", () => {
    const code = generateBackupTelegramCode();
    assert.match(code, /^ZXB-[A-Z2-9]{5}-[A-Z2-9]{5}$/);
    assert.equal(normalizeBackupTelegramCode(code).length, 13);
  });

  it("generates unique codes", () => {
    const seen = new Set<string>();
    for (let i = 0; i < 200; i++) seen.add(generateBackupTelegramCode());
    assert.equal(seen.size, 200);
  });
});

describe("normalizeBackupTelegramCode", () => {
  it("accepts lowercase, spaces and dashes", () => {
    assert.equal(normalizeBackupTelegramCode("zxb ab2cd-ef3gh"), "ZXBAB2CDEF3GH");
    assert.equal(normalizeBackupTelegramCode("ZXB-AB2CD-EF3GH"), "ZXBAB2CDEF3GH");
  });

  it("strips unrelated punctuation and never returns null/undefined text", () => {
    assert.equal(normalizeBackupTelegramCode("  zxb/ab2cd.ef3gh!  "), "ZXBAB2CDEF3GH");
    assert.equal(normalizeBackupTelegramCode(""), "");
  });
});

describe("hashBackupTelegramCode", () => {
  it("is stable across formatting differences", () => {
    const code = generateBackupTelegramCode();
    assert.equal(
      hashBackupTelegramCode(code),
      hashBackupTelegramCode(` ${code.toLowerCase().replace(/-/g, " ")} `),
    );
  });

  it("produces a 64-character sha256 and differs between codes", () => {
    const a = generateBackupTelegramCode();
    const b = generateBackupTelegramCode();
    assert.match(hashBackupTelegramCode(a), /^[a-f0-9]{64}$/);
    assert.notEqual(hashBackupTelegramCode(a), hashBackupTelegramCode(b));
  });
});

describe("looksLikeBackupTelegramCode", () => {
  it("recognizes only full codes with the ZXB prefix", () => {
    assert.equal(looksLikeBackupTelegramCode("ZXB-AB2CD-EF3GH"), true);
    assert.equal(looksLikeBackupTelegramCode("zxb ab2cd ef3gh"), true);
    assert.equal(looksLikeBackupTelegramCode("ZXB-AB2CD"), false);
    assert.equal(looksLikeBackupTelegramCode("hello"), false);
    assert.equal(looksLikeBackupTelegramCode("ABC-AB2CD-EF3GH"), false);
  });
});

describe("backupTelegramCodeExpiry", () => {
  it("expires exactly 24 hours after the supplied time", () => {
    const now = Date.UTC(2026, 0, 1, 12, 0, 0);
    assert.equal(backupTelegramCodeExpiry(now).getTime(), now + BACKUP_TELEGRAM_CODE_TTL_MS);
    assert.equal(BACKUP_TELEGRAM_CODE_TTL_MS, 24 * 60 * 60 * 1000);
  });
});
