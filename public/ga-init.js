/**
 * راه‌اندازی Google Analytics 4 — نسخه ۳.۴
 *
 * چرا فایل جدا؟ قبلاً کد راه‌اندازی به‌صورت inline داخل layout رندر می‌شد و با
 * CSP جدید (که 'unsafe-inline' برای script ندارد) بلاک می‌شد. شناسه‌ی GA از
 * تنظیمات دیتابیس می‌آید و در زمان build معلوم نیست، پس هش ثابت هم جواب
 * نمی‌داد؛ این فایل از خود دامنه سرو می‌شود (script-src 'self') و شناسه را از
 * query string می‌خواند: /ga-init.js?id=G-XXXX
 *
 * رفتار همان قبل است: داده‌ی gtag در dataLayer صف می‌شود، gtag.js گوگل async
 * اضافه می‌شود و config با همان شناسه صدا زده می‌شود.
 */
(function () {
  try {
    var el = document.currentScript || document.querySelector('script[src*="/ga-init.js"]');
    var src = (el && el.src) || "";
    var match = /[?&]id=([^&]+)/.exec(src);
    var id = match ? decodeURIComponent(match[1]) : "";
    if (!id) return;

    window.dataLayer = window.dataLayer || [];
    function gtag() {
      window.dataLayer.push(arguments);
    }
    window.gtag = gtag;
    gtag("js", new Date());
    gtag("config", id);

    var script = document.createElement("script");
    script.async = true;
    script.src = "https://www.googletagmanager.com/gtag/js?id=" + encodeURIComponent(id);
    document.head.appendChild(script);
  } catch (e) {
    /* آنالیتیکس هرگز نباید تجربه‌ی صفحه را بشکند */
  }
})();
