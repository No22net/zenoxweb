import Link from "next/link";
import type { ReactNode } from "react";
import { parseInline, type InlineNode } from "@/lib/blog-inline";

/**
 * رندرکننده‌ی متن درون‌خطی مقاله — نسخه ۳.۳.
 *
 * هر متن مقاله (پاراگراف، آیتم لیست، کپشن، سلول جدول، پاسخ پرسش…) از این
 * کامپوننت رد می‌شود تا بولد/مورب/هایلایت/کد/لینک همه‌جا یکسان باشد.
 *
 * دو قاعده‌ی امنیتی/فنی:
 *  ۱) هیچ `dangerouslySetInnerHTML`ی در کار نیست؛ گرامر به عنصرهای React
 *     تبدیل می‌شود. پس حتی اگر نویسنده چیزی شبیه تگ بنویسد، متن می‌ماند.
 *  ۲) آدرس لینک از `safeInlineHref` رد شده است (فقط مسیر داخلی، #، http(s)،
 *     mailto و tel). لینک داخلی با `next/link` و لینک خارجی با
 *     `rel="noreferrer"` رندر می‌شود.
 *
 * این کامپوننت سروری است: هیچ جاوااسکریپتی به صفحه اضافه نمی‌کند.
 */

const LINK_CLASS =
  "font-medium text-[var(--brand)] underline decoration-1 underline-offset-[3px] transition-colors hover:text-[var(--brand-ink)]";

function renderNodes(nodes: InlineNode[], keyPrefix: string): ReactNode[] {
  return nodes.map((node, index) => {
    const key = `${keyPrefix}-${index}`;
    switch (node.type) {
      case "text":
        return node.value;
      case "bold":
        return (
          <strong key={key} className="font-bold text-[var(--text-primary)]">
            {renderNodes(node.children, key)}
          </strong>
        );
      case "italic":
        return (
          <em key={key} className="italic">
            {renderNodes(node.children, key)}
          </em>
        );
      case "highlight":
        return (
          // <mark> بومی: در هر مرورگری و در حالت خواندن هم «برجسته» است
          <mark
            key={key}
            className="rounded-[3px] bg-[var(--brand-soft)] px-0.5 py-px text-[var(--text-primary)]"
          >
            {renderNodes(node.children, key)}
          </mark>
        );
      case "code":
        return (
          <code
            key={key}
            dir="ltr"
            className="mx-0.5 inline-block rounded border border-[var(--border-subtle)] bg-[var(--bg-sunken)] px-1 py-px font-mono text-[0.88em] leading-6 text-[var(--text-primary)] [unicode-bidi:plaintext]"
          >
            {node.value}
          </code>
        );
      case "link": {
        const isInternal = node.href.startsWith("/");
        if (isInternal) {
          return (
            <Link key={key} href={node.href} className={LINK_CLASS}>
              {renderNodes(node.children, key)}
            </Link>
          );
        }
        // نشانه‌ی همان صفحه (#h-3) با <a> خام می‌ماند تا پرش نرم مرورگر کار کند
        const isAnchor = node.href.startsWith("#");
        return (
          <a
            key={key}
            href={node.href}
            className={LINK_CLASS}
            {...(isAnchor ? {} : { target: "_blank", rel: "noreferrer noopener" })}
          >
            {renderNodes(node.children, key)}
          </a>
        );
      }
      default:
        return null;
    }
  });
}

export default function InlineText({ text }: { text: string }) {
  const source = String(text ?? "");
  if (!source) return null;
  // مسیر سریع: متنی که هیچ نشانگری ندارد بدون ساخت درخت رندر می‌شود
  if (!/[*`=[\\]/.test(source)) return <>{source}</>;
  return <>{renderNodes(parseInline(source), "i")}</>;
}
