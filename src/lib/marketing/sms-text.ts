/**
 * تحلیل متن پیامک — بدون وابستگی به دیتابیس تا فرم ادمین هم بتواند زنده
 * تعداد بخش‌ها/هزینه را نشان دهد.
 *
 * چرا مهم است؟ متن فارسی در شبکه‌ی موبایل UCS-2 کد می‌شود (۷۰ کاراکتر در
 * بخش اول و ۶۷ در بخش‌های بعد)، ولی متن لاتین GSM-7 است (۱۶۰/۱۵۳). اگر ادمین
 * بدون دیدن این تفاوت متن بلند بفرستد، هزینه چند برابر می‌شود. کاراکترهای
 * افزونه‌ی GSM-7 (مثل `[` و `€`) دو واحد حساب می‌شوند.
 */

export const MAX_SMS_CHARS = 400;

const GSM7_BASE =
  "@£$¥èéùìòÇ\nØø\rÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ !\"#¤%&'()*+,-./0123456789:;<=>?¡ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÑÜ§¿abcdefghijklmnopqrstuvwxyzäöñüà";
const GSM7_EXT = "^{}\\[~]|€";

export type SmsEncoding = "GSM7" | "UCS2";

export type SmsAnalysis = {
  /** متنِ تمیزشده — همان چیزی که باید ذخیره/ارسال شود. */
  text: string;
  /** تعداد کاراکترهای مرئی (برای نمایش به ادمین). */
  characters: number;
  /** واحدهای محاسبه‌شده در شبکه (کاراکتر افزونه GSM-7 دو واحد است). */
  units: number;
  encoding: SmsEncoding;
  parts: number;
  /** ظرفیت هر بخش در حالت فعلی (۱۶۰/۱۵۳/۷۰/۶۷). */
  perPart: number;
  /** جای خالی تا پر شدن بخش جاری. */
  remaining: number;
};

/**
 * تمیزکاری سبک و بی‌خطر: خط‌های ویندوزی، فاصله‌ی انتهای خط، خط خالی تکراری و
 * کاراکترهای کنترلی جهت‌دهی. حروف و ایموجی و نیم‌فاصله (ZWNJ) عمداً دست‌نخورده
 * می‌مانند تا متن برند/لینک تغییر نکند.
 */
export function normalizeSmsText(input: string): string {
  return input
    .replace(/\r\n?/g, "\n")
    .replace(/[\u200e\u200f\u202a-\u202e]/g, "")
    .replace(/[ \t]+$/gm, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** تعداد واحدهای GSM-7؛ `null` یعنی متن با الفبای GSM-7 قابل ارسال نیست. */
function gsm7Units(text: string): number | null {
  let units = 0;
  for (const char of text) {
    if (GSM7_BASE.includes(char)) {
      units += 1;
    } else if (GSM7_EXT.includes(char)) {
      units += 2;
    } else {
      return null;
    }
  }
  return units;
}

export function analyzeSmsText(input: string): SmsAnalysis {
  const text = normalizeSmsText(input);
  const characters = [...text].length;
  const units = gsm7Units(text);
  const encoding: SmsEncoding = units === null ? "UCS2" : "GSM7";
  const length = units ?? characters;
  const single = encoding === "GSM7" ? 160 : 70;
  const multi = encoding === "GSM7" ? 153 : 67;

  const parts = length === 0 ? 0 : length <= single ? 1 : Math.ceil(length / multi);
  const perPart = parts <= 1 ? single : multi;
  const remaining = parts === 0 ? single : parts * perPart - length;

  return { text, characters, units: length, encoding, parts, perPart, remaining };
}

/** `null` یعنی متن قابل ارسال است؛ وگرنه پیام فارسی خطا. */
export function validateSmsText(input: string): string | null {
  const analysis = analyzeSmsText(input);
  if (!analysis.text) return "متن پیامک نمی‌تواند خالی باشد.";
  if (analysis.characters > MAX_SMS_CHARS) {
    return `متن پیامک بیش از حد طولانی است (حداکثر ${MAX_SMS_CHARS} کاراکتر).`;
  }
  return null;
}
