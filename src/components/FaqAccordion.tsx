"use client";

import { useState } from "react";
import type { FaqItem } from "@/lib/settings";
import Icon from "./Icon";
import { StaggerGroup, StaggerItem } from "./motion/primitives";

/**
 * آکاردئون سوالات متداول — نسخه ۲.۳ بدون کتابخانه‌ی motion:
 * باز/بسته شدن با ترنزیشن CSS خالص روی grid-template-rows (ترفند استاندارد
 * انیمیشن ارتفاع خودکار بدون JS) و چرخش آیکون با کلاس. همان حس قبل، بدون
 * باندل انیمیشن.
 */
export default function FaqAccordion({ items }: { items: FaqItem[] }) {
  const [openId, setOpenId] = useState<string | null>(items[0]?.id ?? null);

  if (items.length === 0) {
    return <p className="glass card p-6 text-sm text-[var(--text-secondary)]">هنوز سوالی ثبت نشده است.</p>;
  }

  return (
    <StaggerGroup className="space-y-3" staggerDelay={0.06}>
      {items.map((item) => {
        const open = openId === item.id;
        return (
          <StaggerItem key={item.id}>
            <div className="glass card overflow-hidden">
              <button
                type="button"
                onClick={() => setOpenId(open ? null : item.id)}
                className="flex w-full items-center justify-between gap-3 p-5 text-right"
                aria-expanded={open}
              >
                <span className="text-sm font-bold text-[var(--text-primary)]">{item.question}</span>
                <span
                  className={`shrink-0 text-[var(--text-tertiary)] transition-transform duration-300 ${open ? "rotate-180" : ""}`}
                >
                  <Icon src="expand_more" size={22} />
                </span>
              </button>
              <div
                className="grid transition-[grid-template-rows,opacity] duration-300 ease-out"
                style={{ gridTemplateRows: open ? "1fr" : "0fr", opacity: open ? 1 : 0 }}
              >
                <div className="overflow-hidden">
                  <p className="px-5 pb-5 text-sm leading-7 text-[var(--text-secondary)]">{item.answer}</p>
                </div>
              </div>
            </div>
          </StaggerItem>
        );
      })}
    </StaggerGroup>
  );
}
