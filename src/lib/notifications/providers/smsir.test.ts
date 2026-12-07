import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";

import type { SmsIrConfig } from "@/lib/integrations";
import { SmsIrProvider } from "./smsir";

/**
 * تست دائمی Provider پیامک SMS.ir.
 *
 * چرا این تست‌ها؟ سه مسیر این Provider قرارداد جداگانه با سرویس بیرونی دارند:
 * پیامک عمومی با خط سرویس، OTP با قالب Verify، و تبلیغات با خط/کلید اختیاری.
 * اگر یکی از این‌ها بی‌صدا به مسیر دیگری برگردد، یا کلید اشتباه در هدر برود،
 * پیامک واقعی ارسال نمی‌شود ولی خطا در پنل دیر دیده می‌شود. این فایل با
 * fetch ماک‌شده (بدون تماس شبکه و بدون ارسال پیامک) همین قرارداد را قفل می‌کند.
 */

type FetchCall = {
  url: string;
  init?: RequestInit;
};

const originalFetch = globalThis.fetch;
let calls: FetchCall[] = [];

const baseConfig: SmsIrConfig = {
  apiKey: "general-key",
  lineNumber: "30000000000001",
  otpApiKey: "otp-key",
  otpTemplateId: "123456",
  otpParameterName: "Code",
  marketingApiKey: "marketing-key",
  marketingLineNumber: "30000000000002",
};

const reportedLines = [30000000000001, 30000000000002];

function config(overrides: Partial<SmsIrConfig> = {}): SmsIrConfig {
  return { ...baseConfig, ...overrides };
}

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function installFetch(handler: (url: string) => Response): void {
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    calls.push({ url, init });
    return handler(url);
  }) as typeof fetch;
}

function bulkSuccess(messageIds: (number | null)[] = [86522023]): Response {
  return jsonResponse({
    status: 1,
    message: "موفق",
    data: { packId: "2b99e63c-9bf8-4a21-9bfe-3f72dc1b46f1", messageIds, cost: 1 },
  });
}

/** پاسخ استاندارد credit/line برای تست‌های تست اتصال. */
function okReader(url: string): Response {
  if (url.endsWith("/v1/credit")) return jsonResponse({ status: 1, data: 100 });
  if (url.endsWith("/v1/line")) return jsonResponse({ status: 1, data: reportedLines });
  return jsonResponse({ status: 0, message: `درخواست غیرمنتظره: ${url}` }, 404);
}

beforeEach(() => {
  calls = [];
});

afterEach(() => {
  globalThis.fetch = originalFetch;
});

describe("SmsIrProvider", () => {
  it("پیامک عمومی را با bulk و خط/کلید عمومی می‌فرستد", async () => {
    installFetch((url) => (url.endsWith("/v1/send/bulk") ? bulkSuccess() : okReader(url)));

    const provider = new SmsIrProvider(config());
    const result = await provider.send({ to: "+98 912 123 4567", text: "کد تست" });

    assert.deepEqual(result, { success: true, messageId: "86522023" });
    assert.equal(calls.length, 1);

    const call = calls[0];
    assert.equal(call.url, "https://api.sms.ir/v1/send/bulk");
    assert.equal(call.init?.method, "POST");
    assert.equal(new Headers(call.init?.headers).get("x-api-key"), "general-key");
    assert.deepEqual(JSON.parse(String(call.init?.body)), {
      lineNumber: 30000000000001,
      messageText: "کد تست",
      mobiles: ["09121234567"],
      sendDateTime: null,
    });
  });

  it("OTP را با Verify، Template ID و نام پارامتر قالب می‌فرستد", async () => {
    installFetch((url) =>
      url.endsWith("/v1/send/verify")
        ? jsonResponse({ status: 1, message: "موفق", data: { messageId: 987654 } })
        : okReader(url),
    );

    const provider = new SmsIrProvider(config());
    const result = await provider.sendOtp({ to: "09121234567", code: "654321" });

    assert.deepEqual(result, { success: true, messageId: "987654" });
    assert.equal(calls.length, 1);

    const call = calls[0];
    assert.equal(call.url, "https://api.sms.ir/v1/send/verify");
    assert.equal(call.init?.method, "POST");
    assert.equal(new Headers(call.init?.headers).get("x-api-key"), "otp-key");
    assert.deepEqual(JSON.parse(String(call.init?.body)), {
      mobile: "09121234567",
      templateId: 123456,
      parameters: [{ name: "Code", value: "654321" }],
    });
  });

  it("تبلیغات را با کلید و خط جداگانه روی bulk می‌فرستد", async () => {
    installFetch((url) => (url.endsWith("/v1/send/bulk") ? bulkSuccess() : okReader(url)));

    // registry برای هدف MARKETING دقیقاً همین نمونه را با کلید/خط تبلیغاتی می‌سازد.
    const provider = new SmsIrProvider(
      config({
        apiKey: baseConfig.marketingApiKey,
        lineNumber: baseConfig.marketingLineNumber,
      }),
    );
    const result = await provider.send({ to: "09121234567", text: "تخفیف ویژه" });

    assert.deepEqual(result, { success: true, messageId: "86522023" });
    assert.equal(calls.length, 1);

    const call = calls[0];
    assert.equal(new Headers(call.init?.headers).get("x-api-key"), "marketing-key");
    assert.equal(JSON.parse(String(call.init?.body)).lineNumber, 30000000000002);
  });

  it("کد ۱۱۷ را با توضیح «خط خدماتی/قالب» گزارش می‌کند، نه HTTP 400 خام", async () => {
    installFetch(() =>
      jsonResponse({ status: 117, message: "متن ارسال شده مورد تایید نمیباشد" }, 400),
    );

    const provider = new SmsIrProvider(config());
    const result = await provider.send({ to: "09121234567", text: "تخفیف ویژه" });

    assert.equal(result.success, false);
    assert.match(result.error ?? "", /SMS\.ir 117/);
    assert.match(result.error ?? "", /خط خدماتی/);
    assert.match(result.error ?? "", /قالب/);
  });

  it("پیام موفق با messageId صفر را «لیست سیاه» می‌داند", async () => {
    installFetch((url) => (url.endsWith("/v1/send/bulk") ? bulkSuccess([0]) : okReader(url)));

    const provider = new SmsIrProvider(config());
    const result = await provider.send({ to: "09121234567", text: "تخفیف ویژه" });

    assert.equal(result.success, false);
    assert.match(result.error ?? "", /۱۱۵/);
    assert.match(result.error ?? "", /Verify/);
  });

  it("verifyConnection اعتبار و تطبیق خط همه‌ی کلیدها را با credit/line می‌سنجد", async () => {
    installFetch(okReader);

    const provider = new SmsIrProvider(config());
    const result = await provider.verifyConnection();

    assert.equal(result.ok, true);
    assert.equal(result.warning, undefined);
    assert.equal(result.credit, 100);
    assert.deepEqual(result.lines, reportedLines);

    // عمومی: credit + line | OTP: credit | تبلیغات: credit + line
    assert.equal(calls.length, 5);
    assert.ok(calls.every((call) => !call.url.includes("/send/")));
    assert.equal(calls.filter((c) => c.url.endsWith("/v1/credit")).length, 3);
    assert.equal(calls.filter((c) => c.url.endsWith("/v1/line")).length, 2);
  });

  it("خطی که در حساب کلید نیست را با فهرست خطوط مجاز رد می‌کند", async () => {
    installFetch((url) =>
      url.endsWith("/v1/line") ? jsonResponse({ status: 1, data: reportedLines }) : okReader(url),
    );

    const provider = new SmsIrProvider(config({ lineNumber: "30000000000009" }));
    const result = await provider.verifyConnection();

    assert.equal(result.ok, false);
    assert.match(result.error ?? "", /کلید عمومی/);
    assert.match(result.error ?? "", /30000000000001/);
  });

  it("جفت کلید/خط تبلیغات ناقص را هشدار می‌دهد", async () => {
    installFetch(okReader);

    const provider = new SmsIrProvider(config({ marketingLineNumber: "" }));
    const result = await provider.verifyConnection();

    assert.equal(result.ok, true);
    assert.match(result.warning ?? "", /ناقص/);
    // بدون جفت کامل، فقط خط عمومی بررسی می‌شود.
    assert.equal(calls.filter((c) => c.url.endsWith("/v1/line")).length, 1);
  });

  it("اعتبار صفر را هشدار می‌دهد ولی ذخیره را قفل نمی‌کند", async () => {
    installFetch((url) =>
      url.endsWith("/v1/credit") ? jsonResponse({ status: 1, data: 0 }) : okReader(url),
    );

    const provider = new SmsIrProvider(config());
    const result = await provider.verifyConnection();

    assert.equal(result.ok, true);
    assert.match(result.warning ?? "", /۱۰۲/);
  });

  it("OTP بدون Template ID روی خط خدماتی، راهنمای ثبت قالب می‌دهد", async () => {
    installFetch(() =>
      jsonResponse({ status: 117, message: "متن ارسال شده مورد تایید نمیباشد" }, 400),
    );

    const provider = new SmsIrProvider(config({ otpTemplateId: "" }));
    const result = await provider.sendOtp({ to: "09121234567", code: "123456" });

    assert.equal(result.success, false);
    assert.match(result.error ?? "", /Template ID/);
  });
});
