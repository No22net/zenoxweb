"use client";

import { useEffect, useRef, type ReactNode } from "react";

/**
 * گارد تغییرات ذخیره‌نشده برای فرم ویرایش.
 *
 * به‌جای تبدیل کل فرم سروری به کلاینت، فقط فرم موجود داخل این wrapper را
 * می‌بیند و روی input/change علامت «کثیف» می‌گذارد. بعد از submit علامت پاک
 * می‌شود تا هشدار بعد از ذخیره‌ی موفق ظاهر نشود.
 */
export default function UnsavedChangesGuard({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const dirtyRef = useRef(false);

  useEffect(() => {
    const form = ref.current?.querySelector("form");
    if (!form) return;
    const markDirty = () => {
      dirtyRef.current = true;
    };
    const markClean = () => {
      dirtyRef.current = false;
    };
    const beforeUnload = (event: BeforeUnloadEvent) => {
      if (!dirtyRef.current) return;
      event.preventDefault();
      event.returnValue = "";
    };
    form.addEventListener("input", markDirty);
    form.addEventListener("change", markDirty);
    form.addEventListener("submit", markClean);
    window.addEventListener("beforeunload", beforeUnload);
    return () => {
      form.removeEventListener("input", markDirty);
      form.removeEventListener("change", markDirty);
      form.removeEventListener("submit", markClean);
      window.removeEventListener("beforeunload", beforeUnload);
    };
  }, []);

  return <div ref={ref}>{children}</div>;
}
