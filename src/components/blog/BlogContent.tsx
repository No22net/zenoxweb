import type { BlogBlock } from "@/lib/blog-blocks";
import { parseBlogBlocks, resolveVideoEmbed } from "@/lib/blog-blocks";
import { toFa } from "@/lib/format";
import InlineText from "@/components/blog/InlineText";

/**
 * رندرکننده‌ی مشترک محتوای مقاله — منبع واحد ظاهر مقاله.
 *
 * یک کامپوننت «خالص» است (بدون hook و بدون دسترسی سرور) و در دو جا استفاده
 * می‌شود: صفحه‌ی عمومی مقاله و پیش‌نمایش زنده‌ی ویرایشگر ادمین. یعنی ظاهر
 * مقاله در پنل و روی سایت دقیقاً یکی است و هرگز از هم جدا نمی‌شود.
 *
 * ── نسخه ۲.۹.۱ — ۱۶ نوع بلوک ──
 * هفت بلوک تازه اضافه شد تا نوشتن مقاله‌ی کامل با چیدمان دلخواه ممکن باشد:
 * «نکته و هشدار» (کالوت)، «مراحل»، «جدول»، «قطعه‌کد»، «جمع‌بندی»،
 * «پرسش متداول» (با <details> بومی، بدون جاوااسکریپت) و «عکس کنار متن».
 *
 * قاعده‌ی چیدمان: هر بلوک یک بند در همان آهنگ عمودی مقاله است و همه از
 * زبان بصری موجود سایت استفاده می‌کنند — سطح تخت، خط مویی، بدون سایه و
 * بدون گرادیان. هیچ بلوکی «کارت تزئینی» نیست: هر ساختاری که دارد به فهم
 * محتوا کمک می‌کند (سرستون جدول، شماره‌ی مرحله، فهرست مطالب).
 *
 * سازگاری با گذشته: اگر بلوکی وجود نداشته باشد (مقاله‌های قبل از نسخه ۲.۱۰)
 * همان رندر متنی قدیمی اجرا می‌شود: هر خط یک پاراگراف. پس هیچ مقاله‌ای بعد از
 * این آپدیت تغییر نمی‌کند.
 *
 * ── نسخه ۳.۳ — متن درون‌خطی ──
 * هر رشته‌ی متنی از `InlineText` رد می‌شود؛ یعنی نویسنده می‌تواند داخل یک
 * پاراگراف چند کلمه را بولد/مورب/هایلایت کند یا روی چند کلمه لینک بگذارد
 * (گرامر در src/lib/blog-inline.ts). بلوک `code` عمداً دست‌نخورده است: کد
 * نباید هرگز به‌عنوان نشانگر تفسیر شود.
 */

const IMAGE_SIZE_CLASS: Record<string, string> = {
  small: "mx-auto max-w-xs",
  medium: "mx-auto max-w-lg",
  full: "w-full",
};

/** لحن کالوت → آیکون + رنگ (هر سه رنگ از پالت موجود پروژه) */
const CALLOUT_STYLE: Record<string, { icon: string; tone: string; box: string; title: string }> = {
  info: {
    icon: "bolt",
    tone: "text-[var(--text-secondary)]",
    box: "border-[var(--border-subtle)] bg-[var(--surface-2)]",
    title: "text-[var(--text-primary)]",
  },
  tip: {
    icon: "bolt",
    tone: "text-[var(--brand)]",
    box: "border-[var(--brand)] bg-[var(--brand-soft)]",
    title: "text-[var(--brand-ink)]",
  },
  warning: {
    icon: "bolt",
    tone: "text-rose-600",
    box: "border-rose-500/60 bg-rose-500/5",
    title: "text-rose-600",
  },
};

function Figure({
  url,
  caption,
  alt,
  className = "",
}: {
  url: string;
  caption: string;
  alt: string;
  className?: string;
}) {
  return (
    <figure className={`space-y-2 ${className}`}>
      {/* eslint-disable-next-line @next/next/no-img-element -- مسیر آپلود سرور یا لینک خارجی؛ هر دو باید کار کنند */}
      <img
        src={url}
        alt={alt || caption || ""}
        loading="lazy"
        decoding="async"
        className="w-full rounded-lg border border-[var(--border-subtle)] object-cover"
      />
      {caption.trim() && (
        <figcaption className="text-center text-[11px] leading-6 text-[var(--text-tertiary)]">
          <InlineText text={caption} />
        </figcaption>
      )}
    </figure>
  );
}

/** بلوک کد — تک‌رنگ، تخت، با اسکرول افقی؛ هرگز از عرض مقاله بیرون نمی‌زند */
function CodeBlock({ language, title, code }: { language: string; title: string; code: string }) {
  return (
    <figure className="overflow-hidden rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-sunken)]">
      {(title.trim() || language.trim()) && (
        <figcaption className="flex items-center justify-between gap-3 border-b border-[var(--border-subtle)] px-4 py-2">
          <span className="text-[11px] font-bold text-[var(--text-secondary)]">{title.trim()}</span>
          {language.trim() && (
            <span dir="ltr" className="font-mono text-[10px] tracking-wide text-[var(--text-tertiary)]">
              {language.trim()}
            </span>
          )}
        </figcaption>
      )}
      {/* unicode-bidi:plaintext — تا توضیح‌های فارسی داخل کد، جهت خط را نشکنند */}
      <pre className="overflow-x-auto px-4 py-3.5 text-[12.5px] leading-7 [unicode-bidi:plaintext]">
        <code dir="ltr" className="font-mono text-[var(--text-primary)]">
          {code.replace(/\s+$/, "")}
        </code>
      </pre>
    </figure>
  );
}

/** جدول — سرستون تیره‌ی ملایم و ردیف‌های خط‌مویی؛ روی موبایل اسکرول افقی */
function TableBlock({
  caption,
  headers,
  rows,
}: {
  caption: string;
  headers: string[];
  rows: string[][];
}) {
  const columnCount = Math.max(headers.length, ...rows.map((r) => r.length), 0);
  return (
    <figure className="space-y-2">
      <div className="overflow-x-auto rounded-lg border border-[var(--border-subtle)]">
        <table className="w-full border-collapse text-right text-[13px]">
          {headers.some((h) => h.trim()) && (
            <thead>
              <tr className="bg-[var(--surface-2)]">
                {Array.from({ length: columnCount }, (_, c) => (
                  <th
                    key={c}
                    scope="col"
                    className="border-b border-[var(--border-subtle)] px-4 py-2.5 text-[12px] font-bold text-[var(--text-primary)]"
                  >
                    <InlineText text={headers[c] ?? ""} />
                  </th>
                ))}
              </tr>
            </thead>
          )}
          <tbody>
            {rows.map((row, r) => (
              <tr key={r} className={r % 2 === 1 ? "bg-[var(--surface-1)]" : ""}>
                {Array.from({ length: columnCount }, (_, c) => (
                  <td
                    key={c}
                    className="border-b border-[var(--border-subtle-soft)] px-4 py-2.5 align-top leading-7 text-[var(--text-secondary)]"
                  >
                    <InlineText text={row[c] ?? ""} />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {caption.trim() && (
        <figcaption className="text-center text-[11px] leading-6 text-[var(--text-tertiary)]">
          <InlineText text={caption} />
        </figcaption>
      )}
    </figure>
  );
}

/**
 * نشان ✓/✗ جدول مقایسه — آیکون تزئینی نیست، پس نقش تصویر و برچسب متنی دارد
 * تا صفحه‌خوان «دارد/ندارد» بخواند، نه نام گلیف را.
 */
function ChecklistMark({ ok }: { ok: boolean }) {
  return ok ? (
    <span
      role="img"
      aria-label="دارد"
      className="material-symbols align-middle text-[18px] text-[var(--brand)]"
    >
      check_circle
    </span>
  ) : (
    <span
      role="img"
      aria-label="ندارد"
      className="material-symbols align-middle text-[18px] text-rose-500"
    >
      cancel
    </span>
  );
}

function BlockView({
  block,
  headingId,
}: {
  block: BlogBlock;
  /** شناسه‌ی نشانه‌دار سرآیند (اگر بلوک تیتر باشد) — از blogHeadingAnchors */
  headingId?: string;
}) {
  switch (block.type) {
    case "text":
      // یک بلوک متن می‌تواند چند خط باشد (ادمین Enter زده) — هر خط پاراگراف
      return (
        <div className="space-y-4">
          {block.text
            .split("\n")
            .map((line) => line.trim())
            .filter(Boolean)
            .map((line, i) => (
              <p key={i}>
                <InlineText text={line} />
              </p>
            ))}
        </div>
      );

    case "heading":
      return block.level === 3 ? (
        <h3
          id={headingId}
          className="display scroll-mt-28 pt-1 text-lg leading-8 text-[var(--text-primary)] md:text-xl"
        >
          <InlineText text={block.text} />
        </h3>
      ) : (
        <h2
          id={headingId}
          className="display scroll-mt-28 pt-2 text-xl leading-9 text-[var(--text-primary)] md:text-2xl"
        >
          <InlineText text={block.text} />
        </h2>
      );

    case "list":
      return block.style === "number" ? (
        <ol className="list-decimal space-y-2 pr-6 marker:text-[var(--brand)]">
          {block.items.map((item, i) => (
            <li key={i} className="pr-1">
              <InlineText text={item} />
            </li>
          ))}
        </ol>
      ) : (
        <ul className="space-y-2 pr-6">
          {block.items.map((item, i) => (
            <li key={i} className="relative pr-4 before:absolute before:right-0 before:top-3.5 before:h-1.5 before:w-1.5 before:rounded-full before:bg-[var(--brand)]">
              <InlineText text={item} />
            </li>
          ))}
        </ul>
      );

    case "quote":
      return (
        <blockquote className="space-y-2 border-r-2 border-[var(--brand)] pr-4">
          <p className="text-base leading-9 text-[var(--text-primary)]">
            <InlineText text={block.text} />
          </p>
          {block.source.trim() && (
            <footer className="text-[11px] text-[var(--text-tertiary)]">— {block.source}</footer>
          )}
        </blockquote>
      );

    case "image":
      return <Figure url={block.url} caption={block.caption} alt={block.alt} className={IMAGE_SIZE_CLASS[block.size] ?? ""} />;

    case "imageText":
      // عکس در یک ستون، متن در ستون دیگر. در موبایل عکس بالای متن می‌آید.
      return (
        <div className="grid items-start gap-5 md:grid-cols-2">
          <Figure
            url={block.url}
            caption={block.caption}
            alt={block.alt}
            className={block.side === "end" ? "md:order-2" : ""}
          />
          <div className="space-y-3">
            {block.heading.trim() && (
              <h3 className="display text-base leading-8 text-[var(--text-primary)] md:text-lg">
                <InlineText text={block.heading} />
              </h3>
            )}
            <div className="space-y-3">
              {block.text
                .split("\n")
                .map((line) => line.trim())
                .filter(Boolean)
                .map((line, i) => (
                  <p key={i}>
                    <InlineText text={line} />
                  </p>
                ))}
            </div>
          </div>
        </div>
      );

    case "gallery":
      return (
        <div className={`grid gap-3 ${block.columns === 3 ? "sm:grid-cols-3" : "sm:grid-cols-2"}`}>
          {block.images.map((img, i) => (
            <Figure key={i} url={img.url} caption={img.caption} alt={img.caption || "تصویر مقاله"} />
          ))}
        </div>
      );

    case "video": {
      const embed = resolveVideoEmbed(block.url);
      if (!embed) return null;
      if (embed.kind === "link") {
        return (
          <p>
            <a
              href={embed.href}
              target="_blank"
              rel="noreferrer"
              className="btn btn-ghost text-xs"
            >
              <span className="material-symbols text-base text-[var(--brand)]" aria-hidden>
                smart_display
              </span>
              {block.title.trim() || "تماشای ویدیو"}
            </a>
          </p>
        );
      }
      return (
        <div className="space-y-2">
          <div className="aspect-video w-full overflow-hidden rounded-lg border border-[var(--border-subtle)] bg-black">
            <iframe
              src={embed.embedUrl}
              title={block.title.trim() || "ویدیو مقاله"}
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
              allowFullScreen
              loading="lazy"
              className="h-full w-full"
            />
          </div>
          {block.title.trim() && (
            <p className="text-center text-[11px] text-[var(--text-tertiary)]">{block.title}</p>
          )}
        </div>
      );
    }

    case "callout": {
      const s = CALLOUT_STYLE[block.tone] ?? CALLOUT_STYLE.info;
      return (
        <aside className={`space-y-2 rounded-lg border border-r-2 p-4 ${s.box}`}>
          <div className="flex items-center gap-2">
            <span className={`material-symbols text-base ${s.tone}`} aria-hidden>
              {s.icon}
            </span>
            <p className={`text-[12px] font-bold ${s.title}`}>
              <InlineText
                text={
                  block.title.trim() ||
                  (block.tone === "warning" ? "هشدار" : block.tone === "tip" ? "نکته" : "توضیح")
                }
              />
            </p>
          </div>
          {block.text
            .split("\n")
            .map((line) => line.trim())
            .filter(Boolean)
            .map((line, i) => (
              <p key={i} className="text-[13.5px] leading-8 text-[var(--text-secondary)]">
                <InlineText text={line} />
              </p>
            ))}
        </aside>
      );
    }

    case "steps":
      return (
        <ol className="space-y-5">
          {block.items.map((step, i) => (
            <li key={i} className="flex gap-4">
              <span
                className="stat-number mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-full border border-[var(--brand)] text-[11px] text-[var(--brand)]"
                aria-hidden
              >
                {toFa(i + 1)}
              </span>
              <div className="min-w-0 flex-1 space-y-1.5">
                {step.title.trim() && (
                  <p className="text-sm font-bold leading-8 text-[var(--text-primary)]">
                    <InlineText text={step.title} />
                  </p>
                )}
                {step.text.trim() && (
                  <p className="text-[13.5px] leading-8 text-[var(--text-secondary)]">
                    <InlineText text={step.text} />
                  </p>
                )}
              </div>
            </li>
          ))}
        </ol>
      );

    case "table":
      return <TableBlock caption={block.caption} headers={block.headers} rows={block.rows} />;

    case "code":
      return <CodeBlock language={block.language} title={block.title} code={block.code} />;

    case "keyPoints":
      return (
        <section className="space-y-3 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-2)] p-4">
          {block.title.trim() && (
            <h3 className="display text-[13px] text-[var(--brand)]">
              <InlineText text={block.title} />
            </h3>
          )}
          <ul className="space-y-2.5">
            {block.items.map((item, i) => (
              <li key={i} className="flex gap-2.5">
                <span className="material-symbols mt-1 text-sm text-[var(--brand)]" aria-hidden>
                  done
                </span>
                <span className="text-[13.5px] leading-8 text-[var(--text-secondary)]">
                  <InlineText text={item} />
                </span>
              </li>
            ))}
          </ul>
        </section>
      );

    case "checklist": {
      // نسخه ۳.۶ — دو حالت از یک بلوک:
      //  ۱) «تیک‌زدنی» (variant = check): چک‌باکس بومی، بدون هیچ جاوااسکریپتی.
      //     • وضعیت اولیه را نویسنده در پنل تعیین می‌کند (`checked`) و همان روی
      //       HTML سرور می‌نشیند — با JS خاموش هم درست دیده می‌شود؛
      //     • خواننده می‌تواند تیک بزند/بردارد و با کیبورد (Space) کار کند؛
      //     • هیچ state یا listenerی به صفحه‌ی مقاله اضافه نمی‌شود.
      //  ۲) «مقایسه‌ای» (variant = compare): دو ستون ✓/✗ که نویسنده پر می‌کند؛
      //     فقط‌خواندنی است چون جمله‌ی «این گزینه این را دارد، آن یکی ندارد»
      //     اطلاعات است، نه وظیفه‌ی خواننده.
      //
      // چیدمان تیک‌زدنی: موبایل همیشه یک ستون؛ دو ستون فقط وقتی نویسنده
      // خواسته و از `sm` به بالا (دو ستون در موبایل متن فارسی را می‌شکند).
      if (block.variant === "compare") {
        const hasLabels = block.options.some((o) => o.trim());
        return (
          <section className="space-y-3 rounded-lg border border-[var(--border-subtle)] p-4">
            {(block.title.trim() || block.note.trim()) && (
              <header className="space-y-1">
                {block.title.trim() && (
                  <h3 className="display text-[13px] leading-6 text-[var(--brand)]">
                    <InlineText text={block.title} />
                  </h3>
                )}
                {block.note.trim() && (
                  <p className="text-[12px] leading-6 text-[var(--text-tertiary)]">
                    <InlineText text={block.note} />
                  </p>
                )}
              </header>
            )}
            <div className="overflow-x-auto rounded-md border border-[var(--border-subtle)]">
              <table className="w-full border-collapse text-right text-[13px]">
                {hasLabels && (
                  <thead>
                    <tr className="bg-[var(--surface-2)]">
                      <th
                        scope="col"
                        className="border-b border-[var(--border-subtle)] px-3 py-2 text-[11px] font-bold leading-5 text-[var(--text-tertiary)]"
                      >
                        مورد
                      </th>
                      {[0, 1].map((ci) => (
                        <th
                          key={ci}
                          scope="col"
                          className="w-24 border-b border-[var(--border-subtle)] px-2 py-2 text-center text-[11px] font-bold leading-5 text-[var(--text-primary)] sm:w-32"
                        >
                          {block.options[ci]?.trim() || (ci === 0 ? "گزینه‌ی اول" : "گزینه‌ی دوم")}
                        </th>
                      ))}
                    </tr>
                  </thead>
                )}
                <tbody>
                  {block.items.map((item, i) => (
                    <tr key={i} className={i % 2 === 1 ? "bg-[var(--surface-1)]" : ""}>
                      <th
                        scope="row"
                        className="border-b border-[var(--border-subtle-soft)] px-3 py-2.5 text-right align-top text-[13px] font-normal leading-7 text-[var(--text-secondary)]"
                      >
                        <InlineText text={item.text} />
                      </th>
                      {[0, 1].map((ci) => (
                        <td
                          key={ci}
                          className="border-b border-[var(--border-subtle-soft)] px-2 py-2.5 text-center align-middle"
                        >
                          <ChecklistMark ok={item.marks[ci] === true} />
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        );
      }

      const twoColumns = block.columns === 2 && block.items.length > 1;
      return (
        <section className="space-y-3 rounded-lg border border-[var(--border-subtle)] p-4">
          {(block.title.trim() || block.note.trim()) && (
            <header className="space-y-1">
              {block.title.trim() && (
                <h3 className="display text-[13px] leading-6 text-[var(--brand)]">
                  <InlineText text={block.title} />
                </h3>
              )}
              {block.note.trim() && (
                <p className="text-[12px] leading-6 text-[var(--text-tertiary)]">
                  <InlineText text={block.note} />
                </p>
              )}
            </header>
          )}
          <ul className={`grid gap-x-6 gap-y-1 ${twoColumns ? "sm:grid-cols-2" : ""}`}>
            {block.items.map((item, i) => (
              <li key={i}>
                {/* label کل ردیف را کلیک‌پذیر می‌کند؛ py-2 + خط ۲۸px یعنی
                    ارتفاع لمس ۴۴px — حداقل هدف لمسی توصیه‌شده. */}
                <label className="flex min-h-11 cursor-pointer items-start gap-3 rounded-md px-1.5 py-2 transition-colors hover:bg-[var(--surface-2)]">
                  <span className="relative mt-1 grid h-[22px] w-[22px] shrink-0 place-items-center">
                    <input
                      type="checkbox"
                      defaultChecked={item.checked}
                      className="peer absolute inset-0 h-full w-full cursor-pointer appearance-none rounded-[6px] border border-[var(--border-strong)] bg-[var(--surface-1)] transition-colors checked:border-[var(--brand)] checked:bg-[var(--brand-soft)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--brand)]"
                    />
                    <span
                      className="material-symbols pointer-events-none text-[15px] text-[var(--brand)] opacity-0 transition-opacity peer-checked:opacity-100"
                      aria-hidden
                    >
                      done
                    </span>
                  </span>
                  <span className="min-w-0 text-[13.5px] leading-7 text-[var(--text-secondary)]">
                    <InlineText text={item.text} />
                  </span>
                </label>
              </li>
            ))}
          </ul>
        </section>
      );
    }

    case "faq":
      return (
        <section className="divide-y divide-[var(--border-subtle)] rounded-lg border border-[var(--border-subtle)]">
          {block.items.map((item, i) => (
            // <details> بومی: بدون جاوااسکریپت، قابل‌دسترس با کیبورد و سازگار با
            // کلید Find مرورگر — همان چیزی که برای FAQ انتظار می‌رود.
            <details key={i} className="group px-4 py-3">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-3 text-sm font-bold text-[var(--text-primary)] [&::-webkit-details-marker]:hidden">
                <span className="min-w-0">
                  <InlineText text={item.q} />
                </span>
                <span
                  className="material-symbols shrink-0 text-base text-[var(--text-tertiary)] transition-transform group-open:rotate-180"
                  aria-hidden
                >
                  expand_more
                </span>
              </summary>
              <div className="space-y-3 pt-3">
                {item.a
                  .split("\n")
                  .map((line) => line.trim())
                  .filter(Boolean)
                  .map((line, li) => (
                    <p key={li} className="text-[13.5px] leading-8 text-[var(--text-secondary)]">
                      <InlineText text={line} />
                    </p>
                  ))}
              </div>
            </details>
          ))}
        </section>
      );

    case "cta":
      return (
        <div className="glass card flex flex-col items-start gap-3 p-5 sm:flex-row sm:items-center sm:justify-between">
          {block.text.trim() && (
            <p className="text-sm leading-7 text-[var(--text-primary)]">
              <InlineText text={block.text} />
            </p>
          )}
          {block.buttonLabel.trim() && block.buttonHref.trim() && (
            <a href={block.buttonHref} className="btn btn-primary shrink-0 text-xs">
              <InlineText text={block.buttonLabel} />
            </a>
          )}
        </div>
      );

    case "divider":
      return <hr className="hairline" />;

    default:
      return null;
  }
}

export default function BlogContent({
  blocks,
  content,
  className = "",
}: {
  /** بلوک‌های ماژولار (از دیتابیس یا فرم) — می‌تواند رشته‌ی JSON هم باشد */
  blocks?: unknown;
  /** متن قدیمی مقاله (فقط وقتی بلوکی وجود ندارد استفاده می‌شود) */
  content?: string;
  className?: string;
}) {
  const parsed = parseBlogBlocks(blocks);

  if (parsed.length === 0) {
    // رندر سازگار با مقاله‌های قدیمی — عیناً همان رفتار قبلی سایت
    return (
      <div className={`space-y-5 text-[0.95rem] leading-9 text-[var(--text-primary)] ${className}`}>
        {String(content ?? "")
          .split("\n")
          .map((line, i) =>
            line.trim() ? (
              <p key={i}>
                <InlineText text={line} />
              </p>
            ) : (
              <br key={i} />
            ),
          )}
      </div>
    );
  }

  /**
   * شناسه‌ی نشانه‌دار سرآیندها — دقیقاً همان قاعده‌ی `blogHeadingAnchors`
   * (ترتیب سرآیندها → `h-1`, `h-2` …) تا فهرست مطالب صفحه و رندر مقاله
   * همیشه به یک نشانه اشاره کنند.
   */
  const anchorByBlockId = new Map<string, string>();
  let headingCount = 0;
  for (const b of parsed) {
    if (b.type !== "heading") continue;
    headingCount += 1;
    anchorByBlockId.set(b.id, `h-${headingCount}`);
  }

  return (
    <div className={`space-y-7 text-[0.95rem] leading-9 text-[var(--text-primary)] ${className}`}>
      {parsed.map((block) => (
        <BlockView key={block.id} block={block} headingId={anchorByBlockId.get(block.id)} />
      ))}
    </div>
  );
}
