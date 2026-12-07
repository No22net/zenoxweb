/** انواع پروژه پورتفولیو — client-safe (بدون import دیتابیس) */
export type PortfolioKind = "WEBSITE" | "LOGO" | "BANNER" | "GROWTH" | "AUTOMATION" | "TELEGRAM_BOT";

export const PORTFOLIO_KINDS: PortfolioKind[] = ["WEBSITE", "TELEGRAM_BOT", "LOGO", "BANNER", "GROWTH", "AUTOMATION"];

export const PORTFOLIO_KIND_LABELS: Record<PortfolioKind, string> = {
  WEBSITE: "طراحی وب‌سایت",
  LOGO: "طراحی لوگو",
  BANNER: "طراحی بنر",
  GROWTH: "ارتقای کسب‌وکار",
  AUTOMATION: "اتوماسیون کسب‌وکار",
  TELEGRAM_BOT: "ربات تلگرامی",
};
