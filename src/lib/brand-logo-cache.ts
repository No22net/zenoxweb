/**
 * کش درون‌فرایندی PNG لوگوی برند (خروجی ۵۱۲×۵۱۲ sharp).
 *
 * از route جدا شد تا `restore.ts` بتواند بدون import کردن یک route handler،
 * بعد از بازیابی بکاپ کش را پاک کند (بایت لوگو ممکن است با همان URL عوض شود).
 */
let cache: { key: string; png: Promise<Buffer | null> } | null = null;

export function getBrandLogoCache(key: string): Promise<Buffer | null> | null {
  return cache?.key === key ? cache.png : null;
}

export function setBrandLogoCache(key: string, png: Promise<Buffer | null>): void {
  cache = { key, png };
}

export function clearBrandLogoCache(): void {
  cache = null;
}
