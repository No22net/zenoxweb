import { Reveal } from "@/components/motion/primitives";
import { toFa } from "@/lib/format";
import type { PlatformContent } from "@/lib/platform-content";

/**
 * «حلقه‌ی اکوسیستم» — نمودار سه‌مرحله‌ای بالای محصول‌ها.
 *
 * چرا این سکشن؟ مفهوم تازه‌ی اکوسیستم «سه محصول جدا» نیست؛ یک چرخه است:
 * ساخت → پایش → رشد و بازگشت به سایت. این نمودار همان جمله را قبل از ورود
 * به جزئیات هر محصول نشان می‌دهد.
 *
 * بدون SVG و بدون جاوااسکریپت: خط اتصال با یک عنصر border ساخته می‌شود و
 * روی موبایل عمودی می‌شود. آیکون‌ها فقط تزئینی‌اند (`aria-hidden`).
 */
const STEP_ICONS = ["language", "monitor_heart", "query_stats"] as const;

export default function PlatformLoop({ content }: { content: PlatformContent }) {
  return (
    <section id="products" data-rail="حلقه‌ی اکوسیستم" className="scroll-mt-24 space-y-6">
      <Reveal className="max-w-2xl">
        <h2 className="display text-2xl leading-9 text-[var(--text-primary)] md:text-3xl md:leading-[1.4]">
          {content.loopTitle}
        </h2>
        <p className="mt-2 text-[13px] leading-7 text-[var(--text-secondary)] md:text-sm md:leading-8">
          {content.loopSubtitle}
        </p>
      </Reveal>

      <div className="relative">
        {/* خط اتصال: موبایل عمودی، دسکتاپ افقی — فقط تزئینی */}
        <span
          aria-hidden
          className="absolute bottom-6 right-[1.6rem] top-6 w-px bg-[var(--border-subtle)] md:bottom-auto md:left-10 md:right-10 md:top-10 md:h-px md:w-auto"
        />
        <ol className="grid gap-4 md:grid-cols-3">
          {content.loopSteps.map((step, i) => (
            <li
              key={`${step.title}-${i}`}
              className="relative rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-raised)] p-5 pt-6"
            >
              <span className="stat-number absolute -top-3 right-5 grid h-6 min-w-6 place-items-center rounded-full border border-[var(--brand)] bg-[var(--bg-base)] px-1.5 text-[10px] font-bold text-[var(--brand)]">
                {toFa(i + 1)}
              </span>
              <span className="material-symbols text-2xl text-[var(--brand)]" aria-hidden>
                {STEP_ICONS[i] ?? "hub"}
              </span>
              <h3 className="mt-3 text-sm font-bold text-[var(--text-primary)]">{step.title}</h3>
              <p className="mt-1.5 text-[13px] leading-7 text-[var(--text-secondary)]">{step.text}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
