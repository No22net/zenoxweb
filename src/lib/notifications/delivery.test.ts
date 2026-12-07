import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { describeDelivery, providerSupportsDelivery } from "./delivery";

describe("describeDelivery — SMS.ir", () => {
  it("treats 1 as delivered (final success)", () => {
    const d = describeDelivery("SMSIR", 1);
    assert.equal(d.state, "DELIVERED");
    assert.equal(d.final, true);
    assert.equal(d.code, 1);
  });

  it("treats 2, 4, 6 and 7 as final failures", () => {
    for (const code of [2, 4, 6, 7]) {
      const d = describeDelivery("SMSIR", code);
      assert.equal(d.state, "FAILED", `code ${code}`);
      assert.equal(d.final, true, `code ${code}`);
    }
  });

  it("keeps 3 and 5 as pending (still deliverable)", () => {
    for (const code of [3, 5]) {
      const d = describeDelivery("SMSIR", code);
      assert.equal(d.state, "PENDING", `code ${code}`);
      assert.equal(d.final, false, `code ${code}`);
    }
  });

  it("treats a missing report as pending, not failed", () => {
    const d = describeDelivery("SMSIR", null);
    assert.equal(d.state, "PENDING");
    assert.equal(d.final, false);
    assert.equal(d.code, null);
  });

  it("reports unknown numeric codes without finalizing", () => {
    const d = describeDelivery("SMSIR", 99);
    assert.equal(d.state, "UNKNOWN");
    assert.equal(d.final, false);
  });
});

describe("describeDelivery — Kavenegar", () => {
  it("maps 10 to delivered and 11 to failed", () => {
    assert.equal(describeDelivery("KAVENEGAR", 10).state, "DELIVERED");
    assert.equal(describeDelivery("KAVENEGAR", 11).state, "FAILED");
  });

  it("keeps queue/operator states pending", () => {
    for (const code of [1, 2, 4, 5]) {
      assert.equal(describeDelivery("KAVENEGAR", code).state, "PENDING", `code ${code}`);
    }
  });

  it("maps 100 to an invalid message id", () => {
    const d = describeDelivery("KAVENEGAR", 100);
    assert.equal(d.state, "FAILED");
    assert.equal(d.final, true);
  });
});

describe("provider support", () => {
  it("supports only SMS.ir and Kavenegar", () => {
    assert.equal(providerSupportsDelivery("SMSIR"), true);
    assert.equal(providerSupportsDelivery("KAVENEGAR"), true);
    assert.equal(providerSupportsDelivery("AMOOT"), false);
    assert.equal(providerSupportsDelivery("MELIPAYAMAK"), false);
  });

  it("returns a final unsupported status for other providers", () => {
    const d = describeDelivery("AMOOT", 1);
    assert.equal(d.state, "UNKNOWN");
    assert.equal(d.final, true);
  });
});
