"use client";

import { useEffect, useState, type ReactNode } from "react";
import { fetchMe, readUidHint } from "@/lib/client-me";

const STAFF_ROLES = new Set(["OWNER", "ADMIN", "SUPPORT"]);

/**
 * StaffGate — نسخه ۲.۵.۱ (کش پوسته‌ی عمومی)
 *
 * قبلاً (site)/layout برای مخفی‌کردن ویجت چت از کارکنان سایت، نقش کاربر را
 * سمت سرور می‌خواند — و همین، HTML عمومی را پرسونال و غیرقابل‌کش می‌کرد.
 * حالا این تصمیم سمت کلاینت گرفته می‌شود: بعد از هیدریشن یک درخواست سبک به
 * /api/me زده می‌شود (مشترک با Navbar — بدون درخواست تکراری) و برای
 * مالک/ادمین/پشتیبان فرزند اصلاً رندر نمی‌شود.
 *
 * رفتار با خطا/نیتم: مهمان فرض می‌شود (چت نشان داده می‌شود) — ویجت چت برای
 * مهمان بخش اصلی پشتیبانی است و نباید به‌خاطر یک خطای گذرا حذف شود.
 */
export default function StaffGate({ children }: { children: ReactNode }) {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    let alive = true;
    fetchMe(readUidHint()).then((user) => {
      if (!alive) return;
      setVisible(!user || !STAFF_ROLES.has(user.role));
    });
    return () => {
      alive = false;
    };
  }, []);

  return visible ? <>{children}</> : null;
}
