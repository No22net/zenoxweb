"use client";

/**
 * دکمه‌ی اقدام داخل خانه‌های خالی CRM — فرم‌های «سرنخ/مشتری/معامله جدید»
 * popover سربرگ‌اند؛ این دکمه همان تریگر را کلیک می‌کند تا کاربر از دل پیام
 * «داده‌ای نیست» مستقیم به فرم برسد (خانه‌ی خالی + CTA — ارتقای نسخه ۳.۰).
 */
export default function OpenCrmForm({ target, label }: { target: "lead" | "customer" | "deal"; label: string }) {
  return (
    <button
      type="button"
      onClick={() => {
        document.querySelector<HTMLButtonElement>(`button[data-crm-new="${target}"]`)?.click();
      }}
      className="btn btn-primary mt-3 !py-2 text-xs"
    >
      {label}
    </button>
  );
}
