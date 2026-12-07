import type { PortfolioBlock } from "@/lib/portfolio-blocks";

/**
 * رندر مشترک بلوک‌های توضیحات نمونه‌کار — هم در صفحه‌ی عمومی `/ideas/[slug]`
 * و هم در پیش‌نمایش ادیتور پنل استفاده می‌شود تا استایل دو جا هرگز جدا نشود.
 *
 * تیترها `h2`/`h3` واقعی‌اند (نه divِ بولد) تا ساختار هدینگ صفحه و سئو درست
 * بماند؛ لیست و نقل‌قول هم عناصر معنایی بومی دارند.
 */
export default function PortfolioBlocks({ blocks }: { blocks: readonly PortfolioBlock[] }) {
  if (blocks.length === 0) return null;

  return (
    <div className="space-y-5">
      {blocks.map((block) => {
        if (block.type === "heading") {
          if (block.level === 3) {
            return (
              <h3 key={block.id} className="display text-lg font-bold text-[var(--text-primary)]">
                {block.text}
              </h3>
            );
          }
          return (
            <h2 key={block.id} className="display text-xl font-bold text-[var(--text-primary)]">
              {block.text}
            </h2>
          );
        }

        if (block.type === "text") {
          return (
            <p key={block.id} className="text-sm leading-9 text-[var(--text-primary)]">
              {block.text}
            </p>
          );
        }

        if (block.type === "list") {
          // در ادیتور ممکن است خط خالی انتهایی (در حال تایپ) وجود داشته باشد؛
          // در نمایش و در صفحه‌ی عمومی هرگز آیتم خالی نشان داده نمی‌شود.
          const visible = block.items.map((item) => item.trim()).filter(Boolean);
          if (visible.length === 0) return null;
          const items = visible.map((item, index) => (
            <li key={`${block.id}-${index}`} className="leading-8 text-[var(--text-primary)]">
              {item}
            </li>
          ));
          return block.style === "number" ? (
            <ol
              key={block.id}
              className="list-decimal space-y-1.5 ps-5 text-sm marker:text-[var(--brand)]"
            >
              {items}
            </ol>
          ) : (
            <ul
              key={block.id}
              className="list-disc space-y-1.5 ps-5 text-sm marker:text-[var(--brand)]"
            >
              {items}
            </ul>
          );
        }

        return (
          <blockquote
            key={block.id}
            className="border-r-2 border-[var(--brand)] bg-[var(--bg-sunken)] px-4 py-3"
          >
            <p className="text-sm leading-8 text-[var(--text-primary)]">{block.text}</p>
            {block.source ? (
              <footer className="mt-1 text-[11px] font-bold text-[var(--text-tertiary)]">
                — {block.source}
              </footer>
            ) : null}
          </blockquote>
        );
      })}
    </div>
  );
}
