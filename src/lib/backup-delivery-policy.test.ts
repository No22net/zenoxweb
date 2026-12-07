import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  aggregateBackupStatus,
  backupStatusLabelFa,
  chooseBackupVariant,
} from "./backup-delivery-policy";

describe("aggregateBackupStatus", () => {
  it("returns FAILED when nothing was delivered", () => {
    assert.equal(aggregateBackupStatus({ delivered: 0, failed: 2, partial: 0 }), "FAILED");
    assert.equal(aggregateBackupStatus({ delivered: 0, failed: 0, partial: 0 }), "FAILED");
  });

  it("returns PARTIAL when some deliveries succeeded and some failed", () => {
    assert.equal(aggregateBackupStatus({ delivered: 1, failed: 1, partial: 0 }), "PARTIAL");
  });

  it("returns SENT_PARTIAL when every send succeeded but some were database-only", () => {
    assert.equal(aggregateBackupStatus({ delivered: 2, failed: 0, partial: 1 }), "SENT_PARTIAL");
  });

  it("returns SENT when every send carried the full archive", () => {
    assert.equal(aggregateBackupStatus({ delivered: 3, failed: 0, partial: 0 }), "SENT");
  });

  it("ignores negative/float counters safely", () => {
    assert.equal(aggregateBackupStatus({ delivered: -1, failed: 0, partial: 0 }), "FAILED");
    assert.equal(aggregateBackupStatus({ delivered: 1.9, failed: 0, partial: 0 }), "SENT");
  });
});

describe("chooseBackupVariant", () => {
  it("uses the full archive when it fits the channel cap", () => {
    assert.equal(chooseBackupVariant(10 * 1024 * 1024, 15 * 1024 * 1024), "full");
    assert.equal(chooseBackupVariant(50 * 1024 * 1024, 50 * 1024 * 1024), "full");
  });

  it("falls back to the database-only archive above the cap", () => {
    assert.equal(chooseBackupVariant(16 * 1024 * 1024, 15 * 1024 * 1024), "db");
    assert.equal(chooseBackupVariant(51 * 1024 * 1024, 50 * 1024 * 1024), "db");
  });

  it("treats invalid or zero caps as database-only", () => {
    assert.equal(chooseBackupVariant(1, 0), "db");
    assert.equal(chooseBackupVariant(1, Number.NaN), "db");
    assert.equal(chooseBackupVariant(Number.NaN, 100), "db");
  });
});

describe("backupStatusLabelFa", () => {
  it("labels every run status in Persian", () => {
    assert.equal(backupStatusLabelFa("SENT"), "موفق");
    assert.equal(backupStatusLabelFa("SENT_PARTIAL"), "موفق (بدون فایل‌ها)");
    assert.equal(backupStatusLabelFa("PARTIAL"), "موفق (بعضی گیرنده‌ها ناموفق)");
    assert.equal(backupStatusLabelFa("FAILED"), "ناموفق");
    assert.equal(backupStatusLabelFa(""), "—");
  });
});
