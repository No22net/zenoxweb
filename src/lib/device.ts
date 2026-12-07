/**
 * نسخه ۲.۴ — ابزارهای دستگاه/IP مشترک بین لاگ خطا و سشن‌ها.
 * بدون هیچ وابستگی خارجی؛ پارس UA سبک و سرورساید.
 */

export type DeviceInfo = { label: string; browser: string; os: string };

/** پارس سبک User-Agent → برچسب خوانا مثل «Chrome • Windows» یا «Safari • iPhone». */
export function parseUserAgent(ua: string): DeviceInfo {
  const s = ua ?? "";
  // --- مرورگر (ترتیب مهم است: Edg قبل Chrome، Chrome قبل Safari) ---
  let browser = "مرورگر ناشناس";
  if (/Edg\//.test(s)) browser = "Edge";
  else if (/OPR\//.test(s) || /Opera/.test(s)) browser = "Opera";
  else if (/SamsungBrowser/.test(s)) browser = "Samsung Internet";
  else if (/Firefox\//.test(s)) browser = "Firefox";
  else if (/Chrome\//.test(s)) browser = "Chrome";
  else if (/Safari\//.test(s)) browser = "Safari";
  else if (/curl|wget|python|bot|spider|crawler/i.test(s)) browser = "ربات/اسکریپت";

  // --- سیستم‌عامل ---
  let os = "ناشناس";
  if (/Windows NT 10/.test(s)) os = "Windows 10/11";
  else if (/Windows/.test(s)) os = "Windows";
  else if (/Android ([\d.]+)/.exec(s)) os = `Android ${RegExp.$1.slice(0, 3)}`;
  else if (/Android/.test(s)) os = "Android";
  else if (/iPhone|iPad|iPod/.test(s)) os = "iOS";
  else if (/Mac OS X/.test(s)) os = "macOS";
  else if (/Linux/.test(s)) os = "Linux";

  return { label: `${browser} • ${os}`, browser, os };
}

/** برچسب فارسی نقش کاربر برای گزارش‌ها */
export function roleLabelFa(role: string | null | undefined): string {
  switch (role) {
    case "OWNER":
      return "مالک";
    case "ADMIN":
      return "ادمین";
    case "SUPPORT":
      return "ادمین پشتیبانی";
    case "CUSTOMER":
      return "مشتری";
    default:
      return "مهمان";
  }
}
