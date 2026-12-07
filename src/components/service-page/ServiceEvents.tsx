"use client";

import { useEffect } from "react";

/**
 * رویدادهای GA4 صفحات خدمت — نسخه ۴.۰.۰
 *
 * چرا کلاینت و چرا بدون وابستگی؟
 *  - GTM از قبل در root layout سوار می‌شود؛ فقط کافی است رویداد را در
 *    `dataLayer` بگذاریم. هیچ کتابخانه‌ی آنالیتیکس تازه‌ای لازم نیست.
 *  - «مشاهده‌ی خدمت» یک‌بار در هر mount ثبت می‌شود و «کلیک CTA» فقط برای
 *    لینک‌هایی که `data-service-cta` دارند. این کار از دوباره‌شماری جلوگیری
 *    می‌کند و هیچ داده‌ی شخصی (نام، شماره، ایمیل) ارسال نمی‌شود.
 *  - در محیط توسعه GTM بارگذاری نمی‌شود؛ داده‌ی localhost آمار production را
 *    آلوده نمی‌کند (سیاست lib/tracking.ts).
 */

type DataLayerWindow = { dataLayer?: Record<string, unknown>[] };

function push(event: Record<string, unknown>) {
  const holder = window as unknown as DataLayerWindow;
  holder.dataLayer = holder.dataLayer || [];
  holder.dataLayer.push(event);
}

export default function ServiceEvents({ serviceId }: { serviceId: string }) {
  useEffect(() => {
    push({ event: "service_view", service_id: serviceId });
  }, [serviceId]);

  useEffect(() => {
    function onClick(event: MouseEvent) {
      const target = event.target;
      if (!(target instanceof Element)) return;
      if (!target.closest("[data-service-cta]")) return;
      push({ event: "service_cta_click", service_id: serviceId });
    }
    document.addEventListener("click", onClick);
    return () => document.removeEventListener("click", onClick);
  }, [serviceId]);

  return null;
}
