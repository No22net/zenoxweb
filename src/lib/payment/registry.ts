import type { PaymentProvider } from "./types";
import { ZarinpalProvider } from "./providers/zarinpal";
import { TestPaymentProvider } from "./providers/test";
import { SamanSepProvider } from "./providers/saman-sep";

/**
 * برای افزودن یک درگاه جدید: یک کلاس در providers/ بسازید که PaymentProvider
 * را پیاده کند، سپس اینجا یک خط اضافه کنید. هیچ جای دیگری از کد نیاز به تغییر نیست.
 */
const providers: PaymentProvider[] = [new ZarinpalProvider(), new SamanSepProvider(), new TestPaymentProvider()];

export const paymentProviderRegistry = new Map(providers.map((p) => [p.key, p]));

export function getPaymentProvider(key: string): PaymentProvider | undefined {
  return paymentProviderRegistry.get(key);
}

export function listPaymentProviders(): PaymentProvider[] {
  return providers;
}
