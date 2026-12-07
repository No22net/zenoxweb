"use client";

import { useEffect, useState } from "react";

/**
 * این فایل مخصوص خطاهایی است که در خودِ RootLayout (src/app/layout.tsx) رخ
 * می‌دهند — مثلاً وقتی getSettings() به دیتابیس وصل می‌شود و دیتابیس (Postgres)
 * هنوز کاملاً بالا نیامده. چون معمولاً layout ریشه خودش خطا می‌دهد، Next.js
 * اجازه نمی‌دهد error.tsx معمولی (که داخل <html>/<body> جاری رندر می‌شود) آن
 * را بگیرد؛ برای همین global-error.tsx باید خودش تگ‌های <html> و <body> را
 * از نو رندر کند.
 *
 * طراحی (نسخه ۲.۲.۰): کاملاً هم‌هویت با خود سایت — لوگوی رسمی برند (روشن/دارک
 * مثل Navbar)، فونت‌های سلف‌هاست Vazirmatn/Estedad (که از layout اصلی
 * preloading می‌شوند و چون این صفحه بعد از یک رندر قبلی می‌آید، کش شده‌اند)،
 * پس‌زمینه‌ی شیشه‌ای و گرادیان نیلی-فیروزه‌ای همان زبان بصری سایت، و دارک‌مود
 * با prefers-color-scheme. تلاش خودکار مجدد با فاصله‌ی فزاینده حفظ شده است.
 */
export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const [attempt, setAttempt] = useState(0);
  const maxAutoRetries = 4;

  useEffect(() => {
    console.error("global-error:", error);
    // نسخه ۲.۴ — گزارش خطای بحرانی (کرش روت‌لیوت) به گزارشگر مرکزی
    void fetch("/api/errors/report", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        message: error.message,
        stack: error.stack?.slice(0, 3000),
        digest: error.digest ?? "",
        source: "GLOBAL_ERROR",
        severity: "CRITICAL",
      }),
    }).catch(() => undefined);
  }, [error]);

  useEffect(() => {
    if (attempt >= maxAutoRetries) return;
    // تلاش خودکار مجدد با فاصله‌ی فزاینده (۱، ۲، ۳، ۴ ثانیه) — دقیقاً همان کاری
    // که کاربر با رفرش‌دستی انجام می‌داد، اما بدون نیاز به دخالت او.
    const delay = (attempt + 1) * 1000;
    const timer = setTimeout(() => {
      setAttempt((n) => n + 1);
      reset();
    }, delay);
    return () => clearTimeout(timer);
  }, [attempt, reset]);

  return (
    <html lang="fa" dir="rtl">
      <head>
        {/* نسخه ۳.۴ — دارک‌مود بدون هیچ جاوااسکریپتی. قبلاً یک اسکریپت اینلاین
            کلاس dark را ست می‌کرد؛ با CSP سخت‌گیرانه‌ی جدید (بدون unsafe-inline)
            این اسکریپت بلاک می‌شد و صفحه‌ی خطا در تم روشن می‌ماند. الان همان
            تم با @media prefers-color-scheme انجام می‌شود — سریع‌تر و بدون CSP. */}
        <style>{`
          :root {
            --ge-bg: #f8fafc;
            --ge-bg2: #eef2ff;
            --ge-card: rgba(255,255,255,0.72);
            --ge-border: rgba(255,255,255,0.6);
            --ge-text: #0f172a;
            --ge-sub: #475569;
            --ge-dot: rgba(15,23,42,0.18);
            --ge-hint: #94a3b8;
          }
          html.dark {
            --ge-bg: #0b0f1a;
            --ge-bg2: #0b1120;
            --ge-card: rgba(15,23,42,0.72);
            --ge-border: rgba(255,255,255,0.1);
            --ge-text: #f1f5f9;
            --ge-sub: #94a3b8;
            --ge-dot: rgba(148,163,184,0.35);
            --ge-hint: #64748b;
          }
          /* کاربری که تم سایت را دستی انتخاب کرده، از همان تم استفاده می‌کند. */
          @media (prefers-color-scheme: dark) {
            html:not([data-theme="light"]) {
              --ge-bg: #0b0f1a;
              --ge-bg2: #0b1120;
              --ge-card: rgba(15,23,42,0.72);
              --ge-border: rgba(255,255,255,0.1);
              --ge-text: #f1f5f9;
              --ge-sub: #94a3b8;
              --ge-dot: rgba(148,163,184,0.35);
              --ge-hint: #64748b;
            }
          }
          * { box-sizing: border-box; }
          body {
            margin: 0;
            min-height: 100vh;
            display: flex;
            align-items: center;
            justify-content: center;
            font-family: "Vazirmatn", "Estedad", "Inter", "Segoe UI", system-ui, -apple-system, sans-serif;
            background:
              radial-gradient(1100px 600px at 85% -10%, rgba(99,102,241,0.18), transparent 60%),
              radial-gradient(900px 500px at 5% 0%, rgba(6,182,212,0.16), transparent 55%),
              linear-gradient(180deg, var(--ge-bg) 0%, var(--ge-bg2) 100%);
            color: var(--ge-text);
            transition: background 0.4s ease, color 0.4s ease;
          }
          .ge-card {
            max-width: 440px;
            width: 90%;
            text-align: center;
            background: var(--ge-card);
            backdrop-filter: blur(18px);
            -webkit-backdrop-filter: blur(18px);
            border-radius: 24px;
            padding: 40px 28px;
            box-shadow: 0 20px 60px rgba(15,23,42,0.12);
            border: 1px solid var(--ge-border);
          }
          .ge-logo {
            width: 56px; height: 56px;
            margin: 0 auto 18px;
            border-radius: 16px;
            object-fit: contain;
            background: #fff;
            padding: 6px;
            box-shadow: 0 6px 18px rgba(79,70,229,0.18);
            display: block;
          }
          .ge-logo-dark { display: none; }
          html.dark .ge-logo-light { display: none; }
          html.dark .ge-logo-dark { display: block; }
          .ge-orb {
            width: 64px; height: 64px;
            margin: 0 auto 20px;
            position: relative;
          }
          .ge-orb::before {
            content: "";
            position: absolute; inset: 0;
            border-radius: 50%;
            border: 3px solid rgba(99,102,241,0.2);
            border-top-color: #4f46e5;
            animation: ge-spin 1s linear infinite;
          }
          .ge-orb::after {
            content: "";
            position: absolute; inset: 0;
            border-radius: 50%;
            border: 3px solid transparent;
            border-bottom-color: #06b6d4;
            animation: ge-spin 1.6s linear infinite reverse;
          }
          @keyframes ge-spin { to { transform: rotate(360deg); } }
          .ge-orb-core {
            position: absolute; inset: 16px;
            border-radius: 50%;
            background: linear-gradient(135deg, #4f46e5, #06b6d4);
            animation: ge-pulse 2s ease-in-out infinite;
          }
          @keyframes ge-pulse {
            0%, 100% { transform: scale(1); opacity: 0.95; }
            50% { transform: scale(0.82); opacity: 0.75; }
          }
          .ge-title {
            font-size: 19px;
            font-weight: 800;
            margin: 0 0 10px;
          }
          .ge-sub {
            font-size: 14px;
            color: var(--ge-sub);
            line-height: 2;
            margin: 0 0 24px;
          }
          .ge-dots { display: flex; gap: 6px; justify-content: center; margin-bottom: 22px; }
          .ge-dot {
            width: 7px; height: 7px; border-radius: 50%;
            background: var(--ge-dot);
            animation: ge-bounce 1.2s ease-in-out infinite;
          }
          .ge-dot:nth-child(2) { animation-delay: 0.15s; }
          .ge-dot:nth-child(3) { animation-delay: 0.3s; }
          @keyframes ge-bounce {
            0%, 100% { transform: translateY(0); opacity: 0.5; }
            50% { transform: translateY(-5px); opacity: 1; }
          }
          .ge-btn {
            background: linear-gradient(135deg, #4f46e5, #06b6d4);
            color: #fff;
            border: none;
            border-radius: 14px;
            padding: 12px 32px;
            font-size: 14px;
            font-weight: 700;
            font-family: inherit;
            cursor: pointer;
            box-shadow: 0 10px 24px rgba(79,70,229,0.28);
            transition: transform 0.15s ease, box-shadow 0.15s ease, opacity 0.15s ease;
          }
          .ge-btn:hover { transform: translateY(-1px); box-shadow: 0 14px 30px rgba(79,70,229,0.34); }
          .ge-btn:active { transform: translateY(0); opacity: 0.9; }
          .ge-hint { font-size: 12px; color: var(--ge-hint); margin: 16px 0 0; min-height: 18px; }
        `}</style>
      </head>
      <body>
        <div className="ge-card">
          {/* لوگوی رسمی برند — روشن در تم روشن، دارک در تم تاریک (هم‌الگوی Navbar) */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/brand/logo-indigo-64.png" alt="ZeNOxWeb" className="ge-logo ge-logo-light" />
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/brand/logo-paper-64.png" alt="" aria-hidden className="ge-logo ge-logo-dark" />

          <div className="ge-orb" role="status" aria-label="در حال تلاش مجدد">
            <span className="ge-orb-core" />
          </div>

          <h1 className="ge-title">سایت در حال آماده‌سازی است</h1>
          <p className="ge-sub">
            سرور به‌تازگی راه‌اندازی شده و دیتابیس در حال آماده‌شدن است. این صفحه به‌صورت خودکار
            چند لحظه‌ی دیگر دوباره تلاش می‌کند؛ اگر مشکل ادامه داشت، دکمه‌ی زیر را بزنید.
          </p>

          <div className="ge-dots" aria-hidden>
            <span className="ge-dot" />
            <span className="ge-dot" />
            <span className="ge-dot" />
          </div>

          <button
            type="button"
            onClick={() => {
              setAttempt(0);
              reset();
            }}
            className="ge-btn"
          >
            تلاش مجدد
          </button>

          <p className="ge-hint">
            {attempt > 0 ? `تلاش خودکار ${attempt} از ${maxAutoRetries}…` : "\u00a0"}
          </p>
        </div>
      </body>
    </html>
  );
}
