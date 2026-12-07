/**
 * اسکریپت ضدفلاش تم — نسخه ۳.۲
 *
 * ⚠️ نسخه ۴.۰.۱ — منبع حقیقت دیگر این فایل نیست: همان منطق به‌صورت
 * `THEME_INIT_SCRIPT` در `src/lib/inline-scripts.ts` نگه داشته می‌شود و inline
 * در `<head>` می‌آید (بدون درخواست parser-blocking). این فایل فقط برای
 * HTMLهایی می‌ماند که از قبل در کش CDN/مرورگر هستند و هنوز به آدرس
 * `/theme-init.js?v=...` اشاره می‌کنند. اگر منطق تم را عوض کردی، هر دو را
 * هم‌زمان به‌روز کن.
 *
 * ⚠️ این فایل فقط تم را مدیریت می‌کند. تصمیم «موشن ورودی پخش شود یا نه» عمداً
 * از اینجا برداشته شده و به‌صورت inline داخل خود StudioBuildIntro است؛ چون این
 * فایل کش مرورگر/CDN دارد و نسخه‌ی کهنه‌اش می‌توانست موشن را کامل خاموش کند.
 *
 * منطق تم:
 * ۱) اگر سرور از کوکی، data-theme را روی <html> گذاشته، فقط هم‌گام‌سازی
 *    localStorage و خروج (هم‌جهت با SSR — بدون فلاش حتی بدون JS).
 * ۲) وگرنه: کوکی → localStorage → prefers-color-scheme سیستم؛ نتیجه روی
 *    <html> می‌نشیند و در کوکی هم ثبت می‌شود تا دفعه‌ی بعد سرور خودش همان تم
 *    را در HTML رندر کند (رفع باگ «تم با رفرش برمی‌گردد»).
 *
 * نکته‌ی مهم: `return` فقط از یک تابع/بلوک داخلی انجام می‌شود، نه از کل IIFE —
 * در نسخه‌ی قبلی همین return زودهنگام باعث می‌شد اگر data-theme از سرور بیاید،
 * بخش موشن هرگز اجرا نشود.
 */
(function () {
  try {
    var el = document.documentElement;
    var cookie = document.cookie.match(/(?:^|; )zenox_theme=(light|dark)(?:;|$)/);
    var stored = cookie ? cookie[1] : null;
    try {
      var ls = localStorage.getItem('zenoxweb-theme');
      if (!stored && (ls === 'dark' || ls === 'light')) stored = ls;
    } catch (e) {}

    var current = el.getAttribute('data-theme');
    if (current === 'dark' || current === 'light') {
      // سرور از کوکی رندر کرده — هم‌گام‌سازی localStorage و پایان (بدون return).
      if (stored && stored !== current) {
        try { localStorage.setItem('zenoxweb-theme', current); } catch (e) {}
      }
    } else {
      var theme =
        stored === 'dark' || stored === 'light'
          ? stored
          : window.matchMedia('(prefers-color-scheme: dark)').matches
            ? 'dark'
            : 'light';
      el.setAttribute('data-theme', theme);
      // ثبت در کوکی تا از این به بعد سرور هم همان تم را در HTML رندر کند.
      document.cookie =
        'zenox_theme=' + theme + '; path=/; max-age=' + 60 * 60 * 24 * 365 + '; samesite=lax' +
        (location.protocol === 'https:' ? '; secure' : '');
    }
  } catch (e) {
    document.documentElement.setAttribute('data-theme', 'light');
  }
})();
