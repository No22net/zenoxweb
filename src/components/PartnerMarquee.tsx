import type { PartnerLogo } from "@/lib/services-content";

/**
 * نوار بی‌نهایت لوگوی همکاران — دو گروه یکسان پشت سر هم.
 *
 * چرا دو گروه؟ با translateX(-50%) دقیقاً به شروع گروه دوم می‌رسیم و حلقه
 * بدون پرش تکرار می‌شود. گروه دوم aria-hidden است تا screen reader نام برندها
 * را دوبار نخواند. اگر لوگویی ثبت نشده باشد، کل بخش (نه یک نوار خالی) حذف
 * می‌شود.
 */
export default function PartnerMarquee({ logos }: { logos: PartnerLogo[] }) {
  if (logos.length === 0) return null;
  return (
    <section className="partner-marquee border-y border-[var(--border-subtle)] py-7" aria-label="برندهای همکار">
      <div className="mb-5 flex flex-wrap items-end justify-between gap-2">
        <div>
          <p className="text-[10px] font-black tracking-[0.18em] text-[var(--brand)]">همراهان زنوکس</p>
          <h2 className="mt-1 text-sm font-bold text-[var(--text-primary)]">برندهایی که با آن‌ها کار کرده‌ایم</h2>
        </div>
        <p className="text-[10px] text-[var(--text-tertiary)]">برای توقف، نشانگر را روی نوار نگه دارید.</p>
      </div>
      <div
        className="partner-marquee-mask overflow-hidden"
        style={{
          maskImage: "linear-gradient(to right, transparent, black 8%, black 92%, transparent)",
          WebkitMaskImage: "linear-gradient(to right, transparent, black 8%, black 92%, transparent)",
        }}
      >
        <div className="partner-marquee-track flex w-max items-center">
          {[0, 1].map((copy) => (
            <div
              key={copy}
              className="flex shrink-0 items-center gap-10 pe-10 sm:gap-14 sm:pe-14"
              aria-hidden={copy === 1 ? true : undefined}
            >
              {logos.map((logo) => (
                <div key={`${copy}-${logo.url}`} className="flex h-14 w-32 shrink-0 items-center justify-center sm:w-40">
                  {/* eslint-disable-next-line @next/next/no-img-element -- لوگوی آپلودی با کش immutable؛ next/image برای این اندازه سودی ندارد */}
                  <img
                    src={logo.url}
                    alt={copy === 1 ? "" : logo.alt || "لوگوی همکار"}
                    loading="lazy"
                    decoding="async"
                    className="max-h-10 w-auto max-w-full object-contain opacity-75 transition-opacity hover:opacity-100"
                  />
                </div>
              ))}
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
