"use client";

import { useTransition, type ReactNode } from "react";
import { useRouter } from "next/navigation";

import { emitError, emitPending, emitSuccess } from "@/lib/ui-feedback";
import { parseSignalMessage, readActionResult } from "@/lib/action-signals";

/**
 * فرم بازخورددار — جایگزین drop-in برای <form action={serverAction}>.
 *
 * هر فرمی که با این کامپوننت رندر شود برای اکشن خود سه اعلان می‌گیرد:
 *   1) کهربایی «در حال انجام: <label>...» (بلافاصله هنگام submit)
 *   2) سبز «<label> انجام شد.» (بعد از resolve شدن اکشن + رفرش مسیر)
 *   3) سرخ «<label> انجام نشد.» یا پیام دقیق سرور (ActionError/ToastSignal
 *      یا خطای شبکه/500) — فرم دیتای کاربر را از دست نمی‌دهد.
 *
 * نکته Next.js: در مسیر <form action>، خطای اکشن به کلاینت منتقل نمی‌شود و
 * صفحه crash page نشان می‌دهد؛ بنابراین اکشن‌های مهم (به‌ویژه آنهایی که پیام
 * خطای سفارشی دارند) باید به‌جای throw خام از ActionError/ActionSuccess
 * استفاده کنند — این wrapper هر دو را به toast تبدیل می‌کند و از crash
 * جلوگیری می‌کند.
 */
export default function FeedbackForm({
  action,
  label,
  children,
  className,
  pendingMessage,
  successMessage,
  quiet = false,
}: {
  /**
   * اکشن فرم. دو قرارداد پشتیبانی می‌شود:
   *  - `{ ok, message }` / `{ ok, error }` (توصیه‌شده — اجرای تک‌باری مطمئن)
   *  - throw کردن ActionSuccess/ActionError (قدیمی؛ مسیر خطا HTTP 500 می‌دهد)
   */
  action: (formData: FormData) => Promise<unknown>;
  label: string;
  children: ReactNode;
  className?: string;
  /** پیام سفارشی حالت در-حال-انجام (پیش‌فرض: «در حال انجام: <label>...») */
  pendingMessage?: string;
  /** پیام سفارشی موفقیت (پیش‌فرض: «<label> انجام شد.») */
  successMessage?: string;
  /** toast سبز خودکار را خاموش می‌کند (برای اکشن‌هایی که خودشان سیگنال می‌دهند) */
  quiet?: boolean;
}) {
  const [pending, startTransition] = useTransition();
  const router = useRouter();

  const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (pending) return; // جلوگیری از دابل‌سابمیت
    const form = e.currentTarget;
    const fd = new FormData(form);

    emitPending(pendingMessage ?? `در حال انجام: ${label}...`);
    startTransition(async () => {
      try {
        const result = await action(fd);
        const signal = readActionResult(result);
        if (signal?.ok === false) {
          emitError(signal.error);
        } else if (signal?.ok === true) {
          if (!quiet) emitSuccess(signal.message);
        } else if (!quiet) {
          emitSuccess(successMessage ?? `${label} انجام شد.`);
        }
        // اکشن‌ها خودشان revalidatePath می‌زنند؛ این refresh تضمین می‌کند UI
        // حتی برای اکشن‌هایی که revalidate فراموش کرده‌اند به‌روز شود.
        router.refresh();
      } catch (raw) {
        const text = raw instanceof Error ? raw.message : String(raw);
        // redirect() داخل اکشن در سمت کلاینت به‌صورت خطای NEXT_REDIRECT
        // ظاهر می‌شود — این موفقیت است (اکشن تمام و کاربر redirect شده)،
        // نه شکست؛ پیام سبز بدهیم و refresh اضافه لازم نیست.
        const digest = (raw as { digest?: string } | null)?.digest ?? "";
        if (text.includes("NEXT_REDIRECT") || digest.startsWith("NEXT_REDIRECT")) {
          if (!quiet) emitSuccess(successMessage ?? `${label} انجام شد.`);
          return;
        }
        const signal = parseSignalMessage(text);
        if (signal) {
          if (signal.kind === "success") emitSuccess(signal.message);
          else emitError(signal.message);
        } else {
          emitError(`${label} انجام نشد.`);
        }
      }
    });
  };

  return (
    <form
      action={action as unknown as (formData: FormData) => void | Promise<void>}
      onSubmit={handleSubmit}
      className={className}
      aria-busy={pending}
    >
      {children}
    </form>
  );
}
