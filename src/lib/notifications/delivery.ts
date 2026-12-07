/**
 * وضعیت تحویل پیامک — یک لایه‌ی کوچک و مشترک بین Provider، Server Action و UI.
 *
 * هر Provider کد عددی خودش را دارد و معنی کدها بین سرویس‌ها متفاوت است
 * (مثلاً ۱ در SMS.ir یعنی «رسیده» ولی در کاوه‌نگار یعنی «در صف»). اینجا فقط
 * کد خام را به یک وضعیت مشترک + متن فارسی تبدیل می‌کنیم تا UI یک شکل ثابت
 * داشته باشد و منطق تکرار نشود.
 *
 * مرجع کدها:
 *  - SMS.ir: پاسخ GET /v1/send/{messageId} → deliveryState (۱ تا ۸؛ null = بدون گزارش)
 *  - کاوه‌نگار: پاسخ GET /sms/status.json → status (۱،۲،۴،۵،۶،۱۰،۱۱،۱۳،۱۴،۱۰۰)
 */

export type DeliveryState = "PENDING" | "DELIVERED" | "FAILED" | "UNKNOWN";
export type DeliveryTone = "success" | "warning" | "danger" | "muted";

export type DeliveryStatus = {
  state: DeliveryState;
  /** متن فارسی قابل نمایش. */
  label: string;
  /** کد خام Provider؛ null یعنی گزارش هنوز نرسیده. */
  code: number | null;
  /** true یعنی وضعیت دیگر تغییر نمی‌کند و polling لازم نیست. */
  final: boolean;
  tone: DeliveryTone;
  /** متن وضعیت از خود Provider (کاوه‌نگار statustext) در صورت وجود. */
  providerText?: string;
};

/** آیا این Provider اصلاً API وضعیت تحویل دارد؟ */
export function providerSupportsDelivery(providerKey: string): boolean {
  return providerKey === "SMSIR" || providerKey === "KAVENEGAR";
}

const SMSIR_STATES: Record<number, Omit<DeliveryStatus, "code" | "providerText">> = {
  1: { state: "DELIVERED", label: "رسیده به گوشی گیرنده", final: true, tone: "success" },
  2: { state: "FAILED", label: "به گوشی گیرنده نرسیده", final: true, tone: "danger" },
  3: { state: "PENDING", label: "رسیده به مخابرات — در حال تحویل", final: false, tone: "warning" },
  4: { state: "FAILED", label: "به مخابرات نرسیده", final: true, tone: "danger" },
  5: { state: "PENDING", label: "رسیده به اپراتور — در حال تحویل", final: false, tone: "warning" },
  6: { state: "FAILED", label: "خطا در ارسال", final: true, tone: "danger" },
  7: { state: "FAILED", label: "شماره در لیست سیاه است", final: true, tone: "danger" },
  8: { state: "UNKNOWN", label: "وضعیت نامشخص", final: false, tone: "muted" },
};

const KAVENEGAR_STATES: Record<number, Omit<DeliveryStatus, "code" | "providerText">> = {
  1: { state: "PENDING", label: "در صف ارسال", final: false, tone: "warning" },
  2: { state: "PENDING", label: "زمان‌بندی شده", final: false, tone: "warning" },
  4: { state: "PENDING", label: "ارسال‌شده به مخابرات — در حال تحویل", final: false, tone: "warning" },
  5: { state: "PENDING", label: "ارسال‌شده به مخابرات — در حال تحویل", final: false, tone: "warning" },
  6: { state: "FAILED", label: "خطا در ارسال", final: true, tone: "danger" },
  10: { state: "DELIVERED", label: "رسیده به گیرنده", final: true, tone: "success" },
  11: { state: "FAILED", label: "به گیرنده نرسیده (خاموش/خارج از دسترس)", final: true, tone: "danger" },
  13: { state: "FAILED", label: "لغو شده", final: true, tone: "danger" },
  14: { state: "FAILED", label: "بلاک شده توسط گیرنده", final: true, tone: "danger" },
  100: {
    state: "FAILED",
    label: "شناسه پیام نامعتبر است (قدیمی‌تر از ۴۸ ساعت یا متعلق به این کلید نیست)",
    final: true,
    tone: "danger",
  },
};

/**
 * تبدیل کد خام به وضعیت مشترک. `rawState = null/undefined` یعنی API هنوز
 * گزارشی نداده (نه خطا)؛ برای همین PENDING برمی‌گردد، نه FAILED.
 */
export function describeDelivery(
  providerKey: string,
  rawState: number | null | undefined,
  providerText?: string,
): DeliveryStatus {
  if (!providerSupportsDelivery(providerKey)) {
    return {
      state: "UNKNOWN",
      label: "این Provider گزارش تحویل ارائه نمی‌دهد.",
      code: null,
      final: true,
      tone: "muted",
    };
  }

  if (rawState === null || rawState === undefined) {
    return {
      state: "PENDING",
      label: "در انتظار گزارش تحویل",
      code: null,
      final: false,
      tone: "warning",
      providerText,
    };
  }

  const table = providerKey === "SMSIR" ? SMSIR_STATES : KAVENEGAR_STATES;
  const known = table[rawState];
  if (known) {
    return { ...known, code: rawState, providerText };
  }

  return {
    state: "UNKNOWN",
    label: `کد وضعیت ناشناخته (${rawState})`,
    code: rawState,
    final: false,
    tone: "muted",
    providerText,
  };
}
