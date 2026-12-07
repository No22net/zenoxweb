"use client";

import { useEffect, useState } from "react";
import { fetchMe, readUidHint, type MeUser } from "@/lib/client-me";

/**
 * useMe — هوک مشترک شخصی‌سازی کلاینتی (نسخه ۲.۵.۱ — کش پوسته‌ی عمومی)
 *
 * HTML عمومی دیگر نام/نقش کاربر ندارد؛ Navbar و BottomNav با همین هوک بعد
 * از هیدریشن هویت را می‌گیرند. چون fetchMe پاسخ را به‌ازای هر uid-hint
 * اشتراکی نگه می‌دارد، همه‌ی مصرف‌کننده‌های یک صفحه فقط یک درخواست شبکه
 * می‌زنند.
 *
 * خروجی: undefined یعنی «هنوز در حال لود»، null یعنی مهمان. کامپوننت‌ها
 * در حالت لود سمت مهمان رندر می‌کنند و با رسیدن پاسخ به‌روز می‌شوند
 * (الگوی رایج کش پوسته: stale-while-personalize).
 */
export function useMe(): MeUser | undefined {
  const [me, setMe] = useState<MeUser | undefined>(undefined);

  useEffect(() => {
    let alive = true;
    fetchMe(readUidHint()).then((user) => {
      if (alive) setMe(user);
    });
    return () => {
      alive = false;
    };
  }, []);

  return me;
}
