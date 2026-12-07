import Link from "next/link";

/**
 * ۴۰۴ سراسری (خارج از گروه‌های روتینگ) — نسخه ۲.۸
 *
 * در Next.js، درخواست به مسیر نوجود که در هیچ گروهی match نشود از این فایل
 * رندر می‌شود (نه not-found.tsx داخل گروه‌ها — آن یکی فقط برای notFound()های
 * داخل خود گروه است).
 *
 * چرا همه‌چیز inline است: این فایل خودش <html> و <body> را رندر می‌کند، پس به
 * layout ریشه و در نتیجه globals.css دسترسی ندارد. این محدودیت خود فریم‌ورک است.
 *
 * نسخه ۲.۸ — رفع باگ تم تاریک: نسخه‌ی قبل رنگ‌ها را ثابت روی «روشن»
 * نوشته بود، بنابراین کاربری که سیستمش روی تاریک بود یک صفحه‌ی سفید روشن
 * می‌دید درست وقتی کل سایت تیره است. حالا رنگ‌ها با prefers-color-scheme
 * هماهنگ می‌شوند و دکمه هم از همان پالت استفاده می‌کند.
 */
export default function GlobalNotFound() {
  return (
    <html lang="fa" dir="rtl">
      <head>
        {/* پالت هماهنگ با توکن‌های سایت (کاغذی/جوهری و نیلی) */}
        <style>{`
          :root { color-scheme: light dark; }
          html, body { margin:0; min-height:100%; }
          body {
            display:flex; align-items:center; justify-content:center;
            background:#faf9f6; color:#141416;
            font-family: Vazirmatn, Inter, system-ui, sans-serif;
            -webkit-font-smoothing: antialiased;
          }
          .gf-num { font-size:2.5rem; font-weight:800; color:#7b7b82; margin:0; letter-spacing:-.02em; }
          .gf-h1 { font-size:1.125rem; font-weight:800; margin:0 0 .5rem; }
          .gf-p  { font-size:.875rem; line-height:1.9; color:#4d4d52; margin:0 0 1.75rem; max-width:34rem; }
          .gf-btn{
            display:inline-block; padding:.7rem 1.6rem; border-radius:.5rem;
            background:#141416; color:#faf9f6; text-decoration:none;
            font-size:.875rem; font-weight:700;
          }
          .gf-lnks { display:flex; gap:.75rem; justify-content:center; flex-wrap:wrap; margin-top:1rem; }
          .gf-lnk { font-size:.8125rem; color:#4f46e5; text-decoration:none; font-weight:600; }
          @media (prefers-color-scheme: dark) {
            body { background:#0b0f1a; color:#e7e9f3; }
            .gf-num { color:#5a5f74; }
            .gf-p  { color:#a9aec4; }
            .gf-btn { background:#e7e9f3; color:#0b0f1a; }
            .gf-lnk { color:#a5b4fc; }
          }
        `}</style>
      </head>
      <body>
        <main style={{ textAlign: "center", padding: "2rem" }}>
          <p className="gf-num" dir="ltr">
            404
          </p>
          <h1 className="gf-h1">این صفحه وجود ندارد</h1>
          <p className="gf-p">
            نشانی‌ای که دنبالش بودید پیدا نشد — شاید جابه‌جا شده یا اشتباه تایپ شده باشد.
            از مسیرهای زیر ادامه دهید.
          </p>
          <Link href="/" className="gf-btn">
            بازگشت به صفحه اصلی
          </Link>
          <nav className="gf-lnks" aria-label="مسیرهای پیشنهادی">
            <Link href="/ideas" className="gf-lnk">نمونه‌کارها</Link>
            <Link href="/services" className="gf-lnk">خدمات</Link>
            <Link href="/blog" className="gf-lnk">وبلاگ</Link>
            <Link href="/contact" className="gf-lnk">تماس</Link>
          </nav>
        </main>
      </body>
    </html>
  );
}
