import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";

import type { KavenegarConfig, SmsIrConfig } from "@/lib/integrations";
import { KavenegarProvider } from "./kavenegar";
import { SmsIrProvider } from "./smsir";

/**
 * تست استعلام تحویل — فقط پارس پاسخ و قرارداد URL، با fetch ماک‌شده.
 * هیچ پیامک واقعی ارسال نمی‌شود و هیچ کلید واقعی لازم نیست.
 */
const originalFetch = globalThis.fetch;
let calls: string[] = [];

function installFetch(handler: (url: string) => Response): void {
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = String(input);
    calls.push(url);
    return handler(url);
  }) as typeof fetch;
}

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json" },
  });
}

const smsIrConfig: SmsIrConfig = {
  apiKey: "general-key",
  lineNumber: "30000000000001",
  otpApiKey: "",
  otpTemplateId: "",
  otpParameterName: "Code",
  marketingApiKey: "",
  marketingLineNumber: "",
};

const kavenegarConfig: KavenegarConfig = { apiKey: "kave-key", sender: "1000" };

beforeEach(() => {
  calls = [];
});

afterEach(() => {
  globalThis.fetch = originalFetch;
});

describe("SMS.ir getDelivery", () => {
  it("parses deliveryState and calls the documented endpoint with the API key", async () => {
    installFetch(() =>
      jsonResponse({ status: 1, message: "موفق", data: { deliveryState: 1, deliveryDateTime: null } }),
    );

    const result = await new SmsIrProvider(smsIrConfig).getDelivery("86522023");

    assert.deepEqual(result, { ok: true, rawState: 1 });
    assert.equal(calls[0], "https://api.sms.ir/v1/send/86522023");
  });

  it("keeps a missing report as null (pending, not failure)", async () => {
    installFetch(() => jsonResponse({ status: 1, message: "موفق", data: { deliveryState: null } }));

    const result = await new SmsIrProvider(smsIrConfig).getDelivery("86522023");

    assert.deepEqual(result, { ok: true, rawState: null });
  });

  it("rejects a non-numeric message id without calling the API", async () => {
    installFetch(() => jsonResponse({ status: 1, data: {} }));

    const result = await new SmsIrProvider(smsIrConfig).getDelivery("abc");

    assert.equal(result.ok, false);
    assert.equal(calls.length, 0);
  });
});

describe("Kavenegar getDelivery", () => {
  it("parses entries[0].status and statustext", async () => {
    installFetch(() =>
      jsonResponse({
        return: { status: 200, message: "تایید شد" },
        entries: [{ status: 10, statustext: "رسیده به گیرنده" }],
      }),
    );

    const result = await new KavenegarProvider(kavenegarConfig).getDelivery("777");

    assert.deepEqual(result, {
      ok: true,
      rawState: 10,
      providerText: "رسیده به گیرنده",
    });
    assert.match(calls[0], /\/v1\/kave-key\/sms\/status\.json\?messageid=777/);
  });

  it("surfaces the provider error when the status API rejects", async () => {
    installFetch(() =>
      jsonResponse({ return: { status: 400, message: "شناسه پیام معتبر نیست" } }),
    );

    const result = await new KavenegarProvider(kavenegarConfig).getDelivery("777");

    assert.deepEqual(result, { ok: false, error: "شناسه پیام معتبر نیست" });
  });
});
