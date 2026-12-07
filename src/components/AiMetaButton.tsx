"use client";

import { useState, useTransition } from "react";
import { parsePortfolioBlocks, portfolioBlocksText } from "@/lib/portfolio-blocks";

type BlogResult = { ok: boolean; error?: string; seoTitle?: string; metaDescription?: string; keywords?: string[]; excerpt?: string };
type PortfolioResult = { ok: boolean; error?: string; seoTitle?: string; metaDescription?: string; keywords?: string[] };

type Props = {
  target: "blog" | "portfolio";
};

/**
 * دکمه «پیشنهاد هوشمند» (نسخه ۲.۱):
 * از روی عنوان/محتوای نوشته‌شده در فرم، با glm-5.3-flash متای سئو تولید
 * می‌کند و مستقیم داخل فیلدهای همان فرم می‌ریزد (اگر فیلد پر باشد، مقدار
 * فعلی جایگزین می‌شود — کاربر با یک نگاه مقایسه می‌کند و می‌تواند ویرایشش کند).
 */
export default function AiMetaButton({ target }: Props) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [, startTransition] = useTransition();

  const fill = (name: string, value: string) => {
    const input = document.querySelector<HTMLElement>(`[name="${name}"]`);
    if (input && value) {
      if (input instanceof HTMLInputElement || input instanceof HTMLTextAreaElement) {
        input.value = value;
        input.dispatchEvent(new Event("input", { bubbles: true }));
      }
    }
  };

  const run = () => {
    setError(null);
    setBusy(true);
    startTransition(async () => {
      try {
        const form = document.querySelector<HTMLFormElement>("form");
        const data = new FormData(form ?? undefined);
        const title = String(data.get("title") ?? "").trim();
        if (!title) {
          setError("اول عنوان را بنویسید.");
          setBusy(false);
          return;
        }

        let result: BlogResult | PortfolioResult;
        if (target === "blog") {
          const { generateBlogMetaAction } = await import("@/app/actions/ai");
          result = await generateBlogMetaAction({
            title,
            content: String(data.get("content") ?? "").slice(0, 2500),
          });
          if (result.ok) {
            fill("seoTitle", result.seoTitle ?? "");
            fill("metaDescription", result.metaDescription ?? "");
            fill("keywords", (result.keywords ?? []).join(", "));
            fill("excerpt", (result as BlogResult).excerpt ?? "");
          }
        } else {
          const { generatePortfolioMetaAction } = await import("@/app/actions/ai");
          // توضیحات نمونه‌کار حالا بلوکی است؛ متن ساده از همان بلوک‌ها ساخته
          // می‌شود. fallback به فیلد description برای فرم‌های قدیمی.
          const blocksText = portfolioBlocksText(
            parsePortfolioBlocks(data.get("blocksJson")),
          );
          result = await generatePortfolioMetaAction({
            title,
            kind: String(data.get("kind") ?? "WEBSITE"),
            summary: String(data.get("summary") ?? ""),
            description: blocksText || String(data.get("description") ?? ""),
          });
          if (result.ok) {
            fill("summary", result.seoTitle ?? "");
            fill("metaDescription", result.metaDescription ?? "");
            fill("tags", (result.keywords ?? []).join(", "));
          }
        }

        if (!result.ok) setError(result.error ?? "تولید پیشنهاد ناموفق بود.");
      } catch {
        setError("خطای غیرمنتظره در ارتباط با دستیار هوشمند.");
      } finally {
        setBusy(false);
      }
    });
  };

  return (
    <div className="flex flex-col gap-1">
      <button
        type="button"
        onClick={run}
        disabled={busy}
        className="btn btn-ghost text-[11px] disabled:opacity-50"
        title="با هوش مصنوعی GLM پیشنهاد سئو می‌سازد"
      >
        {busy ? "در حال تولید..." : "✨ پیشنهاد هوشمند متا"}
      </button>
      {error && <p className="text-[11px] text-rose-600">{error}</p>}
    </div>
  );
}
