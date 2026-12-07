/**
 * fetch با timeout اجباری برای فراخوانی سرویس‌های بیرونی (درگاه پرداخت،
 * پنل پیامک). fetch خام Node.js هیچ timeout پیش‌فرضی ندارد؛ اگر سرویس مقصد
 * (زرین‌پال، کاوه‌نگار، ملی‌پیامک) کند جواب بدهد یا هنگ کند، بدون این تابع
 * درخواست کاربر (پرداخت یا OTP) هم بی‌نهایت معلق می‌ماند و دقیقاً همان «هنگ
 * کردن سایت» را ایجاد می‌کند. با AbortSignal.timeout، بعد از مهلت مشخص
 * درخواست لغو و خطای واضح throw می‌شود تا caller بتواند به کاربر پیام مناسب
 * نشان دهد.
 */
export async function fetchWithTimeout(
  input: string | URL,
  init: RequestInit & { timeoutMs?: number } = {},
): Promise<Response> {
  const { timeoutMs = 10_000, ...rest } = init;
  return fetch(input, { ...rest, signal: AbortSignal.timeout(timeoutMs) });
}
